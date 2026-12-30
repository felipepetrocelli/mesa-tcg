/**
 * Saúde do vídeo que eu mando: descobre por que ele está lento (internet, computador ou câmera)
 * e escolhe a resolução que a conexão aguenta. Só contas, sem WebRTC, para dar para testar.
 */

/** net: a internet não dá conta · pc: o computador não dá conta · cam: a própria câmera entrega poucos quadros. */
export type SlowCause = 'net' | 'pc' | 'cam'

/** Uma medição do vídeo enviado (a cada SAMPLE_MS). */
export type Sample = {
  /** Quadros por segundo que saem da câmera (nem todo navegador informa). */
  src?: number
  /** Quadros por segundo enviados. */
  fps: number
  /** O que o navegador diz que está limitando o vídeo. */
  limit?: string
  /** Pacotes perdidos no caminho (0 a 1). */
  loss?: number
  /** Quanto a conexão aguenta, na estimativa do navegador. */
  kbps?: number
}

export const SAMPLE_MS = 2000
/** Abaixo disso o movimento já parece travado. */
const SMOOTH = 22

/**
 * Com folga: Full HD nítido, o melhor para ler cartas. Sem folga, insistir em Full HD derruba o vídeo para
 * 5 a 15 quadros com paradas (medido com 0,6 e 1,5 Mbps), então a resolução desce um degrau de cada vez.
 */
export const LEVELS: { hint: 'detail' | 'motion'; scale: number; /** Conexão (kbps) para valer a pena tentar este degrau de novo. */ need: number }[] = [
  { hint: 'detail', scale: 1, need: 3500 },
  { hint: 'motion', scale: 1.5, need: 1500 },
  { hint: 'motion', scale: 2, need: 0 },
]

/** Medições seguidas para agir: descer (4 s), avisar da câmera (10 s), voltar a subir (20 s). */
const DOWN = 2
const CAM = 5
const UP = 10
/** Espera máxima antes de tentar subir de novo, quando subir não deu certo (5 min). */
const UP_MAX = 150

/** O que explica a lentidão nesta medição (nada, se o vídeo está bom). */
export function slowNow(s: Sample): SlowCause | null {
  // Compara com o que a câmera entrega: se ela já entrega pouco, a conexão não tem culpa.
  const lost = s.fps < Math.min(SMOOTH, (s.src ?? 30) * 0.75)
  // Computador sobrecarregado também atrasa a leitura da câmera.
  if (s.limit === 'cpu' && s.fps < SMOOTH) return 'pc'
  if ((s.loss ?? 0) > 0.05 || (lost && (s.limit === 'bandwidth' || (s.kbps ?? Infinity) < LEVELS[1].need))) return 'net'
  if (s.src != null && s.src > 0 && s.src < SMOOTH && !lost) return 'cam'
  return null
}

export class VideoHealth {
  level = 0
  /** O que avisar aos jogadores. Fica enquanto a resolução estiver reduzida. */
  cause: SlowCause | null = null
  private bad = 0
  private cam = 0
  private good = 0
  private wait = UP
  /** Medições desde a última subida (para saber se ela deu errado). */
  private sinceUp = Infinity
  /** Depois de mudar a resolução, as primeiras medições ainda são do degrau antigo. */
  private settle = 0

  push(s: Sample) {
    this.sinceUp++
    const now = slowNow(s)
    this.cam = now === 'cam' ? Math.min(this.cam + 1, CAM) : Math.max(0, this.cam - 1)
    if (this.settle > 0) {
      this.settle--
      return
    }
    if (now === 'net' || now === 'pc') {
      this.good = 0
      if (++this.bad < DOWN) return
      this.bad = 0
      this.cause = now
      if (this.level >= LEVELS.length - 1) return
      // Subiu há pouco e já travou de novo: espera mais antes da próxima tentativa.
      if (this.sinceUp < 15) this.wait = Math.min(this.wait * 2, UP_MAX)
      this.level++
      this.settle = 2
      return
    }
    this.bad = 0
    this.good++
    if (this.level > 0) {
      // O navegador às vezes subestima a conexão quando manda pouco: com o triplo do tempo bom, tenta mesmo assim.
      const room = this.cause === 'pc' || s.kbps == null || s.kbps >= LEVELS[this.level - 1].need
      if (this.good >= (room ? this.wait : this.wait * 3)) {
        this.level--
        this.good = 0
        this.sinceUp = 0
        this.settle = 2
      }
      return
    }
    if (this.good >= CAM && this.cause !== 'cam') this.cause = null
    if (this.cam >= CAM) this.cause = 'cam'
    else if (this.cam === 0 && this.cause === 'cam') this.cause = null
    // Dois minutos bem em Full HD: esquece as tentativas que deram errado.
    if (this.sinceUp > 60) this.wait = UP
  }
}

export type RawOut = { at: number; frames?: number; srcFrames?: number; srcFps?: number; limit?: string; loss?: number; kbps?: number }

/** Junta os números do vídeo enviado num só lugar. */
export function readOutbound(stats: Iterable<Record<string, unknown>>, at: number): RawOut {
  const out: RawOut = { at }
  for (const s of stats) {
    if (s.type === 'outbound-rtp' && s.kind === 'video') {
      out.frames = s.framesSent as number
      out.limit = s.qualityLimitationReason as string
    } else if (s.type === 'media-source' && s.kind === 'video') {
      out.srcFrames = s.frames as number
      out.srcFps = s.framesPerSecond as number
    } else if (s.type === 'remote-inbound-rtp' && s.kind === 'video') out.loss = s.fractionLost as number
    else if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded' && s.availableOutgoingBitrate) out.kbps = (s.availableOutgoingBitrate as number) / 1000
  }
  return out
}

/** Diferença entre duas leituras. `null` quando não dá para comparar (chamada nova, relógio parado). */
export function sampleFrom(a: RawOut | null, b: RawOut): Sample | null {
  if (!a || a.frames == null || b.frames == null || b.frames < a.frames) return null
  const secs = (b.at - a.at) / 1000
  if (secs < 0.5) return null
  const src = a.srcFrames != null && b.srcFrames != null && b.srcFrames >= a.srcFrames ? (b.srcFrames - a.srcFrames) / secs : b.srcFps
  return { src, fps: (b.frames - a.frames) / secs, limit: b.limit, loss: b.loss, kbps: b.kbps }
}

/** Ajusta o envio do vídeo para um degrau. */
export async function applyLevel(sender: RTCRtpSender, level: number) {
  const l = LEVELS[level]
  if (sender.track) sender.track.contentHint = l.hint
  const params = sender.getParameters()
  params.degradationPreference = 'maintain-resolution'
  if (!params.encodings?.length) params.encodings = [{}]
  params.encodings[0].maxBitrate = 8_000_000
  params.encodings[0].maxFramerate = 30
  params.encodings[0].scaleResolutionDownBy = l.scale
  try {
    await sender.setParameters(params)
  } catch {
    /* navegador sem suporte: segue com o padrão */
  }
}
