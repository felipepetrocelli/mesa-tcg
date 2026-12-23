import { TipButton } from './TipButton'
import type { Tip } from './advise'
import { Icon } from '../../shared/Icon'
import { useEffect, useRef, useState } from 'react'
import type { Card } from '../decks/cards'
import { actionLabel, effCost, EOT_BOTTOM, EOT_TRASH, isOptional, matchesFilter, revealedFilter, NEGATED, parseEffect, TIMING_NAME, type Action, type Gain, type Segment } from './effects'
import { trashPowerSeg, type Prompt, type VAct } from './effectRun'
import { battleFirst, battlePicks, chooseOpt, retargetCands, skipBattle, swapCands, type BotBattle } from './botBattle'
import { costOf, hasTag, MAX_CHARS, powerOf } from './rules'
import { applyMod, draw, findField, flipLife, mapCard, moveTo, placeUnder, setLifeUp, shuffle, takeLife, type PublicBoard, type VCard, type VState } from './virtual'
import { checkCond, discountText } from './contFx'
import { canGiveDon, fieldMatches } from './conditions'
import { canTarget, wantsLeader, wantsStage } from './targets'
import { boardView, type ContCtx2 } from './contFx'
import { noPlayByFx } from './fieldRules'
import { isOnce } from './reactions'
import { discardByFx, leaveField, noteEv, restByFx } from './virtual'
import { CardImg } from '../../shared/CardImg'
import { Movable } from '../../shared/Movable'
import { useCardLang, useCardText } from '../../shared/cardLang'
import { condTextPt } from '../decks/cardText'
import { sfx } from '../../shared/sfx'
import { botMs } from './bot'
import { askPick, canPay, type FxAsk, type FxChoice, type FxPoint, type Picked } from './sim'

type Act = (next: VState, log?: { text: string; public?: boolean }) => void

type Props = {
  prompt: Prompt
  pending: number
  state: VState
  act: Act
  byId: Map<string, Card>
  effects: Map<string, string | null>
  turnNo: number
  myTurn: boolean
  /** Tabuleiro digital do oponente (null quando ele joga com cartas físicas na câmera). */
  oppBoard: PublicBoard | null
  /** Aplica um efeito no tabuleiro digital do oponente. */
  applyOpp?: (a: VAct) => void
  /** Oponente com cartas físicas: manda o pedido em texto, ele confirma quando fizer. */
  askOpp?: (text: string) => void
  onReveal?: (c: Card) => void
  onDone: () => void
  /** Prática solo: de qual jogador é o efeito. */
  who?: string
  /** Robô: resolve o efeito sozinho, um passo de cada vez. */
  auto?: boolean
  /** "you win the game". */
  onWin?: (reason: string) => void
  /** Muda o alvo do ataque do oponente para esta carta minha. */
  onRetarget?: (c: VCard) => void
  /** Batalha aberta, para as regras fixas do robô. */
  battle?: BotBattle | null
  /** Robô difícil: decide por simulação (null = fica com a regra fixa). */
  think?: (pt: Omit<FxPoint, 'prompt' | 'queue'>, ask: FxAsk) => Promise<FxChoice | null>
  /** Dica do treino: o que o robô difícil escolheria nesta parte do efeito. */
  tip?: (pt: Omit<FxPoint, 'prompt' | 'queue'>, ask: FxAsk) => Promise<Tip | null>
}

type Cand = { c: VCard; side: 'mine' | 'opp'; where: 'field' | 'hand' | 'trash' | 'deck' | 'life' }
type Choosing = { idx: number; a: Action; cands: Cand[]; max: number; exact?: boolean; picked: string[]; msg?: string; auto?: boolean }

/** Ações que rodam sozinhas quando o efeito é obrigatório (só mexem no próprio tabuleiro, sem escolha). */
const AUTO = new Set<Action['kind']>(['draw', 'mill', 'selfPower'])

