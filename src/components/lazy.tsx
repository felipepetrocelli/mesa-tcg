import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react'

/** Telas abertas só de vez em quando: baixadas na primeira vez que aparecem, para o app abrir mais rápido no celular. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function later<T extends ComponentType<any>>(load: () => Promise<T>) {
  const L = lazy(() => load().then((c) => ({ default: c })))
  return function Later(p: ComponentProps<T>) {
    return (
      <Suspense fallback={<div className="lazy-wait">Carregando…</div>}>
        <L {...p} />
      </Suspense>
    )
  }
}

export const DeckBuilder = later(() => import('./DeckBuilder').then((m) => m.DeckBuilder))
export const CollectionView = later(() => import('./CollectionView').then((m) => m.CollectionView))
export const SoloPractice = later(() => import('./SoloPractice').then((m) => m.SoloPractice))
export const TourneyView = later(() => import('./TourneyView').then((m) => m.TourneyView))
export const RankingView = later(() => import('./RankingView').then((m) => m.RankingView))
export const GoalsView = later(() => import('./GoalsView').then((m) => m.GoalsView))
export const HistoryView = later(() => import('./HistoryView').then((m) => m.HistoryView))
export const SharedReplay = later(() => import('./HistoryView').then((m) => m.SharedReplay))
export const SpectatorView = later(() => import('./SpectatorView').then((m) => m.SpectatorView))
