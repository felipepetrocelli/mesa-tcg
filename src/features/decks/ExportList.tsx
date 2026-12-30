import { useMemo, useState } from 'react'
import { ONE_PIECE } from '../../games/current'
import { cardTag, type Card } from './cards'
import { collectionLines, taggedLines, LIGA_MAX, type Cards, type ListFormat } from './collection'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import './export-list.css'

type Props = { owned: Cards; byId: Map<string, Card>; onClose: () => void }

const FORMATS: [ListFormat, string][] = [
  ...(ONE_PIECE ? [['liga', 'Liga One Piece'] as [ListFormat, string]] : []),
  ['name', 'Só o nome'],
  ['both', 'Nome e código'],
  ['code', 'Só o código'],
]

/** Coleção em texto (uma carta por linha) para colar em outro site ou guardar: "3 Nami" ou, nos outros jogos, "4 Nest Ball SVI 181". */
export function ExportList({ owned, byId, onClose }: Props) {
  const [format, setFormat] = useState<ListFormat>(ONE_PIECE ? 'liga' : 'both')
  const [part, setPart] = useState(0)
  const lines = useMemo(() => (ONE_PIECE ? collectionLines(owned, byId, format) : taggedLines(owned, byId, format, cardTag)), [owned, byId, format])
  const parts = format === 'liga' ? Math.ceil(lines.length / LIGA_MAX) : 1
  const text = (parts > 1 ? lines.slice(part * LIGA_MAX, (part + 1) * LIGA_MAX) : lines).join('\n')

  const download = () => {
    const a = document.createElement('a')
    // Quebra de linha do Windows: abre certo em qualquer editor.
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
    a.download = 'minha-colecao.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }

  return (
    <Dialog title="Exportar coleção" icon="download" className="export-list" onClose={onClose}>
      <div className="row">
        {FORMATS.map(([id, label]) => (
          <button key={id} className={`chip ${format === id ? 'on' : ''}`} aria-pressed={format === id} onClick={() => (setFormat(id), setPart(0))}>
            {label}
          </button>
        ))}
      </div>
      {parts > 1 && (
        <>
          <p className="muted small">A Liga aceita até {LIGA_MAX} linhas de cada vez: copie e cole uma parte por vez.</p>
          <div className="row">
            {Array.from({ length: parts }, (_, i) => (
              <button key={i} className={`chip ${part === i ? 'on' : ''}`} aria-pressed={part === i} onClick={() => setPart(i)}>
                Parte {i + 1}
              </button>
            ))}
          </div>
        </>
      )}
      <textarea readOnly rows={12} value={text} aria-label="Lista da coleção" onFocus={(e) => e.target.select()} />
      {format === 'liga' && (
        <p className="muted small">No site da Liga, cole em “Cadastrar por meio de Lista”. A lista não diz a coleção de cada carta: confira a edição lá.</p>
      )}
      {format === 'name' && <p className="muted small">Cartas diferentes com o mesmo nome ficam somadas na mesma linha. Se o outro site aceitar, use “Nome e código”.</p>}
      <div className="row">
        {/* A chave zera o "Copiado" quando a lista muda. */}
        <CopyButton key={text} text={text} label={parts > 1 ? `Copiar parte ${part + 1}` : 'Copiar lista'} className="primary" />
        <button onClick={download}>
          <Icon name="download" size={15} /> Baixar arquivo .txt
        </button>
      </div>
    </Dialog>
  )
}
