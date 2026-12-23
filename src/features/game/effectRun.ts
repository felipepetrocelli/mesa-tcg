/**
 * Ligação entre o leitor de efeitos (effects.ts) e a partida virtual:
 * detecta quando um efeito acontece, aplica efeitos no tabuleiro do oponente e calcula bônus contínuos.
 */
import type { Card } from '../decks/cards'
import { EOT_ACTIVE, EOT_BOTTOM, EOT_LATER, EOT_TRASH, matchesFilter, NEGATED, parseEffect, type Action, type OppDo, type Segment, type Timing } from './effects'
import { computeCont, KW, type OppView } from './contFx'
import { fieldMatches } from './conditions'
import { applyMod, discardByFx, leaveField, mapCard, moveTo, newEvs, noteEv, restByFx, setLifeUp, shuffle, takeLife, type Aura, type VCard, type VState } from './virtual'

/** Um efeito esperando o jogador decidir (fila de efeitos). */
export type Prompt = { key: string; uid: string; id: string; timing: Timing; segs: Segment[] }

/** Efeito que um jogador aplica no tabuleiro do outro (mensagem 'vact'). */
export type VAct = {
  op: 'ko' | 'rest' | 'bounce' | 'bottom' | 'power' | 'label' | 'restAll' | 'lifeTrash' | 'lifeToHand' | 'cost' | 'trash' | 'toLife' | 'restDon' | 'returnDon' | 'handTrash' | 'negOnPlay' | 'choose' | 'draw' | 'giveDon' | OppDo['op']
  uids?: string[]
  value?: number
  label?: string
  /** Poder ou etiqueta que vale só nesta batalha. */
  battle?: boolean
  /** toLife: entra na vida virada para cima. */
  up?: boolean
  /** Nome da carta que causou o efeito (para o registro). */
  src?: string
  /** Id de catálogo da carta que causou ("K.O.'d by effects of Characters with …"). */
  srcId?: string
  /** Turno em que o efeito foi usado (etiquetas expiram). */
  turn?: number
  /** Custo: vale até o fim deste turno (turn) ou do próximo (turn + 1). */
  until?: number
  /** Quantos DON!! (restDon/returnDon), cartas (draw, handTrash) ou, em 'choose', quantas compra quem usou. */
  n?: number
  /** 'choose': quantas o oponente descarta se escolher descartar. */
  trash?: number
  /** 'giveDon': só DON!! descansados. */
  rested?: boolean
  /** 'power' com um valor para cada carta de `uids` (trocar poder base, zerar poder). */
  values?: number[]
  /** 'trashBottom': só estas cartas; quem usou o efeito escolhe (a mais cara). */
  filter?: string
  best?: true
  /** 'ownAway': para onde vai o Personagem; só os ativos. */
  to?: 'hand' | 'bottom'
  active?: true
}

/** O efeito desta carta está negado agora (por efeito do oponente ou contínuo)? */
export const isNegated = (c: VCard) => !!c.tags?.some((t) => t.t === NEGATED) || !!c.ck?.includes(NEGATED)

let pk = 0
/** "can't attack unless your opponent trashes 2 cards from their hand whenever they attack" (OP08-043): quem ataca descarta. */
export const atkCostPrompt = (a: VCard): Prompt => ({ key: `p${++pk}`, uid: a.uid, id: a.id, timing: 'whenAttacking', segs: [{ timing: 'whenAttacking', text: 'Descarte 2 cartas da mão para atacar (efeito do oponente).', actions: [{ kind: 'trashHand', n: 2 }] }] })
/** Partes do efeito da carta para um momento ([On Play], [On K.O.]…). Só as que têm algo para fazer. */
export function promptFor(c: VCard, timing: Timing | Timing[], effects: Map<string, string | null>, turn?: number, myTurn?: boolean): Prompt | null {
  const ts = Array.isArray(timing) ? timing : [timing]
  if (isNegated(c)) return null
  const segs = parseEffect(effects.get(c.id), effects.get(`trigger:${c.id}`)).filter((s) => ts.includes(s.timing) && (!s.don || (c.don ?? 0) >= s.don) && !(s.turn && myTurn != null && (s.turn === 'mine') !== myTurn) && !(turn != null && c.opt === turn && /\[Once Per Turn\]/.test(s.text)))
  if (!segs.length) return null
  return { key: `p${++pk}`, uid: c.uid, id: c.id, timing: ts[0], segs }
}

