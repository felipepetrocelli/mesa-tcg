/** Partidas de treino na conta. Neste navegador elas são linhas de `mesa.stats.v1`; `acc` marca as que já estão na conta. */
import { TRAIN_BATCH, type TrainGame } from '../../../shared/training'
import { accountAvailable, call, loadSession, type Session } from '../account/account'
import { mergeTrain, rowsOf, setupMatchup, type TrainSetup } from './training'
import { clearStats, loadStats, saveStats, untrain, type StatRow } from '../profile/stats'

/** As partidas de treino de quem está usando o app: as desta conta e as jogadas sem conta. */
export function loadTrain(): StatRow[] {
  const user = accountAvailable ? loadSession()?.user : undefined
  return loadStats().filter((r) => r.train && (!user || !r.acc || r.acc === user))
}
/** Partidas que contam no placar desta mesa: as do confronto ou, no modo selado, as da rodada. Da mais nova para a mais antiga. */
export const setupRows = (s: TrainSetup): StatRow[] => (s.sealed ? sealedRows(s.sealed) : rowsOf(loadTrain(), setupMatchup(s)))
export const sealedRows = (run: string): StatRow[] => loadStats().filter((r) => r.sealed === run).sort((a, b) => b.at - a.at)
const post = <T>(s: Session, path: string, data: object) => call<T>(path, { method: 'POST', token: s.token, body: JSON.stringify(data) })
const toGame = (r: StatRow): TrainGame => ({ id: r.id, at: r.at, deck: r.deck, leader: r.leader, oppDeck: r.oppDeck, oppLeader: r.oppLeader, result: r.result, turns: r.turns, level: r.level ?? 'normal', first: r.first === true })

let line: Promise<unknown> = Promise.resolve()
/** Um pedido por vez: uma lista antiga não desfaz uma mudança mais nova. */
function queue<T>(f: () => Promise<T>): Promise<T> {
  const p = line.then(f)
  line = p.catch(() => {})
  return p
}

/** Manda as partidas novas e traz as dos outros aparelhos. Sem conta, não faz nada. */
export const syncTrain = () =>
  queue(async () => {
    const s = accountAvailable ? loadSession() : null
    if (!s) return
    for (;;) {
      const fresh = loadStats().filter((r) => r.train && !r.acc)
      const batch = fresh.slice(0, TRAIN_BATCH)
      const { games } = await post<{ games: TrainGame[] }>(s, '/api/training', { games: batch.map(toGame) })
      if (loadSession()?.user !== s.user) return
      saveStats(mergeTrain(loadStats(), games, s.user, new Set(batch.map((r) => r.id))))
      if (fresh.length <= batch.length) return
    }
  })

/** Zera a contagem dessas partidas, também na conta. Falhou na conta ⇒ nada muda aqui, senão elas voltariam. */
export const resetTrain = (ids: string[]) =>
  queue(async () => {
    const s = accountAvailable ? loadSession() : null
    if (s) await post(s, '/api/training/remove', { ids })
    untrain(ids)
  })
/** Apaga todas as estatísticas e, com login, os treinos guardados na conta. */
export const resetStats = () =>
  queue(async () => {
    const s = accountAvailable ? loadSession() : null
    if (s) await post(s, '/api/training/remove', { all: true })
    clearStats()
  })
