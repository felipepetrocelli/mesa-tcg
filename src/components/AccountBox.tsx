import { useEffect, useState } from 'react'
import { accountAvailable, socialLoginError, socialLoginUrl, socialProviders, type Session } from '../lib/account'
import { PrivacyLink, TermsLink } from './LegalLinks'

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
  const [err, setErr] = useState<string | null>(socialLoginError)
  const [google, setGoogle] = useState(false)
  useEffect(() => {
    if (accountAvailable && !session) void socialProviders().then((p) => setGoogle(!!p.google))
  }, [session])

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

  const googleBtn = google && (
    <a className="google-btn" href={socialLoginUrl('google')}>
      <svg viewBox="0 0 48 48" width="16" height="16" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z" />
        <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
        <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
      </svg>
      Entrar com Google
    </a>
  )

  const legal = (
    <p className="muted small account-legal">
      Ao criar uma conta ou entrar com Google, você concorda com os <TermsLink>termos de uso</TermsLink> e confirma que leu a{' '}
      <PrivacyLink>política de privacidade</PrivacyLink>.
    </p>
  )

  if (!open)
    return (
      <div className="account">
        <span className="muted small">Decks salvos só neste navegador.</span>
        <span className="row">
          {googleBtn}
          <button className="small-btn" onClick={() => setOpen(true)}>
            Entrar / criar conta
          </button>
        </span>
        {google && legal}
        {err && <div className="error">{err}</div>}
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
      {googleBtn}
      {err && <div className="error">{err}</div>}
      <p className="muted small">Seus decks deste navegador são juntados aos da conta.</p>
      {legal}
    </form>
  )
}
