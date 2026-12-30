import { pick } from '../../i18n'
import { useEffect, useState } from 'react'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { accountAvailable, accountInfo, newRecovery, resetPassword, signIn, socialLoginError, socialLoginUrl, socialProviders, type AccountInfo, type Session, type SignInResult } from './account'
import { suspendedText } from '../../../shared/reports'
import { DeleteAccount } from './DeleteAccount'
import { Avatar } from '../profile/Avatar'
import { myAvatar, useMyLook } from '../profile/look'
import { RecoveryCode } from './RecoveryCode'
import { PrivacyLink, TermsLink } from '../../shared/LegalLinks'
import { DIGITAL_ON } from '../../shared/digital'

type Props = {
  session: Session | null
  sync: 'idle' | 'saving' | 'saved' | 'error'
  syncError?: string | null
  onSession: (s: Session) => void
  onSignOut: () => void
  /** Abre a janela de personalizar. */
  onLook?: () => void
  /** Abre a janela do perfil público (link e decks que aparecem). */
  onShare?: () => void
}

/** Entrar / criar conta para salvar os decks na nuvem. */
export function AccountBox({ session, sync, syncError, onSession, onSignOut, onLook, onShare }: Props) {
  const look = useMyLook()
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [forgot, setForgot] = useState(false)
  const [code, setCode] = useState('')
  // Código recém-gerado, na tela até o jogador dizer que guardou.
  const [recovery, setRecovery] = useState<string | null>(null)
  const [needsCode, setNeedsCode] = useState(false)
  const [info, setInfo] = useState<AccountInfo | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(socialLoginError)
  const [google, setGoogle] = useState(false)
  useEffect(() => {
    if (accountAvailable && !session) void socialProviders().then((p) => setGoogle(!!p.google))
  }, [session])

  useEffect(() => {
    if (!session) return
    let alive = true
    setInfo(null)
    setDeleting(false)
    setDeleted(false)
    accountInfo(session)
      .then((i) => {
        if (!alive) return
        setInfo(i)
        setNeedsCode(!i.recovery)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [session])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try {
      await action()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const enter = (action: () => Promise<SignInResult>) =>
    run(async () => {
      const r = await action()
      setRecovery(r.recovery ?? null)
      setPass('')
      setCode('')
      setForgot(false)
      setOpen(false)
      onSession(r.session)
    })

  if (!accountAvailable) return <p className="muted small">Para salvar decks na conta, use o site publicado (no arquivo local os decks ficam só neste navegador).</p>

  if (session)
    return (
      <>
        <button className="account-open" onClick={() => setMenu(true)} aria-haspopup="dialog" title="Sua conta">
          <Avatar name={session.user} avatar={myAvatar(look)} size={34} />
          <span>
            <strong>{session.user}</strong>
            <small className={needsCode || recovery || sync === 'error' ? 'warn' : ''}>
              {recovery ? 'guarde o seu código de recuperação' : sync === 'error' ? `não salvou: ${syncError ?? ''}` : needsCode ? 'crie o seu código de recuperação' : sync === 'saving' ? 'salvando…' : 'decks salvos na nuvem'}
            </small>
          </span>
          <Icon name="menu" />
        </button>
        {info?.suspended && (
          <div className="error account-note" role="status">
            <b>{suspendedText(info.suspended)}</b>
            <p>{DIGITAL_ON ? 'Enquanto isso, você não entra na Partida rápida nem nas Salas abertas, não manda convites nem decks e não entra em ligas. Seus decks e os treinos contra o robô continuam funcionando.' : 'Enquanto isso, você não entra na Partida rápida nem nas Salas abertas, não manda convites nem decks e não entra em ligas. Seus decks continuam funcionando.'}</p>
            <p>Acha que foi engano? Escreva em “Bugs e sugestões” e explique o que aconteceu.</p>
          </div>
        )}
        {(menu || recovery) && (
          <Dialog
            className="account-menu"
            icon="user"
            title="Sua conta"
            stay={!!recovery}
            onClose={() => {
              setMenu(false)
              setDeleting(false)
              // Sem confirmar que guardou, o lembrete de criar um código volta.
              if (recovery) setNeedsCode(true)
              setRecovery(null)
            }}
          >
            <div className="account-who">
              <Avatar name={session.user} avatar={myAvatar(look)} size={48} />
              <strong>{session.user}</strong>
            </div>
            {needsCode && !recovery && <p className="muted small account-note">Crie seu código de recuperação: sem ele, se esquecer a senha, você pode perder a conta e os decks.</p>}
            {recovery && <RecoveryCode user={session.user} code={recovery} onDone={() => setRecovery(null)} />}
            {err && <div className="error">{err}</div>}
            {!recovery && !deleting && (
              <div className="account-acts">
                {onShare && (
                  <button
                    onClick={() => {
                      setMenu(false)
                      onShare()
                    }}
                  >
                    <Icon name="link" size={18} /> Compartilhar meu perfil
                  </button>
                )}
                {onLook && (
                  <button
                    onClick={() => {
                      setMenu(false)
                      onLook()
                    }}
                  >
                    <Icon name="palette" size={18} /> Mudar a figura do perfil
                  </button>
                )}
                <button
                  disabled={busy}
                  title="Serve para criar uma senha nova se você esquecer a sua. Gerar outro cancela o anterior."
                  onClick={() =>
                    void run(async () => {
                      setRecovery(await newRecovery(session))
                      setNeedsCode(false)
                    })
                  }
                >
                  <Icon name="key" size={18} /> {needsCode ? 'Criar código de recuperação' : 'Novo código de recuperação'}
                </button>
                <button
                  onClick={() => {
                    setMenu(false)
                    setNeedsCode(false)
                    setErr(null)
                    onSignOut()
                  }}
                >
                  <Icon name="exit" size={18} /> Sair da conta
                </button>
                {info && !info.admin && (
                  <button className="danger" onClick={() => setDeleting(true)}>
                    <Icon name="trash" size={18} /> Apagar minha conta
                  </button>
                )}
              </div>
            )}
            {info && deleting && (
              <DeleteAccount
                session={session}
                needsPass={!info.social}
                onCancel={() => setDeleting(false)}
                onDeleted={() => {
                  setRecovery(null)
                  setNeedsCode(false)
                  setErr(null)
                  setDeleting(false)
                  setMenu(false)
                  setDeleted(true)
                  onSignOut()
                }}
              />
            )}
          </Dialog>
        )}
      </>
    )

  const go = (create: boolean) => enter(() => signIn(user, pass, create))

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
        {deleted && <p className="small account-note" role="status">Conta apagada. Os decks deste navegador continuam aqui.</p>}
        {google && legal}
        {err && <div className="error">{err}</div>}
      </div>
    )

  if (forgot)
    return (
      <form
        className="account-form"
        onSubmit={(e) => {
          e.preventDefault()
          void enter(() => resetPassword(user, code, pass))
        }}
      >
        <strong>Criar uma senha nova</strong>
        <input value={user} placeholder="Usuário" autoComplete="username" maxLength={24} onChange={(e) => setUser(e.target.value)} />
        <input value={code} placeholder="Código de recuperação" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} onChange={(e) => setCode(e.target.value)} />
        <input value={pass} placeholder="Senha nova (mín. 6)" type="password" autoComplete="new-password" onChange={(e) => setPass(e.target.value)} />
        <div className="row">
          <button className="primary" type="submit" disabled={busy || !user || !code || !pass}>
            Trocar senha e entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setForgot(false)
              setErr(null)
            }}
          >
            Voltar
          </button>
        </div>
        {err && <div className="error">{err}</div>}
        <p className="muted small">
          O código apareceu quando você criou a conta. Não tem? Se ainda estiver com a conta aberta em outro aparelho, crie um por lá. Senão, escreva em “Bugs e sugestões” com seu usuário e um
          contato, e mandamos um código temporário.
        </p>
      </form>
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
          {pick('Entrar', 'Log in')}
        </button>
        <button type="button" disabled={busy || !user || !pass} onClick={() => void go(true)}>
          Criar conta
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          setForgot(true)
          setPass('')
          setErr(null)
        }}
      >
        Esqueci a senha
      </button>
      {googleBtn}
      {err && <div className="error">{err}</div>}
      <p className="muted small">Seus decks deste navegador são juntados aos da conta.</p>
      {legal}
    </form>
  )
}