/** Janela da fila de efeitos: mostra o texto da carta e botões de 1 clique para cada parte reconhecida. */
export function EffectQueue(p: Props) {
  const { prompt, state: s, act, byId, effects } = p
  const card = byId.get(prompt.id)
  const pt = useCardLang() === 'pt'
  const tr = useCardText()
  const name = card?.name ?? prompt.id
  const nm = (c: VCard) => byId.get(c.id)?.name ?? c.id
  /** Partes extras: o [Trigger] de uma carta revelada da mão (Spandam). */
  const [extraSegs, setExtraSegs] = useState<Segment[]>([])
  const allSegs = [...prompt.segs, ...extraSegs]
  const flat = allSegs.flatMap((seg, si) => seg.actions.map((a, ai) => ({ seg, si, a, key: `${si}:${ai}` })))
  const [done, setDone] = useState<string[]>([])
  const [choosing, setChoosing] = useState<Choosing | null>(null)
  /** Campo cheio: o efeito pôs um 6º Personagem; o jogador escolhe quem vai para o lixo (regra do jogo). */
  const [overflow, setOverflow] = useState<{ st: VState; text: string; need: number; exclude: string[]; picked: string[]; auto?: boolean } | null>(null)
  const commitField = (st0: VState, text: string, placed: string[]) => {
    // Anota quem jogou a carta ("plays a Character using a Character's effect").
    const st = placed.reduce((m, u) => {
      const c = findField(m, u)
      return c ? noteEv(m, { op: 'play', by: 'mine', uid: u, id: c.id, src: prompt.id }) : m
    }, st0)
    if (st.chars.length > MAX_CHARS) setOverflow({ st, text, need: st.chars.length - MAX_CHARS, exclude: placed, picked: [] })
    else act(st, { text, public: true })
  }
  const confirmOverflow = (picked: string[]) => {
    if (!overflow) return
    let st = overflow.st
    for (const u of picked) st = moveTo(st, u, 'trash')
    const names = picked.map((u) => nm(overflow.st.chars.find((c) => c.uid === u)!)).join(', ')
    act(st, { text: `${overflow.text.replace(/\.$/, '')}; campo cheio: mandou ${names} para o lixo.`, public: true })
    setOverflow(null)
  }
  const sRef = useRef(s)
  sRef.current = s
  const mark = (k: string) => setDone((d) => [...d, k])
  /** Olhando a vida: cartas de cima para baixo; toDeck = a que vai para o topo do deck. */
  const [lifeEdit, setLifeEdit] = useState<{ k: string; a: Extract<Action, { kind: 'lifeLook' }>; order: VCard[]; toDeck: string | null; whose?: 'opp' } | null>(null)
  const tag = ` (efeito de ${name})`

  // Partes obrigatórias e simples rodam sozinhas, com aviso no registro.
  const autoRan = useRef<string | null>(null)
  const [autoMsg, setAutoMsg] = useState<string | null>(null)
  useEffect(() => {
    if (autoRan.current === prompt.key) return
    autoRan.current = prompt.key
    sfx(prompt.timing === 'trigger' ? 'trigger' : 'effect')
    let st = sRef.current
    const ran: string[] = []
    const msgs: string[] = []
    prompt.segs.forEach((seg, si) => {
      if (isOptional(seg) || !seg.actions.length || !seg.actions.every((a) => AUTO.has(a.kind))) return
      seg.actions.forEach((a, ai) => {
        if (a.kind === 'draw') {
          st = draw(st, a.n)
          msgs.push(`comprou ${a.n} carta${a.n > 1 ? 's' : ''}`)
        } else if (a.kind === 'mill') {
          st = { ...st, deck: st.deck.slice(a.n), trash: [...st.trash, ...st.deck.slice(0, a.n)] }
          msgs.push(`${a.n} carta${a.n > 1 ? 's' : ''} do topo do deck para o lixo`)
        } else if (a.kind === 'selfPower' && !a.asOppLeader) {
          st = applyMod(st, prompt.uid, { kind: 'power', value: a.value, battle: a.battle, until: a.long ? p.turnNo + 1 : undefined })
          msgs.push(`+${a.value} de poder em ${name}`)
        }
        ran.push(`${si}:${ai}`)
      })
    })
    if (ran.length) {
      act(st, { text: `${msgs.join(', ')}${tag}.`, public: true })
      setDone(ran)
      setAutoMsg(`Feito automaticamente: ${msgs.join(', ')}.`)
    } else {
      setDone([])
      setAutoMsg(null)
    }
    setChoosing(null)
    setExtraSegs([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt.key])

  const oppField = (b: PublicBoard | null, leader?: boolean) => (b ? ([...(leader && b.leader ? [b.leader] : []), ...b.chars] as VCard[]) : [])
  const myField = (leader?: boolean, stage?: boolean) => [...(leader && s.leader ? [s.leader] : []), ...(stage && s.stage ? [s.stage] : []), ...s.chars]
  /** Tabuleiros como as condições e os filtros veem agora. */
  const cx = (): ContCtx2 => ({ s: sRef.current, opp: boardView(p.oppBoard), myTurn: p.myTurn, byId, effects, turn: p.turnNo })
  const srcOf = { uid: prompt.uid, id: prompt.id }
  const okTarget = (a: Extract<Action, { kind: 'target' }>, c: VCard, mine: boolean) => canTarget(a, c, mine, srcOf, cx())
  /** Cartas escolhidas na última ação com alvo ("that card", "the selected Character", "It"). */
  const lastPicked = useRef<Picked>({ uids: [], side: 'mine' })
  /** Condição de uma ação ("Then, if you have 2 or less Life cards, …"): false = não pode usar agora. */
  const actCond = (a: Action): boolean | null => {
    if (!a.cond) return null
    if (aboutRevealed(a)) {
      const r = revealed.current
      const cd = r && byId.get(r.id)
      return !!cd && matchesFilter(cd, effects.has(`trigger:${r.id}`), revealedFilter(a.cond)!)
    }
    return checkCond(a.cond, findField(sRef.current, prompt.uid) ?? { uid: prompt.uid, id: prompt.id }, card, cx())
  }
  /** Carta revelada do topo do deck ("If the revealed card …"). */
  const revealed = useRef<VCard | null>(null)
  const aboutRevealed = (a: Action) => !!a.cond && /^(?:the revealed card|that card)\b/.test(a.cond) && revealedFilter(a.cond) != null
  /** "+N de poder para cada carta" depois de uma escolha. */
  const withGain = (st: VState, g: Gain | undefined, n: number, battle?: true): VState => {
    if (!g || !n) return st
    const v = g.value * Math.floor(n / (g.every ?? 1))
    if (!v) return st
    if (g.who === 'any') {
      setExtraSegs((l) => [...l, { timing: prompt.timing, text: `Até 1 Líder ou Personagem seu ganha +${v} de poder.`, actions: [{ kind: 'target', op: 'power', who: 'mine', n: 1, value: v, leader: true, battle }], src: srcOf }])
      return st
    }
    const u = g.who === 'leader' ? st.leader?.uid : prompt.uid
    return u ? applyMod(st, u, { kind: 'power', value: v, battle }) : st
  }
  /** Ação bloqueada: falta pagar o custo antes, ou a condição não vale. */
  const blockedWhy = (f: { si: number; a: Action }): string | null => {
    if (f.a.need?.some((n) => !done.includes(`${f.si}:${n}`))) return 'Pague o custo (ou faça a parte anterior) primeiro'
    if (aboutRevealed(f.a) && !revealed.current) return 'Revele a carta do topo primeiro'
    if (actCond(f.a) === false) return 'Condição não cumprida agora'
    return null
  }

  /** Texto do que o jogador da câmera precisa fazer. */
  const askText = (a: Action) => `${actionLabel(a).replace(' do oponente', '')}${tag}`

  /** Escolheu uma opção de "Choose one": vira uma parte nova do efeito, com os botões dela. */
  const pickOpt = (k: string, o: { label: string; actions: Action[] }) => {
    setExtraSegs((l) => [...l, { timing: prompt.timing, text: o.label, actions: o.actions, src: { uid: prompt.uid, id: prompt.id } }])
    act(sRef.current, { text: `escolheu: ${o.label}${tag}`, public: true })
    mark(k)
  }
  const run = (idx: number, k: string, a: Action, opt = 0) => {
    const st = sRef.current
    const fin = () => mark(k)
    switch (a.kind) {
      case 'choose':
        // Robô: a opção que ele escolheu (regra fixa: a primeira).
        if (p.auto) pickOpt(k, a.opts[opt] ?? a.opts[0])
        return
      case 'drawPer': {
        const k = st.chars.filter((c) => fieldMatches(c, a.filter, cx(), true, prompt.uid) === true).length
        act(noteEv(draw(st, k), { op: 'draw', by: 'mine', uid: prompt.uid, id: prompt.id }), { text: `comprou ${k} carta${k === 1 ? '' : 's'} (1 por ${a.filter})${tag}.`, public: true })
        if (a.trash && k) setExtraSegs((l) => [...l, { timing: prompt.timing, text: `Descarte ${k} carta${k > 1 ? 's' : ''} da mão.`, actions: [{ kind: 'trashHand', n: k }], src: srcOf }])
        return fin()
      }
      case 'selfCost':
        act(applyMod(st, prompt.uid, { kind: 'cost', value: a.value, fx: p.turnNo + (a.long ? 1 : 0) }), { text: `+${a.value} de custo em ${name}${tag}.`, public: true })
        return fin()
      case 'retarget':
      case 'redirect': {
        if (!p.onRetarget) return alertWarn('Mudar o alvo só vale durante um ataque do oponente.')
        const cands = retargetCands(a, cx(), prompt.uid).map((c) => ({ c, side: 'mine' as const, where: 'field' as const }))
        if (!cands.length) return alertWarn('Nenhuma carta sua pode ser o novo alvo.')
        return setChoosing({ idx, a, cands, max: 1, exact: true, picked: cands.length === 1 ? [cands[0].c.uid] : [] })
      }
      case 'trashToLife': {
        const ok = (c: VCard) => !!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter)
        const cands = [...st.trash.filter(ok).map((c) => ({ c, side: 'mine' as const, where: 'trash' as const })), ...(a.hand ? st.hand.filter(ok).map((c) => ({ c, side: 'mine' as const, where: 'hand' as const })) : [])]
        if (!cands.length) {
          act(st, { text: `nenhuma carta que sirva para a vida${tag}.`, public: false })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: a.n, picked: [] })
      }
      case 'ungiveDon': {
        let left = a.n
        let n2 = st
        for (const c of [st.leader, st.stage, ...st.chars]) {
          const k = Math.min(left, c?.don ?? 0)
          if (!c || !k) continue
          n2 = mapCard(n2, c.uid, (x) => ({ ...x, don: (x.don ?? 0) - k }))
          left -= k
        }
        if (left) return alertWarn(`Você não tem ${a.n} DON!! dados às suas cartas.`)
        act({ ...n2, donRested: n2.donRested + a.n }, { text: `tirou ${a.n} DON!! dados e deixou descansados na área de custo (custo)${tag}.`, public: true })
        return fin()
      }
      case 'lifeTrash': {
        const k = a.to != null ? Math.max(0, st.life.length - a.to) : Math.min(a.n, st.life.length)
        if (a.to == null && st.life.length < a.n) return alertWarn(`Você não tem ${a.n} vida${a.n > 1 ? 's' : ''}.`)
        const top = st.life.slice(st.life.length - k)
        act({ ...st, life: st.life.slice(0, st.life.length - k), trash: [...st.trash, ...top.map((c) => ({ uid: c.uid, id: c.id }))] }, { text: `mandou ${k} vida${k === 1 ? '' : 's'} para o lixo${tag}.`, public: true })
        return fin()
      }
      case 'revealHand': {
        const cands = st.hand.filter((c) => !!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter)).map((c) => ({ c, side: 'mine' as const, where: 'hand' as const }))
        if (cands.length < a.n) return alertWarn(`Você não tem ${a.n} carta${a.n > 1 ? 's' : ''} que sirva${a.n > 1 ? 'm' : ''} na mão para mostrar.`)
        return setChoosing({ idx, a, cands, max: a.n, exact: true, picked: [] })
      }
      case 'selfKo':
        act(leaveField(st, prompt.uid, 'ko', 'mine', prompt.id), { text: `KO em ${name}${tag}.`, public: true })
        return fin()
      case 'selfBottom':
        act(leaveField(st, prompt.uid, 'bottom', 'mine', prompt.id), { text: `${name} foi para o fundo do deck${tag}.`, public: true })
        return fin()
      case 'powerByLife': {
        const top = st.life[st.life.length - 1]
        if (!top) return alertWarn('Você não tem cartas de vida.')
        const cd = byId.get(top.id)
        if (cd) p.onReveal?.(cd)
        const v = (cd?.cost ?? 0) * a.per
        act(applyMod(st, prompt.uid, { kind: 'power', value: v }), { text: `revelou ${nm(top)} da vida (custo ${cd?.cost ?? 0}): +${v} de poder em ${name}${tag}.`, public: true })
        return fin()
      }
      case 'lifePlay': {
        const top = st.life[st.life.length - 1]
        if (!top) return alertWarn('Você não tem cartas de vida.')
        const cd = byId.get(top.id)
        if (cd) p.onReveal?.(cd)
        if (!cd || cd.category !== 'Character' || !matchesFilter(cd, effects.has(`trigger:${top.id}`), a.filter)) {
          act(st, { text: `revelou ${nm(top)} da vida: não serve, fica na vida${tag}.`, public: true })
          return fin()
        }
        commitField(mapCard(moveTo(st, top.uid, 'chars'), top.uid, (c) => ({ ...c, playedTurn: p.turnNo })), `revelou e jogou ${nm(top)} da vida${tag}.`, [top.uid])
        return fin()
      }
      case 'revealTop': {
        const top = st.deck[0]
        if (!top) return alertWarn('Seu deck está vazio.')
        revealed.current = top
        const cd = byId.get(top.id)
        if (cd) p.onReveal?.(cd)
        if (a.place === 'bottom') act({ ...st, deck: [...st.deck.slice(1), top] }, { text: `revelou ${nm(top)} do topo do deck e colocou no fundo${tag}.`, public: true })
        else {
          act(st, { text: `revelou ${nm(top)} do topo do deck${tag}.`, public: true })
          if (a.place === 'choose' && !p.auto)
            setExtraSegs((l) => [...l, { timing: prompt.timing, text: `${nm(top)}: deixar no topo ou mandar para o fundo do deck.`, actions: [{ kind: 'choose', opts: [{ label: 'Deixar no topo', actions: [{ kind: 'note', text: 'deixou no topo do deck' }] }, { label: 'Mandar para o fundo', actions: [{ kind: 'topToBottom' }] }] }], src: srcOf }])
        }
        return fin()
      }
      case 'topToBottom': {
        const top = st.deck[0]
        if (top) act({ ...st, deck: [...st.deck.slice(1), top] }, { text: `colocou a carta do topo no fundo do deck${tag}.`, public: true })
        return fin()
      }
      case 'winGame':
        act(st, { text: `venceu a partida${tag}.`, public: true })
        p.onWin?.(`efeito de ${name}`)
        return fin()
      case 'leaderLabel':
        if (!st.leader) return fin()
        act(applyMod(st, st.leader.uid, { kind: 'label', text: a.label, fx: p.turnNo - 1 }), { text: `${a.label}${tag}.`, public: true })
        return fin()
      case 'oppDraw':
        if (p.oppBoard && p.applyOpp) p.applyOpp({ op: 'draw', n: a.n, src: name, srcId: prompt.id })
        else p.askOpp?.(`Compre ${a.n} carta${a.n > 1 ? 's' : ''}${tag}`)
        act(st, { text: `o oponente compra ${a.n}${tag}.`, public: false })
        return fin()
      case 'note':
        act(st, { text: `${a.text}${tag}.`, public: true })
        return fin()
      case 'discountNext': {
        if (!st.leader) return fin()
        // Vale só neste turno: a etiqueta some no próximo.
        act(applyMod(st, st.leader.uid, { kind: 'label', text: discountText(a.filter, a.minCost, a.n), fx: p.turnNo - 1 }), { text: `${actionLabel(a)} (neste turno)${tag}.`, public: true })
        return fin()
      }
      case 'trashForPower': {
        const cands = st.hand.filter((c) => { const cd = byId.get(c.id); return !!cd && matchesFilter(cd, false, a.filter) }).map((c) => ({ c, side: 'mine' as const, where: 'hand' as const }))
        if (!cands.length) {
          act(st, { text: `não tinha ${a.filter} na mão${tag}.`, public: false })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: cands.length, picked: [] })
      }
      case 'moveDon': {
        const given = [st.leader, st.stage, ...st.chars].reduce((t, c) => t + (c?.don ?? 0), 0)
        if (!given) return alertWarn('Você não tem DON!! dados a nenhuma carta.')
        const cands = st.chars.filter((c) => !a.filter || fieldMatches(c, a.filter, cx(), true, prompt.uid) === true).map((c) => ({ c, side: 'mine' as const, where: 'field' as const }))
        if (!cands.length) return alertWarn('Você não tem Personagem que sirva para receber os DON!!.')
        return setChoosing({ idx, a, cands, max: 1, exact: true, picked: [] })
      }
      case 'revealPlay': {
        const top = st.deck[0]
        if (!top) return alertWarn('Seu deck está vazio.')
        const cd = byId.get(top.id)
        if (cd) p.onReveal?.(cd)
        const fits = !!cd && cd.category === 'Character' && (cd.cost ?? 0) <= a.maxCost && matchesFilter(cd, false, a.filter)
        if (!fits) {
          act(st, { text: `revelou ${nm(top)} do topo do deck: não serve, fica no topo${tag}.`, public: true })
          return fin()
        }
        let n2 = mapCard(moveTo(st, top.uid, 'chars'), top.uid, (c) => ({ ...c, playedTurn: p.turnNo }))
        if (a.rush) n2 = applyMod(n2, top.uid, { kind: 'label', text: 'Rush', fx: p.turnNo - 1 })
        commitField(n2, `revelou e jogou ${nm(top)} do topo do deck${a.rush ? ' (ganhou [Rush] neste turno)' : ''}${tag}.`, [top.uid])
        return fin()
      }
      case 'setBaseAll': {
        const list = [st.leader, ...st.chars].filter((c): c is VCard => !!c && !!byId.get(c.id) && matchesFilter(byId.get(c.id)!, false, a.filter))
        let n2 = st
        for (const c of list) n2 = applyMod(n2, c.uid, { kind: 'power', value: a.value - (byId.get(c.id)?.power ?? 0) })
        act(n2, { text: list.length ? `poder base de ${list.map(nm).join(', ')} virou ${a.value} neste turno${tag}.` : `nenhuma carta ${a.filter} no campo${tag}.`, public: true })
        return fin()
      }
      case 'trashLifePick': {
        const ups = st.life.filter((c) => c.up)
        let n2 = st
        for (const c of ups) n2 = moveTo(n2, c.uid, 'trash')
        act(n2, { text: ups.length ? `mandou ${ups.length} vida${ups.length > 1 ? 's' : ''} virada${ups.length > 1 ? 's' : ''} para cima para o lixo (${ups.map(nm).join(', ')})${tag}.` : `não tinha vida virada para cima${tag}.`, public: true })
        return fin()
      }
      case 'handReshuffle': {
        const k = st.hand.length
        const deck = a.bottom ? [...st.deck, ...st.hand] : shuffle([...st.deck, ...st.hand])
        act(draw({ ...st, hand: [], deck }, k), { text: `devolveu as ${k} cartas da mão ao ${a.bottom ? 'fundo do deck' : 'deck (embaralhou)'} e comprou ${k}${tag}.`, public: true })
        return fin()
      }
      case 'trimHand': {
        if (a.both) p.askOpp?.(`Descarte cartas da mão até ficar com ${a.to}${tag}`)
        const k = st.hand.length - a.to
        if (k <= 0) return fin()
        return setChoosing({ idx, a, cands: st.hand.map((c) => ({ c, side: 'mine', where: 'hand' })), max: k, exact: true, picked: [] })
      }
      case 'activateEvent': {
        const ok = (c: VCard) => {
          const cd = byId.get(c.id)
          return !!cd && cd.category === 'Event' && matchesFilter(cd, false, a.filter) && parseEffect(effects.get(c.id)).some((g) => g.timing === 'main')
        }
        const cands = (a.from === 'trash' ? st.trash : st.hand).filter(ok).map((c) => ({ c, side: 'mine' as const, where: a.from === 'trash' ? ('trash' as const) : ('hand' as const) }))
        if (!cands.length) {
          act(st, { text: `não tinha Evento que sirva ${a.from === 'trash' ? 'no lixo' : 'na mão'}${tag}.`, public: false })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: 1, picked: [] })
      }
      case 'mainEffect': {
        const segs = parseEffect(effects.get(prompt.id)).filter((g) => g.timing === 'main').map((g) => ({ ...g, src: { uid: prompt.uid, id: prompt.id } }))
        setExtraSegs((l) => [...l, ...segs])
        act(st, { text: `usa o [Main] de ${name}${tag}.`, public: true })
        return fin()
      }
      case 'lifeLook': {
        if (!st.life.length && !a.either) return alertWarn('Você não tem cartas de vida.')
        const order = a.all ? [...st.life].reverse() : st.life.slice(-1)
        return setLifeEdit({ k, a, order, toDeck: null })
      }
      case 'tutor': {
        const cands = st.deck.filter((c) => !!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter)).map((c) => ({ c, side: 'mine' as const, where: 'deck' as const }))
        if (!cands.length) {
          act({ ...st, deck: shuffle(st.deck) }, { text: `procurou no deck e não achou carta que sirva; embaralhou${tag}.`, public: true })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: 1, picked: [] })
      }
      case 'draw': {
        if (hasTag(st.leader, 'Não compra por efeito neste turno')) return alertWarn('Um efeito impede você de comprar cartas por efeito neste turno.')
        const k = a.to != null ? Math.max(0, a.to - st.hand.length) : a.n
        if (!k) return fin()
        act(noteEv(draw(st, k), { op: 'draw', by: 'mine', uid: prompt.uid, id: prompt.id }), { text: `comprou ${k} carta${k > 1 ? 's' : ''}${tag}.`, public: true })
        return fin()
      }
      case 'lifeFromDeck': {
        const top = st.deck.slice(0, a.n)
        act({ ...st, deck: st.deck.slice(a.n), life: [...st.life, ...top] }, { text: `colocou ${top.length} carta do topo do deck na vida${tag}.`, public: true })
        return fin()
      }
      case 'donActive': {
        if (byId.get(prompt.id)?.category === 'Character' && hasTag(st.leader, 'Personagens não ativam DON!! neste turno')) return alertWarn('Um efeito impede Personagens de ativar DON!! neste turno.')
        const k2 = Math.min(a.n, st.donRested)
        act({ ...st, donActive: st.donActive + k2, donRested: st.donRested - k2 }, { text: `ativou ${k2} DON!!${tag}.`, public: true })
        return fin()
      }
      case 'donAdd': {
        if (!st.donDeck) return alertWarn('Seu deck de DON!! está vazio.')
        const rested = a.rested || /as rested/i.test(prompt.segs.map((x) => x.text).join(' '))
        const k2 = Math.min(a.n ?? 1, st.donDeck)
        act({ ...st, donDeck: st.donDeck - k2, donActive: st.donActive + (rested ? 0 : k2), donRested: st.donRested + (rested ? k2 : 0) }, { text: `adicionou ${k2} DON!!${rested ? ' descansado' : ''}${tag}.`, public: true })
        return fin()
      }
      case 'mill': {
        const top = st.deck.slice(0, a.n)
        act({ ...st, deck: st.deck.slice(a.n), trash: [...st.trash, ...top] }, { text: `mandou ${top.length} carta${top.length === 1 ? '' : 's'} do topo do deck para o lixo${tag}.`, public: true })
        return fin()
      }
      case 'leaderBase': {
        const L = st.leader
        if (!L) return alertWarn('Sem Líder.')
        const base = byId.get(L.id)?.power ?? 0
        const v = a.value - base
        act(applyMod(st, L.uid, { kind: 'power', value: v, battle: a.battle, until: a.long ? p.turnNo + 1 : undefined }), { text: `poder base do Líder virou ${a.value}${a.long ? ' até o fim do próximo turno do oponente' : ''}${tag}.`, public: true })
        return fin()
      }
      case 'selfPower': {
        let v = a.base ? a.value - (byId.get(prompt.id)?.power ?? 0) : a.value
        if (a.asOppLeader) {
          const ol = p.oppBoard?.leader
          if (!ol) return alertWarn('Não vejo o Líder do oponente (cartas físicas): ajuste o poder manualmente.')
          v = powerOf(ol, byId.get(ol.id), !p.myTurn) - (byId.get(prompt.id)?.power ?? 0)
        }
        act(applyMod(st, prompt.uid, { kind: 'power', value: v, battle: a.battle, until: a.long ? p.turnNo + 1 : undefined }), { text: `${v >= 0 ? '+' : '−'}${Math.abs(v)} de poder em ${name}${a.long ? ' até o fim do próximo turno do oponente' : ''}${tag}.`, public: true })
        return fin()
      }
      case 'selfLabel':
        act(applyMod(st, prompt.uid, { kind: 'label', text: a.label, battle: a.battle, fx: p.turnNo }), { text: `${name} ganhou ${a.label}${tag}.`, public: true })
        return fin()
      case 'selfBounce':
        act(moveTo(st, prompt.uid, 'hand'), { text: `${name} voltou para a mão${tag}.`, public: true })
        return fin()
      case 'oppDon':
        if (p.oppBoard && p.applyOpp) p.applyOpp({ op: a.op === 'rest' ? 'restDon' : 'returnDon', n: a.n, src: name })
        else p.askOpp?.(a.op === 'rest' ? `Descanse ${a.n} DON!! da sua área de custo${tag}` : `Devolva ${a.n} DON!! do seu campo ao deck de DON!!${tag}`)
        act(st, { text: `${actionLabel(a)}${tag}.`, public: false })
        return fin()
      case 'restSelf':
        act(mapCard(st, prompt.uid, (c) => ({ ...c, rested: true })), { text: `descansou ${name} (custo).`, public: true })
        return fin()
      case 'trashSelf':
        if (prompt.timing === 'endOfTurn') act(leaveField(st, prompt.uid, 'trash', 'mine', prompt.id), { text: `mandou ${name} para o lixo (fim do turno).`, public: true })
        else act(moveTo(st, prompt.uid, 'trash'), { text: `mandou ${name} para o lixo (custo).`, public: true })
        return fin()
      case 'handToDeck':
        return setChoosing({ idx, a, cands: st.hand.map((c) => ({ c, side: 'mine', where: 'hand' })), max: a.n, exact: true, picked: [] })
      case 'oppAsk':
        // Prática solo: o outro lado faz na hora (o robô escolhe sozinho; o jogador escolhe na janela dele).
        if (a.do && !p.askOpp && p.applyOpp) p.applyOpp({ ...a.do, src: name, srcId: prompt.id })
        else p.askOpp?.(`${a.text}${tag}`)
        act(st, { text: `pediu ao oponente: ${a.text}${tag}.`, public: false })
        return fin()
      case 'donMatch': {
        if (!p.oppBoard) return alertWarn('Oponente com cartas físicas: devolva os DON!! à mão.')
        const have = st.donActive + st.donRested + [st.leader, ...st.chars].reduce((t, c) => t + (c?.don ?? 0), 0)
        const give = Math.max(0, have - (boardView(p.oppBoard)?.don ?? have))
        let k = Math.max(0, give)
        let n2 = st
        // Primeiro os DON!! da área de custo; depois os dados às cartas.
        const r = Math.min(k, n2.donRested)
        const ac = Math.min(k - r, n2.donActive)
        n2 = { ...n2, donRested: n2.donRested - r, donActive: n2.donActive - ac, donDeck: n2.donDeck + r + ac }
        k -= r + ac
        for (const c of [n2.leader, ...n2.chars]) {
          const g = Math.min(k, c?.don ?? 0)
          if (c && g) n2 = { ...mapCard(n2, c.uid, (v) => ({ ...v, don: (v.don ?? 0) - g })), donDeck: n2.donDeck + g }
          k -= g
        }
        act(n2, { text: `devolveu ${give} DON!! ao deck de DON!!${tag}.`, public: true })
        return fin()
      }
      case 'donMinus': {
        const fromA = Math.min(a.n, st.donActive)
        const fromR = Math.min(a.n - fromA, st.donRested)
        if (fromA + fromR < a.n) return alertWarn(`Você não tem ${a.n} DON!! para devolver.`)
        act({ ...st, donActive: st.donActive - fromA, donRested: st.donRested - fromR, donDeck: st.donDeck + a.n }, { text: `devolveu ${a.n} DON!! ao deck de DON!! (custo)${tag}.`, public: true })
        return fin()
      }
      case 'restDon': {
        if (st.donActive < a.n) return alertWarn(`Você não tem ${a.n} DON!! ativos.`)
        act({ ...st, donActive: st.donActive - a.n, donRested: st.donRested + a.n }, { text: `descansou ${a.n} DON!! (custo)${tag}.`, public: true })
        return fin()
      }
      case 'playSelf': {
        const src = flat[idx]?.seg.src
        const u = src?.uid ?? prompt.uid
        const nmS = src ? (byId.get(src.id)?.name ?? src.id) : name
        commitField(mapCard(moveTo(st, u, 'chars'), u, (c) => ({ ...c, playedTurn: p.turnNo })), `jogou ${nmS} pelo [Trigger].`, [u])
        return fin()
      }
      case 'swapBase': {
        if (a.opp) {
          if (!p.oppBoard) return alertWarn('Oponente com cartas físicas: ajuste o poder com os marcadores.')
          const oc = swapCands(a, cx()).map((c) => ({ c, side: 'opp' as const, where: 'field' as const }))
          if (oc.length < 2) return alertWarn('O oponente precisa ter 2 Personagens que sirvam.')
          return setChoosing({ idx, a, cands: oc, max: 2, exact: true, picked: [] })
        }
        const cands = swapCands(a, cx()).map((c) => ({ c, side: 'mine' as const, where: 'field' as const }))
        if (cands.length < (a.leader ? 1 : 2)) return alertWarn(a.leader ? 'Você não tem Personagem para trocar com o Líder.' : 'Você precisa de 2 Personagens que sirvam para trocar o poder.')
        return setChoosing({ idx, a, cands, max: a.leader ? 1 : 2, exact: true, picked: [] })
      }
      case 'copyPower': {
        if (!p.oppBoard) return alertWarn('Oponente com cartas físicas: ajuste o poder com os marcadores.')
        const cands = (a.leader ? [p.oppBoard.leader, ...p.oppBoard.chars].filter((c): c is VCard => !!c && !!c.rested) : p.oppBoard.chars).map((c) => ({ c, side: 'opp' as const, where: 'field' as const }))
        if (!cands.length) return fin()
        return setChoosing({ idx, a, cands, max: 1, picked: [] })
      }
      case 'bottomAllMine': {
        let n2 = st
        const gone = st.chars.filter((c) => c.uid !== prompt.uid)
        for (const c of gone) n2 = moveTo(n2, c.uid, 'deckBottom')
        act(n2, { text: `mandou ${gone.length ? gone.map(nm).join(', ') : 'nenhum Personagem'} para o fundo do deck${tag}.`, public: true })
        return fin()
      }
      case 'extraTurn':
        act({ ...st, extraTurn: true }, { text: `vai jogar um turno extra depois deste${tag}.`, public: true })
        return fin()
      case 'negOppOnPlay':
        if (p.oppBoard && p.applyOpp) p.applyOpp({ op: 'negOnPlay', until: p.turnNo + 1, turn: p.turnNo, src: name })
        else p.askOpp?.(`Seus efeitos [On Play] ficam negados até o fim do seu próximo turno${tag}`)
        act(st, { text: `negou os [On Play] do oponente até o fim do próximo turno dele${tag}.`, public: false })
        return fin()
      case 'selfBottomUnless': {
        const big = st.chars.filter((c) => costOf(c, effCost(byId.get(c.id), effects.get(c.id))) >= a.minCost).length
        if (big >= a.n) {
          act(st, { text: `${name} fica em campo: você tem ${big} Personagens de custo ${a.minCost} ou mais${tag}.`, public: true })
          return fin()
        }
        act(moveTo(st, prompt.uid, 'deckBottom'), { text: `${name} foi para o fundo do deck (só ${big} Personagens de custo ${a.minCost} ou mais)${tag}.`, public: true })
        return fin()
      }
      case 'triggerFromHand': {
        const ok = (c: VCard) => !!byId.get(c.id) && !!effects.get(`trigger:${c.id}`) && matchesFilter(byId.get(c.id)!, true, a.filter)
        const cands = st.hand.filter(ok).map((c) => ({ c, side: 'mine' as const, where: 'hand' as const }))
        if (!cands.length) return alertWarn('Você não tem na mão uma carta que sirva (com [Trigger]).')
        return setChoosing({ idx, a, cands, max: 1, picked: [] })
      }
      case 'trashAllLife': {
        if (!st.life.length) return alertWarn('Você não tem vidas para mandar ao lixo.')
        act({ ...st, life: [], trash: [...st.trash, ...st.life] }, { text: `mandou todas as ${st.life.length} vidas para o lixo (custo)${tag}.`, public: true })
        return fin()
      }
      case 'trashAllChars': {
        let n2 = st
        for (const c of st.chars) n2 = moveTo(n2, c.uid, 'trash')
        if (p.oppBoard && p.applyOpp) {
          if (p.oppBoard.chars.length) p.applyOpp({ op: 'trash', uids: p.oppBoard.chars.map((c) => c.uid), src: name })
        } else p.askOpp?.(`Mande todos os seus Personagens para o lixo${tag}`)
        act(n2, { text: `mandou todos os Personagens (dos dois lados) para o lixo${tag}.`, public: true })
        return fin()
      }
      case 'playMulti': {
        const ok = (c: VCard) => {
          const cd = byId.get(c.id)
          return !!cd && cd.category === 'Character' && matchesFilter(cd, false, a.filter)
        }
        const cands = [...st.deck.filter(ok).map((c) => ({ c, side: 'mine' as const, where: 'deck' as const })), ...st.trash.filter(ok).map((c) => ({ c, side: 'mine' as const, where: 'trash' as const }))]
        if (!cands.length) {
          act({ ...st, deck: shuffle(st.deck) }, { text: `não achou cartas que sirvam no deck nem no lixo; embaralhou${tag}.`, public: true })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: a.n, picked: [] })
      }
      case 'oppChoice':
        if (p.oppBoard && p.applyOpp) p.applyOpp({ op: 'choose', n: a.draw, trash: a.trash, src: name })
        else p.askOpp?.(`Escolha uma: o oponente compra ${a.draw} cartas OU você descarta ${a.trash} da mão${tag}`)
        act(st, { text: `o oponente escolhe: você compra ${a.draw} ou ele descarta ${a.trash}${tag}.`, public: false })
        return fin()
      case 'trashToDeck': {
        const ok = (c: VCard) => !a.filter || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter))
        const pool = st.trash.filter(ok)
        if (!a.upTo && pool.length < a.n) return alertWarn(`Você precisa de ${a.n} cartas${a.filter ? ' que sirvam' : ''} no lixo.`)
        return setChoosing({ idx, a, cands: pool.map((c) => ({ c, side: 'mine' as const, where: 'trash' as const })), max: Math.min(a.n, pool.length), exact: !a.upTo, picked: [] })
      }
      case 'restAllOpp':
      case 'oppLifeTrash':
      case 'oppLifeToHand': {
        const op = a.kind === 'restAllOpp' ? 'restAll' : a.kind === 'oppLifeTrash' ? 'lifeTrash' : 'lifeToHand'
        if (p.oppBoard && p.applyOpp) p.applyOpp({ op, src: name })
        else p.askOpp?.(askText(a))
        act(st, { text: `${actionLabel(a)}${tag}.`, public: false })
        return fin()
      }
      case 'setActive': {
        const uid = a.who === 'leader' ? st.leader?.uid : prompt.uid
        if (!uid) return fin()
        act(mapCard(st, uid, (c) => ({ ...c, rested: false })), { text: `desvirou ${a.who === 'leader' ? 'o Líder' : name}${tag}.`, public: true })
        return fin()
      }
      case 'lifeToHand': {
        let n2 = st
        for (let i = 0; i < a.n; i++) n2 = takeLife(n2)
        const got = st.life.length - n2.life.length
        act(n2, { text: `pegou ${got} carta${got === 1 ? '' : 's'} da vida para a mão${tag}.`, public: true })
        return fin()
      }
      case 'powerAll': {
        const base = /(\d+) base power or less/.exec(a.filter)
        let n2 = st
        const hit: string[] = []
        for (const c of a.leader && st.leader ? [st.leader, ...st.chars] : st.chars) {
          const cd = byId.get(c.id)
          if (!cd) continue
          if (base && (cd.power ?? 0) > Number(base[1])) continue
          if (/\{[^}]+\} type|type including/.test(a.filter) && !matchesFilter(cd, false, a.filter)) continue
          n2 = applyMod(n2, c.uid, { kind: 'power', value: a.value, battle: a.battle, until: a.long ? p.turnNo + 1 : undefined })
          hit.push(nm(c))
        }
        act(n2, { text: `+${a.value} de poder em ${hit.join(', ') || 'nenhum Personagem'}${tag}.`, public: true })
        return fin()
      }
      case 'handToLife': {
        const ok = (c: VCard) => !a.filter || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter))
        return setChoosing({ idx, a, cands: st.hand.filter(ok).map((c) => ({ c, side: 'mine', where: 'hand' })), max: a.n, picked: [] })
      }
      case 'oppGiveDon': {
        if (!p.oppBoard || !p.applyOpp) {
          p.askOpp?.(`${askText(a)}: dê ${a.n} DON!!${a.rested ? ' descansado' : ''} da sua área de custo a 1 Personagem seu, que eu escolho`)
          act(st, { text: `pediu ao oponente: ${actionLabel(a)}${tag}.`, public: false })
          return fin()
        }
        const ob = p.oppBoard
        if (!(a.rested ? ob.donRested : ob.donActive + ob.donRested)) {
          act(st, { text: `o oponente não tem DON!!${a.rested ? ' descansado' : ''} para receber${tag}.`, public: true })
          return fin()
        }
        const cands = oppField(ob).map((c) => ({ c, side: 'opp' as const, where: 'field' as const }))
        if (!cands.length) {
          act(st, { text: `o oponente não tem Personagem para receber DON!!${tag}.`, public: true })
          return fin()
        }
        return setChoosing({ idx, a, cands, max: 1, picked: [] })
      }
      case 'lifeFlip': {
        const [n2, k2] = flipLife(st, a.up, a.all ? 'all' : (a.n ?? 1))
        if (a.pay && !k2) return alertWarn(`Você não tem carta da vida para virar para ${a.up ? 'cima' : 'baixo'}: não dá para pagar o custo.`)
        const shown = a.up ? n2.life.filter((c) => c.up && !st.life.find((o) => o.uid === c.uid)?.up).map(nm) : []
        act(n2, { text: k2 ? `virou ${k2} carta${k2 > 1 ? 's' : ''} da vida para ${a.up ? 'cima' : 'baixo'}${shown.length ? ` (${shown.join(', ')})` : ''}${tag}.` : `nenhuma carta da vida para virar para ${a.up ? 'cima' : 'baixo'}${tag}.`, public: true })
        return fin()
      }
      case 'oppTrashHand':
        if (p.oppBoard && p.applyOpp) {
          // Oponente com deck virtual: ele escolhe as cartas na tela dele (o robô escolhe sozinho).
          p.applyOpp({ op: 'handTrash', n: a.n, src: name })
          act(st, { text: `oponente descarta ${a.n} da mão${tag}.`, public: false })
          return fin()
        }
        p.askOpp?.(`Descarte ${a.n} carta${a.n > 1 ? 's' : ''} da sua mão${tag}`)
        act(st, { text: `pediu ao oponente para descartar ${a.n} da mão${tag}.`, public: false })
        return fin()
      case 'fromTrash': {
        const cands = st.trash.filter((c) => {
          const cd = byId.get(c.id)
          return !!cd && matchesFilter(cd, effects.has(`trigger:${c.id}`), a.filter)
        })
        return setChoosing({ idx, a, cands: cands.map((c) => ({ c, side: 'mine', where: 'trash' })), max: a.n, picked: [] })
      }
      case 'trashHand': {
        const ok = (c: VCard) => !a.filter || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), a.filter))
        if (!a.upTo && st.hand.filter(ok).length < a.n) return alertWarn(`Você não tem ${a.n} carta${a.n > 1 ? 's' : ''} na mão que sirva${a.n > 1 ? 'm' : ''} para esse custo.`)
        return setChoosing({ idx, a, cands: st.hand.map((c) => ({ c, side: 'mine', where: 'hand' })), max: a.n, exact: !a.upTo, picked: [] })
      }
      case 'revealIf': {
        const top = st.deck[0]
        if (!top) return alertWarn('Seu deck está vazio.')
        const cd = byId.get(top.id)
        const hit = !!cd && matchesFilter(cd, effects.has(`trigger:${top.id}`), a.filter)
        const drawn = hit ? st.deck.slice(0, a.draw) : []
        if (cd) p.onReveal?.(cd)
        act(hit ? { ...st, deck: st.deck.slice(a.draw), hand: [...st.hand, ...drawn] } : st, { text: `revelou ${cd?.name ?? top.id} do topo do deck${hit ? ` e comprou ${drawn.length}` : ': não combina, não comprou'}${tag}.`, public: true })
        return fin()
      }
      case 'look':
        return setChoosing({ idx, a, cands: st.deck.slice(0, a.n).map((c) => ({ c, side: 'mine', where: 'deck' })), max: a.take, picked: [] })
      case 'giveDon':
        if (!st.donRested) return alertWarn('Você não tem DON!! descansado para dar.')
        return setChoosing({ idx, a, cands: myField(true).filter((c) => canGiveDon(a.to, c, c.uid === st.leader?.uid, cx(), prompt.uid)).map((c) => ({ c, side: 'mine', where: 'field' })), max: a.each ? Math.min(a.n, st.donRested) : 1, picked: [] })
      case 'play': {
        const pool = a.from === 'hand' ? st.hand : a.from === 'deck' ? st.deck : st.trash
        const cands = pool
          .filter((c) => {
            const cd = byId.get(c.id)
            if (!cd || (cd.category !== 'Character' && cd.category !== 'Stage')) return false
            if (a.from === 'hand' && noPlayByFx(c.id, effects)) return false
            if (a.maxCost != null && (cd.cost ?? 0) > a.maxCost) return false
            return matchesFilter(cd, effects.has(`trigger:${c.id}`), a.filter)
          })
          .map((c) => ({ c, side: 'mine' as const, where: a.from }))
        if (a.from === 'deck' && !cands.length) {
          act({ ...st, deck: shuffle(st.deck) }, { text: `procurou no deck e não achou carta que sirva; embaralhou${tag}.`, public: true })
          return fin()
        }
        // Regra: no máximo 5 Personagens; se passar, o jogador escolhe quem vai para o lixo depois.
        return setChoosing({ idx, a, cands, max: a.n, picked: [] })
      }
      case 'target': {
        // "that card", "It": a mesma carta escolhida antes, sem perguntar de novo.
        if (a.same) {
          const lp = lastPicked.current
          const v = lp.uids.map((u) => (lp.side === 'mine' ? findField(st, u) : [p.oppBoard?.leader, ...(p.oppBoard?.chars ?? [])].find((x) => x?.uid === u))).find((x): x is VCard => !!x)
          if (!v || (a.sel && !okTarget(a, v, lp.side === 'mine'))) {
            act(st, { text: `${actionLabel(a).split(' (')[0]}: nenhuma carta que sirva${tag}.`, public: false })
            return fin()
          }
          const cand = { c: v, side: lp.side, where: 'field' as const }
          return setChoosing({ idx, a, cands: [cand], max: 1, picked: [v.uid] })
        }
        if (a.who === 'mine') {
          const sel = a.sel
          const cands = myField(wantsLeader(a, sel) || (!sel && a.op === 'power'), wantsStage(sel)).filter((c) => okTarget(a, c, true)).map((c) => ({ c, side: 'mine' as const, where: 'field' as const }))
          // Efeito bom com uma carta só para receber ("up to 1 of your [Nico Robin] Leader gains +3000"): já vem escolhida.
          const only = cands.length === 1 && (a.op === 'active' || ((a.op === 'power' || a.op === 'cost') && (a.value ?? 0) > 0 && !a.zero))
          if (a.pay && a.exact && !a.all && cands.length < a.n) return alertWarn('Você não tem em campo a carta que o custo pede: não dá para pagar.')
          return setChoosing({ idx, a, cands, max: a.all ? cands.length : a.n, exact: a.exact, picked: a.all || only ? cands.map((x) => x.c.uid) : [] })
        }
        if (!p.oppBoard) {
          // Oponente na câmera: ele faz no tabuleiro físico e confirma.
          if (a.who === 'opp' || a.who === 'any') {
            p.askOpp?.(askText(a))
            act(st, { text: `pediu ao oponente: ${askText(a)}.`, public: false })
            return fin()
          }
        }
        const ob = p.oppBoard
        const oppAll = ob ? [...(wantsLeader(a, a.sel) && ob.leader ? [ob.leader] : []), ...(wantsStage(a.sel) && ob.stage ? [ob.stage] : []), ...ob.chars] : []
        const opp = oppAll.filter((c) => okTarget(a, c, false)).map((c) => ({ c, side: 'opp' as const, where: 'field' as const }))
        const mine = a.who === 'any' ? myField(false, wantsStage(a.sel)).filter((c) => okTarget(a, c, true)).map((c) => ({ c, side: 'mine' as const, where: 'field' as const })) : []
        const cands = [...opp, ...mine]
        if (a.pay && a.exact && !a.all && cands.length < a.n) return alertWarn('Você não tem em campo a carta que o custo pede: não dá para pagar.')
        return setChoosing({ idx, a, cands, max: a.all ? cands.length : a.n, exact: a.exact, picked: a.all ? cands.map((x) => x.c.uid) : [] })
      }
    }
  }
  const [warn, setWarn] = useState<string | null>(null)
  function alertWarn(t: string) {
    setWarn(t)
  }

  /** Confirma a escolha das cartas. */
  const confirm = (restTo?: 'bottom' | 'trash' | 'top') => {
    if (!choosing) return
    const { a, picked, cands } = choosing
    const k = flat[choosing.idx]?.key
    let st = sRef.current
    const pickedC = cands.filter((x) => picked.includes(x.c.uid))
    const names = pickedC.map((x) => nm(x.c)).join(', ') || 'nada'
    if (a.kind === 'tutor') {
      for (const x of pickedC) st = moveTo(st, x.c.uid, 'hand')
      act({ ...st, deck: shuffle(st.deck) }, { text: `procurou no deck, pegou ${names} e embaralhou${tag}.`, public: true })
      for (const x of pickedC) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
      }
    } else if (a.kind === 'trashHand' || a.kind === 'trimHand') {
      for (const x of pickedC) st = discardByFx(st, x.c.uid, 'mine', prompt.id)
      // "Trash the same number of cards from the top of your deck".
      const mill = a.kind === 'trashHand' && a.mill ? pickedC.length : 0
      if (mill) st = { ...st, deck: st.deck.slice(mill), trash: [...st.trash, ...st.deck.slice(0, mill)] }
      act(st, { text: `descartou ${names}${mill ? ` e mandou ${mill} do topo do deck para o lixo` : ''}${tag}.`, public: true })
    } else if (a.kind === 'look') {
      const rest = cands.filter((x) => !picked.includes(x.c.uid)).map((x) => x.c)
      const toPlay = a.to === 'play'
      const toTrash = a.to === 'trash'
      for (const x of pickedC) {
        if (toTrash) st = moveTo(st, x.c.uid, 'trash')
        else if (!toPlay) st = moveTo(st, x.c.uid, 'hand')
        else {
          const zone = byId.get(x.c.id)?.category === 'Stage' ? 'stage' : 'chars'
          st = mapCard(moveTo(st, x.c.uid, zone), x.c.uid, (c) => ({ ...c, playedTurn: p.turnNo, rested: /rested/.test(a.filter) || undefined }))
        }
      }
      const dest = restTo ?? (a.rest === 'trash' ? 'trash' : 'bottom')
      const restIds = new Set(rest.map((c) => c.uid))
      const keep = st.deck.filter((c) => !restIds.has(c.uid))
      const restC = rest.map((c) => ({ uid: c.uid, id: c.id }))
      st = dest === 'trash' ? { ...st, deck: keep, trash: [...st.trash, ...restC] } : dest === 'top' ? { ...st, deck: [...restC, ...keep] } : { ...st, deck: [...keep, ...restC] }
      commitField(st, `olhou ${cands.length} do topo${tag}: ${pickedC.length ? (toPlay ? `jogou ${names}` : toTrash ? `mandou ${names} para o lixo` : `pegou ${names} para a mão (revelada)`) : 'não pegou nenhuma'}; ${rest.length} no ${dest === 'trash' ? 'lixo' : dest === 'top' ? 'topo do deck' : 'fundo do deck'}.`, toPlay ? pickedC.map((x) => x.c.uid) : [])
      if (!toPlay && !toTrash) for (const x of pickedC) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
      }
    } else if (a.kind === 'handToDeck') {
      for (const x of pickedC) st = moveTo(st, x.c.uid, a.where === 'top' ? 'deckTop' : 'deckBottom')
      act(st, { text: `colocou ${pickedC.length} carta da mão no ${a.where === 'top' ? 'topo' : 'fundo'} do deck${tag}.`, public: true })
    } else if (a.kind === 'oppGiveDon') {
      const u = pickedC[0]?.c.uid
      if (u) p.applyOpp?.({ op: 'giveDon', uids: [u], n: a.n, rested: a.rested, src: name })
      act(st, { text: `deu DON!! do oponente para ${names}${tag}.`, public: false })
    } else if (a.kind === 'handToLife') {
      for (const x of pickedC) st = a.up ? setLifeUp(moveTo(st, x.c.uid, 'life'), x.c.uid, true) : moveTo(st, x.c.uid, 'life')
      act(st, { text: `colocou ${a.up ? names : pickedC.length + ' carta'} da mão no topo da vida${a.up ? ' virada para cima' : ''}${tag}.`, public: true })
    } else if (a.kind === 'fromTrash') {
      for (const x of pickedC) st = moveTo(st, x.c.uid, 'hand')
      act(st, { text: `pegou ${names} do lixo para a mão${tag}.`, public: true })
      for (const x of pickedC) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
      }
    } else if (a.kind === 'giveDon') {
      // "each": 1 DON!! para cada carta escolhida; senão, todos os DON!! (até n) vão para a única carta escolhida.
      const per = a.each ? (a.per ?? 1) : a.n
      let given = 0
      for (const x of pickedC) {
        const k2 = Math.min(per, st.donRested)
        if (!k2) break
        st = { ...mapCard(st, x.c.uid, (c) => ({ ...c, don: (c.don ?? 0) + k2 })), donRested: st.donRested - k2 }
        given += k2
      }
      act(st, { text: `deu ${given} DON!! descansado${given > 1 ? 's' : ''} para ${names}${tag}.`, public: true })
    } else if (a.kind === 'play') {
      for (const x of pickedC) {
        const zone = byId.get(x.c.id)?.category === 'Stage' ? 'stage' : 'chars'
        st = mapCard(moveTo(st, x.c.uid, zone), x.c.uid, (c) => ({ ...c, playedTurn: p.turnNo, rested: a.rested || undefined }))
      }
      if (a.from === 'deck') st = { ...st, deck: shuffle(st.deck) }
      commitField(st, `jogou ${names} d${a.from === 'hand' ? 'a mão' : a.from === 'deck' ? 'o deck (e embaralhou)' : 'a lixeira'}${tag}.`, pickedC.map((x) => x.c.uid))
    } else if (a.kind === 'trashForPower') {
      for (const x of pickedC) st = discardByFx(st, x.c.uid, 'mine', prompt.id)
      act(st, { text: pickedC.length ? `descartou ${names} da mão${tag}.` : `não descartou nenhuma carta${tag}.`, public: !!pickedC.length })
      if (pickedC.length) setExtraSegs((l) => [...l, trashPowerSeg(a, pickedC.length, prompt.timing, srcOf)])
    } else if (a.kind === 'retarget' || a.kind === 'redirect') {
      const x = pickedC[0]
      if (x) {
        p.onRetarget?.(x.c)
        act(st, { text: `mudou o alvo do ataque para ${names}${tag}.`, public: true })
      }
    } else if (a.kind === 'revealHand') {
      act(a.top && pickedC[0] ? placeUnder(st, pickedC[0].c) : st, { text: `mostrou ${names} da mão${tag}.`, public: true })
      for (const x of pickedC) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
      }
    } else if (a.kind === 'moveDon') {
      const to = pickedC[0]?.c
      if (to) {
        let left = a.n
        let moved = 0
        const donors = [st.leader, st.stage, ...st.chars].filter((c): c is VCard => !!c && c.uid !== to.uid && (c.don ?? 0) > 0).sort((x, y) => (x === st.leader ? -1 : 0) - (y === st.leader ? -1 : 0) || (y.don ?? 0) - (x.don ?? 0))
        for (const d of donors) {
          const k2 = Math.min(left, d.don ?? 0)
          if (!k2) continue
          st = mapCard(st, d.uid, (c) => ({ ...c, don: (c.don ?? 0) - k2 }))
          left -= k2
          moved += k2
          if (!left) break
        }
        st = mapCard(st, to.uid, (c) => ({ ...c, don: (c.don ?? 0) + moved }))
        act(st, { text: `passou ${moved} DON!! dados para ${nm(to)}${tag}.`, public: true })
      }
    } else if (a.kind === 'trashLifePick') {
      for (const x of pickedC) st = moveTo(st, x.c.uid, 'trash')
      act(st, { text: pickedC.length ? `mandou ${pickedC.length} vida${pickedC.length > 1 ? 's' : ''} virada${pickedC.length > 1 ? 's' : ''} para cima para o lixo (${names})${tag}.` : `não tinha vida virada para cima${tag}.`, public: true })
    } else if (a.kind === 'swapBase' && a.opp) {
      const [x, y] = pickedC.map((q) => q.c)
      if (x && y && p.applyOpp) {
        const bx = byId.get(x.id)?.power ?? 0
        const by = byId.get(y.id)?.power ?? 0
        p.applyOpp({ op: 'power', uids: [x.uid, y.uid], values: [by - bx, bx - by], turn: p.turnNo, src: name, srcId: prompt.id })
        act(st, { text: `trocou o poder base de ${nm(x)} (${bx}) com ${nm(y)} (${by}) do oponente${tag}.`, public: true })
      }
    } else if (a.kind === 'swapBase') {
      const sel = a.leader && st.leader ? [st.leader, ...pickedC.map((x) => x.c)] : pickedC.map((x) => x.c)
      if (sel.length === 2) {
        const [x, y] = sel
        const bx = byId.get(x.id)?.power ?? 0
        const by = byId.get(y.id)?.power ?? 0
        st = applyMod(applyMod(st, x.uid, { kind: 'power', value: by - bx, battle: a.battle }), y.uid, { kind: 'power', value: bx - by, battle: a.battle })
        act(st, { text: `trocou o poder base de ${nm(x)} (${bx}) com ${nm(y)} (${by})${tag}.`, public: true })
      }
    } else if (a.kind === 'copyPower') {
      const x = pickedC[0]
      if (x) {
        const target = powerOf(x.c, byId.get(x.c.id), !p.myTurn)
        const base = byId.get(prompt.id)?.power ?? 0
        st = applyMod(st, prompt.uid, { kind: 'power', value: target - base })
        act(st, { text: `poder base de ${name} virou ${target}, igual a ${nm(x.c)}${tag}.`, public: true })
      }
    } else if (a.kind === 'activateEvent') {
      const x = pickedC[0]
      if (x) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
        st = moveTo(st, x.c.uid, 'trash')
        const segs = parseEffect(effects.get(x.c.id)).filter((g) => g.timing === 'main').map((g) => ({ ...g, src: { uid: x.c.uid, id: x.c.id } }))
        setExtraSegs((l) => [...l, ...segs])
        act(st, { text: `ativou ${names} da mão sem pagar${tag}.`, public: true })
      }
    } else if (a.kind === 'triggerFromHand') {
      const x = pickedC[0]
      if (x) {
        const cd = byId.get(x.c.id)
        if (cd) p.onReveal?.(cd)
        const trig = parseEffect(null, effects.get(`trigger:${x.c.id}`)).filter((g) => g.timing === 'trigger').map((g) => ({ ...g, src: { uid: x.c.uid, id: x.c.id } }))
        setExtraSegs((l) => [...l, ...trig])
        act(st, { text: `revelou ${names} da mão e usa o [Trigger] dela${tag}.`, public: true })
      }
    } else if (a.kind === 'playMulti') {
      for (const x of pickedC) st = mapCard(moveTo(st, x.c.uid, 'chars'), x.c.uid, (c) => ({ ...c, playedTurn: p.turnNo }))
      st = { ...st, deck: shuffle(st.deck) }
      commitField(st, `jogou ${names} do deck/lixo e embaralhou o deck${tag}.`, pickedC.map((x) => x.c.uid))
    } else if (a.kind === 'trashToDeck') {
      for (const x of pickedC) st = moveTo(st, x.c.uid, 'deckBottom')
      if (a.shuffle) st = { ...st, deck: shuffle(st.deck) }
      st = withGain(st, a.gain, pickedC.length, a.battle)
      act(st, { text: `colocou ${pickedC.length > 4 ? `${pickedC.length} cartas` : names} do lixo ${a.shuffle ? 'no deck e embaralhou' : 'no fundo do deck'}${tag}.`, public: true })
    } else if (a.kind === 'target') {
      const mineP = pickedC.filter((x) => x.side === 'mine')
      const oppP = pickedC.filter((x) => x.side === 'opp')
      for (const x of mineP) {
        const u = x.c.uid
        if (a.op === 'power') st = applyMod(st, u, { kind: 'power', value: a.zero ? -powerOf(x.c, byId.get(x.c.id), p.myTurn) : a.value, battle: a.battle, until: a.long ? p.turnNo + 1 : undefined })
        else if (a.op === 'cost') st = applyMod(st, u, { kind: 'cost', value: a.value, fx: p.turnNo + (a.long ? 1 : 0) })
        else if (a.op === 'trash') st = leaveField(st, u, 'trash', 'mine', prompt.id)
        else if (a.op === 'toLife') st = a.up ? setLifeUp(leaveField(st, u, 'toLife', 'mine', prompt.id), u, true) : leaveField(st, u, 'toLife', 'mine', prompt.id)
        else if (a.op === 'label') st = applyMod(st, u, { kind: 'label', text: a.label, battle: a.battle, fx: a.label === NEGATED ? p.turnNo - 1 : p.turnNo })
        else if (a.op === 'active') st = mapCard(st, u, (c) => ({ ...c, rested: false }))
        else if (a.op === 'rest') st = restByFx(st, u, 'mine', prompt.id)
        else if (a.op === 'ko' || a.op === 'bounce' || a.op === 'bottom') st = leaveField(st, u, a.op, 'mine', prompt.id)
      }
      if (oppP.length && p.applyOpp) {
        const op = a.op === 'active' ? 'rest' : a.op
        if (a.zero) p.applyOpp({ op: 'power', uids: oppP.map((x) => x.c.uid), values: oppP.map((x) => -powerOf(x.c, byId.get(x.c.id), !p.myTurn)), src: name, turn: p.turnNo })
        else p.applyOpp({ op, uids: oppP.map((x) => x.c.uid), value: a.value, label: a.label, battle: a.battle, src: name, srcId: prompt.id, turn: p.turnNo, until: p.turnNo + (a.long ? 1 : 0), ...(a.op === 'toLife' && a.up ? { up: true } : {}) })
      }
      st = withGain(st, a.gain, pickedC.length, a.battle)
      act(st, { text: `${actionLabel(a).split(' (')[0]}: ${names}${tag}.`, public: !!mineP.length })
      if (pickedC.length) lastPicked.current = { uids: pickedC.map((x) => x.c.uid), side: pickedC[0].side }
    }
    setChoosing(null)
    if (k) mark(k)
  }

  const candCost = (x: Cand) => costOf(x.c, x.side === 'mine' ? effCost(byId.get(x.c.id), effects.get(x.c.id)) : (byId.get(x.c.id)?.cost ?? 0))
  const togglePick = (uid: string) =>
    setChoosing((ch) => {
      if (!ch) return ch
      if (ch.picked.includes(uid)) return { ...ch, picked: ch.picked.filter((u) => u !== uid), msg: undefined }
      // "total cost of N or less": a soma dos custos escolhidos não pode passar de N.
      const total = ch.a.kind === 'target' || ch.a.kind === 'play' ? ch.a.totalCost : undefined
      if (total != null) {
        const sum = ch.cands.filter((x) => ch.picked.includes(x.c.uid) || x.c.uid === uid).reduce((t, x) => t + candCost(x), 0)
        if (sum > total) return { ...ch, msg: `A soma dos custos passaria de ${total} (ficaria ${sum}).` }
      }
      if (ch.a.kind === 'playMulti') {
        const nmOf = (u: string) => byId.get(ch.cands.find((x) => x.c.uid === u)?.c.id ?? '')?.name
        if (ch.picked.some((u) => nmOf(u) === nmOf(uid))) return { ...ch, msg: 'As cartas precisam ter nomes diferentes.' }
      }
      if (ch.picked.length >= ch.max) return ch.max === 1 ? { ...ch, picked: [uid] } : ch
      return { ...ch, picked: [...ch.picked, uid] }
    })

  const matchLook = (c: VCard) => {
    const a = choosing?.a
    if (!a || (a.kind !== 'look' && !((a.kind === 'trashHand' || a.kind === 'handToLife') && a.filter))) return true
    const cd = byId.get(c.id)
    return !!cd && matchesFilter(cd, effects.has(`trigger:${c.id}`), a.filter ?? '')
  }

  function finish() {
    // [Once Per Turn]: usou → não oferece de novo neste turno.
    if (done.length && prompt.segs.some((g) => isOnce(g.text))) act(mapCard(sRef.current, prompt.uid, (c) => ({ ...c, opt: p.turnNo })))
    p.onDone()
  }

  /** Condição "If …," que vale para a parte toda: true/false, ou null quando não sei conferir (fica com o jogador). */
  const condOf = (seg: Segment): { text: string; ok: boolean | null } | null => {
    const m = /(?:^|: |\] )If ((?:\[[^\]]*\]|[^,.[])+),/.exec(seg.text)
    if (!m) return null
    const st = sRef.current
    const me = findField(st, prompt.uid) ?? { uid: prompt.uid, id: prompt.id }
    const ok = checkCond(m[1], me, card, { ...cx(), s: st })
    return { text: m[1], ok }
  }

  // ---- Robô: roda as partes do efeito em ordem, escolhe as cartas e conclui. ----
  const autoIdx = useRef(0)
  const autoSeg = useRef(-1)
  const failed = useRef(new Set<number>())
  const [tick, setTick] = useState(0)
  const canPaySeg = (seg: Segment) => canPay(seg, sRef.current, prompt.uid, (c, f) => !f || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), f)))
  /** Pula partes que o robô não usa: custos caros, sem carta para descartar, condição "If" falsa. */
  const skipSeg = (seg: Segment) => {
    const st = sRef.current
    // Etiqueta "vai para o lixo / fundo do deck no fim do turno" é obrigatória.
    if (seg.actions.some((a) => a.kind === 'donMatch') || seg.text.startsWith(EOT_TRASH) || seg.text.startsWith(EOT_BOTTOM)) return false
    // Efeitos que mudam a batalha: conta o que se perde com e sem eles. Partes criadas no caminho (opção escolhida) já foram decididas.
    const pays = canPaySeg(seg)
    if (prompt.segs.includes(seg) && condOf(seg)?.ok !== false && pays) {
      const v = skipBattle(seg, cx(), p.battle ?? null, srcOf)
      if (v != null) return v
    }
    if (seg.actions.some((a) => a.kind === 'donMinus' || a.kind === 'trashSelf' || a.kind === 'selfBounce')) return true
    if (seg.actions.some((a) => a.kind === 'swapBase' || a.kind === 'revealHand' || a.kind === 'lifeFlip') && !pays) return true
    const th = seg.actions.find((a) => a.kind === 'trashHand')
    if (th && th.kind === 'trashHand') {
      const okN = st.hand.filter((c) => !th.filter || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), th.filter))).length
      if (st.hand.length <= th.n || okN < th.n) return true
    }
    if (seg.actions.some((a) => a.kind === 'restSelf') && findField(st, prompt.uid)?.rested) return true
    if (condOf(seg)?.ok === false) return true
    // Buster Call: só vale a pena com poucas vidas e o oponente com mais Personagens.
    if (seg.actions.some((a) => a.kind === 'trashAllLife') && (st.life.length > 2 || (p.oppBoard?.chars.length ?? 0) < st.chars.length + 2)) return true
    return false
  }
  /** Cartas que o robô escolhe para cada tipo de efeito. */
  const autoPick = (ch: Choosing): string[] => {
    const a = ch.a
    const fixed = battlePicks(a, ch.cands.map((x) => x.c), cx(), p.battle ?? null, prompt.uid)
    if (fixed) return fixed
    const cost = (x: Cand) => byId.get(x.c.id)?.cost ?? 0
    const hi = (l: Cand[]) => [...l].sort((x, y) => cost(y) - cost(x) || powerOf(y.c, byId.get(y.c.id), false) - powerOf(x.c, byId.get(x.c.id), false))
    const lo = (l: Cand[]) => [...l].sort((x, y) => cost(x) - cost(y))
    let order: Cand[]
    if (a.kind === 'target') {
      if (a.all) return ch.picked
      const good = a.op === 'active' || (a.op === 'power' && (a.value ?? 0) > 0 && !a.zero) || (a.op === 'cost' && (a.value ?? 0) > 0)
      const opp = ch.cands.filter((x) => x.side === 'opp')
      const mine = ch.cands.filter((x) => x.side === 'mine')
      if (good) {
        // [When Attacking]: o bônus vai no atacante; senão, no Líder.
        const first = prompt.timing === 'whenAttacking' ? prompt.uid : s.leader?.uid
        order = [...mine.filter((x) => x.c.uid === first), ...hi(mine.filter((x) => x.c.uid !== first))]
      } else if (opp.length) order = hi(opp)
      else order = lo(mine)
      order = battleFirst(a, order, p.battle ?? null)
    } else if (a.kind === 'trashHand' || a.kind === 'trimHand' || a.kind === 'handToDeck' || a.kind === 'handToLife' || a.kind === 'revealHand') order = lo(ch.cands.filter((x) => matchLook(x.c)))
    else if (a.kind === 'look') order = a.to === 'trash' ? lo(ch.cands) : hi(ch.cands.filter((x) => matchLook(x.c)))
    else if (a.kind === 'giveDon') order = [...ch.cands.filter((x) => x.c.uid === s.leader?.uid), ...hi(ch.cands.filter((x) => x.c.uid !== s.leader?.uid))]
    else if (a.kind === 'trashToDeck') order = lo(ch.cands)
    // Robô: não sabe quais vidas estão para cima.
    else if (a.kind === 'trashLifePick') return []
    else order = hi(ch.cands)
    const total = a.kind === 'target' || a.kind === 'play' ? a.totalCost : undefined
    const out: string[] = []
    const names = new Set<string>()
    let sum = 0
    for (const x of order) {
      if (out.length >= ch.max) break
      if (a.kind === 'playMulti') {
        const n2 = byId.get(x.c.id)?.name ?? x.c.id
        if (names.has(n2)) continue
        names.add(n2)
      }
      if (total != null && sum + candCost(x) > total) continue
      sum += candCost(x)
      out.push(x.c.uid)
    }
    return out
  }
  const thinkAt = async (key: string, ask: FxAsk | null): Promise<FxChoice | null> => {
    if (!p.think || !ask) return null
    const [si, ai] = key.split(':').map(Number)
    const c = await p.think({ segs: allSegs, si, ai, done, failed: [...failed.current], used: done.length > 0, revealed: revealed.current, last: lastPicked.current }, ask)
    return c?.kind === ask.kind ? c : null
  }
  /** Parte opcional que o robô pode usar ou não: dá para pagar e a condição não é falsa. */
  const mayUse = (seg: Segment) =>
    (isOptional(seg) || seg.actions.some((a) => a.kind === 'swapBase')) && condOf(seg)?.ok !== false && canPaySeg(seg)
  /** Dica: a escolha aberta agora ou, se nenhuma está, a próxima parte que vale a pena usar. */
  const tipNow = async (): Promise<Tip | null> => {
    const at = (key: string, ask: FxAsk, gone: number[] = []) => {
      const [si, ai] = key.split(':').map(Number)
      return p.tip!({ segs: allSegs, si, ai, done, failed: gone, used: done.length > 0, revealed: revealed.current, last: lastPicked.current }, ask)
    }
    const plain = (text: string, why: string[]): Tip => ({ text, why, odds: [], close: false, uids: [] })
    if (choosing) {
      const ask = askPick(choosing.a, autoPick(choosing), choosing.cands.map((x) => x.c), choosing.max, !!choosing.exact, { byId, effects })
      return ask ? at(flat[choosing.idx].key, ask) : plain('Aqui tanto faz a carta escolhida.', [])
    }
    const gone: number[] = []
    let no: Tip | null = null
    for (const f of flat) {
      if (done.includes(f.key) || gone.includes(f.si) || condOf(f.seg)?.ok === false || blockedWhy(f)) continue
      const started = flat.some((q) => q.si === f.si && done.includes(q.key))
      if (!started && mayUse(f.seg)) {
        const t = await at(f.key, { kind: 'use', base: !skipSeg(f.seg) }, gone)
        if (!t || (t.choice?.kind === 'use' && t.choice.use)) return t
        no = t
        gone.push(f.si)
        continue
      }
      if (!started && isOptional(f.seg)) {
        gone.push(f.si)
        continue
      }
      if (f.a.kind === 'choose') return at(f.key, { kind: 'opt', n: f.a.opts.length, base: chooseOpt(f.a, cx(), p.battle ?? null, srcOf) }, gone)
      return plain(`Fazer: ${actionLabel(f.a)}.`, [started ? 'É a continuação do que você já usou. Se abrir uma escolha de cartas, peça outra dica.' : 'Esta parte é obrigatória. Se abrir uma escolha de cartas, peça outra dica.'])
    }
    return no ?? plain('Nada mais a fazer aqui: conclua o efeito.', [])
  }
  useEffect(() => {
    if (!p.auto) return
    // Pensar demora: se a janela mudou enquanto isso, a resposta velha não vale.
    let stale = false
    const t = setTimeout(async () => {
      if (lifeEdit) {
        // Robô: olha a vida e deixa como está (com "1 para o deck", manda a de cima).
        const L = lifeEdit
        const st = sRef.current
        if (L.a.all && L.a.toDeck && L.order.length) act({ ...st, life: st.life.slice(0, -1), deck: [st.life[st.life.length - 1], ...st.deck] }, { text: `olhou a vida e pôs 1 carta no topo do deck${tag}.`, public: true })
        else act(st, { text: `olhou a vida${tag}.`, public: true })
        setLifeEdit(null)
        mark(L.k)
        return
      }
      if (overflow) {
        // Robô: manda para o lixo os Personagens mais fracos.
        const pool = overflow.st.chars.filter((c) => !overflow.exclude.includes(c.uid))
        const weak = [...pool].sort((x, y) => (byId.get(x.id)?.cost ?? 0) - (byId.get(y.id)?.cost ?? 0) || powerOf(x, byId.get(x.id), true) - powerOf(y, byId.get(y.id), true))
        confirmOverflow(weak.slice(0, overflow.need).map((c) => c.uid))
        return
      }
      if (choosing) {
        if (!choosing.auto) {
          const base = autoPick(choosing)
          const c = await thinkAt(flat[choosing.idx].key, askPick(choosing.a, base, choosing.cands.map((x) => x.c), choosing.max, !!choosing.exact, { byId, effects }))
          if (!stale) setChoosing({ ...choosing, picked: c?.kind === 'pick' ? c.uids : base, auto: true })
          return
        }
        if (choosing.exact && choosing.picked.length !== Math.min(choosing.max, choosing.cands.length)) {
          failed.current.add(autoSeg.current)
          setChoosing(null)
        } else confirm(choosing.a.kind === 'look' && choosing.a.rest === 'manual' ? 'bottom' : undefined)
        return
      }
      if (warn) {
        // A parte falhou (sem DON!!, sem espaço…): pula o resto dela.
        failed.current.add(autoSeg.current)
        setWarn(null)
      }
      while (autoIdx.current < flat.length) {
        const i = autoIdx.current
        const f = flat[i]
        if (done.includes(f.key) || failed.current.has(f.si)) {
          autoIdx.current++
          continue
        }
        if (f.si !== autoSeg.current) {
          const base = !skipSeg(f.seg)
          const c = await thinkAt(f.key, mayUse(f.seg) ? { kind: 'use', base } : null)
          if (stale) return
          autoSeg.current = f.si
          if (!(c?.kind === 'use' ? c.use : base)) {
            failed.current.add(f.si)
            autoIdx.current++
            continue
          }
        }
        if (blockedWhy(f)) {
          autoIdx.current++
          continue
        }
        const base = f.a.kind === 'choose' ? chooseOpt(f.a, cx(), p.battle ?? null, srcOf) : 0
        const c = await thinkAt(f.key, f.a.kind === 'choose' ? { kind: 'opt', n: f.a.opts.length, base } : null)
        if (stale) return
        autoIdx.current = i + 1
        run(i, f.key, f.a, c?.kind === 'opt' ? c.i : base)
        setTick((n) => n + 1)
        return
      }
      finish()
    }, botMs(p.think && !choosing?.auto ? 300 : 700))
    return () => {
      stale = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.auto, done, choosing, warn, tick, overflow, lifeEdit])

  return (
    <Movable id="efeitos" className={`effect-queue ${p.auto ? 'auto' : ''}`}>
      <div className="eq-head">
        <span className="eq-card" data-card-id={prompt.id}>
          {card && <CardImg id={prompt.id} alt={name} card={card} className="eq-img" />}
        </span>
        <div>
          <strong>{name}</strong>
          <div className="muted small">
            {p.who ? `${p.who} · ` : ''}
            {TIMING_NAME[prompt.timing]}
            {p.pending > 1 ? ` · mais ${p.pending - 1} na fila` : ''}
          </div>
        </div>
      </div>
      {autoMsg && <div className="eq-auto"><Icon name="check" size={16} /> {autoMsg}</div>}
      {allSegs.map((seg, si) => (
        <div key={si} className="eq-seg">
          <div className="eq-text" translate="no">
            <span className="eq-timing">{TIMING_NAME[seg.timing]}</span> {tr(seg.text)}
          </div>
          {(() => {
            const c = condOf(seg)
            if (c?.ok === false) return <div className="eq-warn">Condição não cumprida agora: “<span translate="no">{pt ? `Se ${condTextPt(c.text)}` : `If ${c.text}`}</span>”. Essa parte não pode ser usada.</div>
            if (c?.ok === true) return <div className="eq-opt"><Icon name="check" size={16} /> Condição cumprida. {isOptional(seg) ? 'Você escolhe se usa.' : ''}</div>
            return isOptional(seg) ? <div className="eq-opt">Você escolhe se usa: confira a condição e o custo.</div> : null
          })()}
          <div className="eq-actions">
            {flat
              .map((f, idx) => ({ ...f, idx }))
              .filter((f) => f.si === si)
              .map((f) =>
                f.a.kind === 'choose' ? (
                  <span key={f.key} className="eq-choose-one">
                    {f.a.opts.map((o, oi) => (
                      <button key={oi} className={done.includes(f.key) ? 'done' : ''} disabled={done.includes(f.key) || !!choosing || !!overflow || condOf(seg)?.ok === false || !!blockedWhy(f)} title={blockedWhy(f) ?? undefined} onClick={() => pickOpt(f.key, o)}>
                        {oi === 0 ? 'Opção 1' : `Opção ${oi + 1}`}: {o.actions.length === 1 ? actionLabel(o.actions[0]) : tr(o.label)}
                      </button>
                    ))}
                  </span>
                ) : (
                <button key={f.key} className={done.includes(f.key) ? 'done' : ''} disabled={done.includes(f.key) || !!choosing || !!overflow || condOf(seg)?.ok === false || !!blockedWhy(f)} title={blockedWhy(f) ?? undefined} onClick={() => run(f.idx, f.key, f.a)}>
                  {done.includes(f.key) && <><Icon name="check" size={14} /> </>}
                  {actionLabel(f.a)}
                  {f.a.kind === 'oppTrashHand' || (!p.oppBoard && ((f.a.kind === 'target' && f.a.who !== 'mine') || f.a.kind === 'restAllOpp' || f.a.kind === 'oppLifeTrash' || f.a.kind === 'oppLifeToHand')) ? ' (pedir ao oponente)' : ''}
                </button>
                ),
              )}
            {!seg.actions.length && <span className="muted small">Resolva manualmente (mova as cartas) ou combinem na voz.</span>}
            {!!seg.actions.length && !!seg.manual?.length && <span className="muted small"><Icon name="hand" size={16} /> Faça à mão: {seg.manual.map(tr).join(' ')}</span>}
          </div>
        </div>
      ))}
      {choosing && (
        <div className="eq-choose">
          <div className="small">
            {choosing.a.kind === 'look' ? (choosing.a.to === 'trash' ? `Escolha até ${choosing.max} para o lixo` : `Escolha até ${choosing.max} para a mão (destacadas combinam com o efeito)`) : choosing.exact ? `Escolha ${choosing.max}` : `Escolha até ${choosing.max}`} · {choosing.picked.length} escolhida{choosing.picked.length === 1 ? '' : 's'}
          </div>
          {(choosing.a.kind === 'target' || choosing.a.kind === 'play') && choosing.a.totalCost != null && (
            <div className="small">
              Custo somado: {choosing.cands.filter((x) => choosing.picked.includes(x.c.uid)).reduce((t, x) => t + candCost(x), 0)} de no máximo {choosing.a.totalCost}
            </div>
          )}
          {choosing.msg && <div className="eq-warn"><Icon name="report" size={16} /> {choosing.msg}</div>}
          {!choosing.cands.length && <div className="muted small">Nenhuma carta serve para esse efeito.</div>}
          <div className="eq-cands">
            {choosing.cands.map((x) => (
              <button
                key={x.c.uid}
                data-card-id={x.c.id}
                className={`eq-cand ${choosing.picked.includes(x.c.uid) ? 'on' : ''} ${matchLook(x.c) ? '' : 'dim'} ${x.side}`}
                disabled={!matchLook(x.c)}
                onClick={() => togglePick(x.c.uid)}
                title={matchLook(x.c) ? nm(x.c) : `${nm(x.c)}: não atende ao efeito`}
              >
                <CardImg id={x.c.id} alt={nm(x.c)} card={byId.get(x.c.id)} />
                <span className="small">
                  {x.side === 'opp' ? 'Oponente · ' : ''}
                  {nm(x.c)}
                </span>
              </button>
            ))}
          </div>
          <div className="row">
            {choosing.a.kind === 'look' && choosing.a.rest === 'manual' ? (
              <>
                <button className="primary" onClick={() => confirm('bottom')}>
                  Confirmar (resto no fundo)
                </button>
                <button onClick={() => confirm('top')}>Confirmar (resto no topo)</button>
                {!/top or bottom/i.test(prompt.segs.map((x) => x.text).join(' ')) && <button onClick={() => confirm('trash')}>Confirmar (resto no lixo)</button>}
              </>
            ) : (
              <>
                <button className="primary" disabled={!choosing.picked.length || (!!choosing.exact && choosing.picked.length !== Math.min(choosing.max, choosing.cands.length))} onClick={() => confirm()}>
                  Confirmar
                </button>
                {/* Sem carta escolhida o efeito não faz nada: precisa ser de propósito, não um "Confirmar" por engano. */}
                {!choosing.picked.length && (!choosing.exact || !choosing.cands.length) && <button onClick={() => confirm()}>{choosing.cands.length ? 'Não escolher nenhuma' : 'Continuar sem escolher'}</button>}
              </>
            )}
            <button onClick={() => setChoosing(null)}>Voltar</button>
          </div>
        </div>
      )}
      {lifeEdit && (() => {
        const L = lifeEdit
        const close = () => {
          setLifeEdit(null)
          mark(L.k)
        }
        if (L.a.either && !L.whose && !L.a.all)
          return (
            <div className="eq-choose">
              <div className="small">Olhar a carta de cima da vida de quem?</div>
              <div className="row">
                <button className="primary" disabled={!sRef.current.life.length} onClick={() => setLifeEdit({ ...L, whose: undefined, a: { ...L.a, either: false } })}>
                  Minha vida
                </button>
                <button
                  onClick={() => {
                    if (p.oppBoard) p.askOpp?.(`Mostre a carta de cima da sua vida: o oponente escolhe se ela fica no topo ou vai para o fundo${tag}`)
                    act(sRef.current, { text: `olhou a carta de cima da vida do oponente (topo ou fundo)${tag}.`, public: true })
                    close()
                  }}
                >
                  Vida do oponente
                </button>
              </div>
            </div>
          )
        const move = (i: number, d: number) => {
          const o = [...L.order]
          const j = i + d
          if (j < 0 || j >= o.length) return
          ;[o[i], o[j]] = [o[j], o[i]]
          setLifeEdit({ ...L, order: o })
        }
        const apply = (bottom?: boolean) => {
          const st = sRef.current
          let life: VCard[]
          let deck = st.deck
          if (!L.a.all) {
            const top = st.life[st.life.length - 1]
            life = bottom ? [top, ...st.life.slice(0, -1)] : st.life
          } else {
            const keep = L.order.filter((c) => c.uid !== L.toDeck)
            const toDeck = L.order.find((c) => c.uid === L.toDeck)
            life = [...keep].reverse()
            if (toDeck) deck = [toDeck, ...deck]
          }
          act({ ...st, life, deck }, { text: L.a.all ? `olhou a vida e reordenou${L.toDeck ? ' (1 carta foi para o topo do deck)' : ''}${tag}.` : `olhou a carta de cima da vida e deixou ${bottom ? 'no fundo' : 'no topo'}${tag}.`, public: true })
          close()
        }
        return (
          <div className="eq-choose eq-life">
            <div className="small">{L.a.all ? (L.a.toDeck ? 'Sua vida (de cima para baixo). Escolha 1 para o topo do deck e arrume a ordem do resto:' : 'Sua vida (de cima para baixo). Arrume a ordem:') : 'Carta de cima da sua vida:'}</div>
            <div className="eq-cands">
              {L.order.map((c, i) => (
                <div key={c.uid} className={`eq-cand ${L.toDeck === c.uid ? 'on' : ''}`} data-card-id={c.id}>
                  <CardImg id={c.id} alt={nm(c)} card={byId.get(c.id)} />
                  <span className="small">{i === 0 ? 'Topo · ' : ''}{nm(c)}</span>
                  {L.a.all && (
                    <span className="row eq-life-btns">
                      <button className="mini" disabled={i === 0} onClick={() => move(i, -1)} title="Subir" aria-label="Subir"><Icon name="up" size={14} /></button>
                      <button className="mini" disabled={i === L.order.length - 1} onClick={() => move(i, 1)} title="Descer" aria-label="Descer"><Icon name="down" size={14} /></button>
                      {L.a.toDeck && <button className={`mini ${L.toDeck === c.uid ? 'primary' : ''}`} onClick={() => setLifeEdit({ ...L, toDeck: L.toDeck === c.uid ? null : c.uid })}>Deck</button>}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="row">
              {L.a.all ? (
                <button className="primary" disabled={!!L.a.toDeck && !L.toDeck && L.order.length > 0} onClick={() => apply()}>
                  Confirmar
                </button>
              ) : (
                <>
                  <button className="primary" onClick={() => apply(false)}>Fica no topo</button>
                  <button onClick={() => apply(true)}>Vai para o fundo</button>
                </>
              )}
            </div>
          </div>
        )
      })()}
      {overflow && (
        <div className="eq-choose eq-overflow">
          <div className="small">
            <b>Campo cheio</b> (máximo {MAX_CHARS} Personagens): escolha {overflow.need === 1 ? '1 Personagem' : `${overflow.need} Personagens`} para ir para o lixo.
          </div>
          <div className="eq-cands">
            {overflow.st.chars
              .filter((c) => !overflow.exclude.includes(c.uid))
              .map((c) => (
                <button
                  key={c.uid}
                  data-card-id={c.id}
                  className={`eq-cand ${overflow.picked.includes(c.uid) ? 'on' : ''} mine`}
                  onClick={() =>
                    setOverflow((o) =>
                      !o ? o : o.picked.includes(c.uid) ? { ...o, picked: o.picked.filter((u) => u !== c.uid) } : { ...o, picked: o.need === 1 ? [c.uid] : [...o.picked, c.uid].slice(0, o.need) },
                    )
                  }
                >
                  <CardImg id={c.id} alt={nm(c)} card={byId.get(c.id)} />
                  <span className="small">{nm(c)}</span>
                </button>
              ))}
          </div>
          <div className="row">
            <button className="primary" disabled={overflow.picked.length !== overflow.need} onClick={() => confirmOverflow(overflow.picked)}>
              Mandar para o lixo
            </button>
          </div>
        </div>
      )}
      {warn && (
        <div className="eq-warn" onClick={() => setWarn(null)}>
          <Icon name="report" size={16} /> {warn}
        </div>
      )}
      <div className="row eq-foot">
        {p.tip && !overflow && !lifeEdit && <TipButton at={`${prompt.key}|${done.join()}|${choosing ? choosing.idx : ''}`} ask={tipNow} />}
        <button className="primary" onClick={finish} disabled={!!choosing || !!overflow || !!lifeEdit || p.auto}>
          {done.length ? 'Concluir efeito' : 'Não usar / já resolvi'}
        </button>
      </div>
    </Movable>
  )
}

/** Aviso para o jogador da câmera: o que fazer no tabuleiro físico, com botão de confirmar. */
export function OppAskBox({ asks, onDone }: { asks: { id: number; text: string }[]; onDone: (id: number) => void }) {
  if (!asks.length) return null
  return (
    <Movable id="pedido-efeito" className="effect-queue ask-box">
      <strong><Icon name="bolt" size={16} /> Efeito do oponente</strong>
      <p className="small">Faça isto no seu tabuleiro e confirme:</p>
      {asks.map((a) => (
        <div key={a.id} className="ask-item">
          <span>{a.text}</span>
          <button className="primary" onClick={() => onDone(a.id)}>
            <Icon name="check" size={16} /> Concluído
          </button>
        </div>
      ))}
    </Movable>
  )
}
