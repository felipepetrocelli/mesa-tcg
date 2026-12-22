import './highlights.css'
import { useCallback, useEffect, useState } from 'react'
import { CLOSE_SWINGS, COMEBACK, type Highlight, type HighlightList } from '../../../shared/highlights'
import { LOCALE } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import type { Session } from '../account/account'
import type { Card } from '../decks/cards'
import { loadHistory, type Match } from '../game/history'
import { Replay } from '../../app/lazy'
import { HighlightAsks } from './HighlightAsks'
import { canNominate } from './candidate'
import { fetchHighlightReplay, fetchHighlights, fetchPendingHighlights, highlightsAvailable, likeHighlight, removeHighlight } from './highlights'
import { useCards } from './useCards'
import { NominateDialog } from './NominateDialog'

const day = (t: number) => new Date(t).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** As melhores partidas da semana, para assistir. Quem venceu não aparece na lista, para não estragar a surpresa. */
export function HighlightsView({ session, byId: loaded, onClose }: { session: Session | null; byId: Map<string, Card>; onClose: () => void }) {
  const byId = useCards(loaded, true)
  const [data, setData] = useState<HighlightList | null>(null)
  const [sent, setSent] = useState<Highlight[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [watch, setWatch] = useState<Match | null>(null)
  const [nominee, setNominee] = useState<Match | null>(null)
  /** Partida que o jogador pediu para tirar: confirma antes. */
  const [drop, setDrop] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const [list, mine] = await Promise.all([fetchHighlights(session), session ? fetchPendingHighlights(session) : null])
      setData(list)
      setSent(mine?.sent ?? [])
    } catch (e) {
      setErr((e as Error).message)
    }
  }, [session])
  useEffect(() => {
    if (highlightsAvailable) void load()
  }, [load])
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setErr(null)
    await fn().catch((e: Error) => setErr(e.message))
    setBusy(false)
  }
  const like = (h: Highlight) =>
    run(async () => {
      const { likes } = await likeHighlight(session!, h.id, !h.liked)
      const put = (l: Highlight[]) => l.map((x) => (x.id === h.id ? { ...x, likes, liked: !h.liked } : x))
      setData((d) => d && { ...d, week: put(d.week), past: put(d.past) })
    })
  const remove = (id: string) =>
    run(async () => {
      await removeHighlight(session!, id)
      setDrop(null)
      await load()
    })

  const known = [...(data?.week ?? []), ...(data?.past ?? []), ...sent]
  const mine = loadHistory().filter((m) => canNominate(m, session?.user) && !known.some((h) => h.at === m.at))
  const empty = !!data && !data.week.length && !data.past.length
  const item = (h: Highlight) => {
    const player = session?.user === h.player || session?.user === h.opponent
    const name = (id: string) => byId.get(id)?.name ?? id
    return (
      <li key={h.id} className="hl-item">
        <button className="hl-open" disabled={busy} title="Assistir ao replay" onClick={() => void run(async () => setWatch(await fetchHighlightReplay(session, h.id)))}>
          <span className="hl-leaders">
            {[h.leader, h.oppLeader].map((id, k) => (id ? <CardImg key={k} id={id} alt={name(id)} card={byId.get(id)} /> : <span key={k} />))}
          </span>
          <span className="hl-text">
            <strong translate="no">
              {h.player} × {h.opponent}
            </strong>
            {h.leader && h.oppLeader && (
              <span className="small" translate="no">
                {name(h.leader)} × {name(h.oppLeader)}
              </span>
            )}
            <span className="muted small">
              {day(h.at)} · {plural(h.turns, 'turno', 'turnos')}
            </span>
            <span className="hl-tags">
              {h.low <= COMEBACK && <span className="hl-tag">Virada: quem venceu chegou a ter cerca de {h.low}% de chance</span>}
              {h.swings >= CLOSE_SWINGS && <span className="hl-tag">A vantagem trocou de lado {h.swings} vezes</span>}
            </span>
          </span>
          <span className="hl-play">▶ Assistir</span>
        </button>
        <span className="hl-side">
          <button
            className={`hl-like ${h.liked ? 'on' : ''}`}
            aria-pressed={h.liked}
            aria-label={`Votar nesta partida (${h.likes})`}
            disabled={busy || !session || player}
            title={!session ? 'Entre na sua conta para votar' : player ? 'Você jogou esta partida: quem vota são os outros' : h.liked ? 'Tirar o meu voto' : 'Votar nesta partida'}
            onClick={() => void like(h)}
          >
            ⭐ {h.likes}
          </button>
          {(player || data?.admin) &&
            (drop === h.id ? (
              <>
                <button className="mini" disabled={busy} onClick={() => void remove(h.id)}>
                  Tirar de vez
                </button>
                <button className="mini" onClick={() => setDrop(null)}>
                  Cancelar
                </button>
              </>
            ) : (
              <button className="mini" disabled={busy} title="Tirar dos destaques" onClick={() => setDrop(h.id)}>
                Tirar
              </button>
            ))}
        </span>
      </li>
    )
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog highlights" role="dialog" aria-label="Partidas em destaque" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>⭐ Partidas em destaque</strong>
          <button onClick={onClose}>Fechar</button>
        </div>
        {!highlightsAvailable ? (
          <p className="muted">Os destaques funcionam no site publicado.</p>
        ) : (
          <>
            {err && (
              <p className="tn-err" role="alert">
                {err}
              </p>
            )}
            <HighlightAsks session={session} byId={byId} onAnswer={() => void load()} />
            {!data && !err && <p className="muted">Carregando…</p>}
            {empty && (
              <div className="hl-empty">
                <h3>Ainda não há partidas em destaque</h3>
                <p>A sua pode ser a primeira. Funciona assim:</p>
                <ol>
                  <li>Jogue online com deck virtual contra alguém, os dois com login.</li>
                  <li>No fim da partida, toque em “Indicar para os destaques”.</li>
                  <li>Quando o oponente autorizar, todo mundo pode assistir e votar.</li>
                </ol>
              </div>
            )}
            {data && !empty && (
              <>
                <h3>Melhores da semana</h3>
                {data.week.length ? <ol className="hl-list">{data.week.map(item)}</ol> : <p className="muted">Nenhuma partida nova nos últimos 7 dias. Enquanto isso, reveja as melhores de antes.</p>}
                {data.past.length > 0 && (
                  <>
                    <h3>Semanas anteriores</h3>
                    <ol className="hl-list">{data.past.map(item)}</ol>
                  </>
                )}
              </>
            )}
            {data && sent.length > 0 && (
              <>
                <h3>Esperando o oponente autorizar</h3>
                <ul className="hl-mine">
                  {sent.map((h) => (
                    <li key={h.id}>
                      <span>
                        Contra <b translate="no">{h.opponent}</b> · {day(h.at)} · {plural(h.turns, 'turno', 'turnos')}
                      </span>
                      <button disabled={busy} onClick={() => void remove(h.id)}>
                        Cancelar pedido
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {data && mine.length > 0 && (
              <>
                <h3>Suas partidas que podem entrar</h3>
                <ul className="hl-mine">
                  {mine.map((m) => (
                    <li key={m.id}>
                      <span>
                        Contra <b translate="no">{m.accs![1]}</b> · {day(m.at)} · {plural(m.turns, 'turno', 'turnos')}
                      </span>
                      <button onClick={() => setNominee(m)}>⭐ Indicar</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {data && !empty && <p className="muted small">A ordem vem dos votos e de quanto a partida foi disputada. Só aparecem partidas autorizadas pelos dois jogadores.</p>}
          </>
        )}
      </div>
      {/* Fora da janela; o clique não pode chegar no fundo, que fecha tudo. */}
      <div onClick={(e) => e.stopPropagation()}>
        {watch && <Replay m={watch} byId={byId} shared fromStart onClose={() => setWatch(null)} />}
        {nominee && session && <NominateDialog m={nominee} session={session} byId={byId} onDone={() => void load()} onClose={() => setNominee(null)} />}
      </div>
    </div>
  )
}
