import { useEffect, useState, type ReactNode } from 'react'
import type { Drills, Lesson, TurnOption } from '../../data/lessons/types'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import type { Card } from '../decks/cards'
import { accountAvailable, loadSession } from '../account/account'
import { colorPt } from '../decks/cardText'
import { LEVEL_NAME } from '../game/daily'
import { DRILL_NAME, DRILLS, nextDrill, type DrillId, type LessonAt } from './lessons'
import { markLesson, readLessons, syncLessons } from './lessonSync'
import type { LessonPlay } from './LessonPuzzle'
import '../game/daily.css'
import './lessons.css'

type Data = { texts: Record<string, Lesson>; drills: Record<string, Drills> }
export type LessonsProps = {
  byId: Map<string, Card>
  /** Líder do deck escolhido na tela inicial: aparece primeiro. */
  myLeader?: string
  at: LessonAt
  setAt: (at: LessonAt) => void
  onPlay: (p: LessonPlay) => void
  /** Treinar contra o robô com o deck pronto deste Líder. */
  onTrain: (leader: string) => void
  onClose: () => void
}

const HARD_NAME = { 1: 'Fácil de jogar', 2: 'Dificuldade média', 3: 'Difícil de jogar' } as const
const pct = (v: number) => Math.round(v * 100)

function Mini({ id, byId, rested, label }: { id: string; byId: Map<string, Card>; rested?: boolean; label?: ReactNode }) {
  const c = byId.get(id)
  return (
    <span className={`ls-card${rested ? ' rested' : ''}`} data-card-id={id} title={c?.name}>
      <CardImg id={id} alt={c?.name ?? id} card={c} />
      {label != null && <b>{label}</b>}
    </span>
  )
}

