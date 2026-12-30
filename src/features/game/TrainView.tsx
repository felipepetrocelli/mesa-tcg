import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useEffect, useMemo, useState } from 'react'
import type { Card } from '../decks/cards'
import { DeckOptions } from '../decks/DeckOptions'
import { deckSize, type Deck } from '../decks/decks'
import { accountAvailable, loadSession } from '../account/account'
import { BOT_LEVEL_NAME, type BotLevel } from './bot'
import { loadSolo, TRAIN_SAVE } from './soloSave'
import { NotePeek } from '../notes/NoteButton'
import { TrainScore } from './TrainScore'
import { loadTrain, resetTrain, syncTrain } from './trainSync'
import { matchupKey, pct, rowsOf, setupMatchup, summarize, trainedMatchups, type TrainSetup, type TrainStart } from './training'

const LAST = 'mesa.train.last'
type Last = { mine: string; foe: string; level: BotLevel; start: TrainStart }
const START_NAME: Record<TrainStart, string> = { alt: 'Um de cada vez', draw: 'Sorteio', me: 'Sempre eu', bot: 'Sempre o robô' }

function loadLast(): Partial<Last> {
  try {
    return (JSON.parse(localStorage.getItem(LAST) ?? '{}') as Partial<Last> | null) ?? {}
  } catch {
    return {}
  }
}

/** O que falta no deck para poder treinar com ele. */
function problem(d: Deck | undefined): string | null {
  if (!d) return 'Escolha os dois decks.'
  if (!d.leader) return `O deck "${d.name}" está sem Líder.`
  const n = deckSize(d)
  return n === 50 ? null : `O deck "${d.name}" tem ${n} cartas; precisa ter 50.`
}