/** [On Your Opponent's Attack] das minhas cartas em campo, quando o oponente ataca (o robô; na tela o jogador ativa pelo ⚡ da carta). */
export function oppAttackPrompts(st: VState | null, effects: Map<string, string | null>, turn: number): Prompt[] {
  return st ? [st.leader, st.stage, ...st.chars].flatMap((c) => (c && promptFor(c, 'oppAttack', effects, turn, false)) || []) : []
}

/** Depois de "trash any number of cards": a parte que dá o poder (na própria carta, ou no Líder/Personagem escolhido). */
export function trashPowerSeg(a: Extract<Action, { kind: 'trashForPower' }>, n: number, timing: Timing, src: { uid: string; id: string }): Segment {
  const value = a.per * n
  return {
    timing,
    text: `+${value} de poder nesta batalha (${n} descartada${n > 1 ? 's' : ''}).`,
    actions: [a.self ? { kind: 'selfPower', value, battle: a.battle } : { kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value, battle: a.battle }],
    src,
  }
}

/** [End of Your Turn] das minhas cartas em campo (Líder, Estágio, Personagens), na hora de passar o turno. */
export function endOfTurnPrompts(st: VState | null, effects: Map<string, string | null>, turn?: number): Prompt[] {
  if (!st) return []
  const out: Prompt[] = []
  for (const c of [st.leader, st.stage, ...st.chars]) {
    const p = c && promptFor(c, 'endOfTurn', effects, turn, true)
    if (p) out.push(p)
  }
  // Efeito marcado no Líder para o fim do turno (OP06-006, OP08-074). [...tags]: o mesmo efeito pode ter sido usado duas vezes.
  for (const x of st.leader?.tags ?? []) {
    const actions = x.t ? EOT_LATER[x.t] : undefined
    if (st.leader && actions) out.push({ key: `p${++pk}`, uid: st.leader.uid, id: st.leader.id, timing: 'endOfTurn', segs: [{ timing: 'endOfTurn', text: `${x.t}.`, actions, src: { uid: st.leader.uid, id: st.leader.id } }] })
  }
  // "Trash this Character at the end of this turn" / "… at the bottom of the owner's deck at the end of this turn":
  // a etiqueta posta pelo efeito vira uma parte do fim do turno.
  for (const c of st.chars) {
    const t = c.tags?.find((x) => x.t === EOT_TRASH || x.t === EOT_BOTTOM || x.t === EOT_ACTIVE)?.t
    if (!t) continue
    const action = t === EOT_TRASH ? ({ kind: 'trashSelf' } as const) : t === EOT_ACTIVE ? ({ kind: 'setActive', who: 'self' } as const) : ({ kind: 'selfBottom' } as const)
    out.push({ key: `p${++pk}`, uid: c.uid, id: c.id, timing: 'endOfTurn', segs: [{ timing: 'endOfTurn', text: t + '.', actions: [action], src: { uid: c.uid, id: c.id } }] })
  }
  return out
}

