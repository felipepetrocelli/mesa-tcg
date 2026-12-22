import { Icon } from '../../shared/Icon'
import { tr } from '../../i18n'
import { CopyButton } from '../../shared/CopyButton'

/** Mostra o código de recuperação recém-criado (aparece só esta vez). */
export function RecoveryCode({ user, code, onDone }: { user: string; code: string; onDone: () => void }) {
  return (
    <div className="recovery">
      <strong><Icon name="key" size={16} /> Guarde seu código de recuperação</strong>
      <span className="recovery-code">{code}</span>
      <p className="small">Com ele você cria uma senha nova se esquecer a sua. Ele aparece só agora: tire um print ou cole nas suas anotações, e não mande para ninguém.</p>
      <div className="row">
        <CopyButton text={tr(`Playmat Live\nUsuário: ${user}\nCódigo de recuperação: ${code}`)} />
        <button className="small-btn primary" onClick={onDone}>
          Já guardei
        </button>
      </div>
    </div>
  )
}
