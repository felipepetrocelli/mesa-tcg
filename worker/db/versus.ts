import type { GameId } from '../../shared/games.ts'
import type { KV } from '../core/env.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

/**
 * Placar entre amigos. Cada chave guarda as derrotas de UMA conta para outra e só é escrita quando quem perdeu
 * manda o resultado: assim ninguém inventa vitória, e os dois jogadores nunca gravam a mesma chave ao mesmo tempo.
 */
export type LossRow = { at: number; leader: string; oppLeader: string; turns: number; /** Fim de uma melhor de 3: jogos que o perdedor da série venceu (só para as ligas). */ bo3?: 0 | 1; /** Para as ligas e o meta. Sem ele: One Piece. */ game?: GameId }
export type Losses = { n: number; last: LossRow[] }
export type VersusRow = { at: number; won: boolean; leader: string; oppLeader: string; turns: number }
export type Versus = { wins: number; losses: number; recent: VersusRow[] }

const KEEP = 20
/** Mesma dupla, mesmo perdedor, em menos de 30 s: é a mesma partida mandada de novo. */
const REPEAT_MS = 30_000

const getLosses = (db: KV, loser: string, winner: string) => getJson<Losses>(db, K.versus(loser, winner), { n: 0, last: [] })

export async function addLoss(db: Db, loser: string, winner: string, row: LossRow) {
  if (db.sql2) return void (await db.sql2('versus_add', { p_loser: loser, p_winner: winner, p_row: row }))
  const cur = await getLosses(db, loser, winner)
  if (cur.last[0] && row.at - cur.last[0].at < REPEAT_MS) return
  await putJson(db, K.versus(loser, winner), { n: cur.n + 1, last: [row, ...cur.last].slice(0, KEEP) } satisfies Losses)
}

/** Placar de `me` contra cada conta da lista. */
export async function getVersus(db: Db, me: string, opps: string[]): Promise<Record<string, Versus>> {
  // No Supabase é uma busca só: o Worker tem limite de chamadas por pedido.
  const rows = db.sql2 ? new Map((await db.sql2<(Losses & { loser: string; winner: string })[]>('versus_get', { p_name: me })).map((r) => [K.versus(r.loser, r.winner), r])) : null
  const losses = async (loser: string, winner: string) => (rows ? (rows.get(K.versus(loser, winner)) ?? { n: 0, last: [] }) : getLosses(db, loser, winner))
  return Object.fromEntries(await Promise.all(opps.map(async (opp) => [opp, score(...(await Promise.all([losses(me, opp), losses(opp, me)])))] as const)))
}

/** Junta os dois lados, com as últimas partidas (mais nova primeiro). */
function score(lost: Losses, won: Losses): Versus {
  const recent = [
    ...lost.last.map((r) => ({ ...r, won: false })),
    // Gravado por quem perdeu: os Líderes ficam trocados do meu ponto de vista.
    ...won.last.map((r) => ({ ...r, won: true, leader: r.oppLeader, oppLeader: r.leader })),
  ]
  return { wins: won.n, losses: lost.n, recent: recent.sort((a, b) => b.at - a.at).slice(0, KEEP) }
}

/** Apaga todos os placares em que a conta aparece (para quando a conta é apagada). */
export async function forgetVersus(db: KV, user: string) {
  let cursor: string | undefined
  do {
    const page = await db.list({ prefix: K.versusPrefix, cursor })
    for (const { name } of page.keys) if (name.slice(K.versusPrefix.length).split(':').includes(user)) await db.delete(name)
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
}
