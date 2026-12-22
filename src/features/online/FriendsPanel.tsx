import { useCallback, useEffect, useState } from 'react'
import { BASE, call, type Session } from '../account/account'
import { askNotif } from '../account/bgNotify'

type Friend = { user: string; seen: number }
const ONLINE_MS = 6 * 60_000

/** Amigos da conta: adicionar pelo nome, ver quem está online e chamar para jogar (o amigo recebe um aviso no aparelho). */
export function FriendsPanel({
  session,
  roomCode,
  mode,
  onInvite,
  disabled,
  open: open0 = false,
}: {
  session: Session | null
  /** Já está numa sala: o convite manda este código. */
  roomCode?: string
  mode?: string
  /** No lobby: cria a sala e devolve o código para o convite. */
  onInvite?: () => Promise<string | null>
  disabled?: boolean
  open?: boolean
}) {
  const [list, setList] = useState<Friend[] | null>(null)
  const [name, setName] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [open, setOpen] = useState(open0)
  const load = useCallback(() => {
    if (!session) return
    call<{ friends: Friend[] }>('/api/friends', { token: session.token })
      .then((r) => setList(r.friends))
      .catch(() => setList([]))
  }, [session])
  useEffect(() => {
    if (!open) return
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [open, load])
  if (BASE === null) return null
  if (!session)
    return (
      <div className="friends muted small">👥 Entre na sua conta para ter amigos e chamar eles para jogar.</div>
    )
  const add = async () => {
    const n = name.trim()
    if (!n) return
    try {
      await call('/api/friends', { method: 'POST', token: session.token, body: JSON.stringify({ name: n }) })
      setName('')
      setMsg(`${n} adicionado.`)
      load()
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
      const r = await call<{ sent: number }>('/api/friends/invite', { method: 'POST', token: session.token, body: JSON.stringify({ to: u, code, mode }) })
      setMsg(r.sent ? `Convite enviado para ${u}.` : `${u} não tem avisos ligados neste momento. Mande o link da sala para ele.`)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const now = Date.now()
  const sorted = [...(list ?? [])].sort((a, b) => Number(now - b.seen < ONLINE_MS) - Number(now - a.seen < ONLINE_MS) || a.user.localeCompare(b.user))
  return (
    <details className="friends" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        👥 Amigos{list ? ` (${list.filter((f) => now - f.seen < ONLINE_MS).length} online)` : ''}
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
          return (
            <li key={f.user}>
              <span className={`fr-dot ${on ? 'on' : ''}`} title={on ? 'Online agora' : f.seen ? `Visto ${new Date(f.seen).toLocaleString('pt-BR')}` : 'Offline'} />
              <span className="fr-name">{f.user}</span>
              <button className="mini primary" disabled={disabled} title={disabled ? 'Escolha nome e deck antes' : 'Cria a sala e manda um aviso para o celular/PC dele'} onClick={() => void invite(f.user)}>
                🎮 Chamar
              </button>
              <button className="mini" title="Tirar da lista" onClick={() => void remove(f.user)}>
                ✕
              </button>
            </li>
          )
        })}
      </ul>
      {msg && <span className="small fr-msg">{msg}</span>}
    </details>
  )
}
