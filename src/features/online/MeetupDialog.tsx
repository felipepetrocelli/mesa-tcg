import './agenda.css'
import { useEffect, useState } from 'react'
import { MAX_DAYS, timeProblem, type Meetup, type MeetupMode } from '../../../shared/meetups'
import { Dialog } from '../../shared/Dialog'
import { call, type Session } from '../account/account'
import { askNotif, notifOn, notifSupported } from '../account/bgNotify'
import { addMeetup, moveMeetup, whenText } from './meetups'
import { DIGITAL_ON } from '../../shared/digital'

const two = (n: number) => String(n).padStart(2, '0')
/** Data no formato do campo de data, no fuso do aparelho. */
const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const plusDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d
}

/** Marcar uma partida com um amigo ou, com `move`, propor outro horário. */
export function MeetupDialog({ session, to: to0, move, mode: mode0, onDone, onClose }: { session: Session; to?: string; move?: Meetup; mode: MeetupMode; onDone: () => Promise<void>; onClose: () => void }) {
  const start = move ? new Date(move.at) : plusDays(1)
  const [friends, setFriends] = useState<string[] | null>(to0 ? [to0] : null)
  const [to, setTo] = useState(to0 ?? '')
  const [day, setDay] = useState(dayOf(start))
  const [time, setTime] = useState(move ? `${two(start.getHours())}:${two(start.getMinutes())}` : '20:00')
  const [mode, setMode] = useState<MeetupMode>(DIGITAL_ON ? mode0 : 'fisico')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<{ m: Meetup; sent: number } | null>(null)
  useEffect(() => {
    if (move || to0) return
    call<{ friends: { user: string }[] }>('/api/friends', { token: session.token }).then(
      (r) => {
        const names = r.friends.map((f) => f.user).sort((a, b) => a.localeCompare(b))
        setFriends(names)
        setTo((cur) => cur || names[0] || '')
      },
      (e: Error) => {
        setFriends([])
        setErr(e.message)
      },
    )
  }, [session, move, to0])

  const at = new Date(`${day}T${time}`).getTime()
  const send = async () => {
    const problem = timeProblem(at) ?? (move && at === move.at ? 'Escolha um horário diferente do atual.' : null)
    if (problem) return setErr(problem)
    setBusy(true)
    setErr('')
    // Precisa vir do clique: é aqui que o celular pergunta se pode avisar.
    void askNotif()
    try {
      const r = move ? await moveMeetup(session, move.id, at) : await addMeetup(session, to, at, mode)
      setDone({ m: r.meetup, sent: r.sent })
    } catch (e) {
      setErr((e as Error).message)
    }
    await onDone()
    setBusy(false)
  }

  const title = move ? 'Outro horário' : 'Marcar partida'
  if (done)
    return (
      <Dialog className="meetup" icon="calendar" title={title} onClose={onClose}>
        <p>
          Pedido enviado para <b translate="no">{done.m.with}</b>: {whenText(done.m.at)}.
        </p>
        <p className="muted small">
          {done.sent
            ? 'A pessoa recebeu um aviso agora. Quando ela aceitar, vocês dois recebem um lembrete 30 minutos antes e outro na hora.'
            : 'A pessoa não tem avisos ligados. Avise por mensagem: o pedido aparece na tela inicial dela, quando ela abrir o app.'}
        </p>
        {!notifOn() && (
          <p className="small lp-hint">{notifSupported() ? 'Os seus avisos estão desligados. Ligue em “Ligar avisos”, na tela inicial, para receber a resposta e os lembretes.' : 'Este navegador não recebe avisos. No iPhone, instale o app na Tela de Início para receber.'}</p>
        )}
        <button className="primary" onClick={onClose}>
          Pronto
        </button>
      </Dialog>
    )
  return (
    <Dialog className="meetup" icon="calendar" title={title} onClose={onClose}>
      {!move && friends && !friends.length ? (
        <p className="muted">{err || 'Você ainda não tem amigos na lista. Adicione um em “Amigos”, na tela inicial, pelo nome da conta dele.'}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          {move ? (
            <p>
              Partida com <b translate="no">{move.with}</b>, {whenText(move.at)}. O novo horário vale quando a outra pessoa aceitar.
            </p>
          ) : (
            <label>
              Amigo
              <select value={to} disabled={!friends} onChange={(e) => setTo(e.target.value)}>
                {!friends && <option value="">Carregando…</option>}
                {friends?.map((f) => (
                  <option key={f} value={f} translate="no">
                    {f}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="mt-when">
            <label>
              Dia
              <input type="date" required value={day} min={dayOf(new Date())} max={dayOf(plusDays(MAX_DAYS))} onChange={(e) => setDay(e.target.value)} />
            </label>
            <label>
              Hora
              <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          {DIGITAL_ON && !move && (
            <label>
              Como vão jogar
              <select value={mode} onChange={(e) => setMode(e.target.value as MeetupMode)}>
                <option value="virtual">Deck virtual</option>
                <option value="fisico">Cartas físicas</option>
              </select>
            </label>
          )}
          <p className="muted small">O horário é o do seu aparelho. Se o seu amigo mora em outro fuso, ele vê a hora certa de lá.</p>
          {err && <p className="tn-err" role="alert">{err}</p>}
          <button className="primary" disabled={busy || (!move && !to)}>
            {move ? 'Propor horário' : 'Enviar pedido'}
          </button>
        </form>
      )}
    </Dialog>
  )
}