/** Compara o estado antes/depois de uma ação e devolve os efeitos que dispararam (Ao jogar, Ao ser KO, evento usado). */
/** myTurn: é o turno do dono destas cartas? ([Your Turn] / [Opponent's Turn] só disparam no turno certo.) */
export function detectEffects(prev: VState | null, next: VState, logText: string | undefined, byId: Map<string, Card>, effects: Map<string, string | null>, myTurn?: boolean): Prompt[] {
  if (!prev) return []
  const out: Prompt[] = []
  const inHand = new Set(prev.hand.map((c) => c.uid))
  const onField = new Set([prev.stage, ...prev.chars].filter(Boolean).map((c) => c!.uid))
  const wasTrash = new Set(prev.trash.map((c) => c.uid))
  const push = (p: Prompt | null) => p && out.push(p)
  /** Personagens com o efeito negado: não disparam nada ao sair. */
  const prevNeg = new Set(prev.chars.filter((c) => isNegated(c)).map((c) => c.uid))
  // Jogou da mão para o campo: [On Play]. Negados pelo próprio Líder ("Your [On Play] effects are negated") ou por efeito do oponente.
  const negated = /(?:^|\. )Your \[On Play\] effects are negated/.test(effects.get(next.leader?.id ?? '') ?? '') || (next.noOnPlay != null && next.lastTurnDone <= next.noOnPlay)
  if (!negated) for (const c of [next.stage, ...next.chars]) if (c && (inHand.has(c.uid) || wasTrash.has(c.uid))) push(promptFor(c, 'onPlay', effects, undefined, myTurn))
  // [On K.O.] só com K.O. de verdade (efeito ou batalha): ir para o lixo por custo, troca ou "trash" não conta.
  const evs = newEvs(prev, next)
  const wasKo = (u: string) => (evs ? evs.some((e) => e.op === 'ko' && e.uid === u) : onField.has(u))
  for (const c of next.trash) {
    if (wasTrash.has(c.uid)) continue
    if (wasKo(c.uid) && byId.get(c.id)?.category === 'Character' && !prevNeg.has(c.uid)) push(promptFor(c, 'onKO', effects, undefined, myTurn))
    // Evento usado da mão: só o [Main] no meu turno e só o [Counter] no turno do oponente.
    if (inHand.has(c.uid) && byId.get(c.id)?.category === 'Event' && logText?.startsWith('usou o evento')) push(promptFor(c, myTurn == null ? ['main', 'counter'] : myTurn ? 'main' : 'counter', effects, undefined, myTurn))
  }
  return out
}

/** As k cartas da mão que menos fazem falta (menor counter, depois menor custo). */
export function cheapest(hand: VCard[], k: number, byId: Map<string, Card>): string[] {
  const v = (c: VCard) => (byId.get(c.id)?.counter ?? 0) * 10 + (byId.get(c.id)?.cost ?? 0)
  return [...hand].sort((a, b) => v(a) - v(b)).slice(0, k).map((c) => c.uid)
}

/** Personagens meus que posso escolher para sair do campo ('ownAway'). */
export const awayCands = (s: VState, a: VAct) => s.chars.filter((c) => !a.active || !c.rested)

