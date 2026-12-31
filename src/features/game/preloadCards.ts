import { useEffect } from 'react'
import { englishImg } from '../decks/cards'
import type { VState } from './virtual'

/**
 * Baixa antes as fotos do meu deck, uma por vez, para a carta não aparecer vazia quando é comprada.
 * São uns 4 MB por deck: só no Wi-Fi ou no cabo. O navegador que não informa o tipo de rede (iPhone, PC com Firefox) fica de fora.
 */
export function usePreloadCards(s: VState | null) {
  const key = s ? [...new Set([...s.hand, ...s.deck, ...s.life].map((c) => c.id))].sort().join() : ''
  const deck = s?.deckName
  useEffect(() => {
    const net = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection
    if (!key || !net || net.saveData || !['wifi', 'ethernet'].includes(net.type ?? '')) return
    let stop = false
    const ids = key.split(',')
    const next = () => {
      const id = ids.shift()
      if (stop || !id) return
      const im = new Image()
      im.referrerPolicy = 'no-referrer'
      im.fetchPriority = 'low'
      im.onload = im.onerror = next
      im.src = englishImg(id) ?? ''
    }
    // Deixa a mão e a mesa carregarem primeiro.
    const t = setTimeout(next, 1500)
    return () => {
      stop = true
      clearTimeout(t)
    }
    // A lista muda a cada carta comprada; o deck, não.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, !!s])
}
