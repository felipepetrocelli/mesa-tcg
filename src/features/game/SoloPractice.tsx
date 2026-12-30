import { RulesButton } from './RulesView'
import { DeckOptions } from '../decks/DeckOptions'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadDetail, type Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { ATK_COST, attackBan, hasKw, hasTag, powerOf, type AttackMsg, type BattleResult } from './rules'
import { hiddenOf, pushFrame, type Frame } from './frames'
import { saveMatch, type Match } from './history'
import { Replay, ShareStory } from '../../app/lazy'
import { winStory, type Story } from '../share/story'
import { BOT_LEVEL_NAME, botChoosesTrash, botMove, botMs, botWantsMulligan, THINK_FX_MS, THINK_MS, THINK_TIP_MS, type BotLevel, type BotMove } from './bot'
import { deckOut, gameStartPrompt, settle, startOfTurnPrompts, turnStart } from './fieldRules'
import { attackEvents, battleEndEvents, battleEvents, blockEvents, diffMine, diffOpp, reactionPrompts, type RxEvent } from './reactions'
import { applyMod, endBattle, expireTags, findField, mapCard, moveTo, noteEv, mulligan, newGame, startGame, startTurn, toPublic, type Aura, type VCard, type VState } from './virtual'
import { AttackArrow } from './AttackArrow'
import { BattlePanel } from './BattlePanel'
import { EffectQueue } from './EffectQueue'
import type { OppView } from './contFx'
import { puzzleDefense, puzzleEffect, puzzleMove, puzzleTrigger, thinkDefense, thinkEffect, thinkMove, thinkTip, thinkTrigger } from './botThink'
import { TipButton } from './TipButton'
import type { TipAsk } from './advise'
import type { FxAsk, FxPoint, SimBattle, SimState } from './sim'
import { applyVact, atkCostPrompt, awayCands, detectEffects, endOfTurnPrompts, oppAttackPrompts, promptFor, withCont, type Prompt, type VAct } from './effectRun'
import { FeedbackButton } from '../account/Feedback'
import { SfxToggle, showDefense } from './FxLayer'
import { GAME_STEPS, Tutorial, tutSeen } from '../../app/Tutorial'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { CardImg } from '../../shared/CardImg'
import './match.css'
import { sfx } from '../../shared/sfx'
import { isTurnLine, LogText } from '../../shared/LogText'
import { useMyLook } from '../profile/look'
import { OppBoardView, VirtualPlay } from './VirtualPlay'
import { ReplacePrompt } from './ReplacePrompt'
import { HandTrashPrompt } from './HandTrashPrompt'
import { ChoicePrompt } from './ChoicePrompt'
import { CardChoice, frontOf, Queued } from './CardChoice'
import { applyReplace, botPicksReplace, nextReplace, replaceVact, type RepOpt } from './replace'
import { boardView } from './contFx'
import { GuidedCoach } from './GuidedCoach'
import { guidedStart } from './guided'
import { began, dailyStart, gaveUp, hinted, solved, type Daily, type DailyLog } from './daily'
import { DAILY_KIT, DailyPanel, type PuzzleKit } from './DailyPanel'
import { stepText } from './lethal'
import type { DailyEvent } from '../../../shared/daily'
import { useWakeLock } from '../../shared/wakeLock'
import { setupRows, syncTrain } from './trainSync'
import { nextFirst, summarize, type TrainSetup } from './training'
import { NoteButton, NoteReminder } from '../notes/NoteButton'
import { TrainScore } from './TrainScore'
import type { FromStart } from './playFrom'
import { loadSolo, SOLO_SAVE, trainKey, type SoloSave } from './soloSave'

type Side = 0 | 1
export type Snap = {
  p: [VState | null, VState | null]
  /** Lado que estou controlando (embaixo). */
  side: Side
  /** De quem é o turno (0 = ninguém começou). */
  active: Side
  turn: number
  log: { side: Side | null; text: string }[]
  winner: Side | null
  /** Quem começa, escolhido antes da mão inicial (dados/escolha vêm primeiro). */
  first?: Side
}

/** Pedidos em que o dono da mão escolhe as cartas. */
const OWN_HAND: VAct['op'][] = ['handTrash', 'handBottom']
/** Efeitos que só valem com a carta em campo. */
const FIELD_TIMINGS = ['endOfTurn', 'activateMain', 'whenAttacking', 'onBlock']

const START: Snap = { p: [null, null], side: 0, active: 0, turn: 0, log: [], winner: null }
const DEFAULT_NAMES = ['Jogador 1', 'Jogador 2']
/** Lado do robô quando a Prática solo é contra o robô. */
const BOT: Side = 1

/** Prática solo: você controla os dois lados, um de cada vez, e pode voltar qualquer jogada. */
/** Partida de torneio contra um robô: deck e nível do robô vêm do torneio; o resultado é mandado no fim. */
export type SoloMatch = { bot: { deck: string | null; level: BotLevel }; botName: string; myName: string; onResult: (won: boolean) => void; best3?: SoloBest3 }
/** Melhor de 3 contra o robô do torneio: jogos antes deste (meus, do robô), quem começa (nulo = eu escolho; sem valor = sorteio)
 * e os decks do jogo 1. onNext abre o próximo jogo. */
export type SoloBest3 = { score: [number, number]; first?: Side | null; decks?: [string, string]; onNext: (first: Side | null, decks: [string, string]) => void }

/** Treino de confronto: decks, nível e quem começa já escolhidos. resume: volta à partida guardada. */
export type SoloTrain = { setup: TrainSetup; resume?: boolean; onNext: () => void }

/** Continua uma partida do replay: a mesa já pronta no começo de um turno. onAgain: recomeça do mesmo ponto. */
export type SoloFrom = { start: FromStart; onAgain: () => void }

/** guided: primeira partida guiada (decks em ordem, robô Fácil e o treinador na tela). onNormal abre uma partida comum contra o robô.
 * daily: desafio (mesa pronta; só existe este turno, e o robô se defende pelo resolvedor de lethal.ts). kit: onde fica o registro
 * e as janelas de começo e fim; sem ele, é o desafio do dia. */