/** Escolha do confronto (seu deck, deck do robô, nível, quem começa) e a taxa de vitória em cada um já treinado. */
export function TrainView({ pick, decks, deckIdx, byId, onStart, onClose }: { /** Deck já escolhido (vindo de uma aula). */ pick?: number; decks: Deck[]; deckIdx: number; byId: Map<string, Card>; onStart: (s: TrainSetup, resume?: boolean) => void; onClose: () => void }) {
  const [last] = useState(loadLast)
  const find = (name: string | undefined, or: number) => {
    const i = decks.findIndex((d) => d.name === name)
    return i >= 0 ? i : or
  }
  const [mine, setMine] = useState(() => (pick != null && decks[pick] ? pick : find(last.mine, decks[deckIdx] ? deckIdx : 0)))
  const [foe, setFoe] = useState(() => find(last.foe, Math.max(0, decks.findIndex((d, i) => d.preset && i !== mine))))
  const [level, setLevel] = useState<BotLevel>(last.level ?? 'normal')
  const [start, setStart] = useState<TrainStart>(last.start ?? 'alt')
  const [rows, setRows] = useState(loadTrain)
  /** Com login: as partidas dos outros aparelhos já vieram? */
  const [cloud, setCloud] = useState<'none' | 'wait' | 'ok' | 'fail'>(() => (accountAvailable && loadSession() ? 'wait' : 'none'))
  useEffect(() => {
    let on = true
    syncTrain().then(
      () => on && (setRows(loadTrain()), setCloud((c) => (c === 'none' ? c : 'ok'))),
      () => on && setCloud('fail'),
    )
    return () => void (on = false)
  }, [])
  const [err, setErr] = useState<string | null>(null)
  const [saved] = useState(() => loadSolo(TRAIN_SAVE))
  const all = useMemo(() => trainedMatchups(rows), [rows])
  const bad = problem(decks[mine]) ?? problem(decks[foe])
  const setup: TrainSetup | null = decks[mine] && decks[foe] ? { mine: decks[mine], foe: decks[foe], level, start } : null
  const matchup = setup && setupMatchup(setup)
  const now = matchup ? rowsOf(rows, matchup) : []
  const leader = (id?: string) => (id && byId.get(id)?.name) || ''
  const label = (deck: string, id?: string) => {
    const n = leader(id)
    return n && !deck.includes(n) ? `${deck} (${n})` : deck
  }
  const go = () => {
    if (!setup || bad) return
    localStorage.setItem(LAST, JSON.stringify({ mine: setup.mine.name, foe: setup.foe.name, level, start } satisfies Last))
    onStart(setup)
  }
  return (
    <Dialog className="train" icon="target" title="Treinar um confronto" onClose={onClose}>
        <p className="muted small">Jogue várias partidas com o mesmo deck contra o mesmo deck do robô e veja quantas você vence.</p>
        {saved?.train && (
          <div className="resume-bar small">
            <span>
              Partida em andamento: {saved.train.mine.name} × {saved.train.foe.name} (turno {saved.g.turn}). Começar outra descarta esta.
            </span>
            <button className="primary mini" onClick={() => onStart(saved.train!, true)}>
              Continuar
            </button>
          </div>
        )}
        <div className="train-decks">
          <label>
            Seu deck
            <select value={mine} onChange={(e) => setMine(Number(e.target.value))}>
              <DeckOptions decks={decks} />
            </select>
          </label>
          <button
            className="train-swap"
            title="Trocar os decks de lado"
            onClick={() => {
              setMine(foe)
              setFoe(mine)
            }}
          >
            <Icon name="swap" size={17} /> Trocar
          </button>
          <label>
            Deck do robô
            <select value={foe} onChange={(e) => setFoe(Number(e.target.value))}>
              <DeckOptions decks={decks} />
            </select>
          </label>
        </div>
        <div className="train-opts">
          <label>
            Nível do robô
            <select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
              {(Object.keys(BOT_LEVEL_NAME) as BotLevel[]).map((k) => (
                <option key={k} value={k}>
                  {BOT_LEVEL_NAME[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quem começa
            <select value={start} onChange={(e) => setStart(e.target.value as TrainStart)}>
              {(Object.keys(START_NAME) as TrainStart[]).map((k) => (
                <option key={k} value={k}>
                  {START_NAME[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="train-now">
          <TrainScore sum={summarize(now)} />
          {now.length > 0 && (
            <button
              className="mini"
              onClick={() => {
                if (!confirm('Zerar a contagem deste confronto? As partidas continuam no Histórico e nas estatísticas gerais.')) return
                setErr(null)
                resetTrain(now.map((r) => r.id)).then(
                  () => setRows(loadTrain()),
                  (e: Error) => setErr(e.message),
                )
              }}
            >
              Zerar este confronto
            </button>
          )}
        </div>
        {decks[foe]?.leader && <NotePeek at={{ foe: decks[foe].leader, mine: decks[mine]?.leader ?? undefined }} byId={byId} />}
        {err && <p className="error small">Não consegui zerar: {err}</p>}
        {bad && <p className="error small">{bad}</p>}
        <button className="primary train-go" disabled={!!bad} onClick={go}>
          {now.length ? 'Jogar mais uma' : 'Começar o treino'}
        </button>
        {all.length > 0 && (
          <div className="train-list">
            <strong>Seus confrontos</strong>
            {all.map(({ key, matchup: m, sum }) => {
              const a = decks.findIndex((d) => d.name === m.deck && (d.leader ?? undefined) === m.leader)
              const b = decks.findIndex((d) => d.name === m.oppDeck && (d.leader ?? undefined) === m.oppLeader)
              return (
                <button
                  key={key}
                  className={matchup && matchupKey(matchup) === key ? 'cur' : ''}
                  disabled={a < 0 || b < 0}
                  title={a < 0 || b < 0 ? 'Um dos decks deste confronto foi apagado ou mudou de nome' : 'Escolher este confronto'}
                  onClick={() => {
                    setMine(a)
                    setFoe(b)
                    setLevel(m.level ?? 'normal')
                  }}
                >
                  <span>
                    {label(m.deck, m.leader)} × {label(m.oppDeck, m.oppLeader)} <span className="muted small">· {BOT_LEVEL_NAME[m.level ?? 'normal']}</span>
                  </span>
                  <b>
                    {pct(sum)}% <span className="muted small">de {sum.games}</span>
                  </b>
                </button>
              )
            })}
          </div>
        )}
        <p className="muted small">Só contam partidas que chegam ao fim (desistir conta como derrota).{' '}
          {{
            none: 'O placar fica guardado só neste navegador. Entre na sua conta para levar a outros aparelhos.',
            wait: 'Buscando o placar da sua conta…',
            ok: 'O placar fica guardado na sua conta.',
            fail: 'Não consegui falar com a sua conta agora. O placar sobe na próxima vez.',
          }[cloud]}
        </p>
    </Dialog>
  )
}
