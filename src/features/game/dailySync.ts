/** Desafio do dia na conta: junta o progresso do navegador, avisa o servidor de cada tentativa e lê o ranking. */
import type { DailyAccount, DailyEvent, DailyRanking } from '../../../shared/daily'
import { accountAvailable, AuthError, call, loadSession } from '../account/account'
import { mineOf, readDaily, withAccount, writeDaily, type DailyLog } from './daily'

/** Um pedido por vez, na ordem em que aconteceram: a vitória nunca chega antes do começo da tentativa. */
let line: Promise<unknown> = Promise.resolve()
function queue<T>(f: () => Promise<T>): Promise<T> {
  const p = line.then(f)
  line = p.catch(() => {})
  return p
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Manda e aplica a resposta. `null`: sem conta, ou ela mudou no meio. */
async function send(path: string, data: (user: string) => object): Promise<((l: DailyLog) => DailyLog) | null> {
  const s = accountAvailable ? loadSession() : null
  if (!s) return null
  const r = await call<DailyAccount>(path, { method: 'POST', keepalive: true, token: s.token, body: JSON.stringify(data(s.user)) })
  // Resposta sem o progresso (ex.: site e servidor em versões diferentes): fica o do navegador.
  if (!Array.isArray(r.days)) return null
  return loadSession()?.user === s.user ? (l) => withAccount(l, s.user, r) : null
}

/** Junta o registro do navegador com o da conta. Devolve como atualizar o registro que está na tela. */
export const syncDaily = () =>
  queue(() =>
    send('/api/daily', (user) => {
      const l = mineOf(readDaily(), user)
      return { n: l.n, play: { tries: l.tries, hint: !!l.hint, seen: !!l.seen }, days: l.days }
    }),
  ).catch(() => null)

/** Na tela inicial: junta e já guarda. */
export async function refreshDaily() {
  const f = await syncDaily()
  if (f) writeDaily(f(readDaily()))
}

/** Avisa o servidor. Sem internet por um instante, tenta de novo antes de desistir (aí vale só para o progresso, não para o ranking). */
export const tellDaily = (kind: DailyEvent, l: DailyLog) =>
  queue(async () => {
    for (let i = 0; ; i++) {
      try {
        return await send('/api/daily/event', () => ({ n: l.n, kind, tries: l.tries }))
      } catch (e) {
        if (i === 2 || e instanceof AuthError) return null
        await wait(1000 * (i + 1))
      }
    }
  })

export const fetchDailyRank = (n: number | null, friends: boolean) => {
  const q = new URLSearchParams({ ...(n ? { n: String(n) } : {}), ...(friends ? { friends: '1' } : {}) })
  // Espera a vitória que acabou de sair chegar ao servidor.
  return queue(() => call<DailyRanking>(`/api/daily/rank?${q}`, { token: loadSession()?.token }))
}
