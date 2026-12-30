import { isGame, type GameId } from '../../shared/games'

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

/** Troca o jogo e recarrega. `room`: já abre com o código da sala preenchido. */
export function setGame(g: GameId, room?: string) {
  localStorage.setItem(KEY, g)
  const url = new URL(location.href)
  url.searchParams.delete('jogo')
  if (room) url.searchParams.set('sala', room)
  // Sem o jogo guardado (navegador sem armazenamento), o link leva.
  if (localStorage.getItem(KEY) !== g) url.searchParams.set('jogo', g)
  if (url.href === location.href) location.reload()
  else location.assign(url)
}
