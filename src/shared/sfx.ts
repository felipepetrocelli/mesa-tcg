/**
 * Efeitos sonoros sintetizados (Web Audio, sem arquivos): um som curto para cada tipo de ação.
 * Liga/desliga em localStorage "mesa.sfx" ("0" = mudo).
 */
export type Sfx =
  | 'play' | 'event' | 'attack' | 'block' | 'counter' | 'ko' | 'damage' | 'draw' | 'don' | 'turn'
  | 'win' | 'lose' | 'tap' | 'dice' | 'shuffle' | 'effect' | 'life' | 'bounce' | 'trigger' | 'notify'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let last = new Map<Sfx, number>()

/** Vale só para esta tela, por cima da escolha salva (tela de transmissão). */
let forced: boolean | null = null
export const forceSfx = (on: boolean) => void (forced = on)

export const sfxOn = () => {
  if (forced != null) return forced
  try {
    return localStorage.getItem('mesa.sfx') !== '0'
  } catch {
    return true
  }
}
export function setSfxOn(on: boolean) {
  try {
    localStorage.setItem('mesa.sfx', on ? '1' : '0')
  } catch {
    /* sem armazenamento */
  }
}

function ac() {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)
  }
  // No iPhone uma ligação ou a troca de app deixa o som em "interrupted".
  if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {})
  return ctx
}

/** Tom com envelope rápido. */
function tone(freq: number, t0: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number } = {}) {
  const c = ac()
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = opts.type ?? 'sine'
  o.frequency.setValueAtTime(freq, c.currentTime + t0)
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, c.currentTime + t0 + dur)
  const v = opts.vol ?? 0.25
  g.gain.setValueAtTime(0.0001, c.currentTime + t0)
  g.gain.exponentialRampToValueAtTime(v, c.currentTime + t0 + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur)
  o.connect(g).connect(master!)
  o.start(c.currentTime + t0)
  o.stop(c.currentTime + t0 + dur + 0.05)
}

/** Ruído filtrado (whoosh, papel, impacto). */
function noise(t0: number, dur: number, opts: { type?: BiquadFilterType; freq?: number; to?: number; vol?: number; q?: number } = {}) {
  const c = ac()
  const len = Math.max(1, Math.floor(c.sampleRate * dur))
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  const f = c.createBiquadFilter()
  f.type = opts.type ?? 'bandpass'
  f.Q.value = opts.q ?? 1
  f.frequency.setValueAtTime(opts.freq ?? 1200, c.currentTime + t0)
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, c.currentTime + t0 + dur)
  const g = c.createGain()
  const v = opts.vol ?? 0.3
  g.gain.setValueAtTime(0.0001, c.currentTime + t0)
  g.gain.exponentialRampToValueAtTime(v, c.currentTime + t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur)
  src.connect(f).connect(g).connect(master!)
  src.start(c.currentTime + t0)
}

/** Toca o som da ação (ignora repetições do mesmo som em menos de 80 ms). */
export function sfx(kind: Sfx) {
  if (!sfxOn()) return
  const now = performance.now()
  if (now - (last.get(kind) ?? 0) < 80) return
  last.set(kind, now)
  try {
    switch (kind) {
      case 'play':
        noise(0, 0.08, { type: 'highpass', freq: 2500, vol: 0.15 })
        tone(392, 0.03, 0.12, { type: 'triangle', vol: 0.22 })
        tone(587, 0.1, 0.16, { type: 'triangle', vol: 0.2 })
        break
      case 'event':
        tone(784, 0, 0.25, { vol: 0.12, to: 1568 })
        tone(1175, 0.06, 0.3, { vol: 0.1 })
        noise(0, 0.3, { type: 'highpass', freq: 5000, vol: 0.06 })
        break
      case 'attack':
        noise(0, 0.28, { freq: 3000, to: 300, vol: 0.35, q: 0.8 })
        tone(140, 0.18, 0.18, { type: 'sine', vol: 0.35, to: 60 })
        break
      case 'block':
        tone(330, 0, 0.3, { type: 'square', vol: 0.1 })
        tone(495, 0, 0.25, { type: 'square', vol: 0.07 })
        noise(0, 0.12, { freq: 4000, vol: 0.2, q: 4 })
        break
      case 'counter':
        ;[660, 880, 1320].forEach((f, i) => tone(f, i * 0.06, 0.18, { type: 'triangle', vol: 0.16 }))
        break
      case 'ko':
        noise(0, 0.45, { type: 'lowpass', freq: 1800, to: 120, vol: 0.4 })
        tone(110, 0, 0.4, { type: 'sawtooth', vol: 0.15, to: 45 })
        break
      case 'damage':
        tone(160, 0, 0.25, { vol: 0.45, to: 55 })
        noise(0, 0.15, { type: 'lowpass', freq: 900, vol: 0.25 })
        break
      case 'draw':
        noise(0, 0.07, { type: 'highpass', freq: 3500, vol: 0.12 })
        break
      case 'don':
        tone(988, 0, 0.09, { type: 'square', vol: 0.06 })
        tone(1319, 0.07, 0.22, { type: 'square', vol: 0.06 })
        break
      case 'turn':
      case 'notify':
        tone(880, 0, 0.4, { vol: 0.15 })
        tone(1320, 0.12, 0.45, { vol: 0.08 })
        break
      case 'win':
        ;[523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, i === 3 ? 0.6 : 0.16, { type: 'triangle', vol: 0.2 }))
        break
      case 'lose':
        ;[392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.3, { type: 'triangle', vol: 0.18 }))
        break
      case 'tap':
        tone(1800, 0, 0.04, { type: 'square', vol: 0.04 })
        break
      case 'dice':
        for (let i = 0; i < 6; i++) noise(i * 0.05, 0.04, { freq: 2000 + Math.random() * 2000, vol: 0.18, q: 3 })
        break
      case 'shuffle':
        for (let i = 0; i < 8; i++) noise(i * 0.035, 0.05, { type: 'highpass', freq: 3000, vol: 0.1 })
        break
      case 'effect':
        tone(523, 0, 0.3, { type: 'sine', vol: 0.1, to: 1046 })
        tone(784, 0.05, 0.3, { type: 'sine', vol: 0.08, to: 1568 })
        break
      case 'life':
        tone(660, 0, 0.15, { vol: 0.12 })
        tone(990, 0.08, 0.2, { vol: 0.1 })
        break
      case 'bounce':
        tone(600, 0, 0.18, { type: 'triangle', vol: 0.15, to: 1200 })
        break
      case 'trigger':
        tone(1046, 0, 0.12, { type: 'square', vol: 0.07 })
        tone(1568, 0.1, 0.3, { type: 'square', vol: 0.07 })
        noise(0, 0.25, { type: 'highpass', freq: 6000, vol: 0.06 })
        break
    }
  } catch {
    /* sem áudio */
  }
}
// Reinicia o controle de repetição quando a aba volta.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => (last = new Map()))
