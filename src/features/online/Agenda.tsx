import './agenda.css'
import { useEffect, useRef, useState } from 'react'
import { GAME_NAMES, toGame } from '../../../shared/games'
import { ONE_PIECE } from '../../games/current'
import { canEnter, type Meetup } from '../../../shared/meetups'
import { Icon } from '../../shared/Icon'
import { askNotif } from '../account/bgNotify'
import { UserAvatar } from '../profile/Avatar'
import { whenText, type Agenda } from './meetups'
import { DIGITAL_ON } from '../../shared/digital'

/** Partida antiga marcada com deck virtual vale como cartas físicas. */
const modeText = (m: Meetup) => (DIGITAL_ON && m.mode === 'virtual' ? 'deck virtual' : 'cartas físicas') + (m.game || !ONE_PIECE ? ` de ${GAME_NAMES[toGame(m.game)]}` : '')
/** Quem aceita vai querer o lembrete: o celular pergunta aqui se pode avisar (precisa vir do clique). */
function accept(agenda: Agenda, m: Meetup) {
  void askNotif()
  void agenda.accept(m)
}
/** Depois disso, a faixa do alto some; a partida ainda fica na lista. */
const BAR_MS = 60 * 60_000

/** Alto da tela inicial: o que pede atenção agora (pedido de um amigo ou partida com a sala aberta). */
export function MeetupBar({ agenda, msg, onEnter, onMove }: { agenda: Agenda; msg: string; onEnter: (m: Meetup) => void; onMove: (m: Meetup) => void }) {
  const { list, busy, now } = agenda
  const asks = list.filter((m) => m.status === 'pending' && !m.mine && m.at > now)
  const open = list.filter((m) => canEnter(m, now) && now < m.at + BAR_MS)
  if (!asks.length && !open.length) return null
  return (
    <>
      {open.map((m) => (
        <div key={m.id} className="resume-bar mt-open">
          <span>
            <Icon name="calendar" size={16} /> Sua partida com <b translate="no">{m.with}</b> está marcada para {whenText(m.at, now)}, com {modeText(m)}.
            {(msg || agenda.err) && <><br /><span className="small mt-err" role="alert">{msg || agenda.err}</span></>}
          </span>
          <span className="pending-btns">
            <button className="primary" disabled={busy} onClick={() => onEnter(m)}>
              Entrar na sala
            </button>
          </span>
        </div>
      ))}
      {asks.map((m) => (
        <div key={m.id} className="resume-bar mt-ask">
          <span>
            <Icon name="calendar" size={16} /> <b translate="no">{m.with}</b> quer jogar com você {whenText(m.at, now)}, com {modeText(m)}. Você pode?
          </span>
          <span className="pending-btns">
            <button className="primary" disabled={busy} onClick={() => accept(agenda, m)}>
              Aceitar
            </button>
            <button disabled={busy} onClick={() => onMove(m)}>
              Outro horário
            </button>
            <button disabled={busy} onClick={() => void agenda.remove(m)}>
              Recusar
            </button>
          </span>
        </div>
      ))}
    </>
  )
}

/** Partidas marcadas, dentro de "Jogar online". Aviso da agenda abre a tela já aqui (?agenda). */
export function AgendaPanel({ agenda, onNew, onMove, onEnter }: { agenda: Agenda; onNew: () => void; onMove: (m: Meetup) => void; onEnter: (m: Meetup) => void }) {
  const { list, busy, err, now } = agenda
  const box = useRef<HTMLElement>(null)
  const [ask, setAsk] = useState<string | null>(null)
  useEffect(() => {
    const url = new URL(location.href)
    if (!url.searchParams.has('agenda')) return
    url.searchParams.delete('agenda')
    history.replaceState(null, '', url)
    box.current?.scrollIntoView({ block: 'center' })
  }, [])
  const state = (m: Meetup) => (m.status === 'accepted' ? 'Confirmada' : m.mine ? `Esperando ${m.with} responder` : 'Esperando a sua resposta')
  return (
    <section ref={box} className="lp-rooms mt-panel" aria-label="Partidas marcadas">
      <div className="lp-rooms-head">
        <h3>
          <Icon name="calendar" size={18} /> Partidas marcadas
        </h3>
        <button onClick={onNew} title="Combine dia e hora com um amigo; os dois recebem um aviso no celular">
          <Icon name="plus" size={16} /> Marcar
        </button>
      </div>
      {list.length > 0 ? (
        <ul>
          {list.map((m) => (
            <li key={m.id} className="mt-row">
              <UserAvatar user={m.with} size={30} />
              <span className="lp-room-who">
                <b translate="no">{m.with}</b>
                <small>
                  {whenText(m.at, now)} · {modeText(m)}
                </small>
                <small className={m.status === 'accepted' ? 'mt-ok' : 'mt-wait'}>{state(m)}</small>
              </span>
              <span className="mt-acts">
                {ask === m.id ? (
                  <>
                    <button className="primary" disabled={busy} onClick={() => (setAsk(null), void agenda.remove(m))}>
                      Sim, desmarcar
                    </button>
                    <button onClick={() => setAsk(null)}>Não</button>
                  </>
                ) : (
                  <>
                    {m.status === 'pending' && !m.mine && (
                      <button className="primary" disabled={busy} onClick={() => accept(agenda, m)}>
                        Aceitar
                      </button>
                    )}
                    {canEnter(m, now) && (
                      <button className="primary" disabled={busy} onClick={() => onEnter(m)}>
                        Entrar
                      </button>
                    )}
                    <button disabled={busy} title="Propor outro horário" aria-label="Propor outro horário" onClick={() => onMove(m)}>
                      <Icon name="clock" size={17} />
                    </button>
                    <button disabled={busy} title="Desmarcar" aria-label="Desmarcar" onClick={() => setAsk(m.id)}>
                      <Icon name="close" size={17} />
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nenhuma partida marcada. Combine dia e hora com um amigo: o app avisa os dois antes de começar.</p>
      )}
      {err && <p className="small lp-hint" role="alert">{err}</p>}
    </section>
  )
}