export function SoloPractice({ decks, byId, onOpenDecks, onExit, match, guided, daily, kit = DAILY_KIT, train, from }: { decks: Deck[]; byId: Map<string, Card>; onOpenDecks: () => void; onExit: () => void; match?: SoloMatch; guided?: { onNormal: () => void }; daily?: Daily; kit?: PuzzleKit; train?: SoloTrain; from?: SoloFrom }) {
  /** Partida montada pelo app: sem escolher deck, sem salvar e fora do histórico. */
  const staged = !!guided || !!daily
  /** Não vai para o histórico, as estatísticas nem a partida salva. */
  const loose = staged || !!from
  /** Desafio: a solução está sendo jogada sozinha na mesa. */
  const [demo, setDemo] = useState(false)
  useWakeLock(true)
  // Histórico completo: cada ação vira um passo. "at" é o passo que está na tela.
  const [hist, setHist] = useState<{ steps: Snap[]; at: number }>(() => {
    if (from) {
      const { p, active, turn } = from.start
      return { steps: [{ ...START, p, first: active, active, turn, log: [{ side: null, text: `Turno ${turn}: a partida continua daqui.` }] }], at: 0 }
    }
    // Melhor de 3 do torneio, robô perdeu o jogo anterior: ele escolhe começar.
    const first = match?.best3?.first
    return { steps: [first == null ? START : { ...START, first, log: [{ side: null, text: `${match!.botName} perdeu o jogo anterior e escolheu começar.` }] }], at: 0 }
  })
  // Contra o robô: você fica sempre embaixo (Jogador 1) e o robô joga o lado de cima.
  /** Tapete e verso escolhidos: valem para o meu lado (0). */
  const { look } = useMyLook()
  const [bot, setBot] = useState(() => !!match || loose || !!train || ['1', '2'].includes(localStorage.getItem('mesa.soloBot') ?? ''))
  /** Robô contra robô: os dois lados jogam sozinhos (para assistir ou testar). */
  const [both, setBoth] = useState(() => !match && !loose && !train && localStorage.getItem('mesa.soloBot') === '2')
  const isBot = (sd: Side) => bot && (both || demo || sd === BOT)
  const NAMES = match ? [match.myName, match.botName] : bot ? (both ? ['Robô 1', 'Robô 2'] : ['Você', 'Robô']) : DEFAULT_NAMES
  const [botLevel, setBotLevel] = useState<BotLevel>(() => (guided ? 'easy' : daily ? 'hard' : (from?.start.level ?? train?.setup.level ?? match?.bot.level)) ?? ((localStorage.getItem('mesa.botLevel') as BotLevel) || 'normal'))
  /** Testes: "mesa.botLevel1" dá outro nível ao robô do lado de cima (comparar níveis trocando de lado). */
  const levelOf = (sd: Side): BotLevel => (sd === 1 && !staged && (localStorage.getItem('mesa.botLevel1') as BotLevel)) || botLevel
  const g = hist.steps[hist.at]
  ;(window as unknown as { __solo?: unknown }).__solo = g
  /** Efeitos que você já abriu neste turno, para a dica não repetir. */
  const myTried = useRef<{ turn: number; set: Set<string> }>({ turn: -1, set: new Set() })
  const gRef = useRef(g)
  gRef.current = g
  const commit = useCallback((f: (s: Snap) => Snap) => {
    setHist((h) => {
      const cur = h.steps[h.at]
      const next = f(cur)
      if (next === cur) return h
      // Agir no passado apaga o "futuro" e segue por esse caminho.
      const steps = [...h.steps.slice(0, h.at + 1), next].slice(-400)
      return { steps, at: steps.length - 1 }
    })
  }, [])
  const goTo = (i: number) => {
    myTried.current.set.clear()
    setPicking(null)
    setBattle(null)
    setTriggers(null)
    setPrompts([])
    setHist((h) => ({ ...h, at: Math.max(0, Math.min(h.steps.length - 1, i)) }))
  }

  const best3 = match?.best3
  const [deckIdx, setDeckIdx] = useState<[number, number]>(() => [Math.max(0, decks.findIndex((d) => d.name === best3?.decks?.[0])), 0])
  /** Placar da melhor de 3 contando o jogo da mesa, se ele já acabou. */
  const games: [number, number] = best3 ? [best3.score[0] + (g.winner === 0 ? 1 : 0), best3.score[1] + (g.winner === 1 ? 1 : 0)] : [0, 0]
  const gameNo = best3 ? best3.score[0] + best3.score[1] + 1 : 1
  /** Perdi o jogo anterior: eu escolho quem começa. */
  const iPick = !!best3 && best3.first === null
  // Guarda a partida em andamento; a que acabou é apagada.
  const [saved, setSaved] = useState<SoloSave | null>(() => (match || loose || train ? null : loadSolo(SOLO_SAVE)))
  const trainSetup = train?.setup
  const sealed = trainSetup?.sealed
  useEffect(() => {
    if (match || both || loose) return
    const key = trainSetup ? trainKey(trainSetup) : SOLO_SAVE
    if (g.winner != null) localStorage.removeItem(key)
    else if (g.turn > 0) {
      try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), g, bot, ...(trainSetup ? { train: trainSetup } : {}) } satisfies SoloSave))
      } catch {
        /* sem espaço */
      }
    }
  }, [g, bot, both, match, loose, trainSetup])
  const resumeSolo = () => {
    if (!saved) return
    setBot(saved.bot)
    setBoth(false)
    setHist({ steps: [saved.g], at: 0 })
    setSaved(null)
  }
  // Sons: fim de partida e começo do seu turno contra o robô.
  useEffect(() => {
    if (g.winner != null) sfx(!bot || both || g.winner === 0 ? 'win' : 'lose')
  }, [g.winner, bot, both])
  useEffect(() => {
    if (bot && !both && g.turn > 0 && g.active === 0 && g.winner == null) sfx('turn')
  }, [bot, both, g.turn, g.active, g.winner])
  // Tutorial: abre sozinho na primeira partida (quando os dois decks estão na mesa).
  const [tut, setTut] = useState(false)
  useEffect(() => {
    if (!staged && !tutSeen('game') && g.p[0] && g.p[1] && !both) setTut(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!g.p[0], !!g.p[1]])
  /** Fechou a janela de fim de partida (guarda o passo em que fechou). */
  const [endClosed, setEndClosed] = useState<number | null>(null)
  const rematch = () => {
    setEndClosed(null)
    goTo(0)
    setHist({ steps: [START], at: 0 })
    setupSide(0)
    setupSide(1)
  }
  // Partida guiada: os dois lados já entram prontos e você começa.
  const [guidedN, setGuidedN] = useState(0)
  useEffect(() => {
    if (!guided || !byId.size) return
    const p = guidedStart()
    setEndClosed(null)
    setHist({ steps: [{ ...START, p, first: 0, log: [{ side: null, text: 'Partida guiada: você começa.' }] }], at: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId.size, guidedN])
  // Treino de confronto: os dois decks já entram embaralhados; você só decide a mão.
  useEffect(() => {
    if (!trainSetup || !byId.size) return
    const back = train?.resume ? loadSolo(trainKey(trainSetup)) : null
    if (back) return setHist({ steps: [back.g], at: 0 })
    const first = nextFirst(trainSetup.start, setupRows(trainSetup))
    setHist({ steps: [{ ...START, first, log: [{ side: null, text: `${NAMES[first]} começa (decidido antes da mão inicial).` }] }], at: 0 })
    setupSide(0, trainSetup.mine)
    setupSide(1, trainSetup.foe)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId.size])
  /** Placar do confronto; relido quando a partida termina e é gravada. */
  const [savedN, setSavedN] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const score = useMemo(() => (trainSetup ? summarize(setupRows(trainSetup)) : null), [trainSetup, savedN])
  const canGiveUp = bot && !both && !staged && g.turn > 0 && g.winner == null
  const giveUp = () => {
    if (!confirm(train && !sealed ? 'Desistir desta partida? Ela conta como derrota no confronto.' : match || sealed ? 'Desistir desta partida? Ela conta como derrota.' : 'Desistir da partida? A vitória fica com o robô.')) return
    setPicking(null)
    setBattle(null)
    setTriggers(null)
    setPrompts([])
    commit((cur) => (cur.winner != null ? cur : { ...cur, winner: BOT, log: [...cur.log, { side: 0, text: 'desistiu da partida.' }] }))
  }
  useEffect(() => {
    if (!guided || g.winner == null) return
    // Quem terminou já conhece a mesa: o passo a passo das telas não abre sozinho depois.
    localStorage.setItem('mesa.guided', '1')
    localStorage.setItem('mesa.tut.game', '1')
  }, [guided, g.winner])
  // Desafio do dia: a mesma mesa toda vez que recomeça.
  const [log, setLog] = useState(kit.book.read)
  const logRef = useRef(log)
  const saveLog = (f: (l: DailyLog) => DailyLog) => {
    logRef.current = f(logRef.current)
    setLog(logRef.current)
    kit.book.write(logRef.current)
  }
  /** Muda o registro e avisa a conta, se ainda valer (resolvido não muda mais). */
  const dailyDid = (kind: DailyEvent, f: (l: DailyLog) => DailyLog) => {
    const before = logRef.current
    saveLog(f)
    if (logRef.current !== before) void kit.book.tell(kind, logRef.current).then((up) => (up ? saveLog(up) : kind === 'solved' && saveLog((l) => ({ ...l, ranked: false }))))
  }
  useEffect(() => {
    if (daily) void kit.book.sync().then((up) => up && saveLog(up))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daily])
  /** A tentativa começa na primeira jogada (abrir e só olhar a mesa não conta). */
  const [begun, setBegun] = useState(false)
  const beginDaily = () => {
    if (begun) return
    setBegun(true)
    dailyDid('start', began)
  }
  const [intro, setIntro] = useState(true)
  const [lostTurn, setLostTurn] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const startDaily = (watch = false) => {
    if (!daily) return
    setPicking(null)
    setBattle(null)
    setTriggers(null)
    setPrompts([])
    setHandAsk(null)
    setChooseAsk(null)
    setRepAsk(null)
    setLostTurn(false)
    setHint(null)
    setDemo(watch)
    setBegun(false)
    if (watch) dailyDid('seen', gaveUp)
    setHist({ steps: [{ ...START, p: dailyStart(daily, kit.name), first: 0, active: 0, turn: daily.turn, log: [{ side: null, text: watch ? 'Esta é a solução, jogada contra a melhor defesa.' : `${kit.name}: vença neste turno.` }] }], at: 0 })
  }
  useEffect(() => {
    if (daily && byId.size) startDaily()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId.size, daily])
  useEffect(() => {
    if (!daily || demo || !hist.at) return
    beginDaily()
    if (g.winner === 0) dailyDid('solved', solved)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.at, g.winner])
  const side = g.side
  const other: Side = side === 0 ? 1 : 0
  /** Ainda falta escolher quem começa (vem antes de embaralhar). */
  const needFirst = g.turn === 0 && g.first == null && !(bot && both)
  const s = g.p[side]
  const o = g.p[other]
  const myTurn = g.turn > 0 && g.active === side

  // Texto dos efeitos das cartas dos dois decks (palavras-chave como [Blocker], [Rush], [Trigger]).
  const [effects, setEffects] = useState<Map<string, string | null>>(new Map())
  const idsKey = [g.p[0]?.deckName, g.p[1]?.deckName, byId.size].join('|')
  useEffect(() => {
    const ids = new Set<string>()
    for (const st of gRef.current.p) {
      if (!st) continue
      for (const c of [st.leader, st.stage, ...st.deck, ...st.hand, ...st.life, ...st.chars, ...st.trash]) if (c) ids.add(c.id)
    }
    let cancel = false
    Promise.all([...ids].map((id) => (byId.get(id) ? loadDetail(byId.get(id)!) : null))).then((ds) => {
      if (cancel) return
      const m = new Map<string, string | null>()
      for (const d of ds) {
        if (!d) continue
        m.set(d.id, d.effect)
        if (d.trigger) m.set(`trigger:${d.id}`, d.trigger)
      }
      setEffects(m)
    })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  const act = useCallback(
    (next: VState, log?: { text: string; public?: boolean }) =>
      commit((cur) => {
        const p: Snap['p'] = [...cur.p]
        p[cur.side] = next
        return { ...cur, p, log: log ? [...cur.log, { side: cur.side, text: log.text }] : cur.log }
      }),
    [commit],
  )
  // Efeitos das cartas: cada efeito pertence a um lado e age no estado daquele lado.
  const [prompts, setPrompts] = useState<(Prompt & { side: Side })[]>([])
  const pushP = (p: Prompt | null, sd: Side) => {
    if (p) setPrompts((l) => [...l, { ...p, side: sd }])
  }
  /** Ação num lado específico (usada pela janela de efeitos e pelos efeitos no outro lado). */
  /** Efeitos de reação ("When …") de um lado. */
  const fireRx = (sd: Side, events: RxEvent[], st: VState | null = gRef.current.p[sd]) => {
    const cur = gRef.current
    if (!st || !events.length || !cur.turn) return
    const found = reactionPrompts(st, events, byId, effects, cur.active === sd, cur.turn)
    if (found.length) setPrompts((l) => [...l, ...found.map((f) => ({ ...f, side: sd }))])
  }
  const actSide = (sd: Side) => (next0: VState, log?: { text: string; public?: boolean }) => {
    const prev = gRef.current.p[sd]
    const next = settle(prev, next0, effects)
    const found = detectEffects(prev, next, log?.text, byId, effects, gRef.current.turn > 0 && gRef.current.active === sd)
    if (found.length) setPrompts((l) => [...l, ...found.map((f) => ({ ...f, side: sd }))])
    fireRx(sd, diffMine(prev, next), next)
    const os: Side = sd === 0 ? 1 : 0
    if (prev) fireRx(os, diffOpp(toPublic(prev), toPublic(next), byId))
    commit((cur) => {
      const p: Snap['p'] = [...cur.p]
      p[sd] = next
      return { ...cur, p, log: log ? [...cur.log, { side: sd, text: log.text }] : cur.log }
    })
  }
  const actMine: typeof act = (next, log) => actSide(gRef.current.side)(next, log)
  const [handAsk, setHandAsk] = useState<{ side: Side; act: VAct } | null>(null)
  const [chooseAsk, setChooseAsk] = useState<{ side: Side; from: Side; act: VAct } | null>(null)
  const [repAsk, setRepAsk] = useState<{ side: Side; act: VAct; opts: RepOpt[]; uid: string; skip?: string[] } | null>(null)
  /** Aplica o efeito no outro lado; se uma carta dele puder ficar em campo pagando um custo ("instead"), o dono decide. */
  const applyOppFrom = (sd: Side) => (a: VAct): void => {
    const os: Side = sd === 0 ? 1 : 0
    const st = gRef.current.p[os]
    if (!st) return
    if (a.op === 'choose') {
      if (isBot(os)) {
        if (botChoosesTrash(st.hand.length, a.trash ?? 1)) return applyOppFrom(sd)({ op: 'handTrash', n: a.trash, src: a.src })
        const me = gRef.current.p[sd]
        if (me) actSide(sd)(applyVact(me, { op: 'draw', n: a.n, src: a.src }, byId).next, { text: `${NAMES[os]} escolheu: compra ${a.n ?? 1} (efeito de ${a.src ?? '?'}).` })
        return
      }
      setChooseAsk({ side: os, from: sd, act: a })
      return
    }
    if (!isBot(os) && ((OWN_HAND.includes(a.op) && st.hand.length) || (a.op === 'ownAway' && awayCands(st, a).length))) {
      setHandAsk({ side: os, act: a })
      return
    }
    runRep(os, a, [])
  }
  /** Efeito do oponente que tira cartas do campo (ou descansa): cada carta que pode ficar pergunta ao dono (o robô decide sozinho). */
  const runRep = (os: Side, a: VAct, skip: string[], texts: string[] = [], st0?: VState) => {
    let st = st0 ?? gRef.current.p[os]
    const ot = gRef.current.p[os === 0 ? 1 : 0]
    if (!st) return
    for (;;) {
      const nx = nextReplace(st, a, gRef.current.active === os, gRef.current.turn, byId, effects, ot ? boardView(toPublic(ot)) : null, skip)
      if (!nx) break
      if (!isBot(os)) {
        if (texts.length) actSide(os)(st, { text: texts.join(' ') })
        setRepAsk({ side: os, act: a, opts: nx.opts, uid: nx.uid, skip })
        return
      }
      const pick = botPicksReplace(st, nx.opts, byId)
      if (!pick) {
        skip = [...skip, nx.uid]
        continue
      }
      const r = payRep(os, st, a, nx.uid, pick)
      st = r.st
      a = r.a
      texts.push(r.text)
    }
    finishRep(os, st, a, texts)
  }
  /** Paga o custo para a carta ficar; devolve o resto do efeito. */
  const payRep = (os: Side, st: VState, a: VAct, u: string, pick: RepOpt, picked?: string[]) => {
    const nm = byId.get(st.chars.find((c) => c.uid === u)?.id ?? '')?.name ?? '?'
    const ov = replaceVact(st, pick, byId, picked)
    if (ov) setTimeout(() => applyOppFrom(os)(ov))
    return { st: applyReplace(st, pick, gRef.current.turn, byId, picked), a: { ...a, uids: (a.uids ?? []).filter((x) => x !== u) }, text: `${nm} ficou ${a.op === 'rest' ? 'de pé' : 'em campo'} no lugar (${pick.label}).` }
  }
  const finishRep = (os: Side, st: VState, rest: VAct, texts: string[]) => {
    // Sem uids: efeito que não mira carta (vida para o lixo, descansar DON!!…). Lista vazia: todas ficaram em campo pagando o custo.
    if (!rest.uids || rest.uids.length) {
      const r = applyVact(st, rest, byId)
      st = r.next
      texts.push(r.text)
    }
    actSide(os)(st, { text: texts.join(' ') })
  }
  const contOf = (sd: Side) => {
    const st = g.p[sd]
    const ot = g.p[sd === 0 ? 1 : 0]
    const view = (x: VState, mine: boolean): OppView & { aura?: Aura } => ({
      life: x.life.length,
      hand: x.hand.length,
      don: x.donActive + x.donRested + [x.leader, ...x.chars].reduce((t, c) => t + (c?.don ?? 0), 0),
      chars: x.chars,
      leader: x.leader,
      aura: mine ? undefined : withCont(x, effects, byId, g.turn > 0 && g.active !== sd, view(st!, true)).aura,
    })
    return st ? withCont(st, effects, byId, g.turn > 0 && g.active === sd, ot ? view(ot, false) : null) : null
  }
  const reset = (st: VState | null) =>
    commit((cur) => {
      const p: Snap['p'] = [...cur.p]
      p[cur.side] = st
      return { ...cur, p }
    })

  // Começa um lado (embaralha o deck escolhido e compra 5).
  const setupSide = (sd: Side, deck?: Deck) => {
    const d = deck ?? decks[deckIdx[sd]] ?? decks[0]
    if (!d) return
    commit((cur) => {
      const p: Snap['p'] = [...cur.p]
      p[sd] = newGame(d)
      const log = [...cur.log, { side: sd, text: `embaralhou "${d.name}" e comprou 5 cartas.` }]
      // Robô: troca a mão inicial se ela for ruim.
      if (isBot(sd) && botWantsMulligan(p[sd]!, byId, levelOf(sd))) {
        p[sd] = mulligan(p[sd]!)
        log.push({ side: sd, text: 'fez mulligan (embaralhou a mão de volta e comprou 5).' })
      }
      return { ...cur, p, log }
    })
  }

  const swap = () => {
    setPicking(null)
    commit((cur) => ({ ...cur, side: cur.side === 0 ? 1 : 0 }))
  }

  // 1º passo da partida: escolher quem começa (antes de embaralhar e da mão inicial).
  const chooseFirst = (f: Side) => commit((cur) => ({ ...cur, first: f, log: [...cur.log, { side: null, text: `${NAMES[f]} começa (decidido antes da mão inicial).` }] }))
  // Quem começa: mantém as mãos que faltam, aplica o 1º turno.
  const begin = (first: Side) => {
    // "At the start of the game, play up to 1 … Stage card from your deck" (OP13-079).
    for (const sd of [first, first === 0 ? 1 : 0] as Side[]) {
      const st = gRef.current.p[sd]
      if (st) pushP(gameStartPrompt(st, effects), sd)
    }
    commit((cur) => {
      const p: Snap['p'] = [...cur.p]
      const log = [...cur.log]
      for (const sd of [0, 1] as Side[]) {
        const st = p[sd]
        if (st && !st.started) {
          const life = (st.leader ? byId.get(st.leader.id)?.cost : null) ?? 5
          p[sd] = startGame(st, life)
          log.push({ side: sd, text: `manteve a mão e colocou ${life} vidas.` })
        }
      }
      p[first] = startTurn(p[first]!, { first: true, turn: 1 })
      log.push({ side: null, text: `Turno 1: ${NAMES[first]} começa (+1 DON!!, sem compra).` })
      return { ...cur, p, active: first, side: bot ? 0 : first, turn: 1, log }
    })
  }

  // [End of Your Turn]: ao passar, primeiro abrem os efeitos de fim de turno; o turno passa quando todos terminarem.
  const eotDone = useRef(-1)
  const sotDone = useRef(-1)
  const [pendingPass, setPendingPass] = useState(-1)
  const endTurnSolo = () => {
    if (daily) {
      // O desafio acaba junto com o turno.
      if (!demo) beginDaily()
      setLostTurn(true)
      return
    }
    const cur = gRef.current
    if (eotDone.current !== cur.turn) {
      eotDone.current = cur.turn
      const found = endOfTurnPrompts(cur.p[cur.active], effects, cur.turn)
      if (found.length) {
        setPrompts((l) => [...l, ...found.map((f) => ({ ...f, side: cur.active }))])
        setPendingPass(cur.turn)
        return
      }
    }
    // "This effect can be activated at the start of your turn.": abre antes de o próximo jogador desvirar e comprar.
    const nx: Side = cur.p[cur.active]?.extraTurn ? cur.active : cur.active === 0 ? 1 : 0
    if (sotDone.current !== cur.turn) {
      sotDone.current = cur.turn
      const foe = cur.p[nx === 0 ? 1 : 0]
      const found = startOfTurnPrompts(cur.p[nx], foe && boardView(toPublic(foe)), byId, effects)
      if (found.length) {
        setPrompts((l) => [...l, ...found.map((f) => ({ ...f, side: nx }))])
        setPendingPass(cur.turn)
        return
      }
    }
    setPendingPass(-1)
    passTurn()
  }
  const passTurn = () =>
    commit((cur) => {
      // "You lose at the end of the turn in which your deck becomes 0 cards" (OP15-022).
      for (const sd of [cur.active, cur.active === 0 ? 1 : 0] as Side[])
        if (deckOut(cur.p[sd], effects) === 'later') return { ...cur, winner: sd === 0 ? 1 : 0, log: [...cur.log, { side: null, text: `Fim do turno com o deck vazio: ${NAMES[sd]} perdeu.` }] }
      const extra = !!cur.p[cur.active]?.extraTurn
      const nextSide: Side = extra ? cur.active : cur.active === 0 ? 1 : 0
      const turn = cur.turn + 1
      const clear = (st: VState | null) => {
        if (!st) return st
        const c = (v: VCard | null) => (v && v.boost ? { ...v, boost: 0 } : v)
        const e = expireTags(st, turn)
        return { ...e, leader: c(e.leader), stage: c(e.stage), chars: e.chars.map((v) => c(v)!) }
      }
      const p: Snap['p'] = [clear(cur.p[0]), clear(cur.p[1])]
      if (extra) p[cur.active] = { ...p[cur.active]!, extraTurn: undefined }
      const st = p[nextSide]!
      const add = Math.min(st.donDeck, 2)
      const view = (x: VState): OppView => boardView(toPublic(x))!
      const foe = p[nextSide === 0 ? 1 : 0]
      const mine = withCont(st, effects, byId, true, foe && view(foe))
      const oppAura = foe ? withCont(foe, effects, byId, false, view(st)).aura : undefined
      p[nextSide] = startTurn(st, { first: false, turn, ...turnStart(mine, mine.aura, oppAura, byId, effects) })
      return {
        ...cur,
        p,
        active: nextSide,
        side: bot ? 0 : nextSide,
        turn,
        log: [...cur.log, { side: null, text: `Turno ${turn}${extra ? ' (turno extra)' : ''}: ${NAMES[nextSide]} desvirou tudo, comprou 1 e recebeu +${add} DON!!.` }],
      }
    })

  // Batalha: o lado do turno ataca; a defesa usa a mão do outro lado.
  const [picking, setPicking] = useState<VCard | null>(null)
  /** Motivo de um ataque proibido por efeito ("You cannot attack a Leader during this turn"). */
  const [atkWarn, setAtkWarn] = useState<string | null>(null)
  const [battle, setBattle] = useState<{ attack: AttackMsg; defender: Side; n: number } | null>(null)
  const battleN = useRef(0)
  const [triggers, setTriggers] = useState<{ side: Side; cards: VCard[] } | null>(null)
  const onAttack = (a: VCard) => setPicking(a)
  const chooseTarget = (t: VCard, kind: 'leader' | 'char') => {
    if (!picking) return
    const st = gRef.current.p[gRef.current.side]
    const ban = st && attackBan(st, picking, kind, byId.get(t.id))
    if (ban) return setAtkWarn(ban)
    setAtkWarn(null)
    setPicking(null)
    doAttack(gRef.current.side, picking, t, kind)
  }
  /** Ataque de um lado (você ou o robô): descansa o atacante, abre a defesa do outro lado e o [When Attacking]. */
  const doAttack = (sd: Side, a: VCard, t: VCard, kind: 'leader' | 'char') => {
    const cur = gRef.current
    const st = cur.p[sd]
    if (!st) return
    const card = byId.get(a.id)
    const eff = effects.get(a.id)
    const attack: AttackMsg = {
      attackerUid: a.uid,
      attackerId: a.id,
      attackerName: card?.name ?? a.id,
      power: powerOf(a, card, true),
      target: { kind, uid: t.uid, id: t.id, name: byId.get(t.id)?.name ?? t.id },
      doubleAttack: hasKw(a, eff, 'Double Attack'),
      banish: hasKw(a, eff, 'Banish'),
      unblockable: hasKw(a, eff, 'Unblockable'),
    }
    commit((c) => {
      const p: Snap['p'] = [...c.p]
      p[sd] = mapCard(p[sd]!, a.uid, (x) => ({ ...x, rested: true, ...(kind === 'char' ? { bt: c.turn } : {}) }))
      return { ...c, p, log: [...c.log, { side: sd, text: `atacou ${kind === 'leader' ? 'o Líder' : attack.target.name} com ${attack.attackerName} (${attack.power}).` }] }
    })
    setBattle({ attack, defender: sd === 0 ? 1 : 0, n: ++battleN.current })
    if (hasTag(a, ATK_COST)) pushP(atkCostPrompt(a), sd)
    pushP(promptFor(a, 'whenAttacking', effects, cur.turn), sd)
    const ev = attackEvents(a, t, kind)
    fireRx(sd, [...ev.atk, { kind: 'rested', uid: a.uid }])
    const ds: Side = sd === 0 ? 1 : 0
    fireRx(ds, ev.def)
    // [On Your Opponent's Attack]: o robô decide se usa; o jogador ativa pelo ⚡ da carta.
    if (isBot(ds)) for (const f of oppAttackPrompts(gRef.current.p[ds], effects, cur.turn)) pushP(f, ds)
  }
  /** Um efeito do defensor mudou o alvo do ataque. */
  const retarget = (c: VCard) => {
    const b = battle
    if (!b || b.attack.target.uid === c.uid) return
    const kind = gRef.current.p[b.defender]?.leader?.uid === c.uid ? 'leader' : 'char'
    setBattle({ ...b, attack: { ...b.attack, target: { kind, uid: c.uid, id: c.id, name: byId.get(c.id)?.name ?? c.id } } })
    if (kind === 'leader') return
    const ev = battleEvents({ uid: b.attack.attackerUid, id: b.attack.attackerId }, c)
    fireRx(b.defender, ev.def)
    fireRx(b.defender === 0 ? 1 : 0, ev.atk)
  }
  /** Um bloqueador entrou no lugar do alvo: [On Block] e "when this Character battles …" dos dois lados. */
  const onBlock = (c: VCard) => {
    const b = battle
    if (!b) return
    const atkSide: Side = b.defender === 0 ? 1 : 0
    pushP(promptFor(c, 'onBlock', effects, gRef.current.turn), b.defender)
    const ev = blockEvents({ uid: b.attack.attackerUid, id: b.attack.attackerId }, c)
    fireRx(b.defender, ev.def)
    fireRx(atkSide, ev.atk)
  }
  const resolveDefense = (next0: VState, result: BattleResult, trig0: VCard[]) => {
    const b = battle
    if (!b) return
    setBattle(null)
    // Quem atacou vê o que o defensor usou (no modo robô, só quando o robô defende).
    if (!bot || isBot(b.defender)) showDefense(result, NAMES[b.defender])
    const prevDef = gRef.current.p[b.defender]
    const next = endBattle(settle(prevDef, next0, effects))
    // [Trigger] só da vida que foi mesmo para a mão.
    const trig = trig0.filter((c) => next.hand.some((h) => h.uid === c.uid))
    const found = detectEffects(prevDef, next, undefined, byId, effects, gRef.current.active === b.defender)
    if (found.length) setPrompts((l) => [...l, ...found.map((f) => ({ ...f, side: b.defender }))])
    const atkSide: Side = b.defender === 0 ? 1 : 0
    const leaderHit = result.hit && b.attack.target.kind === 'leader'
    // Fim da batalha com um Personagem (o alvo ou quem bloqueou).
    const atkSt = gRef.current.p[atkSide]
    const foe = result.blockerUid ?? (b.attack.target.kind === 'char' ? b.attack.target.uid : null)
    const foeCard = foe ? prevDef?.chars.find((c) => c.uid === foe) : null
    const ends = battleEndEvents(atkSt && findField(atkSt, b.attack.attackerUid), foeCard, !!foe && !next.chars.some((c) => c.uid === foe), atkSt?.leader?.uid === b.attack.attackerUid)
    fireRx(b.defender, [...diffMine(prevDef, next), ...ends.def, ...(leaderHit ? [{ kind: 'damage', side: 'mine' } as RxEvent] : [])], next)
    const atkEv: RxEvent[] = prevDef ? diffOpp(toPublic(prevDef), toPublic(next), byId) : []
    if (leaderHit) atkEv.push({ kind: 'damage', side: 'opp', attackerUid: b.attack.attackerUid })
    if (/foi nocauteado/.test(result.text)) atkEv.push({ kind: 'battleKo', attackerUid: b.attack.attackerUid })
    fireRx(atkSide, [...atkEv, ...ends.atk])
    commit((cur) => {
      const p: Snap['p'] = [...cur.p]
      p[b.defender] = next
      if (p[atkSide]) p[atkSide] = endBattle(foeCard ? mapCard(p[atkSide]!, b.attack.attackerUid, (x) => ({ ...x, bt: cur.turn })) : p[atkSide]!)
      const log = [...cur.log, { side: b.defender, text: result.text }]
      if (result.defeated) log.push({ side: null, text: `${NAMES[b.defender === 0 ? 1 : 0]} venceu a partida!` })
      return { ...cur, p, log, winner: result.defeated ? (b.defender === 0 ? 1 : 0) : cur.winner }
    })
    if (trig.length) setTriggers({ side: b.defender, cards: trig })
  }
  const resolveTrigger = (activate: boolean) => {
    const t = triggers
    if (!t) return
    const c = t.cards[0]
    if (activate) {
      commit((cur) => {
        const p: Snap['p'] = [...cur.p]
        p[t.side] = noteEv(moveTo(p[t.side]!, c.uid, 'trash'), { op: 'trigger', by: 'mine', uid: c.uid, id: c.id })
        return { ...cur, p, log: [...cur.log, { side: t.side, text: `ativou o [Trigger] de ${byId.get(c.id)?.name ?? c.id}.` }] }
      })
      fireRx(t.side, [{ kind: 'trigger', side: 'mine' }])
      fireRx(t.side === 0 ? 1 : 0, [{ kind: 'trigger', side: 'opp' }])
      pushP(promptFor(c, 'trigger', effects), t.side)
    }
    setTriggers(t.cards.length > 1 ? { ...t, cards: t.cards.slice(1) } : null)
  }

  // Deck vazio: perde na hora (ou vence, com OP03-040 e P-117).
  useEffect(() => {
    if (!g.turn || g.winner != null) return
    for (const sd of [g.active, g.active === 0 ? 1 : 0] as Side[]) {
      const r = deckOut(g.p[sd], effects)
      if (r !== 'lose' && r !== 'win') continue
      const w: Side = r === 'win' ? sd : sd === 0 ? 1 : 0
      commit((cur) => ({ ...cur, winner: w, log: [...cur.log, { side: null, text: r === 'win' ? `${NAMES[sd]} ficou sem cartas no deck e venceu (regra do Líder).` : `${NAMES[sd]} ficou sem cartas no deck: ${NAMES[w]} venceu.` }] }))
      return
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, effects])

  // Atalhos: ← → voltam e avançam jogadas.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (staged || train || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'))) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        setPicking(null)
        setBattle(null)
        setTriggers(null)
        setPrompts([])
      }
      if (e.key === 'ArrowLeft') setHist((h) => ({ ...h, at: Math.max(0, h.at - 1) }))
      if (e.key === 'ArrowRight') setHist((h) => ({ ...h, at: Math.min(h.steps.length - 1, h.at + 1) }))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])


  const names = useMemo(() => {
    const m = new Map<string, string>()
    for (const st of g.p) {
      if (!st) continue
      for (const c of [st.leader, st.stage, ...st.deck, ...st.hand, ...st.life, ...st.chars, ...st.trash]) {
        const card = c && byId.get(c.id)
        if (card) m.set(card.name, card.id)
      }
    }
    return m
  }, [g.p, byId])

  const atkHalf = battle && battle.defender === side ? '.opp-half' : '.my-half'
  const defHalf = atkHalf === '.my-half' ? '.opp-half' : '.my-half'
  /** Cópia da partida como está agora, para o robô difícil simular. */
  const simState = (): SimState | null => {
    const cur = gRef.current
    if (!cur.p[0] || !cur.p[1]) return null
    const a = battle?.attack
    const b: SimBattle | null = battle && a ? { atk: a.attackerUid, atkId: a.attackerId, power: a.power, doubleAttack: a.doubleAttack, banish: a.banish, unblockable: !!a.unblockable, target: { kind: a.target.kind, uid: a.target.uid }, defender: battle.defender } : null
    const mem = isBot(cur.active) ? botTried.current : myTried.current
    const tried = mem.turn === cur.turn ? [...mem.set] : []
    return { p: [cur.p[0], cur.p[1]], active: cur.active, turn: cur.turn, winner: null, tried, battle: b }
  }
  /** Defesa do robô difícil, escolhida por simulação. */
  const thinkDef = async () => {
    const s = simState()
    if (daily && s?.battle) return puzzleDefense({ byId, effects }, s)
    return s?.battle ? thinkDefense({ byId, effects }, s, botMs(THINK_MS)) : null
  }
  /** Escolha do robô difícil dentro do efeito da vez: alvo, usar ou não, qual opção. */
  const thinkFx = async (pt: Omit<FxPoint, 'prompt' | 'queue'>, ask: FxAsk) => {
    const s = simState()
    if (daily && s && prompts[0]) return puzzleEffect({ byId, effects }, s, { ...pt, prompt: prompts[0], queue: prompts.slice(1) }, ask)
    return s && prompts[0] ? thinkEffect({ byId, effects }, s, { ...pt, prompt: prompts[0], queue: prompts.slice(1) }, ask, botMs(THINK_FX_MS)) : null
  }
  // Dica do treino: o que o robô difícil faria no seu lugar. No torneio não tem, e o desafio e a partida guiada têm as deles.
  const tips = !match && !staged && !both && g.turn > 0 && g.winner == null
  const askTip = async (a: TipAsk, change: (s: SimState) => SimState = (s) => s) => {
    const s = simState()
    return s && effects.size ? thinkTip({ byId, effects }, change(s), a, botMs(THINK_TIP_MS)) : null
  }
  /** Defesa: conta o bloqueio já declarado e o poder que os eventos pagos já deram. */
  const tipDef = (now: { target: string; blocked: boolean; plus: number }) =>
    askTip({ kind: 'defense' }, (s) => {
      const b = s.battle
      if (!b) return s
      const p: SimState['p'] = [...s.p]
      if (now.plus) p[b.defender] = applyMod(p[b.defender], now.target, { kind: 'power', value: now.plus, battle: true })
      if (now.blocked) p[b.defender] = mapCard(p[b.defender], now.target, (c) => ({ ...c, rested: true }))
      const kind = p[b.defender].leader?.uid === now.target ? 'leader' : 'char'
      return { ...s, p, battle: { ...b, target: { kind, uid: now.target }, unblockable: b.unblockable || now.blocked } }
    })
  /** Você abriu um efeito do campo. */
  const activateMine = (c: VCard) => {
    if (myTried.current.turn !== g.turn) myTried.current = { turn: g.turn, set: new Set() }
    if (myTurn) myTried.current.set.add(`act:${c.uid}`).add(`act2:${c.uid}`)
    pushP(promptFor(c, ['activateMain', 'main', 'oppAttack'], effects, g.turn), side)
  }
  const askHint = async () => {
    const s = simState()
    if (!s) return
    setHint('Pensando…')
    const at = gRef.current
    const r = await puzzleMove({ byId, effects }, s)
    if (gRef.current !== at) return setHint(null)
    dailyDid('hint', hinted)
    setHint(!r ? 'Não consegui calcular desta vez.' : r.step ? stepText(r.step, (c) => byId.get(c.id)?.name ?? c.id, at.p[0]?.leader?.uid) : 'Daqui não dá mais para vencer: recomece.')
  }
  // A dica vale só para a mesa em que foi pedida.
  useEffect(() => setHint(null), [g])
  const arrow = battle ? { from: `${atkHalf} [data-uid="${battle.attack.attackerUid}"]`, to: `${defHalf} [data-uid="${battle.attack.target.uid}"]` } : null
  const defender = battle ? g.p[battle.defender] : null
  // O efeito da vez ainda faz sentido? Se a carta saiu do campo, os efeitos que dependem dela em campo somem da fila.
  useEffect(() => {
    const q = prompts[0]
    if (!q || !FIELD_TIMINGS.includes(q.timing)) return
    const st = g.p[q.side]
    if (st && ![st.leader, st.stage, ...st.chars].some((c) => c?.uid === q.uid)) setPrompts((l) => l.slice(1))
  }, [prompts, g])
  // Uma janela de escolha por vez: a próxima só aparece quando a anterior termina.
  const front = frontOf([
    ['rep', repAsk],
    ['choose', chooseAsk],
    ['hand', handAsk],
    ['trigger', triggers],
    ['fx', prompts[0]],
    ['battle', battle],
  ])
  const rewound = hist.at < hist.steps.length - 1

  // Histórico: grava a linha atual da partida (com voltar jogadas, vale o caminho que ficou).
  const matchId = useRef<{ id: string; at: number } | null>(null)
  // Antes de pintar a tela: a janela de fim já abre com o placar do confronto atualizado.
  useLayoutEffect(() => {
    // A partida guiada, o desafio e a que continua do replay não entram no histórico nem nas estatísticas.
    if (loose) return
    const steps = hist.steps.slice(0, hist.at + 1)
    const cur = steps[steps.length - 1]
    if (!cur.turn || !cur.p[0] || !cur.p[1]) {
      if (!cur.turn) matchId.current = null
      return
    }
    if (!matchId.current) matchId.current = { id: `solo-${Date.now().toString(36)}`, at: Date.now() }
    // Fim da partida: grava na hora, para o resultado não se perder se o jogador sair ou recomeçar logo.
    if (cur.winner != null) {
      saveMatch(buildMatch(steps, matchId.current))
      setSavedN((n) => n + 1)
      if (train && !sealed && cur.winner != null) void syncTrain().catch(() => {})
      return
    }
    const t = setTimeout(() => saveMatch(buildMatch(steps, matchId.current!)), 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist])
  /** Partida no formato do histórico, a partir dos passos jogados. */
  const buildMatch = (steps: Snap[], { id, at }: { id: string; at: number }): Match => {
    const cur = steps[steps.length - 1]
    let frames: Frame[] = []
    for (const st of steps) {
      if (!st.turn || !st.p[0] || !st.p[1]) continue
      frames = pushFrame(frames, { t: st.turn, a: toPublic(st.p[0]), h: st.p[0].hand.map((c) => c.id), b: toPublic(st.p[1]), n: st.log.length, w: st.active === 0 ? 'a' : 'b', x: { a: hiddenOf(st.p[0]), b: hiddenOf(st.p[1]) } })
    }
    return {
      id,
      at,
      upd: Date.now(),
      kind: bot ? 'robo' : 'solo',
      level: bot ? botLevel : undefined,
      watched: both || undefined,
      ...(train ? { ...(sealed ? { sealed } : { train: true }), first: cur.first === 0 } : {}),
      me: { name: NAMES[0], deck: cur.p[0]!.deckName, leader: cur.p[0]!.leader?.id, list: cur.p[0]!.list },
      opp: { name: NAMES[1], deck: cur.p[1]!.deckName, leader: cur.p[1]!.leader?.id },
      result: cur.winner == null ? null : cur.winner === 0 ? 'win' : 'loss',
      turns: cur.turn,
      frames,
      log: cur.log.map((e) => ({ from: e.side == null ? 'sistema' : e.side === 0 ? 'eu' : 'oponente', text: e.text })),
    }
  }
  /** Análise aberta no fim da partida. */
  const [review, setReview] = useState<Match | null>(null)
  const matchNow = () => buildMatch(hist.steps.slice(0, hist.at + 1), matchId.current ?? { id: 'solo', at: Date.now() })
  const analyzeBtn = <button onClick={() => setReview(matchNow())}><Icon name="trend" size={16} /> Analisar partida</button>
  /** Imagem da vitória para os stories. */
  const [story, setStory] = useState<Story | null>(null)
  const shareBtn = bot && !both && g.winner === 0 && <button onClick={() => setStory(winStory(matchNow(), byId))}><Icon name="image" size={16} /> Compartilhar vitória</button>
  /** Anotações contra o Líder do robô: só onde eu jogo uma partida de verdade (no selado o deck é sorteado). */
  const noteAt = bot && !both && !staged && !sealed && g.p[1]?.leader ? { foe: g.p[1].leader.id, mine: g.p[0]?.leader?.id } : null
  const noteBtn = noteAt && <NoteButton at={noteAt} byId={byId} />

  // ---- Robô: uma jogada por vez, com pausa para você acompanhar. ----
  const botTried = useRef<{ turn: number; set: Set<string> }>({ turn: -1, set: new Set() })
  const [botTick, setBotTick] = useState(0)
  // Terminaram os efeitos de fim de turno: passa o turno.
  useEffect(() => {
    if (pendingPass < 0 || pendingPass !== g.turn || prompts.length || battle || triggers || rewound) return
    setPendingPass(-1)
    passTurn()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPass, g.turn, prompts.length, battle, triggers, rewound])
  const botTurn = bot && !lostTurn && g.turn > 0 && isBot(g.active) && g.winner == null
  useEffect(() => {
    if (!botTurn || rewound || battle || picking || triggers || prompts.length || !effects.size || pendingPass === g.turn) return
    let stale = false
    const hard = levelOf(g.active) === 'hard'
    const go = (mv: BotMove) => {
      const cur = gRef.current
      const B: Side = cur.active
      const raw = cur.p[B]
      if (!raw) return
      const tried = botTried.current.set
      setBotTick((n) => n + 1)
      const nm = (c: VCard) => byId.get(c.id)?.name ?? c.id
      if (mv.kind === 'play') {
        tried.add(`play:${mv.c.uid}`)
        let next = moveTo({ ...raw, donActive: raw.donActive - mv.cost, donRested: raw.donRested + mv.cost }, mv.c.uid, mv.zone)
        if (mv.zone !== 'trash') next = mapCard(next, mv.c.uid, (c) => ({ ...c, playedTurn: cur.turn }))
        actSide(B)(next, { text: mv.zone === 'trash' ? `usou o evento ${nm(mv.c)} (pagou ${mv.cost} DON!!).` : `jogou ${nm(mv.c)} ${mv.zone === 'chars' ? 'como Personagem' : 'no Estágio'} (pagou ${mv.cost} DON!!).` })
      } else if (mv.kind === 'activate') {
        tried.add(`act:${mv.c.uid}`)
        if (!mv.c.rested) tried.add(`act2:${mv.c.uid}`)
        pushP(promptFor(mv.c, ['activateMain', 'main'], effects, cur.turn), B)
      } else if (mv.kind === 'don') {
        tried.add('don')
        let next = raw
        const parts: string[] = []
        for (const { uid, n } of mv.plan) {
          const c = [raw.leader, ...raw.chars].find((x) => x?.uid === uid)
          if (!c || n > next.donActive) continue
          next = { ...mapCard(next, uid, (x) => ({ ...x, don: (x.don ?? 0) + n })), donActive: next.donActive - n }
          parts.push(`+${n} para ${nm(c)}`)
        }
        if (parts.length) actSide(B)(next, { text: `deu DON!!: ${parts.join(', ')}.` })
      } else if (mv.kind === 'attack') {
        tried.add(`atk:${mv.a.uid}`)
        doAttack(B, mv.a, mv.t, mv.target)
      } else endTurnSolo()
    }
    const t = setTimeout(async () => {
      const cur = gRef.current
      const B: Side = cur.active
      const me = contOf(B)
      const opp = contOf(B === 0 ? 1 : 0)
      if (!me || !opp || !cur.p[0] || !cur.p[1]) return
      if (botTried.current.turn !== cur.turn) botTried.current = { turn: cur.turn, set: new Set() }
      const tried = botTried.current.set
      // Difícil: testa as jogadas em cópias da partida. Se não der (sem worker), joga pelas regras fixas.
      const cards = { byId, effects }
      if (daily) {
        const step = (await puzzleMove(cards, { p: [cur.p[0], cur.p[1]], active: B, turn: cur.turn, winner: null, tried: [], battle: null }))?.step
        if (!stale) go(step ? (step.don ? { kind: 'don', plan: [step.don] } : step.mv) : { kind: 'end' })
        return
      }
      const mv = hard ? await thinkMove({ byId, effects }, { p: [cur.p[0], cur.p[1]], active: B, turn: cur.turn, winner: null, tried: [...tried], battle: null }, botMs(THINK_MS)) : null
      if (!stale) go(mv ?? botMove(me, opp, { byId, effects, turn: cur.turn, tried, level: levelOf(B) }))
    }, botMs(hard ? 300 : 900))
    return () => {
      stale = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botTurn, g, rewound, battle, picking, triggers, prompts.length, effects, botTick])
  // Robô com [Trigger] na vida: ativa quando o efeito tem algo para fazer.
  useEffect(() => {
    if (!bot || !triggers || !isBot(triggers.side)) return
    let stale = false
    const hard = levelOf(triggers.side) === 'hard'
    const t = setTimeout(async () => {
      const c = triggers.cards[0]
      let use = !!promptFor(c, 'trigger', effects)?.segs.some((x) => x.actions.length)
      const s = hard && use ? simState() : null
      // Difícil: às vezes a carta vale mais na mão.
      if (s) {
        const pt = { side: triggers.side, cards: triggers.cards, queue: prompts }
        use = (await (daily ? puzzleTrigger({ byId, effects }, s, pt) : thinkTrigger({ byId, effects }, s, pt, botMs(THINK_FX_MS)))) ?? true
      }
      if (!stale) resolveTrigger(use)
    }, botMs(hard ? 500 : 1000))
    return () => {
      stale = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot, triggers])
  // Torneio: o robô embaralha o deck dele sozinho (o escolhido no torneio, ou um deck pronto sorteado).
  const matchDeck = useRef<Deck | null>(null)
  useEffect(() => {
    if (!match || g.p[1] || !decks.length || hist.at !== 0) return
    if (!matchDeck.current) {
      const presets = decks.filter((d) => d.preset)
      const same = best3?.decks?.[1] ?? match.bot.deck
      matchDeck.current = (same && decks.find((d) => d.name === same)) || presets[Math.floor(Math.random() * presets.length)] || decks[0]
    }
    setupSide(1, matchDeck.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match, g.p[1], decks.length])
  const moreGames = !!best3 && g.winner != null && Math.max(...games) < 2
  const nextMatchGame = () => best3?.onNext(g.winner === 0 ? 1 : null, [g.p[0]?.deckName ?? '', matchDeck.current?.name ?? ''])
  const reported = useRef(false)
  useEffect(() => {
    if (!match || g.winner == null || reported.current) return
    reported.current = true
    match.onResult(g.winner === 0)
  }, [match, g.winner])
  // Quem começa já escolhido: a partida começa quando cada jogador de verdade decidiu a mão (o robô mantém sozinho).
  useEffect(() => {
    if (g.turn !== 0 || g.first == null || !g.p[0] || !g.p[1] || g.winner != null) return
    if (([0, 1] as Side[]).some((sd) => !isBot(sd) && !g.p[sd]!.started)) return
    const t = setTimeout(() => begin(g.first!), botMs(500))
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.turn, g.first, g.p[0], g.p[1]])
  // Robô contra robô: quando os dois decks estão prontos, sorteia quem começa.
  useEffect(() => {
    if (!bot || !both || g.turn !== 0 || !g.p[0] || !g.p[1] || g.winner != null || g.first != null) return
    const t = setTimeout(() => begin(Math.random() < 0.5 ? 0 : 1), botMs(900))
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot, both, g.turn, g.p[0], g.p[1]])
  const toggleBot = (on: boolean) => {
    localStorage.setItem('mesa.soloBot', on ? (both ? '2' : '1') : '0')
    setBot(on)
    setPicking(null)
    if (on) commit((cur) => (cur.side === 0 ? cur : { ...cur, side: 0 }))
  }

  const guide = (() => {
    if (g.winner != null) return `${NAMES[g.winner]} venceu!${train ? '' : ' Volte jogadas para testar outra linha, ou recomece.'}`
    if (g.turn === 0 && g.first == null && !(bot && both)) return 'Primeiro: escolha quem começa (ou sorteie). Depois cada lado embaralha e decide a mão.'
    if (!g.p[0] || !g.p[1]) return 'Escolha o deck de cada lado e clique em "Embaralhar".'
    if (g.turn === 0) return 'Veja as mãos dos dois lados e mantenha ou faça mulligan: a partida começa quando todos decidirem.'
    if (bot && isBot(g.active) && !battle) return 'O robô está jogando. Acompanhe pelo registro.'
    if (battle) return isBot(battle.defender) ? 'O robô está defendendo.' : `${NAMES[battle.defender]} defende: escolha bloqueador e counters.`
    if (picking) return 'Escolha o alvo no tabuleiro de cima. Esc cancela.'
    if (!myTurn) return `Você está vendo o lado de ${NAMES[side]}, mas o turno é de ${NAMES[g.active]}. Use “Jogar como” para voltar.`
    if (g.turn <= 2) return `${NAMES[side]}: primeiro turno, ninguém ataca. Duplo clique joga uma carta da mão.`
    return `${NAMES[side]}: ${s?.donActive ?? 0} DON!! ativos. Jogue, dê DON!!, ataque e passe o turno.`
  })()

  // Mesa montada pelo app: cliques que só atrapalham quem está começando (pagar DON!! solto, virar a vida).
  const guard = (e: React.MouseEvent) => {
    if (staged && (e.target as HTMLElement).closest('.don-chip, .life-card')) e.stopPropagation()
  }

  if ((staged || train) && (!g.p[0] || !g.p[1] || (daily && !effects.size)))
    return (
      <div className="table solo">
        <div className="panel solo-setup">
          <span>Baixando as cartas {daily ? 'do desafio' : 'da partida'}… Se demorar, confira a sua internet.</span>
          <button onClick={onExit}>Sair</button>
        </div>
      </div>
    )

  const coachMe = guided ? contOf(0) : null
  const coachOpp = guided ? contOf(1) : null
  const frontSide = front === 'trigger' ? triggers?.side : front === 'fx' ? prompts[0]?.side : front === 'choose' ? chooseAsk?.side : front === 'hand' ? handAsk?.side : front === 'rep' ? repAsk?.side : undefined

  return (
    <div className={`table solo ${staged ? 'guided' : train ? 'training' : ''}`} onClickCapture={guard} onDoubleClickCapture={guard}>
      {noteAt && !from && g.turn < 3 && <NoteReminder key={`${noteAt.foe}|${gameNo}`} at={noteAt} byId={byId} />}
      {coachMe && coachOpp && g.turn > 0 && (
        <GuidedCoach
          key={guidedN}
          ctx={{
            me: coachMe,
            opp: coachOpp,
            turn: g.turn,
            myTurn: g.active === 0,
            byId,
            effects,
            front,
            frontMine: frontSide === 0,
            battle: battle && { attack: battle.attack, mine: battle.defender === 0, n: battle.n },
            picking,
            over: g.winner != null,
          }}
        />
      )}
      <main className="board2">
        <section className={`play ${g.turn > 0 && g.winner == null ? (g.active === side ? 'turn-mine' : 'turn-theirs') : ''}`}>
          <div className="half opp-half is-virtual">
            {o ? (
              <OppBoardView head={<strong className="hand-name">{NAMES[other]}</strong>} theirTurn={g.turn > 0 && g.active === other} b={toPublic(contOf(other) ?? o)} byId={byId} onFocus={() => {}} who={NAMES[other]} look={other === 0 ? look : undefined} fxKey={other} onTarget={picking ? chooseTarget : undefined} attackActive={!!picking && hasKw(picking, null, 'Ataca ativos')} />
            ) : (
              <div className="panel solo-setup">
                <DeckLeader decks={decks} idx={deckIdx[other]} byId={byId} />
                <div className="prep-main">
                <strong>{NAMES[other]}</strong>
                <DeckPick decks={decks} idx={deckIdx[other]} setIdx={(i) => setDeckIdx((d) => (other === 0 ? [i, d[1]] : [d[0], i]))} />
                <button className="primary" disabled={!decks.length || needFirst} title={needFirst ? 'Primeiro escolha quem começa' : undefined} onClick={() => setupSide(other)}>
                  Embaralhar e comprar 5
                </button>
                </div>
              </div>
            )}
          </div>
          <div className="half my-half">
            <Queued show={front === 'battle'}>
              {battle && defender && (
                <BattlePanel
                  key={battle.n}
                  auto={isBot(battle.defender)}
                  botLevel={levelOf(battle.defender)}
                  think={levelOf(battle.defender) === 'hard' ? thinkDef : undefined}
                  tip={tips && !isBot(battle.defender) ? tipDef : undefined}
                  turnNo={g.turn}
                  onBlockFx={onBlock}
                  onEvents={(next, text, list) => {
                    actSide(battle.defender)(next, { text, public: true })
                    list.forEach((x) => pushP(x, battle.defender))
                  }}
                  busy={prompts.length > 0}
                  opp={(() => {
                    const at = contOf(battle.defender === 0 ? 1 : 0)
                    return at ? boardView(toPublic(at)) : null
                  })()}
                  attackerGone={(() => {
                    const at = g.p[battle.defender === 0 ? 1 : 0]
                    return !!at && !findField(at, battle.attack.attackerUid)
                  })()}
                  attack={battle.attack}
                  state={defender}
                  byId={byId}
                  effects={effects}
                  onResolve={resolveDefense}
                  attacker={(() => {
                    const at = contOf(battle.defender === 0 ? 1 : 0)
                    return at ? ([at.leader, ...at.chars].find((c) => c?.uid === battle.attack.attackerUid) ?? null) : null
                  })()}
                  waiting={prompts.some((x) => x.timing === 'whenAttacking' && x.uid === battle.attack.attackerUid) ? 'Resolva antes o efeito [When Attacking] do atacante.' : null}
                />
              )}
            </Queued>
            <Queued show={front === 'trigger'}>
              {triggers && (
                <CardChoice
                  id="trigger"
                  className="trigger"
                  cardId={triggers.cards[0].id}
                  card={byId.get(triggers.cards[0].id)}
                  title={<><Icon name="spark" size={16} /> {NAMES[triggers.side]}: [Trigger] de {byId.get(triggers.cards[0].id)?.name ?? triggers.cards[0].id}</>}
                  sub="Esta carta saiu da vida. Use o efeito ou guarde a carta na mão."
                  text={effects.get(`trigger:${triggers.cards[0].id}`)}
                >
                  <button className="primary" onClick={() => resolveTrigger(true)}>
                    <Icon name="spark" size={16} /> Ativar o efeito
                  </button>
                  <button onClick={() => resolveTrigger(false)}><Icon name="hand" size={16} /> Deixar na mão</button>
                  {tips && !isBot(triggers.side) && <TipButton at={triggers} ask={() => askTip({ kind: 'trigger', pt: { side: triggers.side, cards: triggers.cards, queue: prompts } })} />}
                </CardChoice>
              )}
            </Queued>
            <Queued show={front === 'fx'}>
              {prompts[0] && g.p[prompts[0].side] && (
                <EffectQueue
                  key={prompts[0].key}
                  prompt={prompts[0]}
                  pending={prompts.length}
                  state={contOf(prompts[0].side) ?? g.p[prompts[0].side]!}
                  act={actSide(prompts[0].side)}
                  byId={byId}
                  effects={effects}
                  turnNo={g.turn}
                  myTurn={g.active === prompts[0].side}
                  oppBoard={(() => {
                    const ot = contOf(prompts[0].side === 0 ? 1 : 0)
                    return ot ? toPublic(ot) : null
                  })()}
                  applyOpp={applyOppFrom(prompts[0].side)}
                  who={NAMES[prompts[0].side]}
                  auto={isBot(prompts[0].side)}
                  onWin={(reason) => {
                    const sd = prompts[0].side
                    commit((cur) => ({ ...cur, winner: sd, log: [...cur.log, { side: null, text: `${NAMES[sd]} venceu: ${reason}.` }] }))
                  }}
                  onRetarget={battle && battle.defender === prompts[0].side ? retarget : undefined}
                  battle={battle && { atk: battle.attack.attackerUid, target: battle.attack.target.uid, doubleAttack: battle.attack.doubleAttack, defending: battle.defender === prompts[0].side }}
                  think={isBot(prompts[0].side) && levelOf(prompts[0].side) === 'hard' ? thinkFx : undefined}
                  tip={tips && !isBot(prompts[0].side) ? (pt, ask) => askTip({ kind: 'effect', pt: { ...pt, prompt: prompts[0], queue: prompts.slice(1) }, ask }) : undefined}
                  onDone={() => setPrompts((l) => l.slice(1))}
                />
              )}
            </Queued>
            <Queued show={front === 'choose'}>
              {chooseAsk && (
                <ChoicePrompt
                  title={`${NAMES[chooseAsk.side]}: escolha uma opção`}
                  src={chooseAsk.act.src}
                  byId={byId}
                  options={[`O oponente compra ${chooseAsk.act.n ?? 1}`, `Descartar ${chooseAsk.act.trash ?? 1} da mão`]}
                  onPick={(i) => {
                    const c = chooseAsk
                    setChooseAsk(null)
                    if (i === 1) applyOppFrom(c.from)({ op: 'handTrash', n: c.act.trash, src: c.act.src })
                    else {
                      const me = gRef.current.p[c.from]
                      if (me) actSide(c.from)(applyVact(me, { op: 'draw', n: c.act.n, src: c.act.src }, byId).next, { text: `${NAMES[c.side]} escolheu: compra ${c.act.n ?? 1}.` })
                    }
                  }}
                />
              )}
            </Queued>
            <Queued show={front === 'hand'}>
              {handAsk && g.p[handAsk.side] && (
                <HandTrashPrompt
                  hand={handAsk.act.op === 'ownAway' ? awayCands(g.p[handAsk.side]!, handAsk.act) : g.p[handAsk.side]!.hand}
                  n={handAsk.act.n ?? 1}
                  act={handAsk.act}
                  src={handAsk.act.src}
                  byId={byId}
                  onDone={(uids) => {
                    const h = handAsk
                    setHandAsk(null)
                    const st2 = gRef.current.p[h.side]
                    if (!st2) return
                    const { next, text } = applyVact(st2, { ...h.act, uids }, byId)
                    actSide(h.side)(next, { text })
                  }}
                />
              )}
            </Queued>
            <Queued show={front === 'rep'}>
              {repAsk && (
                <ReplacePrompt
                  targetName={byId.get(g.p[repAsk.side]?.chars.find((c) => c.uid === repAsk.uid)?.id ?? '')?.name ?? '?'}
                  targetId={g.p[repAsk.side]?.chars.find((c) => c.uid === repAsk.uid)?.id}
                  byId={byId}
                  how={`${NAMES[repAsk.side]}: efeito do oponente`}
                  opts={repAsk.opts}
                  mine={g.p[repAsk.side]}
                  opp={g.p[repAsk.side === 0 ? 1 : 0] ? toPublic(g.p[repAsk.side === 0 ? 1 : 0]!) : null}
                  onPick={(o, picked) => {
                    const r = repAsk
                    setRepAsk(null)
                    const st = gRef.current.p[r.side]
                    if (!st) return
                    if (!o) return runRep(r.side, r.act, [...(r.skip ?? []), r.uid])
                    const x = payRep(r.side, st, r.act, r.uid, o, picked)
                    runRep(r.side, x.a, r.skip ?? [], [x.text], x.st)
                  }}
                />
              )}
            </Queued>
            {picking && (
              <div className="battle-bar solo-trigger">
                <Icon name="sword" size={16} /> Escolha o alvo de <strong>{byId.get(picking.id)?.name}</strong>: Líder ou Personagem descansado.
                {atkWarn && <span className="warn"> {atkWarn}</span>}
                <button onClick={() => setPicking(null)}>Cancelar</button>
              </div>
            )}
            {s ? (
              <VirtualPlay
                strict
                look={side === 0 ? look : undefined}
                nameTag={<strong className="hand-name">{NAMES[side]}</strong>}
                key={side}
                handExtra={
          <div className="solo-turn hand-turn">
            {g.turn === 0 ? (
              g.first != null ? (
                <>
                  <span>
                    <strong>{NAMES[g.first]}</strong> começa.
                  </span>
                  <button className="primary" disabled={!g.p[0] || !g.p[1]} onClick={() => begin(g.first!)} title="Mantém as mãos que faltam e começa o turno 1">
                    Começar partida
                  </button>
                </>
              ) : (
              <>
                <span>Quem começa?</span>
                {match && !iPick ? (
                  <button className="primary" onClick={() => chooseFirst(Math.random() < 0.5 ? 0 : 1)}>
                    <Icon name="dice" size={16} /> Sortear
                  </button>
                ) : (
                  <>
                    <button onClick={() => chooseFirst(0)}>{NAMES[0]}</button>
                    <button onClick={() => chooseFirst(1)}>{NAMES[1]}</button>
                    <button onClick={() => chooseFirst(Math.random() < 0.5 ? 0 : 1)} title="Sorteia quem começa">
                      <Icon name="dice" size={18} />
                    </button>
                  </>
                )}
              </>
              )
            ) : (
              <>
                <span>
                  Turno {g.turn}: <strong className="my-turn">{NAMES[g.active]}</strong>
                </span>
                <div className="turn-btns">
                  <button className="primary" disabled={!!battle || g.winner != null || isBot(g.active) || (!!daily && !!front) || pendingPass === g.turn} onClick={endTurnSolo}>
                    {daily ? 'Encerrar turno' : 'Passar turno'}
                  </button>
                  {tips && <TipButton float at={g} disabled={!myTurn || !!front || !!picking || pendingPass === g.turn} ask={() => askTip({ kind: 'move' })} />}
                </div>
              </>
            )}
          </div>
                }
                state={contOf(side) ?? s}
                act={actMine}
                onActivate={activateMine}
                onEffect={activateMine}
                reset={reset}
                onConcede={canGiveUp ? giveUp : undefined}
                byId={byId}
                decks={decks}
                deckIdx={deckIdx[side]}
                setDeckIdx={(i) => setDeckIdx((d) => (side === 0 ? [i, d[1]] : [d[0], i]))}
                onOpenDecks={onOpenDecks}
                onFocus={() => {}}
                onReveal={() => {}}
                onUndo={hist.at > 0 && !staged && !(train && g.winner != null) ? () => goTo(hist.at - 1) : undefined}
                turnNo={g.turn}
                myTurn={myTurn}
                effects={effects}
                onAttack={onAttack}
                onAttackDrag={(c) => setPicking(c)}
                attacking={!!battle || !!picking}
              />
            ) : (
              <div className="panel solo-setup">
                <DeckLeader decks={decks} idx={deckIdx[side]} byId={byId} />
                <div className="prep-main">
                {needFirst && (
                  <div className="solo-first">
                    <span>1º passo: quem começa?</span>
                    {match && !iPick ? (
                      <button className="primary" onClick={() => chooseFirst(Math.random() < 0.5 ? 0 : 1)}>
                        <Icon name="dice" size={16} /> Sortear
                      </button>
                    ) : (
                      <>
                        <button onClick={() => chooseFirst(0)}>{NAMES[0]}</button>
                        <button onClick={() => chooseFirst(1)}>{NAMES[1]}</button>
                        <button className="primary" onClick={() => chooseFirst(Math.random() < 0.5 ? 0 : 1)}>
                          <Icon name="dice" size={16} /> Sortear
                        </button>
                      </>
                    )}
                  </div>
                )}
                <strong>{NAMES[side]}</strong>
                <DeckPick decks={decks} idx={deckIdx[side]} setIdx={(i) => setDeckIdx((d) => (side === 0 ? [i, d[1]] : [d[0], i]))} />
                <button className="primary" disabled={!decks.length || needFirst} title={needFirst ? 'Primeiro escolha quem começa' : undefined} onClick={() => setupSide(side)}>
                  Embaralhar e comprar 5
                </button>
                <button className="prep-decks" onClick={onOpenDecks}>Meus decks</button>
                </div>
              </div>
            )}
          </div>
        </section>

        {arrow && <AttackArrow from={arrow.from} to={arrow.to} />}

        <aside className="side2 solo-side">
          <div className="side-top">
            <strong>{daily ? kit.title(log) : guided ? 'Partida guiada' : sealed ? 'Modo selado' : train ? 'Treino de confronto' : from ? 'A partir do replay' : bot ? 'Contra o robô' : 'Prática solo'}</strong>
            <span className="muted small">{daily ? (demo ? 'Assista à solução.' : kit.sub(log)) : guided ? 'Siga as dicas, ou jogue do seu jeito: elas se adaptam.' : from ? `Começou no turno ${from.start.turn}. É treino: não conta nas estatísticas.` : bot ? 'A partida fica guardada se fechar a aba.' : 'Você joga pelos dois lados. A partida fica guardada se fechar a aba.'}</span>
            {saved && g.turn === 0 && (
              <div className="resume-bar small">
                <span>Partida salva {saved.bot ? 'contra o robô' : 'solo'} (turno {saved.g.turn}).</span>
                <button className="primary mini" onClick={resumeSolo}>
                  <Icon name="undo" size={16} /> Continuar
                </button>
                <button
                  className="mini"
                  onClick={() => {
                    localStorage.removeItem(SOLO_SAVE)
                    setSaved(null)
                  }}
                >
                  Descartar
                </button>
              </div>
            )}
            {!bot && (
              <span className="small">
                Embaixo: <strong>{NAMES[side]}</strong> · Em cima: <strong>{NAMES[other]}</strong>
              </span>
            )}
            {train && score && (
              <>
                <span className="small">
                  <strong>{train.setup.mine.name}</strong> × <strong>{train.setup.foe.name}</strong> · robô {BOT_LEVEL_NAME[botLevel]}
                </span>
                <TrainScore sum={score} compact />
              </>
            )}
            {match && <span className="small"><Icon name="trophy" size={16} /> Partida do torneio contra {match.botName}{best3 ? ` · Melhor de 3, jogo ${gameNo} (${games[0]} × ${games[1]})` : ''}</span>}
            {!match && !loose && !train && (
              <details className="mp-more" key={g.turn > 0 ? 'jogo' : 'inicio'} open={g.turn === 0}>
                <summary>
                  <Icon name="gear" size={18} /> Opções do treino
                </summary>
                <div className="mp-more-body">
            <label className="row small solo-bot" title="O robô joga o lado de cima sozinho: joga cartas, usa efeitos, dá DON!!, ataca e defende.">
              <input type="checkbox" checked={bot} onChange={(e) => toggleBot(e.target.checked)} /> Jogar contra o robô
            </label>
            {bot && (
              <label className="row small solo-bot-both" title="Os dois lados são o robô: assista uma partida inteira (bom para conhecer os decks).">
                <input
                  type="checkbox"
                  checked={both}
                  onChange={(e) => {
                    localStorage.setItem('mesa.soloBot', e.target.checked ? '2' : '1')
                    setBoth(e.target.checked)
                  }}
                />{' '}
                Assistir robô contra robô
              </label>
            )}
            {bot && (
              <label className="row small solo-bot-level" title="Fácil: só defende para não perder. Difícil: testa as jogadas em centenas de partidas simuladas antes de escolher (não vê a sua mão).">
                Nível
                <select
                  value={botLevel}
                  onChange={(e) => {
                    const v = e.target.value as BotLevel
                    localStorage.setItem('mesa.botLevel', v)
                    setBotLevel(v)
                  }}
                >
                  {(Object.keys(BOT_LEVEL_NAME) as BotLevel[]).map((k) => (
                    <option key={k} value={k}>
                      {BOT_LEVEL_NAME[k]}
                    </option>
                  ))}
                </select>
              </label>
            )}
                </div>
              </details>
            )}
            <span className="row mp-tools">
              {!bot && (
                <button onClick={swap} title="Mostrar e controlar o outro lado">
                  <Icon name="swap" size={16} /> Jogar como {NAMES[other]}
                </button>
              )}
              <SfxToggle />
              <FeedbackButton where="treino" compact />
              <RulesButton />
              {!staged && (
                <button onClick={() => setTut(true)} title="Passo a passo de como jogar">
                  <Icon name="help" />
                </button>
              )}
              {noteBtn}
              {canGiveUp && (
                <button onClick={giveUp} title={train && !sealed ? 'Encerra a partida e conta como derrota no confronto' : 'Encerra a partida: o robô vence'}>
                  <Icon name="flag" size={17} /> Desistir
                </button>
              )}
              <button onClick={onExit} title={train ? 'A partida fica guardada para você continuar depois' : undefined}>
                <Icon name="exit" size={17} /> Sair
              </button>
            </span>
          </div>
          {!match && !staged && !train && <div className="replay" title="Voltar e avançar jogadas (setas ← →). Jogar a partir de um ponto antigo cria uma nova linha.">
            <button onClick={() => goTo(0)} disabled={hist.at === 0} title="Ir para o começo" aria-label="Ir para o começo">
              <Icon name="first" size={18} />
            </button>
            <button onClick={() => goTo(hist.at - 1)} disabled={hist.at === 0} title="Voltar uma jogada" aria-label="Voltar uma jogada">
              <Icon name="prev" size={18} />
            </button>
            <span className="replay-n">
              {hist.at} / {hist.steps.length - 1}
            </span>
            <button onClick={() => goTo(hist.at + 1)} disabled={!rewound} title="Avançar uma jogada" aria-label="Avançar uma jogada">
              <Icon name="next" size={18} />
            </button>
            <button onClick={() => goTo(hist.steps.length - 1)} disabled={!rewound} title="Ir para o fim" aria-label="Ir para o fim">
              <Icon name="last" size={18} />
            </button>
          </div>}
          {daily && o && <DailyPanel d={daily} opp={o} byId={byId} hint={hint} demo={demo} canSee={!!log.seen || log.tries > (begun && !lostTurn ? 1 : 0)} busy={!!front || !!picking || g.winner != null || lostTurn} onHint={() => void askHint()} onRestart={() => startDaily()} onSolution={() => startDaily(true)} />}
          {daily && intro && g.p[1] && kit.intro({ d: daily, log, opp: g.p[1], byId, onStart: () => setIntro(false) })}
          {daily && (g.winner != null || lostTurn) && kit.end({ won: g.winner === 0, demo, log, onRestart: () => startDaily(), onSolution: () => startDaily(true), onExit })}
          {tut && <Tutorial id="game" steps={GAME_STEPS} onClose={() => setTut(false)} />}
          {g.winner != null && !daily && endClosed !== hist.at && (
            <Dialog
              className={`gameover ${g.winner === 0 || !bot || both ? 'won' : 'lost'}`}
              icon={g.winner === 0 || !bot || both ? 'trophy' : 'flag'}
              title={bot && !both ? (g.winner === 0 ? 'Vitória!' : 'Derrota') : `${NAMES[g.winner]} venceu!`}
              onClose={() => setEndClosed(hist.at)}
              stay
            >
                <p>{bot && !both ? (g.winner === 0 ? 'Você venceu o robô!' : 'O robô venceu esta partida.') : 'Fim da partida.'} Turno {g.turn}.</p>
                {guided ? (
                  <>
                    <p>
                      {g.winner === 0
                        ? 'Você já sabe o principal: jogar cartas, dar DON!!, atacar, bloquear e usar counters. Que tal uma partida inteira contra o robô no nível Fácil?'
                        : 'Perder faz parte, e agora você já conhece as regras. Tente de novo seguindo as dicas.'}
                    </p>
                    <div className="row">
                      <button className={g.winner === 0 ? 'primary' : ''} onClick={guided.onNormal}>
                        <Icon name="robot" size={16} /> Jogar sem dicas (Fácil)
                      </button>
                      <button className={g.winner === 0 ? '' : 'primary'} onClick={() => setGuidedN((n) => n + 1)}>
                        <Icon name="repeat" size={16} /> Repetir a guiada
                      </button>
                      <button onClick={onExit}>Voltar ao início</button>
                    </div>
                  </>
                ) : train && score ? (
                  <>
                    <p className="small">
                      <strong>{train.setup.mine.name}</strong> × <strong>{train.setup.foe.name}</strong> · robô {BOT_LEVEL_NAME[botLevel]}
                    </p>
                    <TrainScore sum={score} />
                    <div className="row">
                      <button className="primary" onClick={train.onNext}>
                        <Icon name="next" size={16} /> Próxima partida
                      </button>
                      {analyzeBtn}
                      {noteBtn}
                      {shareBtn}
                      <button onClick={() => setEndClosed(hist.at)}>Ver o tabuleiro</button>
                      <button onClick={onExit}>{sealed ? 'Voltar ao selado' : 'Trocar confronto'}</button>
                    </div>
                  </>
                ) : match ? (
                  <div className="row">
                    {best3 && (
                      <strong className="tn-score">
                        Melhor de 3: {games[0]} × {games[1]}
                      </strong>
                    )}
                    <span className="muted small">{!moreGames ? 'O resultado foi para o torneio.' : g.winner === 0 ? 'O robô começa o próximo jogo.' : 'Você escolhe quem começa o próximo jogo.'}</span>
                    {moreGames && (
                      <button className="primary" onClick={nextMatchGame}>
                        <Icon name="next" size={16} /> Jogar o jogo {gameNo + 1}
                      </button>
                    )}
                    <button className={moreGames ? '' : 'primary'} onClick={onExit}>
                      <Icon name="trophy" size={16} /> Voltar ao torneio
                    </button>
                    {shareBtn}
                    {analyzeBtn}
                    {noteBtn}
                    <button onClick={() => setEndClosed(hist.at)}>Ver o tabuleiro</button>
                  </div>
                ) : from ? (
                  <div className="row">
                    <button className="primary" onClick={from.onAgain}>
                      <Icon name="repeat" size={16} /> {`Tentar de novo do turno ${from.start.turn}`}
                    </button>
                    {analyzeBtn}
                    {noteBtn}
                    <button onClick={() => setEndClosed(hist.at)}>Ver o tabuleiro</button>
                    <button onClick={onExit}>Sair</button>
                  </div>
                ) : (
                <div className="row">
                  <button className="primary" onClick={rematch}>
                    <Icon name="repeat" size={16} /> Nova partida (mesmos decks)
                  </button>
                  {shareBtn}
                  {analyzeBtn}
                  {noteBtn}
                  <button onClick={() => (setEndClosed(null), goTo(hist.at - 1))}><Icon name="prev" size={16} /> Voltar 1 jogada</button>
                  <button onClick={() => setEndClosed(hist.at)}>Ver o tabuleiro</button>
                  <button onClick={onExit}>Sair</button>
                </div>
                )}
            </Dialog>
          )}
          {g.winner != null && !staged && endClosed === hist.at && (
            <button className="primary solo-rematch" onClick={moreGames ? nextMatchGame : match ? onExit : train ? train.onNext : from ? from.onAgain : rematch}>
              {moreGames ? `Jogar o jogo ${gameNo + 1}` : match ? 'Voltar ao torneio' : train ? 'Próxima partida' : from ? 'Tentar de novo' : 'Nova partida'}
            </button>
          )}
          {story && <ShareStory story={story} onClose={() => setStory(null)} />}
          {review && <Replay m={review} byId={byId} analysis onClose={() => setReview(null)} />}
          {rewound && <div className="guide"><Icon name="undo" size={16} /> Você voltou jogadas. Se jogar daqui, as jogadas seguintes são descartadas.</div>}
          {!staged && <div className={`guide ${battle ? 'alert' : ''}`}>{guide}</div>}
          <div className="panel log solo-log">
            <div className="log-list">
              {[...g.log].reverse().map((e, i) => (
                <div key={i} className={`log-item ${e.side == null ? 'sistema' : e.side === 0 ? 'eu' : 'oponente'} ${isTurnLine(e.text) ? 'turn-line' : ''}`}>
                  {e.side != null && <span className="who">{NAMES[e.side]}</span>} <LogText text={e.text} names={names} />
                </div>
              ))}
            </div>
          </div>
        </aside>
      </main>
    </div>
  )
}

/** Carta do Líder do deck escolhido, na tela de preparação. */
function DeckLeader({ decks, idx, byId }: { decks: Deck[]; idx: number; byId: Map<string, Card> }) {
  const d = decks[idx] ?? decks[0]
  return d?.leader ? <CardImg key={d.leader} id={d.leader} alt="" className="prep-leader" card={byId.get(d.leader)} /> : null
}

function DeckPick({ decks, idx, setIdx }: { decks: Deck[]; idx: number; setIdx: (i: number) => void }) {
  if (!decks.length) return <span className="muted">Você ainda não tem decks. Monte um em "Meus decks".</span>
  return (
    <select value={decks[idx] ? idx : 0} onChange={(e) => setIdx(Number(e.target.value))}>
      <DeckOptions decks={decks} />
    </select>
  )
}
