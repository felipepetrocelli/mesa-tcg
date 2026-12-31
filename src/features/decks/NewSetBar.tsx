import { useEffect, useState } from 'react'
import { Icon } from '../../shared/Icon'
import { loadCatalog, loadPackNames } from './cards'
import { loadGameCards } from './useGameCards'
import { ONE_PIECE } from '../../games/current'
import { cardSets, gameSets, markSeen, readSeen, setLabel, unseenSets, type CardSet } from './newCards'

/** Faixa da tela inicial: saiu uma coleção que este jogador ainda não viu. */
export function NewSetBar({ onOpen }: { onOpen: (set: string) => void }) {
  const [sets, setSets] = useState<CardSet[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => {
    let off = false
    const load = ONE_PIECE ? loadCatalog().then(cardSets) : loadGameCards().then(gameSets)
    load
      .then(async (all) => {
        const news = unseenSets(all, readSeen())
        if (!news.length) return
        const n = await loadPackNames()
        if (off) return
        setNames(n)
        setSets(news)
      })
      .catch(() => {})
    return () => {
      off = true
    }
  }, [])
  if (!sets.length) return null
  const done = () => {
    markSeen(sets)
    setSets([])
  }
  const [first] = sets
  const label = (s: CardSet) => [ONE_PIECE && setLabel(s.code), names[s.packId]].filter(Boolean).join(' ')
  const total = sets.reduce((t, s) => t + s.cards.length, 0)
  return (
    <div className="resume-bar new-bar">
      <span>
        {sets.length === 1 ? `Saiu coleção nova: ${label(first)}.` : `Saíram coleções novas: ${sets.map((s) => (ONE_PIECE ? setLabel(s.code) : label(s))).join(', ')}.`}{' '}
        {ONE_PIECE ? `Veja as ${total} cartas e o que trocar nos seus decks.` : `Veja as ${total} cartas.`}
      </span>
      <span className="pending-btns">
        <button
          className="primary"
          onClick={() => {
            done()
            onOpen(first.code)
          }}
        >
          Ver cartas novas
        </button>
        <button className="mini" title="Fechar o aviso" aria-label="Fechar o aviso" onClick={done}>
          <Icon name="close" size={16} />
        </button>
      </span>
    </div>
  )
}
