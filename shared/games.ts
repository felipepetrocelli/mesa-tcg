/**
 * Jogos do app, para o site e o servidor. O jogo de uma carta sai do código dela, então deck, coleção,
 * correções da câmera e estatísticas podem ficar juntos e ser separados só pelo código.
 * Jogo novo ⇒ o código das cartas começa com um prefixo próprio e dois pontos ("mtg:"). "_" fica reservado para arte alternativa (baseOf).
 */
export const GAME_IDS = ['onepiece', 'pokemon', 'magic', 'yugioh', 'riftbound'] as const
export type GameId = (typeof GAME_IDS)[number]

const CARD: Record<GameId, RegExp> = {
  // OP01-016, P-029, OP01-016_p1
  onepiece: /^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}$/,
  // sv1-181, swsh12tg-TG01 (códigos do pokemontcg.io)
  pokemon: /^[a-z][a-z0-9]{1,9}-[A-Za-z0-9]{1,8}$/,
  magic: /^mtg:[A-Za-z0-9.-]{1,32}$/,
  yugioh: /^ygo:[A-Za-z0-9.-]{1,32}$/,
  riftbound: /^rift:[A-Za-z0-9.-]{1,32}$/,
}

export const isGame = (v: unknown): v is GameId => GAME_IDS.includes(v as GameId)
/** Sem jogo (app antigo, dado antigo) = One Piece. */
export const toGame = (v: unknown): GameId => (isGame(v) ? v : 'onepiece')
/** Jogo de uma carta pelo código, ou null se não é código de carta. */
export const gameOfCard = (id: string): GameId | null => GAME_IDS.find((g) => CARD[g].test(id)) ?? null
export const isCardId = (id: unknown, game?: GameId): id is string => typeof id === 'string' && (game ? CARD[game].test(id) : gameOfCard(id) !== null)
