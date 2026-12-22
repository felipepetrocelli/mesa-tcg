import type { KV } from '../core/env.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

/**
 * Placar entre amigos. Cada chave guarda as derrotas de UMA conta para outra e só é escrita quando quem perdeu
 * manda o resultado: assim ninguém inventa vitória, e os dois jogadores nunca gravam a mesma chave ao mesmo tempo.
 */
export type LossRow = { at: number; leader: string; oppLeader: string; turns: number }
export type Losses = { n: number; last: LossRow[] }
export type VersusRow = { at: number; won: boolean; leader: string; oppLeader: string; turns: number }
export type Versus = { wins: number; losses: number; recent: VersusRow[] }

const KEEP = 20
/** Mesma dupla, mesmo perdedor, em menos de 30 s: é a mesma partida mandada de novo. */
const REPEAT_MS = 30_000

const getLosses = (db: KV, loser: string, winner: string) => getJson<Losses>(db, K.versus(loser, winner), { n: 0, last: [] })

export async function addLoss(db: KV, loser: string, winner: string, row: LossRow) {
  const cur = await getLosses(db, loser, winner)
  if (cur.last[0] && row.at - cur.last[0].at < REPEAT_MS) return
  await putJson(db, K.versus(loser, winner), { n: cur.n + 1, last: [row, ...cur.last].slice(0, KEEP) } satisfies Losses)
}

/** Placar de `me` contra `opp`, com as últimas partidas dos dois lados (mais nova primeiro). */
export async function getVersus(db: KV, me: string, opp: string): Promise<Versus> {
  const [lost, won] = await Promise.all([getLosses(db, me, opp), getLosses(db, opp, me)])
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
