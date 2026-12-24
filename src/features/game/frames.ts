/** Os quadros de uma partida gravada: o tabuleiro a cada jogada. Sem tela e sem navegador. */
import type { Match } from './history'
import type { PublicBoard, VState } from './virtual'

/** Um momento da partida: meu tabuleiro (com a mão), o do oponente e quantas linhas do registro já existiam. */
/** w: de quem é o turno (partidas gravadas antes de 22/12/2026 não têm). */
/** x: cartas escondidas de cada lado que este navegador conhece, só no começo de cada turno (para jogar de novo dali). Não sai do aparelho. */
export type Frame = { t: number; a: PublicBoard | null; h: string[]; b: PublicBoard | null; n: number; w?: 'a' | 'b'; x?: { a?: Hidden; b?: Hidden } }
/** Mão, vida (de baixo para cima) e deck (de cima para baixo), pelos códigos. */
export type Hidden = { h: string[]; l: string[]; d: string[] }
export const hiddenOf = (s: VState): Hidden => ({ h: s.hand.map((c) => c.id), l: s.life.map((c) => c.id), d: s.deck.map((c) => c.id) })
const bare = (f: Frame): Frame => {
  const out = { ...f }
  delete out.x
  return out
}
/** A partida como pode ser mandada para fora: sem a ordem dos decks. */
export const withoutHidden = (m: Match): Match => ({ ...m, frames: m.frames.map(bare) })

/** Acrescenta um quadro se o tabuleiro mudou. */
export function pushFrame(frames: Frame[], f: Frame): Frame[] {
  const last = frames[frames.length - 1]
  const key = (x: Frame) => JSON.stringify([x.t, x.a, x.h, x.b])
  if (last && key(last) === key(f)) return frames
  if (!f.x || opensTurn(frames, f)) return [...frames, f]
  return [...frames, bare(f)]
}

/** Já recebeu DON!! (no turno 1, é o sinal de que o turno abriu). */
export const hasDon = (b: PublicBoard) => b.donActive + b.donRested > 0 || [b.leader, ...b.chars].some((c) => c?.don)

/** Este quadro pode ser o começo do turno? Online a virada vem em partes, então vale até quem joga comprar e receber DON!!. */
function opensTurn(frames: Frame[], f: Frame): boolean {
  let k = frames.length - 1
  while (k >= 0 && frames[k].t === f.t) k--
  if (k === frames.length - 1) return true
  const who = f.w ?? 'a'
  const base = frames[k]?.[who]
  // Basta um quadro do turno já aberto: depois, um efeito pode devolver carta ou DON!! e a conta voltar ao que era.
  return !frames.slice(k + 1).some((x) => {
    const b = x[who]
    return !!b && (base ? b.deckCount < base.deckCount || b.donDeck < base.donDeck : hasDon(b))
  })
}
