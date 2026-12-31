import { lazy, Suspense } from 'react'
import { ONE_PIECE } from '../../games/current'
import type { BuilderProps } from './OnePieceDeckBuilder'

/** Montador do jogo escolhido. Cada jogador baixa só o do jogo dele. */
const Builder = lazy(() =>
  ONE_PIECE ? import('./OnePieceDeckBuilder').then((m) => ({ default: m.OnePieceDeckBuilder })) : import('./GameDeckBuilder').then((m) => ({ default: m.GameDeckBuilder })),
)

export function DeckBuilder(p: BuilderProps) {
  return (
    <Suspense fallback={<div className="lazy-wait">Carregando…</div>}>
      <Builder {...p} />
    </Suspense>
  )
}
