import type { GameId } from '../../shared/games'

/** Jogos que já estão no registro (`GAMES`, em index.ts). Link com um jogo que ainda não existe aqui abre o que a pessoa já usava. */
export const REGISTERED: GameId[] = ['onepiece', 'pokemon', 'magic', 'yugioh', 'riftbound']
const isGame = (v: unknown): v is GameId => REGISTERED.includes(v as GameId)

/** Jogo escolhido. Vale para a página inteira: trocar de jogo recarrega o app, então dá para ler no começo de qualquer arquivo. */
const KEY = 'mesa.game'

function detect(): GameId {
  // Convite: o jogo vem no link da sala e passa a ser o escolhido.
  const inUrl = new URLSearchParams(globalThis.location?.search ?? '').get('jogo')
  try {
    if (isGame(inUrl)) localStorage.setItem(KEY, inUrl)
    const saved = isGame(inUrl) ? inUrl : localStorage.getItem(KEY)
    if (isGame(saved)) return saved
  } catch {
    if (isGame(inUrl)) return inUrl
  }
  return 'onepiece'
}

export const GAME: GameId = detect()
export const ONE_PIECE = GAME === 'onepiece'

/** Chave do localStorage separada por jogo. One Piece fica com a chave de sempre. */
export const gameKey = (key: string) => (ONE_PIECE ? key : `${key}.${GAME}`)

const NOTE = 'mesa.gameNote'
/**
 * Troca o jogo e recarrega. `open`: o que abrir depois ({ sala }, { torneio }, { liga }).
 * `note`: por que o app trocou sozinho, para a tela inicial explicar.
 */
export function setGame(g: GameId, open: { sala?: string; torneio?: string; liga?: string } = {}, note = '') {
  try {
    localStorage.setItem(KEY, g)
    if (note) sessionStorage.setItem(NOTE, note)
  } catch {
    /* sem armazenamento: o jogo vai no link */
  }
  const url = new URL(location.href)
  url.searchParams.delete('jogo')
  for (const [k, v] of Object.entries(open)) if (v) url.searchParams.set(k, v)
  // Sem o jogo guardado (navegador sem armazenamento), o link leva.
  if (detectSaved() !== g) url.searchParams.set('jogo', g)
  if (url.href === location.href) location.reload()
  else location.assign(url)
}
const detectSaved = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
/** O aviso da troca, uma vez só. */
export function takeGameNote(): string {
  try {
    const s = sessionStorage.getItem(NOTE) ?? ''
    sessionStorage.removeItem(NOTE)
    return s
  } catch {
    return ''
  }
}

const TAB = 'mesa.homeTab'
/** Trocar de jogo recarrega a página: guarda em que parte da tela inicial a pessoa estava. */
export function keepHomeTab(tab: string) {
  try {
    sessionStorage.setItem(TAB, tab)
  } catch {
    /* volta na primeira parte */
  }
}
/** A parte guardada, uma vez só. */
export function takeHomeTab(): string {
  try {
    const t = sessionStorage.getItem(TAB) ?? ''
    sessionStorage.removeItem(TAB)
    return t
  } catch {
    return ''
  }
}
