import { useEffect, useState } from 'react'
import { loadCatalog, type Card } from '../decks/cards'

/** O catálogo de cartas. No modo "Cartas físicas" a tela inicial ainda não o carregou: busca quando `on`. */
export function useCards(byId: Map<string, Card> | undefined, on: boolean): Map<string, Card> {
  const [own, setOwn] = useState<Map<string, Card>>(() => new Map())
  const need = on && !byId?.size
  useEffect(() => {
    if (need) loadCatalog().then((all) => setOwn(new Map(all.map((c) => [c.id, c]))), () => {})
  }, [need])
  return byId?.size ? byId : own
}
