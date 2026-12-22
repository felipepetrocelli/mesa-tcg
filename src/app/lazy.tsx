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

export const DeckBuilder = later(() => import('../features/decks/DeckBuilder').then((m) => m.DeckBuilder))
export const CollectionView = later(() => import('../features/decks/CollectionView').then((m) => m.CollectionView))
export const SoloPractice = later(() => import('../features/game/SoloPractice').then((m) => m.SoloPractice))
export const TrainView = later(() => import('../features/game/TrainView').then((m) => m.TrainView))
export const TourneyView = later(() => import('../features/tourney/TourneyView').then((m) => m.TourneyView))
export const LeagueView = later(() => import('../features/league/LeagueView').then((m) => m.LeagueView))
export const RankingView = later(() => import('../features/profile/RankingView').then((m) => m.RankingView))
export const GoalsView = later(() => import('../features/goals/GoalsView').then((m) => m.GoalsView))
export const ShareStory = later(() => import('../features/share/ShareStory').then((m) => m.ShareStory))
export const HistoryView = later(() => import('../features/game/HistoryView').then((m) => m.HistoryView))
export const Replay = later(() => import('../features/game/HistoryView').then((m) => m.Replay))
export const SharedReplay = later(() => import('../features/game/HistoryView').then((m) => m.SharedReplay))
export const SpectatorView = later(() => import('../features/online/SpectatorView').then((m) => m.SpectatorView))
