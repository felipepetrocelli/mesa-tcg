import { useState } from 'react'
import { accountAvailable, type Session } from '../lib/account'

type Props = {
  session: Session | null
  sync: 'idle' | 'saving' | 'saved' | 'error'
  syncError?: string | null
  onSignIn: (user: string, pass: string, create: boolean) => Promise<void>
  onSignOut: () => void
}

/** Entrar / criar conta para salvar os decks na nuvem. */
export function AccountBox({ session, sync, syncError, onSignIn, onSignOut }: Props) {
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (!accountAvailable) return <p className="muted small">Para salvar decks na conta, use o site publicado (no arquivo local os decks ficam só neste navegador).</p>

  if (session)
    return (
      <div className="account">
        <span>
          👤 <strong>{session.user}</strong>{' '}
          <span className="muted small">
            {sync === 'saving' ? 'salvando…' : sync === 'error' ? `não salvou: ${syncError ?? ''}` : 'decks salvos na nuvem'}
          </span>
        </span>
        <button className="small-btn" onClick={onSignOut}>
          Sair da conta
        </button>
      </div>
    )

  const go = async (create: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      await onSignIn(user, pass, create)
      setPass('')
      setOpen(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <div className="account">
        <span className="muted small">Decks salvos só neste navegador.</span>
        <button className="small-btn" onClick={() => setOpen(true)}>
          Entrar / criar conta
        </button>
      </div>
    )

  return (
    <form
      className="account-form"
      onSubmit={(e) => {
        e.preventDefault()
        void go(false)
      }}
    >
      <input value={user} placeholder="Usuário" autoComplete="username" maxLength={24} onChange={(e) => setUser(e.target.value)} />
      <input value={pass} placeholder="Senha (mín. 6)" type="password" autoComplete="current-password" onChange={(e) => setPass(e.target.value)} />
      <div className="row">
        <button className="primary" type="submit" disabled={busy || !user || !pass}>
          Entrar
        </button>
        <button type="button" disabled={busy || !user || !pass} onClick={() => void go(true)}>
          Criar conta
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
      {err && <div className="error">{err}</div>}
      <p className="muted small">Seus decks deste navegador são juntados aos da conta.</p>
    </form>
  )
}
