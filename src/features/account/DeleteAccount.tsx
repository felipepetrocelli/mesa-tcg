import { useState } from 'react'
import { dropNotes } from '../notes/noteStore'
import { AuthError, deleteAccount, type Session } from './account'

type Props = {
  session: Session
  /** Conta com senha: pede a senha antes de apagar (a de rede social não tem). */
  needsPass: boolean
  onDeleted: () => void
  onCancel: () => void
}

/** Confirmação de "Apagar minha conta": diz o que some, o que fica e pede o nome da conta (e a senha). */
export function DeleteAccount({ session, needsPass, onDeleted, onCancel }: Props) {
  const [confirm, setConfirm] = useState('')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const same = confirm.trim().toLowerCase() === session.user

  const erase = async () => {
    setBusy(true)
    setErr(null)
    try {
      await deleteAccount(session, confirm, pass)
      dropNotes(session.user)
      onDeleted()
    } catch (e) {
      setErr(e instanceof AuthError ? 'Sua sessão expirou. Saia da conta, entre de novo e tente outra vez.' : (e as Error).message)
      setBusy(false)
    }
  }

  return (
    <form
      className="account-delete"
      onSubmit={(e) => {
        e.preventDefault()
        if (same && !busy) void erase()
      }}
    >
      <strong>Apagar a conta {session.user}?</strong>
      <p className="small">
        Somem de vez: o login, os decks e a coleção de cartas salvos na nuvem, os amigos, o perfil com suas partidas, suas conquistas e seus pontos no ranking. <b>Não dá para desfazer.</b>
      </p>
      <p className="muted small">Os decks deste navegador continuam aqui. Seu nome continua no histórico de quem jogou com você e nos torneios de que participou.</p>
      <label>
        Digite {session.user} para confirmar
        <input value={confirm} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={24} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {needsPass && (
        <label>
          Sua senha
          <input value={pass} type="password" autoComplete="current-password" onChange={(e) => setPass(e.target.value)} />
        </label>
      )}
      {err && <div className="error">{err}</div>}
      <div className="row">
        <button className="danger-btn" type="submit" disabled={busy || !same || (needsPass && !pass)}>
          {busy ? 'Apagando…' : 'Apagar minha conta'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
