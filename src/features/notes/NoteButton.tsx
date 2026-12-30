import { useState } from 'react'
import { createPortal } from 'react-dom'
import { baseId, notesFor } from '../../../shared/notes'
import { Icon } from '../../shared/Icon'
import { ONE_PIECE } from '../../games/current'
import type { Card } from '../decks/cards'
import { NotesDialog, type NotesAt } from './NotesDialog'
import { useNotes } from './noteStore'
import './notes.css'

type Props = { at: NotesAt & { foe: string }; byId: Map<string, Card>; leaders?: string[]; /** Só o ícone. */ compact?: boolean }

/** Abre as anotações contra um Líder. */
export function NoteButton({ at, byId, leaders, compact }: Props) {
  const [open, setOpen] = useState(false)
  const has = notesFor(useNotes().notes, at.foe, at.mine).length > 0
  const label = has ? 'Ver anotações' : 'Anotar'
  return (
    <>
      <button className={`nt-open${has ? ' has' : ''}`} onClick={() => setOpen(true)} title={ONE_PIECE ? 'O que funcionou contra este Líder' : 'O que funcionou contra este deck'} aria-label={compact ? label : undefined}>
        <Icon name="pencil" size={16} /> {!compact && label}
      </button>
      {open && <NotesDialog at={at} byId={byId} leaders={leaders} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Antes de jogar: o texto das anotações que valem para este confronto (a geral e a do meu Líder). */
export function NotePeek(p: Props) {
  const { foe, mine = '' } = p.at
  const list = notesFor(useNotes().notes, foe, mine).filter((n) => !n.mine || n.mine === baseId(mine))
  return (
    <div className="nt-peek">
      <div className="nt-peek-head">
        <strong className="small">
          Contra <span translate="no">{p.byId.get(baseId(foe))?.name ?? foe}</span>
        </strong>
        <NoteButton {...p} />
      </div>
      {list.map((n) => (
        <p key={n.mine} className="small" translate="no">
          {n.text.trim()}
        </p>
      ))}
    </div>
  )
}

/** Começo da partida: lembra que há anotações contra este Líder. Some ao abrir ou fechar. */
export function NoteReminder({ at, byId, leaders }: Props) {
  const [step, setStep] = useState<'ask' | 'read' | 'done'>('ask')
  const has = notesFor(useNotes().notes, at.foe, at.mine).some((n) => !n.mine || n.mine === baseId(at.mine ?? ''))
  if (step === 'read') return <NotesDialog at={at} byId={byId} leaders={leaders} onClose={() => setStep('done')} />
  if (step === 'done' || !has) return null
  return createPortal(
    <div className="nt-bar" role="status">
      <span>
        <Icon name="pencil" size={16} /> Você tem anotações contra <strong translate="no">{byId.get(baseId(at.foe))?.name ?? at.foe}</strong>.
      </span>
      <button className="primary" onClick={() => setStep('read')}>
        Rever
      </button>
      <button onClick={() => setStep('done')} title="Fechar o aviso" aria-label="Fechar o aviso">
        <Icon name="close" size={16} />
      </button>
    </div>,
    document.body,
  )
}
