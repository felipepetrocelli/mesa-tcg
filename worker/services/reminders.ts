import { GAME_NAMES, gameQuery, toGame, type GameId } from '../../shared/games.ts'
import type { Env } from '../core/env.ts'
import { dueReminders } from '../db/meetups.ts'
import { sendPush, type PushMsg } from './push.ts'

/** Texto com {quando}: o aparelho troca pelo horário no fuso dele (public/sw.js). `body` vai no horário de Brasília, para app ainda não atualizado. */
export function timedMsg(title: string, text: string, { at, id, game }: { at: number; id: string; game?: GameId }): PushMsg {
  const when = new Date(at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  // A mesma etiqueta em todos os avisos da partida: o novo toma o lugar do antigo.
  return { title, body: text.replace('{quando}', `${when} (Brasília)`), text, at, url: `/?agenda=1${gameQuery(toGame(game))}`, tag: `agenda-${id}` }
}

/** " de Pokémon", para o texto do aviso; vazio no One Piece. */
export const ofGame = (game: GameId) => (game === 'onepiece' ? '' : ` de ${GAME_NAMES[game]}`)

/** A cada 5 minutos (crons no wrangler.jsonc): avisa quem tem partida marcada chegando. */
export async function sendReminders(env: Env, origin: string) {
  const list = await dueReminders(env.DB)
  await Promise.all(
    list.map((r) =>
      sendPush(
        env.DB,
        [`user:${r.to}`],
        r.start
          ? timedMsg('Hora da partida', `Sua partida${ofGame(toGame(r.game))} com ${r.with} é agora. Toque para entrar na sala.`, r)
          : timedMsg('Partida chegando', `Você joga com ${r.with}: {quando}. A sala já está aberta.`, r),
        origin,
      ),
    ),
  )
  return list.length
}
