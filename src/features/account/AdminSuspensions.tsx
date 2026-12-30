import { useEffect, useState } from 'react'
import { SUSPEND_DAYS, suspendedUntil, type SuspensionRow } from '../../../shared/reports'
import { LOCALE } from '../../i18n'
import { Icon } from '../../shared/Icon'
import { call } from './account'
import { DIGITAL_ON } from '../../shared/digital'

const PATH = '/api/admin/suspensions'
const DAYS: Record<number, string> = { 1: '1 dia', 7: '7 dias', 30: '30 dias', 0: 'Sem prazo' }
type List = { list: SuspensionRow[] }

export const fetchSuspensions = (token: string) => call<List>(PATH, { token }).then((r) => r.list)

/** Admin: suspender a partir de uma denúncia (`report`) ou digitando a conta. */
export function SuspendForm({ token, report, name, initialReason = '', onDone, onCancel }: { token: string; report?: string; name?: string; initialReason?: string; onDone: (list: SuspensionRow[]) => void; onCancel?: () => void }) {
  const [user, setUser] = useState('')
  const [days, setDays] = useState<number>(7)
  const [reason, setReason] = useState(initialReason)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const send = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await call<List>(PATH, { method: 'POST', token, body: JSON.stringify({ report, user, days, reason }) })
      setUser('')
      setReason('')
      onDone(r.list)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="suspend-form"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {name ? <strong>Suspender {name}</strong> : <input className="fb-contact" value={user} placeholder="Nome da conta" maxLength={24} autoComplete="off" onChange={(e) => setUser(e.target.value)} />}
      <div className="suspend-days" role="radiogroup" aria-label="Por quanto tempo">
        {SUSPEND_DAYS.map((d) => (
          <label key={d}>
            <input type="radio" checked={days === d} onChange={() => setDays(d)} /> {DAYS[d]}
          </label>
        ))}
      </div>
      <input className="fb-contact" value={reason} placeholder="Motivo (a pessoa vai ler)" maxLength={200} onChange={(e) => setReason(e.target.value)} />
      <p className="small muted">A pessoa vê o motivo e o prazo. Não escreva quem denunciou.</p>
      {err && <p className="fb-err">{err}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy || reason.trim().length < 3 || (!name && !user.trim())}>
          <Icon name="block" size={17} /> Suspender
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  )
}

/** Admin: quem está suspenso agora, com o botão de reativar. */
export function AdminSuspensions({ token }: { token: string }) {
  const [list, setList] = useState<SuspensionRow[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetchSuspensions(token)
      .then(setList)
      .catch((e: Error) => setErr(e.message))
  }, [token])
  const lift = async (id: string) => {
    setErr('')
    try {
      setList((await call<List>(`${PATH}?id=${encodeURIComponent(id)}`, { method: 'DELETE', token })).list)
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <div className="fb-inbox">
      <p className="small">
        {DIGITAL_ON ? 'Quem está suspenso não entra na Partida rápida nem nas Salas abertas, não manda convites nem decks e não entra em ligas. Continua com os decks e o treino contra o robô. Sala por código com um amigo não passa pelo servidor, então continua possível.' : 'Quem está suspenso não entra na Partida rápida nem nas Salas abertas, não manda convites nem decks e não entra em ligas. Continua com os decks. Sala por código com um amigo não passa pelo servidor, então continua possível.'}
      </p>
      <SuspendForm token={token} onDone={setList} />
      {err && <p className="fb-err">{err}</p>}
      {list?.length === 0 && <p className="muted">Ninguém suspenso.</p>}
      {list?.map((s) => (
        <div key={s.id} className="fb-row">
          <div className="fb-meta">
            <b>{s.name}</b> {s.user ? s.user !== s.name && `(conta ${s.user})` : '(sem conta, pelo navegador)'} · desde {new Date(s.at).toLocaleDateString(LOCALE)}
          </div>
          <div>
            Suspenso <b>{suspendedUntil(s.until)}</b>. Motivo: {s.reason}
          </div>
          <div className="row">
            <button onClick={() => void lift(s.id)}><Icon name="undo" size={17} /> Reativar</button>
          </div>
        </div>
      ))}
    </div>
  )
}
