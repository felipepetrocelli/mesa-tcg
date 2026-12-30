import { gameTag } from '../../../shared/games'
import { GAME } from '../../games/current'
import { LOCALE } from '../../i18n'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { BASE, call, type Session, type Versus } from '../account/account'
import { askNotif } from '../account/bgNotify'
import { Icon } from '../../shared/Icon'
import type { Card } from '../decks/cards'
import { UserAvatar } from '../profile/Avatar'
import { BlockedPanel } from './PlayerSafety'

type Friend = { user: string; seen: number }
const ONLINE_MS = 6 * 60_000
const fmt = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Placar da dupla e as últimas partidas. */
function VersusBox({ opp, v, byId }: { opp: string; v: Versus; byId?: Map<string, Card> }) {
  const name = (id: string) => (id ? (byId?.get(id)?.name ?? id) : 'Cartas físicas')
  if (!v.recent.length) return <div className="fr-vs small muted">Nenhuma partida entre vocês ainda. Contam as partidas online terminadas com os dois logados.</div>
  return (
    <div className="fr-vs small">
      <div className="fr-vs-sum">
        Você <b>{v.wins}</b> × <b>{v.losses}</b> {opp}
      </div>
      <ul>
        {v.recent.map((m, i) => (
          <li key={i} className={m.won ? 'win' : 'loss'}>
            <b>{m.won ? 'Vitória' : 'Derrota'}</b> {(m.leader || m.oppLeader) && <>{name(m.leader)} × {name(m.oppLeader)} </>}
            <span className="muted">
              {m.turns ? `${m.turns} turno${m.turns === 1 ? '' : 's'} · ` : ''}
              {fmt(m.at)}
            </span>
          </li>
        ))}
      </ul>
      {v.wins + v.losses > v.recent.length && <span className="muted">Mostrando as últimas {v.recent.length} partidas.</span>}
    </div>
  )
}

/** Amigos da conta: adicionar pelo nome, ver quem está online e chamar para jogar (o amigo recebe um aviso no aparelho). */
export function FriendsPanel({
  session,
  roomCode,
  mode,
  onInvite,
  onSchedule,
  disabled,
  open: open0 = false,
  byId,
}: {
  session: Session | null
  /** Já está numa sala: o convite manda este código. */
  roomCode?: string
  mode?: string
  /** No lobby: cria a sala e devolve o código para o convite. */
  onInvite?: () => Promise<string | null>
  /** No lobby: marcar partida para outro dia ou hora. */
  onSchedule?: (user: string) => void
  disabled?: boolean
  open?: boolean
  /** Nomes dos Líderes no placar entre amigos. */
  byId?: Map<string, Card>
}) {
  const [list, setList] = useState<Friend[] | null>(null)
  const [versus, setVersus] = useState<Record<string, Versus>>({})
  const [shown, setShown] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [open, setOpen] = useState(open0)
  const load = useCallback(() => {
    if (!session) return
    call<{ friends: Friend[] }>('/api/friends', { token: session.token })
      .then((r) => setList(r.friends))
      .catch(() => setList([]))
  }, [session])
  // O placar muda pouco: busca ao abrir a lista e quando ela muda, não a cada minuto.
  const loadVersus = useCallback(() => {
    if (!session) return
    call<{ versus: Record<string, Versus> }>('/api/friends/versus', { token: session.token })
      .then((r) => setVersus(r.versus))
      .catch(() => {})
  }, [session])
  useEffect(() => {
    if (open) loadVersus()
  }, [open, loadVersus])
  useEffect(() => {
    if (!open) return
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [open, load])
  if (BASE === null) return null
  if (!session)
    return (
      <>
        <div className="friends muted small">Entre na sua conta para ter amigos e chamar eles para jogar.</div>
        {!roomCode && <BlockedPanel session={null} />}
      </>
    )
  const add = async () => {
    const n = name.trim()
    if (!n) return
    try {
      await call('/api/friends', { method: 'POST', token: session.token, body: JSON.stringify({ name: n }) })
      setName('')
      setMsg(`${n} adicionado.`)
      load()
      loadVersus()
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const remove = async (u: string) => {
    await call(`/api/friends?u=${encodeURIComponent(u)}`, { method: 'DELETE', token: session.token }).catch(() => {})
    load()
  }
  const invite = async (u: string) => {
    void askNotif()
    setMsg(null)
    const code = roomCode ?? (await onInvite?.())
    if (!code) return
    try {
      const r = await call<{ sent: number }>('/api/friends/invite', { method: 'POST', token: session.token, body: JSON.stringify({ to: u, code, mode, ...gameTag(GAME) }) })
      setMsg(r.sent ? `Convite enviado para ${u}.` : `${u} não tem avisos ligados neste momento. Mande o link da sala para ele.`)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const now = Date.now()
  const sorted = [...(list ?? [])].sort((a, b) => Number(now - b.seen < ONLINE_MS) - Number(now - a.seen < ONLINE_MS) || a.user.localeCompare(b.user))
  return (
    <>
    <details className="friends" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <Icon name="friends" size={18} /> Amigos{list ? ` (${list.filter((f) => now - f.seen < ONLINE_MS).length} online)` : ''}
      </summary>
      <div className="fr-add row">
        <input value={name} maxLength={32} placeholder="Nome da conta do amigo" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
        <button onClick={() => void add()} disabled={!name.trim()}>
          Adicionar
        </button>
      </div>
      {list && !list.length && <span className="muted small">Nenhum amigo ainda. Peça o nome da conta dele.</span>}
      <ul className="fr-list">
        {sorted.map((f) => {
          const on = now - f.seen < ONLINE_MS
          const v = versus[f.user]
          return (
            <Fragment key={f.user}>
            <li>
              <span className={`fr-dot ${on ? 'on' : ''}`} title={on ? 'Online agora' : f.seen ? `Visto ${new Date(f.seen).toLocaleString(LOCALE)}` : 'Offline'} />
              <UserAvatar user={f.user} size={26} />
              <span className="fr-name">{f.user}</span>
              {v && (
                <button className={`mini fr-score ${shown === f.user ? 'on' : ''}`} aria-expanded={shown === f.user} title={`Você ${v.wins} × ${v.losses} ${f.user}. Toque para ver as partidas`} onClick={() => setShown(shown === f.user ? null : f.user)}>
                  <Icon name="sword" size={16} /> {v.wins} × {v.losses}
                </button>
              )}
              <button className="mini primary" disabled={disabled} title={disabled ? 'Escolha nome e deck antes' : 'Cria a sala e manda um aviso para o celular/PC dele'} onClick={() => void invite(f.user)}>
                <Icon name="send" size={16} /> Chamar
              </button>
              {onSchedule && (
                <button className="mini" title={`Marcar partida com ${f.user}`} aria-label={`Marcar partida com ${f.user}`} onClick={() => onSchedule(f.user)}>
                  <Icon name="calendar" size={16} />
                </button>
              )}
              <button className="mini" title="Tirar da lista" onClick={() => void remove(f.user)}>
                <Icon name="close" size={18} />
              </button>
            </li>
            {v && shown === f.user && <li className="fr-vs-row"><VersusBox opp={f.user} v={v} byId={byId} /></li>}
            </Fragment>
          )
        })}
      </ul>
      {msg && <span className="small fr-msg">{msg}</span>}
    </details>
    {!roomCode && <BlockedPanel session={session} />}
    </>
  )
}
