import { useMemo, useState } from 'react'
import type { Card } from './cards'
import { collectionText, type Cards, type ListFormat } from './collection'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import './export-list.css'

type Props = { owned: Cards; byId: Map<string, Card>; onClose: () => void }

const FORMATS: [ListFormat, string][] = [
  ['name', 'Só o nome'],
  ['both', 'Nome e código'],
  ['code', 'Só o código'],
]

/** Coleção em texto ("3 Nami", uma carta por linha) para colar em outro site ou guardar. */
export function ExportList({ owned, byId, onClose }: Props) {
  const [format, setFormat] = useState<ListFormat>('name')
  const text = useMemo(() => collectionText(owned, (id) => byId.get(id)?.name, format), [owned, byId, format])

  const download = () => {
    const a = document.createElement('a')
    // Quebra de linha do Windows: abre certo em qualquer editor.
    a.href = URL.createObjectURL(new Blob([text.replaceAll('\n', '\r\n')], { type: 'text/plain;charset=utf-8' }))
    a.download = 'minha-colecao.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }

  return (
    <Dialog title="Exportar coleção" icon="download" className="export-list" onClose={onClose}>
      <div className="row">
        {FORMATS.map(([id, label]) => (
          <button key={id} className={`chip ${format === id ? 'on' : ''}`} aria-pressed={format === id} onClick={() => setFormat(id)}>
            {label}
          </button>
        ))}
      </div>
      <textarea readOnly rows={12} value={text} aria-label="Lista da coleção" onFocus={(e) => e.target.select()} />
      {format === 'name' && <p className="muted small">Cartas diferentes com o mesmo nome ficam somadas na mesma linha. Se o outro site aceitar, use “Nome e código”.</p>}
      <div className="row">
        {/* A chave zera o "Copiado" quando a lista muda. */}
        <CopyButton key={text} text={text} label="Copiar lista" className="primary" />
        <button onClick={download}>
          <Icon name="download" size={15} /> Baixar arquivo .txt
        </button>
      </div>
    </Dialog>
  )
}
