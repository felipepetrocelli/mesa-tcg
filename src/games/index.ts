import { OFFICIAL_ART } from '../shared/officialArt'
import { gameOfCard, type GameId } from '../../shared/games'
import { GAME, ONE_PIECE } from './current'
import { magic } from './magic'
import { onepiece } from './onepiece'
import { pokemon } from './pokemon'
import { riftbound } from './riftbound'
import { yugioh } from './yugioh'
import type { GameData, GameDef } from './types'

/** Jogos que aparecem na escolha da tela inicial, nesta ordem. Jogo novo: uma linha aqui e outra em `REGISTERED` (current.ts); docs/JOGOS.md. */
export const GAMES: Partial<Record<GameId, GameDef>> & { onepiece: GameDef } = { onepiece, pokemon, magic, yugioh, riftbound }

/** Os que aparecem na escolha do jogo. */
export const PLAYABLE: GameDef[] = Object.values(GAMES).filter((g) => !g.off)

/** Jogo escolhido agora. */
export const G: GameDef = GAMES[GAME] ?? onepiece
/** Jogo de uma carta pelo código (perfil e histórico mostram decks de outros jogos). */
export const gameOf = (cardId: string): GameDef => GAMES[gameOfCard(cardId) ?? 'onepiece'] ?? onepiece

/** O jogo escolhido tem esta função? */
export const has = (f: NonNullable<GameDef['without']>[number]) => !G.without?.includes(f)

/** O app mostra as fotos das cartas deste jogo? */
export const HAS_PHOTOS = ONE_PIECE ? OFFICIAL_ART : G.images('x-1').length > 0

let data: Promise<GameData> | null = null
/** Cartas e regras do jogo escolhido. */
export const gameData = () => (data ??= G.load().then((m) => m.default, (e) => ((data = null), Promise.reject(e))))
