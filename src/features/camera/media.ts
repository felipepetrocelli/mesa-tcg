import { tr } from '../../i18n'
import { DIGITAL_ON } from '../../shared/digital'

export type CamDevice = { deviceId: string; label: string }

export async function listCameras(): Promise<CamDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Câmera ${i + 1}` }))
}

const videoConstraints = (deviceId?: string): MediaTrackConstraints => {
  const v: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
  if (deviceId) v.deviceId = { exact: deviceId }
  else v.facingMode = { ideal: 'environment' }
  return v
}

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true }

const retryable = (e: unknown) => {
  const n = (e as Error)?.name
  return n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'NotReadableError' || n === 'AbortError'
}

/**
 * Abre câmera (+ microfone se houver). Se algo não existir ou estiver ocupado,
 * tenta de novo com menos exigências: sem microfone, sem a câmera salva, com resolução padrão.
 */
export async function openCamera(deviceId?: string, withMic = true): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = []
  if (withMic) attempts.push({ video: videoConstraints(deviceId), audio: AUDIO })
  attempts.push({ video: videoConstraints(deviceId), audio: false })
  if (deviceId) {
    if (withMic) attempts.push({ video: videoConstraints(), audio: AUDIO })
    attempts.push({ video: videoConstraints(), audio: false })
  }
  attempts.push({ video: true, audio: false })
  let last: unknown
  for (const c of attempts) {
    try {
      const st = await navigator.mediaDevices.getUserMedia(c)
      await preferFullHd(st)
      return st
    } catch (e) {
      last = e
      if (!retryable(e)) throw e
    }
  }
  throw last
}

/** O que dizer ao jogador quando a câmera não abre. */
export function cameraErrorText(e: Error): string {
  if (e.name === 'NotAllowedError')
    // O site está liberado, mas o Mac ou o Windows não deixa o navegador usar a câmera ("Permission denied by system").
    return /system/i.test(e.message)
      ? 'O computador não deixa o navegador usar a câmera. No Mac, abra Ajustes do Sistema, Privacidade e Segurança, Câmera, ligue o seu navegador e abra ele de novo. No Windows, abra Configurações, Privacidade, Câmera.'
      : 'Acesso à câmera negado. Libere a câmera nas permissões do navegador (ícone de cadeado ao lado do endereço).'
  if (e.name === 'NotFoundError')
    return 'O navegador não encontrou nenhuma câmera neste aparelho. Conecte uma webcam ou, se for um notebook fechado, abra a tampa: a imagem aparece aqui sozinha.'
  if (e.name === 'NotReadableError') return 'A câmera está sendo usada por outro programa (Zoom, Teams, Discord, OBS). Feche-o e clique em “Tentar de novo”.'
  return `Não consegui abrir a câmera: ${e.message}`
}

/** Troca só a imagem (câmera do celular): mantém o microfone que já estava aberto ou, sem ele, abre um. */
export async function withVideo(video: MediaStreamTrack, old: MediaStream | null): Promise<MediaStream> {
  let audio = old?.getAudioTracks().filter((t) => t.readyState === 'live') ?? []
  if (!audio.length)
    try {
      audio = (await navigator.mediaDevices.getUserMedia({ audio: AUDIO, video: false })).getAudioTracks()
    } catch {
      /* sem microfone: só a imagem */
    }
  return new MediaStream([...audio, video])
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop())
}

/**
 * Para jogar sem câmera (deck virtual): microfone (se houver) + um vídeo parado.
 * O vídeo parado deixa a chamada pronta para trocar por uma câmera depois.
 */
/** Streams criados por voiceOnlyStream (sem câmera de verdade). */
export const voiceOnlyStreams = new WeakSet<MediaStream>()

export async function voiceOnlyStream(label: string): Promise<MediaStream> {
  const out = new MediaStream()
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    mic.getAudioTracks().forEach((t) => out.addTrack(t))
  } catch {
    /* sem microfone: segue só com o tabuleiro */
  }
  const cv = document.createElement('canvas')
  cv.width = 640
  cv.height = 360
  const g = cv.getContext('2d')!
  const paint = () => {
    g.fillStyle = '#0b1424'
    g.fillRect(0, 0, cv.width, cv.height)
    g.fillStyle = '#e8ecf4'
    g.font = '28px system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText(tr(label), cv.width / 2, cv.height / 2 - 10)
    g.fillStyle = '#9aa5bd'
    g.font = '20px system-ui, sans-serif'
    g.fillText(tr(DIGITAL_ON ? 'Jogando com deck virtual (sem câmera)' : 'Sem câmera'), cv.width / 2, cv.height / 2 + 26)
  }
  paint()
  const vs = cv.captureStream(1)
  // Repinta de vez em quando para o vídeo não ficar sem quadros.
  const timer = setInterval(paint, 1000)
  const vt = vs.getVideoTracks()[0]
  vt.addEventListener('ended', () => clearInterval(timer))
  out.addTrack(vt)
  voiceOnlyStreams.add(out)
  return out
}

/** Algumas webcams (ex.: Logitech C920 no Windows) abrem em 720p mesmo podendo 1080p: pede 1080p de novo. */
async function preferFullHd(st: MediaStream) {
  const t = st.getVideoTracks()[0]
  if (!t?.applyConstraints) return
  const s = t.getSettings()
  if ((s.width ?? 0) >= 1920) return
  const caps = t.getCapabilities?.()
  if (caps?.width?.max && caps.width.max < 1920) return
  try {
    await t.applyConstraints({ width: { exact: 1920 }, height: { exact: 1080 }, frameRate: { ideal: 30 } })
    // Algumas webcams só dão 1080p com poucos quadros: aí vale mais 720p fluido.
    const now = t.getSettings()
    if ((now.frameRate ?? 30) < 20 && (s.frameRate ?? 30) > (now.frameRate ?? 30))
      await t.applyConstraints({ width: { ideal: s.width ?? 1280 }, height: { ideal: s.height ?? 720 }, frameRate: { ideal: 30 } })
  } catch {
    try {
      await t.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } })
    } catch {
      /* fica na resolução que abriu */
    }
  }
}
