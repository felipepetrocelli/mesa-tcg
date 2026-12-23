import { useState } from 'react'
import { tr } from '../../i18n'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { accountAvailable, loadSession } from '../account/account'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { LEVEL_NAME, type Daily, type DailyLog } from '../game/daily'
import { OppOpen, type EndProps, type IntroProps, type PuzzleKit } from '../game/DailyPanel'
import { SoloPractice } from '../game/SoloPractice'
import { bookFor, challengeUrl, testBook } from './challenges'

/** O desafio aberto na mesa. Sem code: teste de quem ainda está montando. */
export type PuzzlePlay = { board: Daily; title: string; author: string; code?: string }

const triesText = (l: DailyLog) => `${l.tries} ${l.tries === 1 ? 'tentativa' : 'tentativas'}${l.hint ? ', com dica' : ''}`

function Intro({ p, d, opp, byId, onStart }: IntroProps & { p: PuzzlePlay }) {
  const mine = loadSession()?.user === p.author
  return (
    <Dialog className="dy-dialog" icon="puzzle" title={<span translate="no">{p.title || tr('Teste do seu desafio')}</span>} onClose={onStart} stay>
      {p.code && <span className={`dy-level l${d.level}`}>{LEVEL_NAME[d.level]}</span>}
      <p>
        <strong>Vença neste turno.</strong>{' '}
        {p.code ? 'Dá para ganhar mesmo com o oponente se defendendo da melhor forma possível.' : 'O oponente se defende da melhor forma possível, como vai ser para os seus amigos.'}
      </p>
      {p.code && !mine && <p className="small">Desafio criado por {p.author}.</p>}
      <OppOpen opp={opp} byId={byId} />
      <p className="muted small">Essas cartas ficam à mostra no painel da mesa (no celular, botão de três riscos). Comprar cartas não ajuda a resolver.{p.code && !mine ? ' Cada mesa em que você faz uma jogada conta como tentativa.' : ''}</p>
      <button className="primary" onClick={onStart}>
        Começar
      </button>
    </Dialog>
  )
}

function End({ p, won, demo, log, onRestart, onSolution, onExit }: EndProps & { p: PuzzlePlay }) {
  const user = accountAvailable ? loadSession()?.user : undefined
  const mine = !!user && user === p.author
  const counts = !!p.code && !mine
  const [text] = useState(() => (p.code ? [`Playmat Live · "${p.title}"`, tr(`Resolvi em ${triesText(log)}.`), `${tr('E você, acha a jogada que vence?')} ${challengeUrl(p.code)}`].join('\n') : ''))
  return (
    <Dialog className={`gameover dy-end ${won ? 'won' : 'lost'}`} icon="puzzle" title={demo ? 'Essa era a jogada' : won ? 'Desafio resolvido!' : 'Ainda não foi'} onClose={onExit} stay>
      {demo ? (
        <p>Se quiser, refaça a jogada com as suas mãos.</p>
      ) : !won ? (
        <p>{p.code ? 'O turno acabou e o oponente sobreviveu. Existe uma jogada que vence: pense na ordem dos ataques e em quem recebe os DON!!.' : 'O turno acabou e o oponente sobreviveu.'}</p>
      ) : !counts ? (
        <p>{p.code ? 'Você venceu o seu próprio desafio.' : 'A sua mesa funciona: dá para vencer.'}</p>
      ) : log.solved ? (
        <p>Você achou a jogada em {triesText(log)}.</p>
      ) : (
        <p>Muito bem! Como você já tinha visto a solução, este não conta como resolvido.</p>
      )}
      {won && !demo && counts && log.solved && log.ranked === false && (
        <p className="muted small">{user ? `Sem conexão com o servidor: ${p.author} não vai ver este resultado.` : `Você jogou sem entrar na conta, então ${p.author} não vai ver este resultado.`}</p>
      )}
      <div className="row">
        {won && !demo && counts && log.solved && <CopyButton text={text} label="Copiar resultado" className="primary" />}
        <button className={won && !demo && counts ? '' : 'primary'} onClick={won && !counts ? onExit : onRestart}>
          {won && !counts ? (p.code ? 'Voltar ao desafio' : 'Voltar a montar') : won ? 'Jogar de novo' : 'Tentar de novo'}
        </button>
        {!won && <button onClick={onSolution}>Ver a solução</button>}
        {won && !counts ? <button onClick={onRestart}>Jogar de novo</button> : <button onClick={onExit}>{p.code ? 'Ver o placar' : 'Voltar a montar'}</button>}
      </div>
    </Dialog>
  )
}

/** Joga o desafio de um amigo (ou testa o que está montando) na mesa do desafio do dia. */
export function FriendPuzzle({ play: p, decks, byId, onExit }: { play: PuzzlePlay; decks: Deck[]; byId: Map<string, Card>; onExit: () => void }) {
  const [kit] = useState<PuzzleKit>(() => ({
    name: 'Desafio',
    book: p.code ? bookFor(p.code, loadSession()?.user !== p.author) : testBook(),
    title: () => (p.code ? 'Desafio de um amigo' : 'Teste do seu desafio'),
    sub: (l) => (p.code ? `Tentativas: ${l.tries}` : 'Nada aqui conta como tentativa.'),
    intro: (x) => <Intro {...x} p={p} />,
    end: (x) => <End key={x.log.tries} {...x} p={p} />,
  }))
  return <SoloPractice decks={decks} byId={byId} onOpenDecks={() => {}} onExit={onExit} daily={p.board} kit={kit} />
}