/** Aulas por líder: a lista, a aula e as situações para treinar. */
export function LessonsView({ texts, drills, byId, myLeader, at, setAt, onPlay, onTrain, onClose }: LessonsProps & Data) {
  const [log, setLog] = useState(readLessons)
  /** Com login: o progresso dos outros aparelhos já veio? */
  const [cloud, setCloud] = useState<'none' | 'wait' | 'ok' | 'fail'>(() => (accountAvailable && loadSession() ? 'wait' : 'none'))
  useEffect(() => {
    let on = true
    syncLessons().then(
      () => on && (setLog(readLessons()), setCloud((c) => (c === 'none' ? c : 'ok'))),
      () => on && setCloud('fail'),
    )
    return () => void (on = false)
  }, [])
  const done = (id: string) => log[id] ?? []
  const name = (id: string) => byId.get(id)?.name ?? id
  const lesson = at.leader ? texts[at.leader] : undefined
  const id = at.leader ?? ''
  // Troca de tela: começa do alto.
  useEffect(() => void document.querySelector('.ls-dialog .dialog-body')?.scrollTo({ top: 0 }), [at])

  if (!lesson) {
    const ids = Object.keys(texts).sort((a, b) => Number(b === myLeader) - Number(a === myLeader))
    return (
      <Dialog className="ls-dialog" icon="learn" title="Aulas por líder" onClose={onClose}>
        <p className="muted small">Escolha um Líder: o plano de jogo, as cartas principais e 4 situações para treinar. São os Líderes dos decks prontos do app.</p>
        <ul className="ls-grid">
          {ids.map((l) => {
            const c = byId.get(l)
            return (
              <li key={l}>
                <button onClick={() => setAt({ leader: l })}>
                  <Mini id={l} byId={byId} />
                  <span className="ls-who">
                    <strong translate="no">{name(l)}</strong>
                    <span className="muted small">
                      <span translate="no">{l}</span>
                      {c && <> · {c.colors.map(colorPt).join('/')}</>}
                    </span>
                    <span className="small" translate="no">
                      {texts[l].style}
                    </span>
                    <span className="ls-prog small">
                      {l === myLeader && <em>Seu deck</em>}
                      {done(l).length === DRILLS.length ? (
                        <span className="ok">
                          <Icon name="check" size={14} /> Completa
                        </span>
                      ) : (
                        <span className="muted">{done(l).length} de 4 situações</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="muted small">
          {{
            none: 'O progresso fica guardado só neste navegador. Entre na sua conta para levar a outros aparelhos.',
            wait: 'Buscando o progresso da sua conta…',
            ok: 'O progresso fica guardado na sua conta.',
            fail: 'Não consegui falar com a sua conta agora. O progresso sobe na próxima vez.',
          }[cloud]}
        </p>
      </Dialog>
    )
  }

  const D = drills[id]
  const card = byId.get(id)
  const open = (d: DrillId) => (d === 'hand' || d === 'turn' ? setAt({ leader: id, tab: 'treino', drill: d }) : onPlay({ leader: id, name: name(id), drill: d, board: D.win[d === 'win0' ? 0 : 1], why: lesson.why.win[d === 'win0' ? 0 : 1] }))
  const back = (
    <button onClick={() => setAt(at.drill ? { leader: id, tab: 'treino' } : {})}>
      <Icon name="back" size={16} /> {at.drill ? 'Voltar à aula' : 'Todos os Líderes'}
    </button>
  )
  const answered = (d: DrillId, ok: boolean) => {
    if (!ok) return
    markLesson(id, d)
    setLog(readLessons())
  }
  const next = at.drill && nextDrill(done(id), at.drill)
  const nextBtn = next ? (
    <button className="primary" onClick={() => open(next)}>
      Próxima situação
    </button>
  ) : (
    <button className="primary" onClick={() => setAt({ leader: id, tab: 'treino' })}>
      Voltar à aula
    </button>
  )

  if (at.drill)
    return (
      <Dialog className="ls-dialog" icon="learn" title={DRILL_NAME[at.drill]} actions={back} onClose={onClose}>
        {at.drill === 'hand' ? (
          <Quiz
            key="hand"
            ask={
              <>
                <p>
                  <strong>{D.hand.first ? 'Você começa a partida.' : 'O oponente começa a partida.'}</strong>{' '}
                  <span>Esta é a sua mão. Fica com ela ou troca as 5 cartas, uma única vez?</span>
                </p>
                <div className="ls-cards big">
                  {D.hand.cards.map((c, i) => (
                    <Mini key={i} id={c} byId={byId} />
                  ))}
                </div>
              </>
            }
            opts={[
              { label: 'Ficar com esta mão', win: D.hand.keep },
              { label: 'Trocar a mão', win: D.hand.swap },
            ]}
            why={lesson.why.hand}
            note="Chance de vitória em centenas de partidas simuladas, contra os 20 decks prontos."
            onAnswer={(ok) => answered('hand', ok)}
            next={nextBtn}
          />
        ) : (
          <Quiz
            key="turn"
            ask={<Board d={D.turn.board} byId={byId} />}
            opts={turnOpts(D.turn.opts, id, name, byId)}
            why={lesson.why.turn}
            note="Chance de vitória em centenas de partidas simuladas a partir desta mesa, começando por cada jogada."
            onAnswer={(ok) => answered('turn', ok)}
            next={nextBtn}
          />
        )}
      </Dialog>
    )

  const tab = at.tab ?? 'aula'
  const got = done(id)
  return (
    <Dialog className="ls-dialog" icon="learn" title={<span translate="no">{name(id)}</span>} actions={back} onClose={onClose}>
      <Tabs
        items={[
          { id: 'aula', label: 'Como jogar', icon: 'book' },
          { id: 'treino', label: `Situações (${got.length} de 4)`, icon: 'target' },
        ]}
        value={tab}
        onChange={(t) => setAt({ leader: id, tab: t })}
      />
      {tab === 'aula' ? (
        <>
          <div className="ls-top">
            <Mini id={id} byId={byId} />
            <div>
              <p className="ls-tags small">
                <b translate="no">{lesson.style}</b>
                <span className="muted">{HARD_NAME[lesson.hard]}</span>
                {card && <span className="muted">{card.colors.map(colorPt).join('/')}</span>}
              </p>
              <p translate="no">{lesson.idea}</p>
            </div>
          </div>
          <h3>Plano de jogo</h3>
          <ol className="ls-plan">
            {(['Começo', 'Meio', 'Fim'] as const).map((t, i) => (
              <li key={t}>
                <strong>{t}</strong>
                <p translate="no">{lesson.plan[i]}</p>
              </li>
            ))}
          </ol>
          <h3>Cartas principais</h3>
          <ul className="ls-keys">
            {lesson.keys.map(([k, why]) => (
              <li key={k}>
                <Mini id={k} byId={byId} />
                <span>
                  <strong translate="no">{name(k)}</strong>
                  <span className="small" translate="no">
                    {why}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <h3>Cuidados</h3>
          <ul className="ls-care" translate="no">
            {lesson.care.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <button className="primary" onClick={() => setAt({ leader: id, tab: 'treino' })}>
            Treinar as situações
          </button>
        </>
      ) : (
        <>
          <ul className="ls-drills">
            {DRILLS.map((d) => (
              <li key={d}>
                <button onClick={() => open(d)}>
                  <span className={got.includes(d) ? 'ls-mark ok' : 'ls-mark'}>
                    <Icon name={got.includes(d) ? 'check' : d === 'hand' ? 'hand' : d === 'turn' ? 'help' : 'puzzle'} />
                  </span>
                  <span className="ls-who">
                    <strong>{d === 'win1' ? DRILL_NAME.win0 : DRILL_NAME[d]}</strong>
                    <span className="muted small">{d === 'hand' ? 'Fica com a mão ou troca?' : d === 'turn' ? 'Uma mesa no meio da partida: por onde começar?' : 'Jogue na mesa: dá para ganhar contra qualquer defesa.'}</span>
                  </span>
                  {d.startsWith('win') && <span className={`dy-level l${D.win[d === 'win0' ? 0 : 1].level}`}>{LEVEL_NAME[D.win[d === 'win0' ? 0 : 1].level]}</span>}
                </button>
              </li>
            ))}
          </ul>
          <h3>Partida inteira</h3>
          <p className="muted small">Jogue contra o robô com o deck pronto deste Líder. O botão Dica mostra a jogada e o motivo.</p>
          <button onClick={() => onTrain(id)}>
            <Icon name="robot" size={17} /> Treinar contra o robô
          </button>
        </>
      )}
    </Dialog>
  )
}

function moveLabel(mv: string, leader: string, name: (id: string) => string) {
  const [kind, rest] = mv.split(' ')
  if (kind === 'play') return `Jogar ${name(rest)}`
  if (kind === 'act') return rest === leader ? 'Ativar o efeito do seu Líder' : `Ativar o efeito de ${name(rest)}`
  if (kind === 'atk') {
    const [a, t] = rest.split('>')
    const who = a === leader ? 'o seu Líder' : name(a)
    return t === 'L' ? `Atacar o Líder com ${who}` : `Atacar ${name(t)} com ${who}`
  }
  return 'Passar o turno agora'
}

/** Opções em ordem de código, para a certa não ficar sempre em cima. Cartas diferentes de mesmo nome (os Luffys) levam o custo, ou o poder se o custo for igual. */
function turnOpts(list: TurnOption[], leader: string, name: (id: string) => string, byId: Map<string, Card>) {
  const opts = [...list].sort((a, b) => (a.mv < b.mv ? -1 : 1))
  const twin = (label: (o: TurnOption) => string, o: TurnOption) => opts.filter((p) => label(p) === label(o)).length > 1
  const plain = (o: TurnOption) => moveLabel(o.mv, leader, name)
  const cost = (o: TurnOption) => moveLabel(o.mv, leader, (id) => `${name(id)} (${byId.get(id)?.cost ?? 0} DON!!)`)
  const power = (o: TurnOption) => moveLabel(o.mv, leader, (id) => `${name(id)} (${byId.get(id)?.power ?? 0})`)
  return opts.map((o) => ({ label: !twin(plain, o) ? plain(o) : !twin(cost, o) ? cost(o) : power(o), win: o.win }))
}

/** Pergunta com opções. Depois da resposta, mostra a chance de cada uma e o motivo. */
function Quiz({ ask, opts, why, note, onAnswer, next }: { ask: ReactNode; opts: { label: string; win: number }[]; why: string; note: string; onAnswer: (ok: boolean) => void; next: ReactNode }) {
  const [picked, setPicked] = useState<number | null>(null)
  const best = opts.reduce((b, o, i) => (o.win > opts[b].win ? i : b), 0)
  return (
    <>
      {ask}
      <div className="ls-opts">
        {opts.map((o, i) => (
          <button
            key={o.label}
            disabled={picked != null}
            className={picked == null ? '' : i === best ? 'right' : i === picked ? 'wrong' : ''}
            onClick={() => {
              setPicked(i)
              onAnswer(i === best)
            }}
          >
            {picked != null && (i === best || i === picked) && <Icon name={i === best ? 'check' : 'close'} size={17} />}
            <span>{o.label}</span>
            {picked != null && <b>{pct(o.win)}%</b>}
          </button>
        ))}
      </div>
      {picked != null && (
        <div className="ls-answer" role="status">
          <strong className={picked === best ? 'ok' : 'bad'}>{picked === best ? 'Isso mesmo!' : 'Não é a melhor.'}</strong>
          <p translate="no">{why}</p>
          <p className="muted small">{note}</p>
          {next}
        </div>
      )}
    </>
  )
}

/** A mesa da pergunta, parada: os dois campos e a sua mão. */
function Board({ d, byId }: { d: Drills['turn']['board']; byId: Map<string, Card> }) {
  const side = (s: typeof d.me, mine: boolean) => {
    const f = (t: string, i: number) => <Mini key={i} id={t.replace('*', '')} byId={byId} rested={t.endsWith('*')} />
    const n = s.life.length
    return (
      <div className={`ls-side ${mine ? 'me' : 'opp'}`}>
        <div className="row small">
          <strong>{mine ? 'Você' : 'Oponente'}</strong>
          <span>{n === 1 ? '1 vida' : `${n} vidas`}</span>
          <span>{mine ? `${s.don} DON!! ativos` : `${s.don} DON!! ativos de ${s.don + (s.donRested ?? 0)}`}</span>
          {!mine && <span>{s.hand.length === 1 ? '1 carta na mão' : `${s.hand.length} cartas na mão`}</span>}
        </div>
        <div className="ls-cards">
          {f(s.leader, -1)}
          <i aria-hidden="true" />
          {s.chars?.map(f)}
          {!s.chars?.length && <span className="muted small">Sem Personagens.</span>}
          {s.stage && f(s.stage, 99)}
        </div>
      </div>
    )
  }
  return (
    <>
      <p>
        <strong>É o seu turno. Por qual jogada você começa?</strong> Carta deitada está descansada.
      </p>
      {side(d.opp, false)}
      {side(d.me, true)}
      <div className="ls-side">
        <strong className="small">Sua mão</strong>
        <div className="ls-cards">
          {d.me.hand.map((c, i) => (
            <Mini key={i} id={c} byId={byId} />
          ))}
        </div>
      </div>
    </>
  )
}
