import { gameOfCard, type GameId } from '../../shared/games'
import { GAME } from './current'
import { onepiece } from './onepiece'
import { pokemon } from './pokemon'
import { riftbound } from './riftbound'
import type { GameData, GameDef } from './types'

/** Jogos que aparecem na escolha da tela inicial, nesta ordem. Jogo novo: uma linha aqui (docs/JOGOS.md). */
export const GAMES: Partial<Record<GameId, GameDef>> & { onepiece: GameDef } = { onepiece, pokemon, riftbound }

/** Jogo escolhido agora. */
export const G: GameDef = GAMES[GAME] ?? onepiece
/** Jogo de uma carta pelo código (perfil e histórico mostram decks de outros jogos). */
export const gameOf = (cardId: string): GameDef => GAMES[gameOfCard(cardId) ?? 'onepiece'] ?? onepiece

/** O jogo escolhido tem esta função? */
export const has = (f: NonNullable<GameDef['without']>[number]) => !G.without?.includes(f)

let data: Promise<GameData> | null = null
/** Cartas e regras do jogo escolhido. */
export const gameData = () => (data ??= G.load().then((m) => m.default, (e) => ((data = null), Promise.reject(e))))
