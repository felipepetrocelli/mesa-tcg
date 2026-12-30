/** Reconhecimento de fala do navegador (Web Speech API), ligado só enquanto o jogador quer. */

type Alt = { transcript: string }
type Result = { isFinal: boolean; length: number; [i: number]: Alt }
type Rec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  processLocally?: boolean
  start(track?: MediaStreamTrack): void
  abort(): void
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  onresult: ((e: { resultIndex: number; results: { length: number; [i: number]: Result } }) => void) | null
}
type LocalOpts = { langs: string[]; processLocally: boolean }
type RecClass = {
  new (): Rec
  available?(o: LocalOpts): Promise<string>
  install?(o: LocalOpts): Promise<boolean>
}

const recClass = () => {
  const w = globalThis as unknown as { SpeechRecognition?: RecClass; webkitSpeechRecognition?: RecClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/**
 * Só Chrome, Edge e parecidos, no computador. No celular (e no Safari) o reconhecimento disputa o microfone com a
 * conversa da partida, e o oponente pode parar de ouvir o jogador.
 */
export const voiceSupported = () => !!recClass() && /Chrome\//.test(navigator.userAgent) && !/Android|Mobi/i.test(navigator.userAgent)

/** `pronto`: entende a fala no próprio computador. `baixar`: entende, depois de baixar o pacote de voz. `fora`: só pela internet. */
export type LocalVoice = 'pronto' | 'baixar' | 'fora'

export async function localVoice(lang: string): Promise<LocalVoice> {
  try {
    const r = await recClass()?.available?.({ langs: [lang], processLocally: true })
    return r === 'available' ? 'pronto' : r === 'downloadable' || r === 'downloading' ? 'baixar' : 'fora'
  } catch {
    return 'fora'
  }
}

export async function installVoice(lang: string): Promise<boolean> {
  try {
    return !!(await recClass()?.install?.({ langs: [lang], processLocally: true }))
  } catch {
    return false
  }
}

const FATAL: Record<string, string> = {
  'not-allowed': 'O navegador não liberou o microfone para os comandos de voz.',
  'service-not-allowed': 'Este navegador não deixa usar comandos de voz.',
  'audio-capture': 'Nenhum microfone encontrado para os comandos de voz.',
  'language-not-supported': 'O pacote de voz deste idioma não está disponível no navegador.',
}

type Opts = {
  lang: string
  /** Só no computador: se não der, para e avisa. Nunca passa a mandar o áudio para fora sozinho. */
  local: boolean
  /** Microfone da partida, que já vem sem o eco do oponente. */
  mic: () => MediaStreamTrack | undefined
  onPhrase: (alts: string[]) => void
  onListening: () => void
  onStop: (why: string) => void
}

/** Começa a ouvir e devolve como parar. O navegador encerra sozinho de tempos em tempos: aí começa de novo. */
export function listen(o: Opts): () => void {
  const Rec = recClass()
  let done = false, fails = 0, timer = 0
  let rec: Rec | null = null
  let copy: MediaStreamTrack | null = null
  const finish = () => {
    done = true
    clearTimeout(timer)
    rec?.abort()
    copy?.stop()
  }
  const stopWith = (why: string) => {
    if (done) return
    finish()
    o.onStop(why)
  }
  const begin = () => {
    if (done || !Rec) return
    const r = new Rec()
    rec = r
    r.lang = o.lang
    r.continuous = true
    r.interimResults = false
    r.maxAlternatives = 3
    if (o.local) r.processLocally = true
    r.onstart = () => !done && o.onListening()
    r.onresult = (e) => {
      if (done) return
      fails = 0
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i]
        if (x.isFinal) o.onPhrase(Array.from({ length: x.length }, (_, k) => x[k].transcript))
      }
    }
    r.onerror = ({ error }) => {
      if (done) return
      if (FATAL[error]) stopWith(FATAL[error])
      // Silêncio não é falha; o resto (rede) tenta mais algumas vezes.
      else if (error !== 'no-speech' && error !== 'aborted' && ++fails >= 4) stopWith('O reconhecimento de voz do navegador não respondeu. Confira a internet e ligue de novo.')
    }
    r.onend = () => {
      if (!done) timer = window.setTimeout(begin, 300 + fails * 1500)
    }
    // Cópia do microfone: continua ouvindo no "Mudo", sem ligar o som para o oponente.
    copy?.stop()
    copy = o.mic()?.clone() ?? null
    if (copy) copy.enabled = true
    try {
      if (copy) r.start(copy)
      else r.start()
    } catch {
      try {
        r.start()
      } catch {
        stopWith('Não consegui ligar os comandos de voz neste navegador.')
      }
    }
  }
  begin()
  return finish
}
