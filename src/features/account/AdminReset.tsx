import { useState } from 'react'
import { call } from './account'
import { CopyButton } from '../../shared/CopyButton'

/** Admin: gera um código temporário para o jogador que perdeu a senha e o código de recuperação. */
export function AdminReset({ token }: { token: string }) {
  const [user, setUser] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [made, setMade] = useState<{ user: string; code: string } | null>(null)

  const create = async () => {
    setBusy(true)
    setErr('')
    setMade(null)
    try {
      setMade(await call<{ user: string; code: string }>('/api/admin/reset', { method: 'POST', token, body: JSON.stringify({ user }) }))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="fb-inbox"
      onSubmit={(e) => {
        e.preventDefault()
        void create()
      }}
    >
      <p className="small">
        Para quem esqueceu a senha e não tem o código de recuperação. Quem receber o código entra na conta, então <b>confirme antes que a conta é mesmo da pessoa</b>.
      </p>
      <input className="fb-contact" value={user} placeholder="Usuário do jogador" maxLength={24} autoComplete="off" onChange={(e) => setUser(e.target.value)} />
      <div className="row">
        <button className="primary" type="submit" disabled={busy || !user.trim()}>
          Gerar código temporário
        </button>
      </div>
      {err && <p className="fb-err">{err}</p>}
      {made && (
        <div className="recovery">
          <span>
            Código de <b>{made.user}</b> (vale 24 horas, uma vez só):
          </span>
          <span className="recovery-code">{made.code}</span>
          <div className="row">
            <CopyButton
              text={`Playmat Live: para criar uma senha nova, abra ${location.origin}, toque em "Entrar / criar conta" e depois em "Esqueci a senha".\nUsuário: ${made.user}\nCódigo: ${made.code}\nVale por 24 horas.`}
            />
          </div>
        </div>
      )}
    </form>
  )
}
