import { Icon } from '../../shared/Icon'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import type { TokenRow, TokenTool } from '../../games/types'
import { DIGITAL_ON } from '../../shared/digital'
import { closeSide } from '../../shared/MobileNav'
import { isAmount, sameTool, toolOf } from './tokens'
import './tokens.css'

export type { TokenTool }
const CHIP_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#ecf0f1']
const COUNTER: TokenTool = { kind: 'count', value: 1, color: '#3498db' }

const signed = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v)}`
const nameOf = (t: TokenRow['tools'][number]) => t.name ?? (t.kind === 'power' ? signed(t.value ?? 0) : t.kind === 'count' ? String(t.value ?? 0) : (t.text ?? ''))

/** Caixa única de marcadores (GameDef.tokens): escolhe o marcador e depois clica em qualquer uma das mesas (a sua ou a do oponente). */
export function TokenBox(p: {
  compact?: boolean
  tool: TokenTool | null
  setTool: (t: TokenTool | null) => void
  myCount: number
  oppCount: number
  onClearMine?: () => void
  onClearOpp?: () => void
}) {
  const [text, setText] = useState('')
  const choose = (t: TokenTool | null) => {
    p.setTool(t)
    // Só com cartas físicas o próximo toque é sempre no vídeo, que a gaveta do celular cobre.
    if (t && !ONE_PIECE) closeSide()
  }
  const pick = (t: TokenTool) => choose(sameTool(p.tool, t) ? null : t)
  const sel = (t: TokenTool) => (sameTool(p.tool, t) ? 'sel' : '')

  const button = (t: TokenRow['tools'][number], i: number) => {
    const tool = toolOf(t)
    const on = sel(tool)
    const props = { 'aria-pressed': !!on, title: t.hint, onClick: () => pick(tool) }
    if (t.kind === 'power' || (t.kind === 'count' && t.step)) {
      const minus = (t.value ?? 0) < 0
      return <button key={i} {...props} className={`${t.kind === 'power' ? 'tk-power' : 'tk-amount'} ${minus ? 'neg' : ''} ${on}`} style={t.kind === 'count' && !minus ? { background: t.color } : undefined}>{nameOf(t)}</button>
    }
    return <button key={i} {...props} className={`tk-label ${on}`} style={t.color ? { background: t.color, borderColor: t.color } : undefined}>{nameOf(t)}</button>
  }
  const line = (r: TokenRow, i: number, after?: ReactNode) => (
    <div key={i} className="tb-group" role="group" aria-label={r.title}>
      {r.title && <span className="tb-title">{r.title}</span>}
      <div className="tb-row">
        {r.tools.map(button)}
        {r.title && r.free && <FreeValue row={r} setTool={choose} />}
      </div>
      {(after || (!r.title && r.free)) && (
        <div className="tb-row">
          {!r.title && r.free && <FreeValue row={r} setTool={choose} />}
          {after}
        </div>
      )}
    </div>
  )
  const counter = (
    <button className={sel(COUNTER)} onClick={() => pick(COUNTER)} title="Contador: clique nele para somar (Shift para diminuir)">
      <Icon name="tag" size={16} /> Contador
    </button>
  )
  const chips = (
    <div className="tb-row">
      {CHIP_COLORS.map((c) => (
        <button key={c} className={`tk-chip ${sel({ kind: 'chip', color: c })}`} style={{ background: c }} title="Ficha" aria-label="Ficha" onClick={() => pick({ kind: 'chip', color: c })} />
      ))}
      {!ONE_PIECE && counter}
    </div>
  )
  const free = (
    <div className="tb-row">
      <input
        className="tk-input"
        placeholder="Texto…"
        maxLength={24}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) choose({ kind: 'label', text: text.trim() })
        }}
      />
      {!ONE_PIECE && text.trim() && (
        <button className="tk-label" onClick={() => choose({ kind: 'label', text: text.trim() })}>
          Usar texto
        </button>
      )}
    </div>
  )
  const [first, ...rest] = G.tokens
  return (
    <div className={`token-box ${ONE_PIECE ? '' : 'by-game'} ${p.compact ? 'compact' : ''}`}>
      {ONE_PIECE ? (
        <>
          {line(first, 0, counter)}
          {chips}
          {rest.map((r, i) => line(r, i))}
          {free}
        </>
      ) : (
        <>
          {G.tokens.filter((r) => !r.more).map((r, i) => line(r, i))}
          <details className="tb-more">
            <summary>Mais marcadores</summary>
            {G.tokens.filter((r) => r.more).map((r, i) => line(r, i))}
            <div className="tb-group" role="group" aria-label="Fichas e texto livre">
              <span className="tb-title">Fichas e texto livre</span>
              {chips}
              {free}
            </div>
          </details>
          {p.tool && createPortal(<InHand tool={p.tool} onCancel={() => p.setTool(null)} />, document.body)}
        </>
      )}
      <div className="tb-hint muted small" hidden={p.compact && !p.tool}>
        {DIGITAL_ON && ONE_PIECE
          ? p.tool
            ? 'Clique numa carta digital (poder muda o valor; texto e fichas viram etiqueta) ou na câmera. Shift: vários. Esc cancela.'
            : 'Escolha um marcador e clique numa carta (sua ou do oponente) ou na câmera. Clique numa etiqueta da carta para tirar.'
          : p.tool
            ? 'Agora clique na carta, no seu vídeo ou no do oponente. Shift: vários. Esc cancela.'
            : ONE_PIECE
              ? 'Escolha um marcador e clique na câmera, em cima de uma carta sua ou do oponente.'
              : 'Escolha um marcador e clique na carta, no vídeo. Arraste para mover; clique duplo tira. O dano some quando chega a 0.'}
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

/** Celular: o marcador escolhido, no alto da tela, porque a caixa fica escondida na gaveta. */
function InHand({ tool, onCancel }: { tool: TokenTool; onCancel: () => void }) {
  const minus = isAmount(tool) && (tool.value ?? 0) < 0
  return (
    <div className="tool-chip" role="status">
      <span>Clique na carta:</span>
      <b className={tool.kind === 'chip' ? 'dot' : ''} style={{ background: minus ? '#1e5e3a' : (tool.color ?? '#7a5c14') }}>
        {tool.kind === 'chip' ? '' : nameOf(tool).replace('-', '−')}
      </b>
      <button title="Cancelar" aria-label="Cancelar" onClick={onCancel}>
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}

/** Qualquer valor, com o jeito do primeiro marcador da linha: poder ou dano. */
function FreeValue({ row, setTool }: { row: TokenRow; setTool: (t: TokenTool | null) => void }) {
  const [raw, setRaw] = useState('')
  const base = toolOf(row.tools[0])
  const power = base.kind === 'power'
  const v = Math.round(Number(raw)) || 0
  const use = () => v !== 0 && setTool({ ...base, value: v })
  return (
    <>
      <input
        className="tk-input tk-num"
        type="number"
        step={power ? 1000 : base.step}
        placeholder={row.free}
        title={power ? 'Qualquer valor de poder, ex.: -5000 ou 4000. Enter para escolher.' : 'Qualquer valor. Com menos na frente, tira. Enter para escolher.'}
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') use()
        }}
      />
      {v !== 0 && (
        <button className={power ? 'tk-power' : `tk-amount ${v < 0 ? 'neg' : ''}`} style={!power && v > 0 ? { background: base.color } : undefined} onClick={use}>
          Usar {power || v < 0 ? signed(v) : v}
        </button>
      )}
    </>
  )
}
