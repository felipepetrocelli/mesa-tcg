/** Partida rápida: entra na fila do servidor e é pareado com outra pessoa no mesmo modo. */
import { BASE } from '../account/account'
import { newRoomCode } from './room'

export const quickAvailable = BASE !== null
export type QueueResult = { status: 'waiting'; waiting: number } | { status: 'matched'; role: 'host' | 'guest'; code: string; opp: string; /** Vale ranking: os dois entraram com login. */ ranked?: boolean }

const myId = () => {
  let id = sessionStorage.getItem('mesa.qid')
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36)
    sessionStorage.setItem('mesa.qid', id)
  }
  return id
}

/** Procura oponente. Chama onUpdate a cada volta; resolve quando achar (ou rejeita ao cancelar). */
export function findOpponent(name: string, mode: 'fisico' | 'virtual', onUpdate: (waiting: number) => void, token?: string): { done: Promise<Extract<QueueResult, { status: 'matched' }>>; cancel: () => void } {
  const id = myId()
  const code = newRoomCode()
  let stop = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    stop = true
    if (timer) clearTimeout(timer)
    void fetch(`${BASE}/api/queue?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
  }
  const done = new Promise<Extract<QueueResult, { status: 'matched' }>>((resolve, reject) => {
    const tick = async () => {
      if (stop) return reject(new Error('cancelado'))
      try {
        const r = await fetch(`${BASE}/api/queue`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ id, name, mode, code }) })
        const d = (await r.json()) as QueueResult & { error?: string }
        if (stop) return reject(new Error('cancelado'))
        if (d.status === 'matched') return resolve(d)
        if (d.status === 'waiting') onUpdate(d.waiting)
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
  const text = isFile ? `Vamos jogar no Playmat Live! Código da sala: ${code}` : `Vamos jogar One Piece Card Game no Playmat Live! Entre na minha sala: ${url}`
  const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
  if (nav.share) {
    try {
      await nav.share(isFile ? { title: 'Playmat Live', text } : { title: 'Playmat Live', text: 'Vamos jogar no Playmat Live!', url })
      return 'shared'
    } catch {
      /* cancelou: copia */
    }
  }
  await navigator.clipboard.writeText(text).catch(() => {})
  return 'copied'
}
