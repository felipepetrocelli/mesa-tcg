/** Desafios entre amigos: conversa com o servidor e registro das tentativas neste navegador. */
import type { Challenge, ChallengePlay, ChallengeSummary } from '../../../shared/challenge'
import type { DailyEvent } from '../../../shared/daily'
import { accountAvailable, AuthError, call, loadSession } from '../account/account'
import { loadDetail, type Card } from '../decks/cards'
import type { Daily, DailyLog } from '../game/daily'
import { dailyStart } from '../game/daily'
import { puzzleCheck } from '../game/botThink'
import type { PuzzleKit } from '../game/DailyPanel'
import type { Verdict } from '../game/puzzleCheck'

const api = <T,>(path: string, method = 'GET', data?: unknown) => call<T>(`/api/challenges${path}`, { method, token: loadSession()?.token, body: data === undefined ? undefined : JSON.stringify(data) })
export const listChallenges = async () => (await api<{ challenges: ChallengeSummary[] }>('')).challenges
export const getChallenge = async (code: string) => (await api<{ challenge: Challenge }>(`/${code}`)).challenge
export const createChallenge = async (title: string, board: Daily) => (await api<{ challenge: Challenge }>('', 'POST', { title, board })).challenge
export const sendChallenge = (code: string, to: string[]) => api<{ challenge: Challenge; added: number; pushed: number }>(`/${code}/send`, 'POST', { to })
export const removeChallenge = (code: string) => api(`/${code}`, 'DELETE')

const SITE = 'https://mesa-tcg.favpetrocelli.workers.dev'
export const challengeUrl = (code: string) => `${location.protocol.startsWith('http') ? location.origin : SITE}/?desafio=${code}`

/** Baixa os textos das cartas e confere se a mesa tem solução. null: não deu para conferir (sem internet ou navegador sem suporte). */
export async function checkBoard(board: Daily, byId: Map<string, Card>): Promise<Verdict | null> {
  const ids = new Set(dailyStart(board).flatMap((s) => [s.leader!, ...(s.stage ? [s.stage] : []), ...s.chars, ...s.hand, ...s.life, ...s.trash, ...s.deck].map((c) => c.id)))
  const cards = [...ids].flatMap((id) => byId.get(id) ?? [])
  const details = await Promise.all(cards.map(loadDetail))
  const effects = new Map<string, string | null>()
  for (const d of details) {
    // Toda carta tem texto (as sem efeito trazem "-"): vazio é download que falhou, e a conta sairia errada.
    if (d.effect == null && d.trigger == null) return null
    effects.set(d.id, d.effect)
    if (d.trigger) effects.set(`trigger:${d.id}`, d.trigger)
  }
  return puzzleCheck({ byId, effects }, board)
}

// ---- Tentativas ----
const KEY = 'mesa.challenges.v1'
const BLANK: DailyLog = { n: 0, tries: 0, days: [] }
/** Um registro por desafio e por conta (sem conta: ""), para não misturar duas pessoas no mesmo navegador. */
function readAll(): Record<string, DailyLog> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, DailyLog> | null) ?? {}
  } catch {
    return {}
  }
}
const keyOf = (code: string) => `${loadSession()?.user ?? ''}|${code}`
export const readLog = (code: string): DailyLog => ({ ...BLANK, ...readAll()[keyOf(code)] })
function writeLog(code: string, l: DailyLog) {
  const { [keyOf(code)]: _, ...rest } = readAll()
  try {
    // Só os 200 mexidos por último.
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-199), [keyOf(code), l]])))
  } catch {
    /* sem espaço */
  }
}
/** Junta o que a conta já tem: vale o maior número de tentativas. */
export const withPlay = (l: DailyLog, p: ChallengePlay): DailyLog => ({ ...l, tries: p.solved ? p.tries : Math.max(l.tries, p.tries), hint: l.hint || p.hint, seen: l.seen || p.seen, solved: l.solved || p.solved, ...(p.solved ? { ranked: true } : {}) })

/** Um pedido por vez, na ordem em que aconteceram. */
let line: Promise<unknown> = Promise.resolve()
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function send(code: string, kind: DailyEvent, tries: number) {
  for (let i = 0; ; i++) {
    try {
      const { play } = await api<{ play: ChallengePlay }>(`/${code}/event`, 'POST', { kind, tries })
      return (l: DailyLog) => withPlay(l, play)
    } catch (e) {
      if (i === 2 || e instanceof AuthError) return null
      await wait(1000 * (i + 1))
    }
  }
}
/** report: avisa o servidor (falso para quem criou o desafio, que já sabe a resposta). */
export const bookFor = (code: string, report: boolean): PuzzleKit['book'] => ({
  read: () => readLog(code),
  write: (l) => writeLog(code, l),
  tell: (kind, l) => {
    if (!report || !accountAvailable || !loadSession()) return Promise.resolve(null)
    const p = line.then(() => send(code, kind, l.tries))
    line = p
    return p
  },
  sync: async () => {
    if (!report || !accountAvailable || !loadSession()) return null
    const me = await getChallenge(code).then((c) => c.me, () => null)
    return me && ((l) => withPlay(l, me))
  },
})
/** Espera o resultado que acabou de sair chegar ao servidor. */
export const settled = () => line
/** Mesa que ainda não foi criada: nada fica guardado. */
export const testBook = (): PuzzleKit['book'] => ({ read: () => BLANK, write: () => {}, tell: () => Promise.resolve(null), sync: () => Promise.resolve(null) })
