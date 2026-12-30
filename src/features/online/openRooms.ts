/** Salas abertas: o dono escolhe mostrar a sala na lista e qualquer um entra com um toque. */
import { gameTag } from '../../../shared/games'
import { GAME } from '../../games/current'
import { BASE, call, loadSession } from '../account/account'
import { clientId } from '../tourney/tourney'
import { queueId, type Mode } from './matchmaking'
import { normalizeCode } from './room'
import { avoidKeys, saveLastQuick } from './safety'

/** `id` não é o código da sala: o código só vem para quem entra. */
export type OpenRoom = { id: string; name: string; mode: Mode; /** Há quantos segundos espera. */ secs: number }

/** O servidor tira da lista quem fica 75 s sem renovar. */
const RENEW_MS = 20_000

const post = async <T>(path: string, avoid: string[], data: object) =>
  call<T>(path, { method: 'POST', token: loadSession()?.token, body: JSON.stringify({ id: queueId(), cid: clientId(), avoid, ...gameTag(GAME), ...data }) })

/** Salas de quem está esperando, sem as de quem eu bloqueei ou me bloqueou. */
export const listOpenRooms = async (avoid: string[]) => (await post<{ rooms: OpenRoom[] }>('/api/rooms/list', avoid, {})).rooms

/** Reserva a sala por alguns segundos e devolve o código para conectar. */
export async function joinOpenRoom(room: OpenRoom, name: string): Promise<string> {
  const { code, opp } = await post<{ code: string; opp: string }>('/api/rooms/join', await avoidKeys(), { room: room.id, name, mode: room.mode })
  saveLastQuick({ code: normalizeCode(code), qid: queueId(), name: opp })
  return code
}

/** Mantém a minha sala na lista até chamar a função devolvida. `onState` diz se ela está mesmo aparecendo ou o erro do servidor. */
export function showInList(code: string, name: string, mode: Mode, onState: (listed: boolean, error?: string) => void): () => void {
  let stop = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const url = `${BASE}/api/rooms?id=${encodeURIComponent(queueId())}`
  // `keepalive`: o pedido sai mesmo com a página fechando.
  const remove = () => fetch(url, { method: 'DELETE', keepalive: true })
  const onHide = () => void remove().catch(() => {})
  let last: Promise<unknown> = Promise.resolve()
  const renew = async (avoid: string[]) => {
    if (stop) return
    last = post('/api/rooms', avoid, { code, name, mode }).then(
      () => !stop && onState(true),
      (e: Error) => !stop && onState(false, e.message),
    )
    await last
    if (!stop) timer = setTimeout(() => void renew(avoid), RENEW_MS)
  }
  void avoidKeys().then(renew)
  window.addEventListener('pagehide', onHide)
  return () => {
    stop = true
    clearTimeout(timer)
    window.removeEventListener('pagehide', onHide)
    // Espera a última renovação, para ela não chegar depois e pôr a sala de volta.
    void last
      .then(remove)
      .then((r) => r.json() as Promise<{ opp: string | null }>)
      // Entrou alguém da lista: guarda quem é, para poder denunciar ou bloquear.
      .then(({ opp }) => opp && saveLastQuick({ code: normalizeCode(code), qid: queueId(), name: opp }))
      .catch(() => {})
  }
}
