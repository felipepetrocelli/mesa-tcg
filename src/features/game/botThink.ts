/** Ponte entre a tela e o robô difícil (bot.worker.ts). Resposta null = use o robô de regras fixas. */
import type { ErrorLike } from '../../../shared/errors'
import { sendError, sendWorkerError } from '../account/errorReport'
import type { BotMove } from './bot'
import type { Think, ThinkMsg } from './bot.worker.ts'
import type { Tip, TipAsk } from './advise'
import type { Daily } from './daily'
import type { Step } from './lethal'
import type { Verdict } from './puzzleCheck'
import type { Cards, Defense, FxAsk, FxChoice, FxPoint, SimState, TrigPoint } from './sim'

let worker: Promise<Worker> | null = null
let sent: Cards['effects'] | null = null
let seq = 0
/** O worker não abriu ou parou de responder: não espera mais por ele nesta visita. */
let broken = false
let late = 0

function getWorker(): Promise<Worker> {
  // Como no reconhecimento: embutido no arquivo único, arquivo separado no site.
  worker ??= (import.meta.env.MODE === 'arquivo' ? import('./bot.worker.ts?worker&inline') : import('./bot.worker.ts?worker')).then(({ default: W }) => {
    const w = new W()
    w.addEventListener('error', (e) => {
      broken = true
      sendWorkerError(e)
    })
    return w
  })
  return worker
}

async function ask<T>(what: Think, x: Cards, s: SimState | null, ms: number): Promise<T | null> {
  if (broken) return null
  try {
    const w = await getWorker()
    if (sent !== x.effects) {
      sent = x.effects
      // Só as cartas dos dois decks (as que têm texto carregado).
      const cards = [...x.effects.keys()].flatMap((id) => (x.byId.has(id) ? [[id, x.byId.get(id)!] as [string, never]] : []))
      w.postMessage({ type: 'cards', cards, effects: [...x.effects] } satisfies ThinkMsg)
    }
    const id = ++seq
    return await new Promise<T | null>((res) => {
      const end = (r: T | null) => {
        clearTimeout(t)
        w.removeEventListener('message', on)
        w.removeEventListener('error', fail)
        res(r)
      }
      const on = (e: MessageEvent<{ id: number; r: T | null; fail?: ErrorLike }>) => {
        if (e.data.id !== id) return
        late = 0
        if (e.data.fail) sendError(e.data.fail)
        end(e.data.r)
      }
      const fail = () => end(null)
      const t = setTimeout(() => {
        if (++late >= 2) broken = true
        fail()
      }, ms * 3 + 4000)
      w.addEventListener('message', on)
      w.addEventListener('error', fail)
      w.postMessage({ ...what, id, s, ms } satisfies ThinkMsg)
    })
  } catch {
    // Sem internet na hora de baixar, por exemplo: tenta de novo na próxima jogada.
    worker = null
    sent = null
    return null
  }
}

export const thinkMove = (x: Cards, s: SimState, ms: number) => ask<BotMove>({ type: 'move' }, x, s, ms)
export const thinkDefense = (x: Cards, s: SimState, ms: number) => ask<Defense>({ type: 'defense' }, x, s, ms)
export const thinkEffect = (x: Cards, s: SimState, pt: FxPoint, a: FxAsk, ms: number) => ask<FxChoice>({ type: 'effect', pt, ask: a }, x, s, ms)
export const thinkTrigger = (x: Cards, s: SimState, pt: TrigPoint, ms: number) => ask<boolean>({ type: 'trigger', pt }, x, s, ms)
/** Dica do treino: o que o robô difícil faria no lugar do jogador, e por quê (advise.ts). */
export const thinkTip = (x: Cards, s: SimState, a: TipAsk, ms: number) => ask<Tip>({ type: 'tip', ask: a }, x, s, ms)
/** Desafio do dia: resposta exata do resolvedor (lethal.ts), não por sorteio. */
const PUZZLE_MS = 5000
export const puzzleMove = (x: Cards, s: SimState) => ask<{ step: Step | null }>({ type: 'puzzle', ask: { kind: 'move' } }, x, s, PUZZLE_MS)
export const puzzleDefense = (x: Cards, s: SimState) => ask<Defense>({ type: 'puzzle', ask: { kind: 'defense' } }, x, s, PUZZLE_MS)
export const puzzleEffect = (x: Cards, s: SimState, pt: FxPoint, a: FxAsk) => ask<FxChoice>({ type: 'puzzle', ask: { kind: 'effect', pt, ask: a } }, x, s, PUZZLE_MS)
export const puzzleTrigger = (x: Cards, s: SimState, pt: TrigPoint) => ask<boolean>({ type: 'puzzle', ask: { kind: 'trigger', pt } }, x, s, PUZZLE_MS)
/** Mesa criada por um jogador: tem solução? */
const CHECK_MS = 14_000
export const puzzleCheck = (x: Cards, board: Daily) => ask<Verdict>({ type: 'check', board }, x, null, CHECK_MS)
