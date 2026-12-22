import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { tr } from '../../i18n'
import { useState } from 'react'
import { CardImg } from '../../shared/CardImg'
import { CopyButton } from '../../shared/CopyButton'
import type { Card } from '../decks/cards'
import { LEVEL_NAME, shareText, streakOf, type Daily, type DailyLog } from './daily'
import { DailyRank, RankNote } from './DailyRank'
import type { VCard, VState } from './virtual'
import './daily.css'

const link = () => (location.protocol.startsWith('http') ? `${location.origin}/?desafio` : 'https://mesa-tcg.favpetrocelli.workers.dev/?desafio')

/** Mão e vida do oponente, abertas: no desafio nada fica escondido. */
export function OppOpen({ opp, byId }: { opp: VState; byId: Map<string, Card> }) {
  const row = (title: string, l: VCard[], empty: string) => (
    <div className="dy-row">
      <span className="small">{title}</span>
      <div className="dy-cards">
        {l.length ? (
          l.map((c) => {
            const cd = byId.get(c.id)
            return (
              <span key={c.uid} className="dy-card" data-card-id={c.id} title={cd?.name}>
                <CardImg id={c.id} alt={cd?.name ?? c.id} card={cd} />
                {cd?.counter ? <b>+{cd.counter}</b> : null}
              </span>
            )
          })
        ) : (
          <span className="muted small">{empty}</span>
        )}
      </div>
    </div>
  )
  return (
    <div className="dy-open">
      {row(`Mão do oponente (${opp.hand.length})`, opp.hand, 'Sem cartas na mão.')}
      {row(`Vida do oponente (${opp.life.length}), a de cima primeiro`, [...opp.life].reverse(), 'Sem vida: o próximo ataque que acertar o Líder vence.')}
    </div>
  )
}

export function DailyIntro({ d, log, opp, byId, onStart }: { d: Daily; log: DailyLog; opp: VState; byId: Map<string, Card>; onStart: () => void }) {
  return (
    <Dialog className="dy-dialog" icon="puzzle" title={`Desafio do dia nº ${log.n}`} onClose={onStart} stay>
        <span className={`dy-level l${d.level}`}>{LEVEL_NAME[d.level]}</span>
        <p>
          <strong>Vença neste turno.</strong> Dá para ganhar mesmo com o oponente se defendendo da melhor forma possível. É o mesmo desafio para todo mundo, e troca à meia-noite.
        </p>
        <OppOpen opp={opp} byId={byId} />
        <p className="muted small">Essas cartas ficam à mostra no painel da mesa (no celular, botão ☰). A solução não depende de sorte na compra. Cada mesa em que você faz uma jogada conta como tentativa.</p>
        <button className="primary" onClick={onStart}>
          Começar
        </button>
    </Dialog>
  )
}

/** Quadro do desafio na lateral da mesa. */
export function DailyPanel({ d, opp, byId, hint, busy, demo, canSee, onHint, onRestart, onSolution }: { d: Daily; opp: VState; byId: Map<string, Card>; hint: string | null; busy: boolean; demo: boolean; /** Já terminou uma tentativa: pode desistir e ver a solução. */ canSee: boolean; onHint: () => void; onRestart: () => void; onSolution: () => void }) {
  return (
    <div className="panel dy-panel">
      <div className="row">
        <strong>Vença neste turno</strong>
        <span className={`dy-level l${d.level}`}>{LEVEL_NAME[d.level]}</span>
      </div>
      <OppOpen opp={opp} byId={byId} />
      {hint && <p className="dy-hint small"><Icon name="bulb" size={16} /> {hint}</p>}
      <div className="row">
        <button onClick={onRestart} title="A primeira jogada na mesa nova conta como outra tentativa">
          <Icon name="repeat" size={16} /> Recomeçar
        </button>
        {!demo && (
          <button onClick={onHint} disabled={busy} title="Diz a próxima jogada, ou avisa se daqui não dá mais para vencer">
            <Icon name="bulb" size={16} /> Dica
          </button>
        )}
        {!demo && canSee && <button onClick={onSolution}>Ver a solução</button>}
      </div>
    </div>
  )
}

export function DailyEnd({ won, demo, log, onRestart, onSolution, onExit }: { won: boolean; demo: boolean; log: DailyLog; onRestart: () => void; onSolution: () => void; onExit: () => void }) {
  const streak = streakOf(log)
  const [rank, setRank] = useState(false)
  const [text] = useState(() => shareText(log, link()).split('\n').map(tr).join('\n'))
  return (
    <div className="overlay">
      <div className={`dialog gameover dy-end ${won ? 'won' : 'lost'}`}>
        <h2>{demo ? 'Essa era a jogada' : won ? 'Desafio resolvido!' : 'Ainda não foi'}</h2>
        {demo ? (
          <p>Amanhã tem outro. Se quiser, refaça a jogada com as suas mãos.</p>
        ) : won ? (
          <p>
            {log.solved
              ? `Você achou a jogada em ${log.tries} ${log.tries === 1 ? 'tentativa' : 'tentativas'}${log.hint ? ', com dica' : ''}.${streak > 1 ? ` 🔥 ${streak} dias seguidos!` : ''}`
              : 'Muito bem! Como você já tinha visto a solução, este não conta na sequência.'}{' '}
            Volte amanhã para o próximo.
          </p>
        ) : (
          <p>O turno acabou e o oponente sobreviveu. Existe uma jogada que vence: pense na ordem dos ataques e em quem recebe os DON!!.</p>
        )}
        {won && !demo && <RankNote log={log} />}
        {rank && <DailyRank />}
        <div className="row">
          {won && !demo && log.solved && <CopyButton text={text} label="Copiar resultado" className="primary" />}
          <button className={won && !demo ? '' : 'primary'} onClick={onRestart}>
            {won ? 'Jogar de novo' : 'Tentar de novo'}
          </button>
          {log.solved && !rank && <button onClick={() => setRank(true)}>Ver o ranking</button>}
          {!won && <button onClick={onSolution}>Ver a solução</button>}
          <button onClick={onExit}>Voltar ao início</button>
        </div>
      </div>
    </div>
  )
}
