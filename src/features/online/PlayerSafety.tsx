import { Dialog } from '../../shared/Dialog'
import { useCallback, useEffect, useState } from 'react'
import { CHAT_REASONS, PLAYER_REASONS, REASONS, type Block, type Reason } from '../../../shared/reports'
import { Icon } from '../../shared/Icon'
import { BASE, type Session } from '../account/account'
import { block, getBlocks, lastQuick, report, unblock, type Target } from './safety'

/** Janela "Denunciar ou bloquear". `onDone` recebe o que aconteceu e se o jogador foi bloqueado (na partida, bloquear também sai da sala). */
export function SafetyDialog({ target, inGame, onClose, onDone }: { target: Target; inGame?: boolean; onClose: () => void; onDone: (text: string, blocked: boolean) => void }) {
  // Numa sala por código, só dá para bloquear quem entrou com conta.
  const canBlock = !!(target.qid || target.acc)
  const [reason, setReason] = useState<Reason | null>(null)
  const [text, setText] = useState('')
  const [also, setAlso] = useState(canBlock)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)

  const run = async (withReport: boolean, withBlock: boolean) => {
    setBusy(true)
    setErr('')
    try {
      if (withReport && !sent) {
        await report(target, reason!, text)
        setSent(true)
      }
      if (withBlock) await block(target)
      onDone([withReport && 'Denúncia enviada, obrigado.', withBlock && `${target.name} foi bloqueado.`].filter(Boolean).join(' '), withBlock)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Dialog className="safety-dialog" overlayClass="safety" icon="report" title={`Denunciar ou bloquear ${target.name}`} onClose={onClose}>
        <fieldset className="safety-reasons" disabled={sent}>
          <legend>O que aconteceu?</legend>
          {(target.msg ? CHAT_REASONS : PLAYER_REASONS).map((r) => (
            <label key={r}>
              <input type="radio" name="safety-reason" checked={reason === r} onChange={() => setReason(r)} /> {REASONS[r]}
            </label>
          ))}
        </fieldset>
        <textarea className="fb-text" rows={3} maxLength={2000} value={text} disabled={sent} onChange={(e) => setText(e.target.value)} placeholder={reason === 'outro' ? 'Conte o que aconteceu' : 'Conte mais, se quiser'} />
        {canBlock ? (
          <label className="safety-also">
            <input type="checkbox" checked={also} onChange={(e) => setAlso(e.target.checked)} /> Bloquear também{inGame ? ' e sair da partida' : ''}
          </label>
        ) : (
          <p className="small muted">Este jogador entrou sem conta numa sala por código, então não dá para bloquear. Para não jogar com ele de novo, não mande outro código.</p>
        )}
        <p className="small muted">
          {target.msg
            ? 'O recado vai junto na denúncia, para quem cuida do app. Quem você bloqueia não cai mais com você na Partida rápida, não pode mandar convites nem decks, e os recados dessa pessoa nos grupos somem para você. Ela não recebe aviso da denúncia nem do bloqueio.'
            : `${canBlock ? 'Quem você bloqueia não cai mais com você na Partida rápida, não vê a sua sala na lista e não pode mandar convites nem decks. ' : ''}O jogador não recebe aviso da denúncia nem do bloqueio. A partida não é gravada, então o seu relato ajuda.`}
        </p>
        {err && <p className="fb-err">{sent ? `A denúncia foi enviada, mas o bloqueio falhou: ${err}` : err}</p>}
        <div className="safety-btns">
          <button className="primary" disabled={busy || !reason || (sent && !also) || (reason === 'outro' && text.trim().length < 5)} onClick={() => void run(true, also)}>
            {sent ? 'Tentar bloquear de novo' : also ? 'Denunciar e bloquear' : 'Enviar denúncia'}
          </button>
          {canBlock && !sent && (
            <button disabled={busy} onClick={() => void run(false, true)}>
              Só bloquear
            </button>
          )}
        </div>
    </Dialog>
  )
}

/** Tela inicial: último oponente da Partida rápida ou das salas abertas e a lista de bloqueados. */
export function BlockedPanel({ session }: { session: Session | null }) {
  const [list, setList] = useState<Block[]>([])
  const [target, setTarget] = useState<Target | null>(null)
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const last = lastQuick()
  const load = useCallback(() => void getBlocks().then(setList), [])
  useEffect(load, [load, session])
  if (BASE === null || (!session && !last && !list.length)) return null

  const add = async () => {
    const acc = name.trim()
    if (!acc) return
    try {
      await block({ acc, name: acc })
      setName('')
      setMsg(`${acc} foi bloqueado.`)
      load()
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const remove = async (b: Block) => {
    try {
      await unblock(b)
      setMsg(`${b.user ?? b.name} foi desbloqueado.`)
      load()
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  return (
    <details className="friends blocked">
      <summary><Icon name="block" size={18} /> Bloquear ou denunciar{list.length ? ` (${list.length} bloqueado${list.length > 1 ? 's' : ''})` : ''}</summary>
      {last && (
        <div className="bl-last">
          <span>
            Último oponente achado pelo app: <b>{last.name}</b>
          </span>
          <button className="mini" onClick={() => setTarget(last)}>
            Denunciar ou bloquear
          </button>
        </div>
      )}
      {session && (
        <div className="fr-add row">
          <input value={name} maxLength={24} placeholder="Nome da conta para bloquear" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
          <button onClick={() => void add()} disabled={!name.trim()}>
            Bloquear
          </button>
        </div>
      )}
      {list.length ? (
        <ul className="fr-list">
          {list.map((b) => (
            <li key={b.id}>
              <span className="fr-name">
                {b.name}
                {b.user ? b.user !== b.name.toLowerCase() && <span className="muted"> (conta {b.user})</span> : <span className="muted"> (sem conta)</span>}
              </span>
              <button className="mini" onClick={() => void remove(b)}>
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <span className="muted small">Ninguém bloqueado.</span>
      )}
      {msg && <span className="small fr-msg">{msg}</span>}
      {target && (
        <SafetyDialog
          target={target}
          onClose={() => setTarget(null)}
          onDone={(t) => {
            setTarget(null)
            setMsg(t)
            load()
          }}
        />
      )}
    </details>
  )
}
