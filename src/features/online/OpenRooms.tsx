import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../../shared/Icon'
import type { Session } from '../account/account'
import type { Mode } from './matchmaking'
import { joinOpenRoom, listOpenRooms, type OpenRoom } from './openRooms'
import { avoidKeys } from './safety'
import { DIGITAL_ON } from '../../shared/digital'

const POLL_MS = 15_000
/** A lista de bloqueados muda pouco: relê a cada 4 voltas. */
const AVOID_EVERY = 4

const waited = (secs: number) => (secs < 60 ? 'Chegou agora' : `Esperando há ${Math.floor(secs / 60)} min`)

/** Tela inicial: quem está esperando oponente agora. Só atualiza com a página à vista. */
export function OpenRooms({ name, mode, setMode, session, disabled, onOpen, onJoin }: { name: string; mode: Mode; setMode: (m: Mode) => void; session: Session | null; disabled: boolean; onOpen: () => void; onJoin: (code: string) => void }) {
  const [rooms, setRooms] = useState<OpenRoom[] | null>(null)
  const [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const avoid = useRef<string[]>([])
  const turn = useRef(0)

  const load = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    try {
      if (turn.current++ % AVOID_EVERY === 0) avoid.current = await avoidKeys()
      setRooms(await listOpenRooms(avoid.current))
      setOffline(false)
    } catch {
      setOffline(true)
    }
  }, [])
  useEffect(() => {
    // Entrou ou saiu da conta: a lista de bloqueados é outra.
    turn.current = 0
    void load()
    const t = setInterval(() => void load(), POLL_MS)
    const now = () => void load()
    document.addEventListener('visibilitychange', now)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', now)
    }
  }, [load, session])

  const join = async (r: OpenRoom) => {
    setBusy(true)
    setErr('')
    try {
      onJoin(await joinOpenRoom(r, name.trim()))
    } catch (e) {
      setErr((e as Error).message)
      void load()
    } finally {
      setBusy(false)
    }
  }

  const mine = rooms?.filter((r) => r.mode === (DIGITAL_ON ? mode : 'fisico')) ?? []
  const others = (rooms?.length ?? 0) - mine.length
  return (
    <section className="lp-rooms" aria-label="Salas abertas">
      <div className="lp-rooms-head">
        <h3>
          <Icon name="friends" size={18} /> Salas abertas
        </h3>
        <button disabled={disabled || busy} onClick={onOpen} title="Cria uma sala que aparece nesta lista para todos">
          <Icon name="plus" size={16} /> Abrir a minha
        </button>
      </div>
      {mine.length > 0 && (
        <ul>
          {mine.map((r) => (
            <li key={r.id}>
              <span className="lp-room-who">
                <b translate="no">{r.name}</b>
                <small>{waited(r.secs)}</small>
              </span>
              <button className="primary" disabled={disabled || busy} onClick={() => void join(r)}>
                Entrar
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="small lp-hint">{err}</p>}
      {offline ? (
        <p className="muted small">Sem conexão com a lista, tentando de novo.</p>
      ) : (
        rooms && !mine.length && <p className="muted small">Ninguém esperando agora. Abra a sua sala: quem estiver no app entra com um toque.</p>
      )}
      {DIGITAL_ON && others > 0 && (
        <button className="lp-rooms-other" disabled={busy} onClick={() => setMode(mode === 'virtual' ? 'fisico' : 'virtual')}>
          {mode === 'virtual' ? `Ver quem espera com cartas físicas (${others})` : `Ver quem espera com deck virtual (${others})`}
        </button>
      )}
    </section>
  )
}
