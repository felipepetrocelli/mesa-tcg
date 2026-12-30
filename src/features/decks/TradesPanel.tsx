import { useCallback, useEffect, useState } from 'react'
import type { TradeCard, TradeFriend, Trades } from '../../../shared/trades'
import { BASE, call, type Session } from '../account/account'
import { UserAvatar } from '../profile/Avatar'
import type { Card } from './cards'
import { sortFriends, toggleCard, tradeMessage, type Picked } from './trades'
import type { CollectionSync } from './useCollection'
import { CardImg } from '../../shared/CardImg'
import { CopyButton } from '../../shared/CopyButton'
import { Icon } from '../../shared/Icon'
import './trades.css'

type Props = { session: Session | null; byId: Map<string, Card>; sync: CollectionSync; copies: number }
const PAGE = 24

/** Cartas de um lado da troca: primeiro as que faltam para um deck. Clicar escolhe quantas entram na mensagem. */
function Side({ title, cards, byId, picked, onPick }: { title: string; cards: TradeCard[]; byId: Map<string, Card>; picked: Picked; onPick: (p: Picked) => void }) {
  const [shown, setShown] = useState(PAGE)
  return (
    <section className="td-side">
      <h4>{title}</h4>
      {!cards.length && <p className="muted small">Nenhuma carta por enquanto.</p>}
      <div className="col-mlist">
        {cards.slice(0, shown).map((c) => {
          const card = byId.get(c.id)
          const n = picked[c.id] ?? 0
          return (
            <button key={c.id} type="button" className={`col-mcard td-card ${n ? 'picked' : ''}`} data-card-id={c.id} aria-pressed={n > 0} aria-label={`Escolher ${card?.name ?? c.id} (${c.id})`} onClick={() => onPick(toggleCard(picked, c))}>
              <CardImg id={c.id} alt="" card={card} />
              {n > 0 && <span className="col-mn">{n}×</span>}
              <span className="db-cap" title={card?.name}>
                {card?.name ?? c.id}
              </span>
              <small className="muted">{c.n === 1 ? 'sobra 1' : `sobram ${c.n}`}</small>
              {c.need > 0 && <small className="td-need">{c.need === 1 ? 'falta 1 no deck' : `faltam ${c.need} no deck`}</small>}
            </button>
          )
        })}
      </div>
      {cards.length > shown && (
        <button className="small-btn" onClick={() => setShown(shown + PAGE)}>
          Mostrar mais ({cards.length - shown})
        </button>
      )}
    </section>
  )
}

function FriendTrade({ f, byId }: { f: TradeFriend; byId: Map<string, Card> }) {
  const [get, setGet] = useState<Picked>({})
  const [give, setGive] = useState<Picked>({})
  const text = tradeMessage(f.user, get, give, byId)
  return (
    <div className="td-body">
      <Side title={`${f.user} tem repetida e falta para você`} cards={f.get} byId={byId} picked={get} onPick={setGet} />
      <Side title={`Você tem repetida e falta para ${f.user}`} cards={f.give} byId={byId} picked={give} onPick={setGive} />
      {text ? (
        <div className="td-msg">
          <textarea readOnly rows={3} value={text} translate="no" aria-label="Mensagem para combinar a troca" onFocus={(e) => e.target.select()} />
          <CopyButton key={text} text={text} label="Copiar mensagem" className="primary" />
        </div>
      ) : (
        <p className="muted small">Clique nas cartas que interessam para montar a mensagem da troca. Clique de novo para pedir mais cópias.</p>
      )}
      <p className="muted small">Vocês combinam a troca por fora do app. Depois, cada um acerta a própria coleção em “Minhas cartas”.</p>
    </div>
  )
}

/** Trocas: compara as repetidas com as dos amigos. Só funciona entre quem ligou, dos dois lados. */
export function TradesPanel({ session, byId, sync, copies }: Props) {
  const [data, setData] = useState<Trades | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const token = session?.token
  const load = useCallback(() => {
    if (!token) return
    call<Trades>('/api/trades', { token })
      .then((r) => (setData(r), setErr(null)))
      .catch((e: Error) => setErr(e.message))
  }, [token])
  // A comparação usa o que está na conta: espera a coleção terminar de salvar.
  useEffect(() => {
    if (sync === 'saved' || sync === 'error') load()
  }, [sync, load])

  if (BASE === null || !session)
    return (
      <div className="col-decks">
        <p className="muted">Entre na sua conta para comparar a sua coleção com a dos amigos.</p>
      </div>
    )
  const turn = async (on: boolean) => {
    setBusy(true)
    try {
      setData(await call<Trades>('/api/trades', { method: 'PUT', token: session.token, body: JSON.stringify({ on }) }))
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const friends = sortFriends(data?.friends ?? [])

  return (
    <div className="col-decks trades">
      {err && <div className="error">{err}</div>}
      {!data && !err && <p className="muted">Comparando as coleções…</p>}
      {data && !data.on && (
        <div className="td-intro">
          <h3>Descubra com qual amigo trocar</h3>
          <p>O app compara as repetidas de vocês e mostra quem tem a carta que falta ao outro.</p>
          <ul>
            <li>Só aparece para amigos que também ligaram as trocas, e só se cada um tiver o outro na lista de amigos.</li>
            <li>Eles veem as suas repetidas que servem para eles e as cartas que faltam para você e eles têm sobrando. O resto da coleção e os seus decks não aparecem.</li>
            <li>Você pode desligar quando quiser.</li>
          </ul>
          <button className="primary" disabled={busy} onClick={() => void turn(true)}>
            <Icon name="swap" size={16} /> Ligar trocas com amigos
          </button>
        </div>
      )}
      {data?.on && (
        <>
          <div className="td-top">
            <p className="muted small">
              Repetida é o que passa de 1 cópia e do que os seus decks usam. Primeiro vêm as cartas que faltam para um deck.
            </p>
            <button className="small-btn" disabled={busy} onClick={() => void turn(false)}>
              Desligar trocas
            </button>
          </div>
          {!copies && <p className="td-warn">Você ainda não marcou nenhuma carta. Marque em “Minhas cartas” para o app poder comparar.</p>}
          {!friends.length && <p>Nenhum amigo para comparar ainda. Peça para ele ligar as trocas em “Minha coleção”. Cada um também precisa ter o outro na lista de amigos.</p>}
          {friends.map((f) => (
            <div key={f.user} className="col-deck">
              <button className="col-dhead" aria-expanded={open === f.user} disabled={!f.marked} onClick={() => setOpen(open === f.user ? null : f.user)}>
                <UserAvatar user={f.user} size={34} />
                <span className="col-dname">
                  <strong translate="no">{f.user}</strong>
                  <small className="muted">
                    {!f.marked ? 'ainda não marcou cartas na coleção' : !f.get.length && !f.give.length ? 'nada para trocar por enquanto' : `${f.get.length} para você · ${f.give.length} para a outra pessoa`}
                  </small>
                </span>
                {f.marked && <Icon name={open === f.user ? 'up' : 'down'} size={16} />}
              </button>
              {open === f.user && <FriendTrade f={f} byId={byId} />}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