/** Recebeu um efeito do oponente: aplica no meu estado. Devolve o novo estado e o texto do registro. */
export function applyVact(s: VState, a: VAct, byId: Map<string, Card>): { next: VState; text: string } {
  const nm = (uid: string) => {
    const c = [s.leader, s.stage, ...s.chars].find((x) => x?.uid === uid)
    return c ? (byId.get(c.id)?.name ?? c.id) : '?'
  }
  const names = (a.uids ?? []).map(nm).join(', ')
  const src = a.src ? ` (efeito de ${a.src})` : ''
  let n = s
  switch (a.op) {
    case 'ko':
      for (const u of a.uids ?? []) n = leaveField(n, u, 'ko', 'opp', a.srcId)
      return { next: n, text: `KO em ${names}${src}.` }
    case 'rest':
      for (const u of a.uids ?? []) n = restByFx(n, u, 'opp', a.srcId)
      return { next: n, text: `descansou ${names}${src}.` }
    case 'bounce':
      for (const u of a.uids ?? []) n = leaveField(n, u, 'bounce', 'opp', a.srcId)
      return { next: n, text: `devolveu ${names} para a sua mão${src}.` }
    case 'bottom':
      for (const u of a.uids ?? []) n = leaveField(n, u, 'bottom', 'opp', a.srcId)
      return { next: n, text: `mandou ${names} para o fundo do seu deck${src}.` }
    case 'power':
      for (const [i, u] of (a.uids ?? []).entries()) n = applyMod(n, u, { kind: 'power', value: a.values?.[i] ?? a.value, battle: a.battle, until: a.until != null && a.turn != null && a.until > a.turn ? a.until : undefined })
      if (a.values) return { next: n, text: `mudou o poder de ${names}${src}.` }
      return { next: n, text: `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} de poder em ${names}${src}.` }
    case 'label':
      for (const u of a.uids ?? []) n = applyMod(n, u, { kind: 'label', text: a.label, battle: a.battle, fx: a.label === NEGATED && a.turn != null ? a.turn - 1 : a.turn })
      return { next: n, text: `"${a.label}" em ${names}${src}.` }
    case 'restAll':
      for (const c of s.chars) if (!c.ck?.includes(KW.noRestFx)) n = restByFx(n, c.uid, 'opp', a.srcId)
      return { next: n, text: `descansou todos os seus Personagens${src}.` }
    case 'lifeTrash': {
      if (!n.life.length) return { next: n, text: `tentou mandar uma vida sua para o lixo, mas não há vidas${src}.` }
      const top = n.life[n.life.length - 1]
      return { next: { ...n, life: n.life.slice(0, -1), trash: [...n.trash, top] }, text: `mandou 1 vida sua (${byId.get(top.id)?.name ?? top.id}) para o lixo${src}.` }
    }
    case 'lifeToHand':
      return { next: takeLife(n), text: `colocou 1 vida sua na sua mão${src}.` }
    case 'cost':
      for (const u of a.uids ?? []) n = applyMod(n, u, { kind: 'cost', value: a.value, fx: a.until ?? a.turn })
      return { next: n, text: `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} de custo em ${names}${src}.` }
    case 'trash':
      for (const u of a.uids ?? []) n = leaveField(n, u, 'trash', 'opp', a.srcId)
      return { next: n, text: `mandou ${names} para o seu lixo${src}.` }
    case 'toLife':
      for (const u of a.uids ?? []) {
        n = leaveField(n, u, 'toLife', 'opp', a.srcId)
        if (a.up) n = setLifeUp(n, u, true)
      }
      return { next: n, text: `colocou ${names} no topo da sua vida${a.up ? ' virada para cima' : ''}${src}.` }
    case 'restDon': {
      const k = Math.min(a.n ?? 1, n.donActive)
      return { next: { ...n, donActive: n.donActive - k, donRested: n.donRested + k }, text: `descansou ${k} DON!! seu${src}.` }
    }
    case 'handTrash': {
      // Quem descarta escolhe; sem escolha (robô), vão as de menor counter e custo. a.uids = escolhidas.
      const k = Math.min(a.n ?? 1, n.hand.length)
      const pick = a.uids?.length ? a.uids.slice(0, k) : cheapest(n.hand, k, byId)
      for (const u of pick) n = discardByFx(n, u, 'opp', a.srcId)
      const nm2 = pick.map((u) => byId.get(s.hand.find((h) => h.uid === u)?.id ?? '')?.name ?? '?').join(', ')
      return { next: n, text: `descartou ${pick.length} da mão (${nm2})${src}.` }
    }
    case 'handBottom': {
      const pick = a.uids?.length ? a.uids : cheapest(n.hand, a.n ?? 1, byId)
      for (const u of pick) n = moveTo(n, u, 'deckBottom')
      return { next: n, text: `colocou ${pick.length} carta${pick.length === 1 ? '' : 's'} da mão no fundo do deck${src}.` }
    }
    case 'trashBottom': {
      const cost = (c: VCard) => byId.get(c.id)?.cost ?? 0
      const l = n.trash.filter((c) => !a.filter || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, false, a.filter))).sort((p, q) => (a.best ? cost(q) - cost(p) : cost(p) - cost(q)))
      const pick = l.slice(0, a.n ?? 1)
      for (const c of pick) n = moveTo(n, c.uid, 'deckBottom')
      return { next: n, text: `colocou ${pick.length} carta${pick.length === 1 ? '' : 's'} do lixo no fundo do deck${src}.` }
    }
    case 'ownAway': {
      // O dono escolhe; sem escolha (robô), sai o Personagem mais fraco.
      const pick = a.uids?.length ? a.uids : awayCands(s, a).sort((p, q) => (byId.get(p.id)?.cost ?? 0) - (byId.get(q.id)?.cost ?? 0) || (byId.get(p.id)?.power ?? 0) - (byId.get(q.id)?.power ?? 0)).slice(0, a.n ?? 1).map((c) => c.uid)
      for (const u of pick) n = leaveField(n, u, a.to === 'hand' ? 'bounce' : 'bottom', 'opp', a.srcId)
      const who = pick.map(nm).join(', ') || 'nenhum Personagem'
      return { next: n, text: a.to === 'hand' ? `devolveu ${who} para a sua mão${src}.` : `mandou ${who} para o fundo do seu deck${src}.` }
    }
    case 'handShuffle':
      return { next: { ...n, hand: [], deck: shuffle([...n.deck, ...n.hand]) }, text: `embaralhou a mão no deck${src}.` }
    case 'negOnPlay':
      return { next: { ...n, noOnPlay: a.until ?? a.turn }, text: `seus [On Play] ficam negados até o fim do seu próximo turno${src}.` }
    case 'draw': {
      const k = Math.min(a.n ?? 1, n.deck.length)
      return { next: { ...n, deck: n.deck.slice(k), hand: [...n.hand, ...n.deck.slice(0, k)] }, text: `comprou ${k} carta${k === 1 ? '' : 's'}${src}.` }
    }
    case 'choose':
      // Quem recebe decide na tela (App/Prática); aqui não muda nada.
      return { next: n, text: `precisa escolher${src}.` }
    case 'giveDon': {
      // Efeito do oponente dá DON!! da nossa área de custo a um Personagem nosso (deck do Krieg).
      const u = a.uids?.[0]
      if (!u) return { next: n, text: `nenhum Personagem recebeu DON!!${src}.` }
      const want = a.n ?? 1
      const fromA = a.rested ? 0 : Math.min(want, n.donActive)
      const fromR = Math.min(want - fromA, n.donRested)
      n = { ...mapCard(n, u, (c) => ({ ...c, don: (c.don ?? 0) + fromA + fromR })), donActive: n.donActive - fromA, donRested: n.donRested - fromR }
      return { next: n, text: `${nm(u)} recebeu ${fromA + fromR} DON!! seu${fromA + fromR > 1 ? 's' : ''}${src}.` }
    }
    case 'returnDon': {
      let k = a.n ?? 1
      const fromA = Math.min(k, n.donActive)
      k -= fromA
      const fromR = Math.min(k, n.donRested)
      const back = { ...n, donActive: n.donActive - fromA, donRested: n.donRested - fromR, donDeck: n.donDeck + fromA + fromR }
      // Anota a causa: "returned … by your effect" não vale para efeito do oponente.
      return { next: fromA + fromR ? noteEv(back, { op: 'don', by: 'opp', uid: '', id: '', ...(a.srcId ? { src: a.srcId } : {}) }) : back, text: `devolveu ${fromA + fromR} DON!! seu ao deck de DON!!${src}.` }
    }
  }
}

