import { useState } from 'react'
import type { Card } from './cards'
import { collectionLines, type Cards, type DeckProgress } from './collection'
import { priceUrl } from './shop'
import { loadPrices, money, parsePrice, savePrices, shoppingTotal, type Price } from './shopping'
import { CardImg } from '../../shared/CardImg'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import './shopping-list.css'

type Props = { missing: DeckProgress['missing']; owned: Cards; byId: Map<string, Card>; onChange: (c: Cards) => void; onClose: () => void }

/** Lista de compras de um deck: só o que falta, com o preço que o jogador anota, o total e a lista para colar na Liga. */
export function ShoppingList({ missing, owned, byId, onChange, onClose }: Props) {
  const [prices, setPrices] = useState(loadPrices)
  const { cents, unpriced } = shoppingTotal(missing, prices)
  const copies = missing.reduce((a, m) => a + m.n, 0)
  const setPrice = (id: string, c: number | null) => {
    // Lê de novo: outra aba pode ter anotado preços.
    const next = loadPrices()
    if (c == null) delete next[id]
    else next[id] = { c, at: Date.now() }
    savePrices(next)
    setPrices(next)
  }
  // Um deck tem no máximo 51 cartas diferentes: cabe sempre numa colagem só (LIGA_MAX).
  const liga = collectionLines(Object.fromEntries(missing.map((m) => [m.id, m.n])), byId, 'liga').join('\n')
  const codes = missing.map((m) => `${m.n}x ${m.id} ${byId.get(m.id)?.name ?? ''}`.trim()).join('\n')

  return (
    <Dialog title="Lista de compras" icon="tag" className="shop-list" onClose={onClose}>
      <p className="muted small">Clique em “Ver preço” para abrir a carta na Liga One Piece e anote aqui quanto custa cada uma. Os preços ficam guardados neste navegador e valem para todos os decks.</p>
      <ul className="shop-rows">
        {missing.map((m) => {
          const c = byId.get(m.id)
          const name = c?.name ?? m.id
          const p = prices[m.id]
          return (
            <li key={m.id} className="shop-row" data-card-id={m.id}>
              <CardImg id={m.id} alt="" card={c} />
              <span className="shop-name">
                <strong title={name}>
                  {m.n}x <span translate="no">{name}</span>
                </strong>
                <small className="muted">{m.id}</small>
                <a className="col-price" href={priceUrl(m.id)} target="_blank" rel="noopener noreferrer" title={`Ver o preço de ${name} na Liga One Piece`}>
                  Ver preço
                </a>
              </span>
              <PriceField price={p} label={`Preço de cada ${name}, em reais`} onPrice={(v) => setPrice(m.id, v)} />
              <span className="shop-sub">{p ? `R$ ${money(p.c * m.n)}` : '—'}</span>
              <button className="small-btn" title={`Marcar ${name} como comprada: entra na coleção e sai da lista`} onClick={() => onChange({ [m.id]: (owned[m.id] ?? 0) + m.n })}>
                Comprei
              </button>
            </li>
          )
        })}
      </ul>
      <div className="shop-total" aria-live="polite">
        <span>
          Total de {copies === 1 ? '1 carta' : `${copies} cartas`}: <b>R$ {money(cents)}</b>
        </span>
        {unpriced > 0 && <small>{unpriced === 1 ? 'Falta anotar o preço de 1 carta' : `Falta anotar o preço de ${unpriced} cartas diferentes`}</small>}
      </div>
      <div className="row">
        <CopyButton key={liga} text={liga} label="Copiar para a Liga One Piece" className="primary" />
        <CopyButton key={codes} text={codes} label="Copiar com os códigos" className="" />
      </div>
      <p className="muted small">A lista da Liga leva só o nome da carta: antes de comprar, confira o código de cada uma. O frete não entra no total.</p>
    </Dialog>
  )
}

function PriceField({ price, label, onPrice }: { price?: Price; label: string; onPrice: (cents: number | null) => void }) {
  const [text, setText] = useState(price ? money(price.c) : '')
  const bad = !!text.trim() && parsePrice(text) == null
  return (
    <span className="shop-price">
      <label>
        R$
        <input
          value={text}
          inputMode="decimal"
          placeholder="0,00"
          aria-label={label}
          aria-invalid={bad}
          onChange={(e) => {
            setText(e.target.value)
            onPrice(parsePrice(e.target.value))
          }}
          onBlur={() => {
            const c = parsePrice(text)
            if (c != null) setText(money(c))
          }}
        />
      </label>
      <small className={bad ? 'shop-bad' : 'muted'}>{bad ? 'Use só números, como 12,50' : price ? `anotado em ${new Date(price.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : 'cada uma'}</small>
    </span>
  )
}
