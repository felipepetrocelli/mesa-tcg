import { Icon } from '../../shared/Icon'
import { LOCALE } from '../../i18n'
import { useEffect, useState } from 'react'
import { call, type Session } from '../account/account'
import { G } from '../../games'
import { GAME, ONE_PIECE } from '../../games/current'
import { gameOfDeck } from './deckParts'
import type { Deck } from './decks'

type Sent = Pick<Deck, 'name' | 'leader' | 'cards' | 'game' | 'parts'>
type Shared = { id: string; from: string; at: number; deck: Sent }

/** Decks com amigos: mandar o deck aberto, ver os recebidos e os decks públicos dos amigos (abre uma cópia). */
export function DeckFriends({ session, draft, onOpen, onPublic }: { session: Session | null; draft: Deck; onOpen: (d: Sent, from: string) => void; onPublic: (v: boolean) => void }) {
  const [friends, setFriends] = useState<string[]>([])
  const [to, setTo] = useState('')
  const [inbox, setInbox] = useState<Shared[] | null>(null)
  const [who, setWho] = useState('')
  const [theirs, setTheirs] = useState<Sent[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!session) return
    call<{ friends: { user: string }[] }>('/api/friends', { token: session.token })
      .then((r) => {
        const l = r.friends.map((f) => f.user)
        setFriends(l)
        setTo((t) => t || l[0] || '')
        setWho((t) => t || l[0] || '')
      })
      .catch(() => {})
    call<{ decks: Shared[] }>('/api/decks/inbox', { token: session.token })
      .then((r) => setInbox(r.decks.filter((x) => gameOfDeck(x.deck) === GAME)))
      .catch(() => setInbox([]))
  }, [session])
  if (!session) return <p className="muted small">Entre na sua conta na tela inicial para trocar decks com amigos.</p>
  const send = async () => {
    setMsg(null)
    try {
      await call('/api/decks/share', { method: 'POST', token: session.token, body: JSON.stringify({ to, deck: { name: draft.name, leader: draft.leader, cards: draft.cards, ...(!ONE_PIECE && { game: GAME, parts: draft.parts }) } }) })
      setMsg(`Deck "${draft.name}" enviado para ${to}.`)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const look = async () => {
    setTheirs(null)
    try {
      const r = await call<{ decks: Shared['deck'][] }>(`/api/decks/friend?u=${encodeURIComponent(who)}`, { token: session.token })
      setTheirs(r.decks.filter((d) => gameOfDeck(d) === GAME))
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const drop = async (id: string) => {
    await call(`/api/decks/inbox?id=${id}`, { method: 'DELETE', token: session.token }).catch(() => {})
    setInbox((l) => (l ?? []).filter((x) => x.id !== id))
  }
  return (
    <div className="deck-friends">
      {!friends.length && <p className="muted small">Você ainda não tem amigos na lista. Adicione em "Jogar online" → Amigos.</p>}
      <label className="small df-pub">
        <input type="checkbox" checked={!!draft.public} onChange={(e) => onPublic(e.target.checked)} /> Deck público: meus amigos podem ver e copiar (clique em Salvar depois)
      </label>
      {friends.length > 0 && (
        <>
          <div className="ie-label">Mandar este deck</div>
          <div className="row">
            <select value={to} onChange={(e) => setTo(e.target.value)}>
              {friends.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <button className="primary" disabled={!to || (G.lead.required ? !draft.leader : !Object.keys(draft.cards).length)} onClick={() => void send()}>
              Mandar "{draft.name}"
            </button>
          </div>
          <div className="ie-label">Decks públicos de um amigo</div>
          <div className="row">
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              {friends.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <button onClick={() => void look()} disabled={!who}>
              Ver decks
            </button>
          </div>
          {theirs && !theirs.length && <p className="muted small">{who} não tem decks públicos.</p>}
          {theirs?.map((d, i) => (
            <div key={i} className="df-row">
              <span>{d.name}</span>
              <button className="mini" onClick={() => onOpen(d, who)}>
                Abrir cópia
              </button>
            </div>
          ))}
        </>
      )}
      <div className="ie-label">Recebidos</div>
      {inbox && !inbox.length && <p className="muted small">Nenhum deck recebido.</p>}
      {inbox?.map((x) => (
        <div key={x.id} className="df-row">
          <span>
            <b>{x.deck.name}</b> <span className="muted small">de {x.from} · {new Date(x.at).toLocaleDateString(LOCALE)}</span>
          </span>
          <button className="mini primary" onClick={() => onOpen(x.deck, x.from)}>
            Abrir cópia
          </button>
          <button className="mini" onClick={() => void drop(x.id)} title="Apagar da lista">
            <Icon name="close" size={18} />
          </button>
        </div>
      ))}
      {msg && <p className="small fr-msg">{msg}</p>}
    </div>
  )
}
