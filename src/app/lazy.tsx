import { lazy, Suspense, useState, type ComponentProps, type ComponentType } from 'react'
import type { Daily } from '../features/game/daily'
import type { Drills } from '../data/lessons/types'
import type { LessonsProps } from '../features/lessons/LessonsView'
import { LANG } from '../i18n'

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
export const NewCardsView = later(() => import('../features/decks/NewCardsView').then((m) => m.NewCardsView))
export const SoloPractice = later(() => import('../features/game/SoloPractice').then((m) => m.SoloPractice))
export const TrainView = later(() => import('../features/game/TrainView').then((m) => m.TrainView))
export const SealedView = later(() => import('../features/sealed/SealedView').then((m) => m.SealedView))
export const TourneyView = later(() => import('../features/tourney/TourneyView').then((m) => m.TourneyView))
export const LeagueView = later(() => import('../features/league/LeagueView').then((m) => m.LeagueView))
export const MeetupDialog = later(() => import('../features/online/MeetupDialog').then((m) => m.MeetupDialog))
export const GroupView = later(() => import('../features/group/GroupView').then((m) => m.GroupView))
export const RankingView = later(() => import('../features/profile/RankingView').then((m) => m.RankingView))
export const ShareProfile = later(() => import('../features/profile/ShareProfile').then((m) => m.ShareProfile))
export const PlayerView = later(() => import('../features/profile/PlayerView').then((m) => m.PlayerView))
export const MetaView = later(() => import('../features/meta/MetaView').then((m) => m.MetaView))
export const HighlightsView = later(() => import('../features/highlights/HighlightsView').then((m) => m.HighlightsView))
export const NominateDialog = later(() => import('../features/highlights/NominateDialog').then((m) => m.NominateDialog))
export const LookView = later(() => import('../features/profile/LookView').then((m) => m.LookView))
export const GoalsView = later(() => import('../features/goals/GoalsView').then((m) => m.GoalsView))
export const ShareStory = later(() => import('../features/share/ShareStory').then((m) => m.ShareStory))
export const ChallengesView = later(() => import('../features/challenges/ChallengesView').then((m) => m.ChallengesView))
export const FriendPuzzle = later(() => import('../features/challenges/FriendPuzzle').then((m) => m.FriendPuzzle))
export const HistoryView = later(() => import('../features/game/HistoryView').then((m) => m.HistoryView))
export const Replay = later(() => import('../features/game/HistoryView').then((m) => m.Replay))
export const SharedReplay = later(() => import('../features/game/HistoryView').then((m) => m.SharedReplay))
export const SpectatorView = later(() => import('../features/online/SpectatorView').then((m) => m.SpectatorView))
export const LessonPuzzle = later(() => import('../features/lessons/LessonPuzzle').then((m) => m.LessonPuzzle))
/** Aulas por líder: o texto baixa só no idioma do app. */
export const LessonsView = later(async () => {
  const [{ LessonsView: View }, { default: texts }, { default: drills }] = await Promise.all([import('../features/lessons/LessonsView'), LANG === 'en' ? import('../data/lessons/en') : import('../data/lessons/pt'), import('../data/lessonDrills.json')])
  return (p: LessonsProps) => <View {...p} texts={texts} drills={drills as unknown as Record<string, Drills>} />
})
export const LiveDialog = later(() => import('../features/live/LiveDialog').then((m) => m.LiveDialog))
export const PhoneCamView = later(() => import('../features/camera/PhoneCamView').then((m) => m.PhoneCamView))
export const PhoneCamDialog = later(() => import('../features/camera/PhoneCam').then((m) => m.PhoneCamDialog))
export const LiveView = later(() => import('../features/live/LiveView').then((m) => m.LiveView))
/** Desafio do dia: a mesa da Prática solo com a posição de hoje (a lista de desafios só baixa aqui). */
export const DailyChallenge = later(async () => {
  const [{ SoloPractice: Solo }, { default: list }, { dailyNumber, dailyOf }] = await Promise.all([import('../features/game/SoloPractice'), import('../data/dailyPuzzles.json'), import('../features/game/daily')])
  return function DailyChallenge(p: Omit<ComponentProps<typeof Solo>, 'daily' | 'kit' | 'guided' | 'match'>) {
    // Quem abriu perto da meia-noite termina o desafio que começou.
    const [d] = useState(() => dailyOf(list as Daily[], dailyNumber(Date.now())))
    return <Solo {...p} daily={d} />
  }
})
