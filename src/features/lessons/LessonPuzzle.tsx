import { useEffect, useState } from 'react'
import type { Puzzle } from '../../../shared/daily'
import { Dialog } from '../../shared/Dialog'
import { testBook } from '../challenges/challenges'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { LEVEL_NAME } from '../game/daily'
import { OppOpen, type EndProps, type IntroProps, type PuzzleKit } from '../game/DailyPanel'
import { SoloPractice } from '../game/SoloPractice'
import type { DrillId } from './lessons'
import { markLesson } from './lessonSync'

export type LessonPlay = { leader: string; name: string; drill: DrillId; board: Puzzle; /** O que a jogada ensina. */ why: string }

function Intro({ d, opp, byId, onStart, p }: IntroProps & { p: LessonPlay }) {
  return (
    <Dialog className="dy-dialog" icon="learn" title={<span translate="no">{p.name}</span>} onClose={onStart} stay>
      <span className={`dy-level l${d.level}`}>{LEVEL_NAME[d.level]}</span>
      <p>
        <strong>Vença neste turno.</strong> Dá para ganhar mesmo com o oponente se defendendo da melhor forma possível.
      </p>
      <OppOpen opp={opp} byId={byId} />
      <p className="muted small">Essas cartas ficam à mostra no painel da mesa (no celular, botão de três riscos). Pode errar e recomeçar à vontade.</p>
      <button className="primary" onClick={onStart}>
        Começar
      </button>
    </Dialog>
  )
}

function End({ won, demo, onRestart, onSolution, onExit, p }: EndProps & { p: LessonPlay }) {
  const ok = won && !demo
  useEffect(() => {
    if (ok) markLesson(p.leader, p.drill)
  }, [ok, p])
  return (
    <Dialog className={`gameover dy-end ${won ? 'won' : 'lost'}`} icon="learn" title={demo ? 'Essa era a jogada' : won ? 'Situação resolvida!' : 'Ainda não foi'} onClose={onExit} stay>
      {won ? <p translate="no">{p.why}</p> : <p>O turno acabou e o oponente sobreviveu. Existe uma jogada que vence: pense na ordem dos ataques e em quem recebe os DON!!.</p>}
      {demo && <p className="muted small">Refaça a jogada com as suas mãos para completar a situação.</p>}
      <div className="row">
        <button className="primary" onClick={ok ? onExit : onRestart}>
          {ok ? 'Voltar à aula' : 'Tentar de novo'}
        </button>
        {!won && <button onClick={onSolution}>Ver a solução</button>}
        <button onClick={ok ? onRestart : onExit}>{ok ? 'Jogar de novo' : 'Voltar à aula'}</button>
      </div>
    </Dialog>
  )
}

/** Situação da aula jogada na mesa do desafio do dia; errar ou ver a solução não custa nada. */
export function LessonPuzzle({ play: p, decks, byId, onExit }: { play: LessonPlay; decks: Deck[]; byId: Map<string, Card>; onExit: () => void }) {
  const [kit] = useState<PuzzleKit>(() => ({
    name: 'Situação da aula',
    book: testBook(),
    title: () => 'Situação da aula',
    sub: () => 'Vença neste turno. Pode recomeçar à vontade.',
    intro: (x) => <Intro {...x} p={p} />,
    end: (x) => <End key={x.log.tries} {...x} p={p} />,
  }))
  return <SoloPractice decks={decks} byId={byId} onOpenDecks={() => {}} onExit={onExit} daily={p.board} kit={kit} />
}
