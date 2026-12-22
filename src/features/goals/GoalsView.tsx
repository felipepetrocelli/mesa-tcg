import { LOCALE } from '../../i18n'
import { useState } from 'react'
import { ACHIEVEMENTS, liveStreak, weekState } from '../../../shared/goals'
import { ShareStory } from '../../app/lazy'
import { medalStory, type Story } from '../share/story'
import { endsIn, MissionList, Progress, useGoals } from './Goals'

const fmt = (t: number) => new Date(t).toLocaleDateString(LOCALE)

/** Janela com as missões da semana e todas as conquistas. */
export function GoalsView({ onClose }: { onClose: () => void }) {
  const { state: s, error } = useGoals()
  const [story, setStory] = useState<Story | null>(null)
  const now = Date.now()
  const got = s ? ACHIEVEMENTS.filter((a) => s.got[a.id]).length : 0
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog goals" role="dialog" aria-label="Conquistas e missões" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>🏅 Conquistas e missões</strong>
          <button onClick={onClose}>Fechar</button>
        </div>
        {!s ? (
          <p className="muted">{error ?? 'Carregando…'}</p>
        ) : (
          <div className="goals-body">
            <h3>
              🎯 Missões da semana <span className="muted small">{endsIn(weekState(s, now).id, now)}</span>
            </h3>
            <MissionList state={s} now={now} />
            <p className="muted small">
              Contam partidas online e contra o robô que chegam ao fim. A Prática solo não conta. Missões novas toda segunda-feira.
              {s.weeks > 0 && ` Semanas completas: ${s.weeks}. Seguidas: ${liveStreak(s, now)}.`}
            </p>
            <h3>
              🏅 Conquistas{' '}
              <span className="muted small">
                {got} de {ACHIEVEMENTS.length}
              </span>
            </h3>
            <ul className="medals">
              {ACHIEVEMENTS.map((a) => {
                const at = s.got[a.id]
                return (
                  <li key={a.id} className={at ? 'got' : ''}>
                    <span className="goal-ico">{a.icon}</span>
                    <span className="goal-text">
                      <strong>{a.name}</strong>
                      <small>{a.text}</small>
                      {at ? <small className="medal-at">Ganha em {fmt(at)}</small> : a.goal > 1 && <Progress value={a.value(s)} goal={a.goal} label={a.name} />}
                    </span>
                    {at && (
                      <button className="mini" title="Compartilhar nos stories" aria-label={`Compartilhar a conquista ${a.name} nos stories`} onClick={() => setStory(medalStory(a, at))}>
                        📸
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {story && <ShareStory story={story} onClose={() => setStory(null)} />}
      </div>
    </div>
  )
}
