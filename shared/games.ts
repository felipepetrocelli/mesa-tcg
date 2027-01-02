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
  pokemon: /^[a-z][a-z0-9]{1,11}-[A-Za-z0-9]{1,8}$/,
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

/** Nome curto, para avisos e textos do servidor. */
export const GAME_NAMES: Record<GameId, string> = { onepiece: 'One Piece', pokemon: 'Pokémon', magic: 'Magic', yugioh: 'Yu-Gi-Oh!', riftbound: 'Riftbound' }
/** Jogos sem ranking, pontos, ligas nem estatística por líder, por regra do dono das cartas. */
export const NO_RANKING: GameId[] = ['riftbound']
/**
 * Mostrar as imagens oficiais das cartas (no One Piece, também o texto). Pedido do Felipe em 30 e 31/12/2026, com a marca SAMPLE por cima.
 * Bandai, The Pokémon Company e Konami não autorizaram. Se uma delas pedir para tirar, troque a dela por `false`: a carta volta a ser
 * desenhada pelo app, com um link para a página oficial. Magic segue a regra de fãs da Wizards e fica sem a marca (docs/JOGOS.md).
 */
export const OFFICIAL_ART: Partial<Record<GameId, boolean>> = { onepiece: true, pokemon: true, yugioh: true }
/** Fim de um link com o jogo ("&jogo=pokemon"); vazio no One Piece. */
export const gameQuery = (g: GameId) => (g === 'onepiece' ? '' : `&jogo=${g}`)
/** `{ game }` para juntar num dado; vazio no One Piece, para ficar igual ao que o app antigo conhece. */
export const gameTag = (g: GameId): { game?: GameId } => (g === 'onepiece' ? {} : { game: g })

const OP_BASE = /^[A-Z0-9]{1,6}-\d{3}/
/** Código sem arte alternativa (só One Piece tem), ou null se não é um código. A mesma regra está na função `leader_code` do banco. */
export const baseCode = (id: string): string | null => OP_BASE.exec(id)?.[0] ?? (gameOfCard(id) ? id : null)
/** O mesmo, só se a carta for do jogo. */
export function leaderCode(id: string, game: GameId): string | null {
  const base = baseCode(id)
  return base && gameOfCard(base) === game ? base : null
}