/** Calcula os efeitos contínuos de cada carta em campo: poder (cb), custo (cc) e palavras-chave (ck). Sobrescreve sempre, para não ficar valor velho. */
export function withCont(s: VState, effects: Map<string, string | null>, byId: Map<string, Card>, myTurn: boolean, opp: (OppView & { aura?: Aura }) | null = null, turn?: number): VState {
  const { mine, oppPower, oppCost, noAtk, noRefresh } = computeCont({ s, opp, myTurn, byId, effects, turn })
  const inc = opp?.aura
  /** "all Characters with a cost of 3 or 4 cannot attack": da minha carta ou da dele. */
  const bans = [...noAtk, ...(inc?.noAtk ?? [])]
  let changed = false
  const same = (a: string[] | undefined, b: string[]) => (a ?? []).join('|') === b.join('|')
  const set = (c: VCard | null, isChar: boolean) => {
    if (!c) return c
    const o = mine.get(c.uid) ?? { power: 0, cost: 0, kw: [] }
    const cb = o.power + (isChar && inc ? inc.power : 0)
    const cc = o.cost + (isChar && inc ? inc.cost : 0)
    const kw = isChar && bans.some((f) => fieldMatches({ ...c, cc }, f, { s: { ...s, chars: [] }, opp, myTurn, byId, effects }, true) === true) && !o.kw.includes(KW.noAttack) ? [...o.kw, KW.noAttack] : o.kw
    if ((c.cb ?? 0) === cb && (c.cc ?? 0) === cc && same(c.ck, kw)) return c
    changed = true
    return { ...c, cb: cb || undefined, cc: cc || undefined, ck: kw.length ? kw : undefined }
  }
  const aura: Aura | undefined = oppPower || oppCost || noAtk.length || noRefresh != null ? { power: oppPower, cost: oppCost, ...(noAtk.length ? { noAtk } : {}), ...(noRefresh != null ? { noRefresh } : {}) } : undefined
  if (JSON.stringify(s.aura) !== JSON.stringify(aura)) changed = true
  const next = { ...s, leader: set(s.leader, false), stage: set(s.stage, false), chars: s.chars.map((c) => set(c, true)!), aura }
  return changed ? next : s
}
