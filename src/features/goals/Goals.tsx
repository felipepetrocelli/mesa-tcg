import { useEffect, useState, useSyncExternalStore } from 'react'
import { ACHIEVEMENTS, liveStreak, missionsOf, weekEnd, visibleAchievements, weekState, type GoalNews, type GoalState } from '../../../shared/goals'
import { accountAvailable, type Session } from '../account/account'
import { goalView, onGoalNews, onGoalView, refreshGoals } from './goals'
import { GoalsView, ShareStory } from '../../app/lazy'
import { medalStory, type Story } from '../share/story'
import { Icon } from '../../shared/Icon'
import { DIGITAL_ON } from '../../shared/digital'
import './goals.css'

const DAY = 86400_000
/** "termina em 3 dias", "termina em 5 horas". */
export function endsIn(week: string, now: number) {
  const left = Math.max(0, weekEnd(week) - now)
  const n = left >= DAY ? Math.floor(left / DAY) : Math.max(1, Math.floor(left / 3600_000))
  return `termina em ${n} ${left >= DAY ? (n === 1 ? 'dia' : 'dias') : n === 1 ? 'hora' : 'horas'}`
}

export const useGoals = () => useSyncExternalStore(onGoalView, goalView)

/** Barra de progresso de uma missão ou conquista. */
export function Progress({ value, goal, label }: { value: number; goal: number; label: string }) {
  const v = Math.min(value, goal)
  return (
    <span className="goal-prog">
      <span className="goal-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={v}>
        <span className={v >= goal ? 'full' : ''} style={{ width: `${(v / goal) * 100}%` }} />
      </span>
      <span className="goal-num">
        {v}/{goal}
      </span>
    </span>
  )
}

export function MissionList({ state, now }: { state: GoalState; now: number }) {
  const w = weekState(state, now)
  return (
    <ul className="missions">
      {missionsOf(w.id).map((m) => {
        const done = w.done.includes(m.id)
        return (
          <li key={m.id} className={done ? 'done' : ''}>
            <span className="goal-ico">{done ? <Icon name="check" size={20} /> : m.icon}</span>
            <span className="goal-text">{m.text}</span>
            <Progress value={done ? m.goal : m.value(w)} goal={m.goal} label={m.text} />
          </li>
        )
      })}
    </ul>
  )
}

/** Missões da semana na tela inicial, com a porta para as conquistas. */
export function GoalsPanel({ session }: { session: Session | null }) {
  const [open, setOpen] = useState(false)
  const g = useGoals()
  const user = session?.user
  useEffect(() => void refreshGoals(), [user])
  const now = Date.now()
  const s = g.state
  const list = s ? visibleAchievements((id) => !!s.got[id], DIGITAL_ON) : []
  const got = s ? list.filter((a) => s.got[a.id]).length : 0
  const streak = s ? liveStreak(s, now) : 0
  return (
    <section className="panel lp-goals">
      <div className="lp-goals-head">
        <h2>Missões da semana</h2>
        {s && (
          <span className="muted small">
            {endsIn(weekState(s, now).id, now)}
            {streak > 0 ? ` · ${streak} ${streak === 1 ? 'semana completa' : 'semanas seguidas'}` : ''}
          </span>
        )}
        <button className="small-btn" onClick={() => setOpen(true)}>
          <Icon name="medal" size={16} /> Conquistas{s ? ` (${got}/${list.length})` : ''}
        </button>
      </div>
      {s ? <MissionList state={s} now={now} /> : <p className="muted small">{g.error ? `Não consegui carregar suas missões: ${g.error}` : 'Carregando…'}</p>}
      {s && !user && accountAvailable && <p className="muted small">O progresso fica só neste navegador. Entre na sua conta para guardar e continuar em outro aparelho.</p>}
      {open && <GoalsView onClose={() => setOpen(false)} />}
    </section>
  )
}

/** Aviso de missão ou conquista cumprida, por cima de qualquer tela. */
export function GoalsToast() {
  const [news, setNews] = useState<GoalNews | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  // Uma novidade que chega com o aviso aberto entra no mesmo aviso.
  useEffect(
    () =>
      onGoalNews((n) =>
        setNews((o) => (o ? { missions: [...o.missions, ...n.missions], achievements: [...o.achievements, ...n.achievements], weekDone: o.weekDone || n.weekDone } : n)),
      ),
    [],
  )
  useEffect(() => {
    if (!news) return
    const t = setTimeout(() => setNews(null), 9000)
    return () => clearTimeout(t)
  }, [news])
  // A imagem continua aberta depois que o aviso some.
  const share = story && <ShareStory story={story} onClose={() => setStory(null)} />
  if (!news) return share
  const s = goalView().state
  const missions = s ? missionsOf(s.week.id || weekState(s, Date.now()).id).filter((m) => news.missions.includes(m.id)) : []
  const medals = ACHIEVEMENTS.filter((a) => news.achievements.includes(a.id))
  const lines = [
    ...missions.map((m) => ({ id: `m-${m.id}`, icon: '🎯', title: 'Missão cumprida', text: m.text, medal: null })),
    ...medals.map((a) => ({ id: `a-${a.id}`, icon: a.icon, title: `Conquista: ${a.name}`, text: a.text, medal: a })),
  ]
  if (!lines.length) return share
  const more = lines.length - 3
  return (
    <>
    <div className="goals-toast" role="status">
      <button className="mini goals-toast-x" title="Fechar" aria-label="Fechar" onClick={() => setNews(null)}>
        <Icon name="close" size={18} />
      </button>
      {lines.slice(0, 3).map((l) => (
        <div key={l.id} className="goals-toast-line">
          <span className="goal-ico">{l.icon}</span>
          <span>
            <strong>{l.title}</strong>
            <small>{l.text}</small>
          </span>
          {l.medal && (
            <button className="mini" title="Compartilhar nos stories" aria-label={`Compartilhar a conquista ${l.medal.name} nos stories`} onClick={() => setStory(medalStory(l.medal, Date.now()))}>
              <Icon name="image" size={18} />
            </button>
          )}
        </div>
      ))}
      {more > 0 && <small>e mais {more}. Veja todas em “Conquistas”, na tela inicial.</small>}
      {news.weekDone && <strong className="goals-week"><Icon name="bolt" size={16} /> Você completou as missões da semana!</strong>}
    </div>
    {share}
    </>
  )
}
