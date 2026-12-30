import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import type { Token } from '../../shared/types'
import { DIGITAL_ON } from '../../shared/digital'

export type TokenTool = Omit<Token, 'id' | 'x' | 'y'>
export const CHIP_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#ecf0f1']

/** Caixa única de marcadores: escolhe o marcador e depois clica em qualquer uma das mesas (a sua ou a do oponente). */
export function TokenBox(p: {
  compact?: boolean
  tool: TokenTool | null
  setTool: (t: TokenTool | null) => void
  myCount: number
  oppCount: number
  onClearMine?: () => void
  onClearOpp?: () => void
}) {
  const [pow, setPow] = useState('')
  const [text, setText] = useState('')
  const powV = Math.round(Number(pow))
  const sel = (t: TokenTool) => (p.tool && JSON.stringify(p.tool) === JSON.stringify(t) ? 'sel' : '')
  const pick = (t: TokenTool) => p.setTool(sel(t) ? null : t)
  return (
    <div className={`token-box ${p.compact ? 'compact' : ''}`}>
      <div className="tb-row">
        {[1000, 2000, 3000, -1000, -2000, -3000].map((v) => (
          <button key={v} className={`tk-power ${v < 0 ? 'neg' : ''} ${sel({ kind: 'power', value: v })}`} onClick={() => pick({ kind: 'power', value: v })}>
            {v > 0 ? '+' : '−'}
            {Math.abs(v)}
          </button>
        ))}
      </div>
      <div className="tb-row">
        <input
          className="tk-input tk-num"
          type="number"
          step={1000}
          placeholder="Poder ±…"
          title="Qualquer valor de poder, ex.: -5000 ou 4000. Enter para escolher."
          value={pow}
          onChange={(e) => setPow(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && powV) p.setTool({ kind: 'power', value: powV })
          }}
        />
        {pow !== '' && powV !== 0 && (
          <button className="tk-power" onClick={() => p.setTool({ kind: 'power', value: powV })}>
            Usar {powV > 0 ? '+' : '−'}
            {Math.abs(powV)}
          </button>
        )}
        <button className={sel({ kind: 'count', value: 1, color: '#3498db' })} onClick={() => pick({ kind: 'count', value: 1, color: '#3498db' })} title="Contador: clique nele para somar (Shift para diminuir)">
          <Icon name="tag" size={16} /> Contador
        </button>
      </div>
      <div className="tb-row">
        {CHIP_COLORS.map((c) => (
          <button key={c} className={`tk-chip ${sel({ kind: 'chip', color: c })}`} style={{ background: c }} title="Ficha" onClick={() => pick({ kind: 'chip', color: c })} />
        ))}
      </div>
      <div className="tb-row">
        {['Bloqueador', 'Rush', 'Não ataca', 'Congelado'].map((t) => (
          <button key={t} className={`tk-label ${sel({ kind: 'label', text: t })}`} onClick={() => pick({ kind: 'label', text: t })}>
            {t}
          </button>
        ))}
      </div>
      <div className="tb-row">
        <input
          className="tk-input"
          placeholder="Texto…"
          maxLength={24}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) p.setTool({ kind: 'label', text: text.trim() })
          }}
        />
        {text.trim() && (
          <button className="tk-label" onClick={() => p.setTool({ kind: 'label', text: text.trim() })}>
            Usar
          </button>
        )}
      </div>
      <div className="tb-hint muted small" hidden={p.compact && !p.tool}>
        {DIGITAL_ON
          ? p.tool
            ? 'Clique numa carta digital (poder muda o valor; texto e fichas viram etiqueta) ou na câmera. Shift: vários. Esc cancela.'
            : 'Escolha um marcador e clique numa carta (sua ou do oponente) ou na câmera. Clique numa etiqueta da carta para tirar.'
          : p.tool
            ? 'Clique na câmera, em cima da carta. Shift: vários. Esc cancela.'
            : 'Escolha um marcador e clique na câmera, em cima de uma carta sua ou do oponente.'}
      </div>
      {(p.myCount > 0 || p.oppCount > 0) && (
        <div className="tb-row">
          {p.myCount > 0 && p.onClearMine && <button onClick={p.onClearMine}><Icon name="trash" size={16} /> Limpar minha mesa</button>}
          {p.oppCount > 0 && p.onClearOpp && <button onClick={p.onClearOpp}><Icon name="trash" size={16} /> Limpar mesa do oponente</button>}
        </div>
      )}
    </div>
  )
}
