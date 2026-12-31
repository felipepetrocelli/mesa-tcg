/** Partida rápida: entra na fila do servidor e é pareado com outra pessoa no mesmo modo. */
import { tr } from '../../i18n'
import { gameTag } from '../../../shared/games'
import { G } from '../../games'
import { GAME } from '../../games/current'
import { BASE } from '../account/account'
import { clientId } from '../tourney/tourney'
import { newRoomCode, normalizeCode } from './room'
import { avoidKeys, saveLastQuick } from './safety'

export const quickAvailable = BASE !== null
export type QueueResult = { status: 'waiting'; waiting: number } | { status: 'matched'; role: 'host' | 'guest'; code: string; opp: string; /** Vale ranking: os dois entraram com login. */ ranked?: boolean }

export type Mode = 'fisico' | 'virtual'

/** Número secreto desta aba na fila e na lista de salas: prova ao servidor quem eu era na partida. */
export const queueId = () => {
  let id = sessionStorage.getItem('mesa.qid')
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36)
    sessionStorage.setItem('mesa.qid', id)
  }
  return id
}

/** Procura oponente. Chama onUpdate a cada volta; resolve quando achar (ou rejeita ao cancelar). */
export function findOpponent(name: string, mode: Mode, onUpdate: (waiting: number) => void, token?: string): { done: Promise<Extract<QueueResult, { status: 'matched' }>>; cancel: () => void } {
  const id = queueId()
  const code = newRoomCode()
  let stop = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    stop = true
    if (timer) clearTimeout(timer)
    void fetch(`${BASE}/api/queue?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
  }
  const done = new Promise<Extract<QueueResult, { status: 'matched' }>>((resolve, reject) => {
    let avoid: string[] | null = null
    let lastOk = 0
    const tick = async () => {
      if (stop) return reject(new Error('cancelado'))
      try {
        avoid ??= await avoidKeys()
        const headers: Record<string, string> = { 'content-type': 'application/json' }
        // A fila lembra da conta por 20 s: só manda a sessão ao entrar ou depois de uma pausa (menos leituras no servidor).
        if (token && Date.now() - lastOk > 15_000) headers.authorization = `Bearer ${token}`
        const r = await fetch(`${BASE}/api/queue`, { method: 'POST', headers, body: JSON.stringify({ id, name, mode, ...gameTag(GAME), code, cid: clientId(), avoid }) })
        const d = (await r.json()) as QueueResult & { error?: string }
        if (stop) return reject(new Error('cancelado'))
        // Suspenso: não adianta tentar de novo.
        if (r.status === 403) return reject(new Error(d.error))
        if (d.status === 'matched') {
          saveLastQuick({ code: normalizeCode(d.code), qid: id, name: d.opp })
          return resolve(d)
        }
        if (d.status === 'waiting') {
          lastOk = Date.now()
          onUpdate(d.waiting)
        }
      } catch {
        onUpdate(-1)
      }
      timer = setTimeout(tick, 1500)
    }
    void tick()
  })
  return { done, cancel }
}

/** Convite: link da sala para mandar a um amigo (WhatsApp, etc.). */
export async function shareInvite(url: string, code: string, isFile: boolean): Promise<'shared' | 'copied'> {
  const text = tr(isFile ? `Vamos jogar no Playmat Live! Código da sala: ${code}` : `Vamos jogar ${G.name} no Playmat Live! Entre na minha sala: ${url}`)
  const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
  if (nav.share) {
    try {
      await nav.share(isFile ? { title: 'Playmat Live', text } : { title: 'Playmat Live', text: tr('Vamos jogar no Playmat Live!'), url })
      return 'shared'
    } catch {
      /* cancelou: copia */
    }
  }
  await navigator.clipboard.writeText(text).catch(() => {})
  return 'copied'
}
