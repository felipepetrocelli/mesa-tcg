import { errorKey, isNoise, isOldChunk, type ErrorLike, type ErrorReport } from '../../../shared/errors'
import { BUILD } from '../online/version'
import { BASE } from './account'

/** Commit desta versão (vite define): com ele, `scripts/error-where.mjs` acha a linha do código. */
declare const __COMMIT__: string | undefined
const COMMIT = typeof __COMMIT__ !== 'undefined' ? __COMMIT__ : ''

/** Cada navegador avisa o mesmo erro uma vez por dia, e no máximo 10 erros diferentes. */
const KEY = 'mesa.errs'
const PER_DAY = 10
const sent = new Set<string>()

function firstToday(key: string) {
  if (sent.has(key) || sent.size >= PER_DAY) return false
  sent.add(key)
  try {
    const day = new Date().toISOString().slice(0, 10)
    const old = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day: string; keys: string[] } | null
    const keys = old?.day === day ? old.keys : []
    if (keys.includes(key) || keys.length >= PER_DAY) return false
    localStorage.setItem(KEY, JSON.stringify({ day, keys: [...keys, key] }))
  } catch {
    /* sem armazenamento: vale o limite desta visita */
  }
  return true
}

let screen = 'início'
/** Tela aberta agora, para o aviso dizer onde foi. */
export const setErrorScreen = (name: string) => {
  screen = name
}

/** Manda o erro para "Bugs e sugestões" do admin. Nunca lança: é chamada quando algo já deu errado. */
export function sendError(e: ErrorLike, crash = false) {
  try {
    // Sem servidor (arquivo baixado) ou navegador controlado por programa (testes automáticos).
    if (BASE === null || navigator.webdriver) return
    if (crash ? isOldChunk(e) : isNoise(e, location.origin)) return
    const message = `${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message}`
    const stack = e.stack ?? ''
    if (!firstToday(errorKey(message, stack))) return
    const report: ErrorReport = { message: message.slice(0, 300), stack: stack.slice(0, 2000), screen, browser: navigator.userAgent.slice(0, 250), build: BUILD, commit: COMMIT, crash }
    void fetch(`${BASE}/api/errors`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(report), keepalive: true }).catch(() => {})
  } catch {
    /* o aviso não pode causar outro erro */
  }
}

/** Erro solto num worker (robô ou reconhecimento): o evento traz só a mensagem e o lugar. */
export const sendWorkerError = (e: ErrorEvent) => sendError({ message: e.message, stack: `${e.filename}:${e.lineno}:${e.colno}` })

/** Erros fora das telas (cliques, tarefas em segundo plano). Os das telas chegam pelo CrashGuard. */
export function watchErrors() {
  addEventListener('error', (e) => {
    if (e.error instanceof Error) sendError(e.error)
  })
  addEventListener('unhandledrejection', (e) => {
    if (e.reason instanceof Error) sendError(e.reason)
  })
}
