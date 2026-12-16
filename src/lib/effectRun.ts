/**
 * Ligação entre o leitor de efeitos (effects.ts) e a partida virtual:
 * detecta quando um efeito acontece, aplica efeitos no tabuleiro do oponente e calcula bônus contínuos.
 */
import type { Card } from './cards'
import { effCost, parseEffect, selfBonus, teamBonus, type Segment, type Timing } from './effects'
import { applyMod, mapCard, moveTo, takeLife, type VCard, type VState } from './virtual'
import { costOf } from './rules'

/** Um efeito esperando o jogador decidir (fila de efeitos). */
export type Prompt = { key: string; uid: string; id: string; timing: Timing; segs: Segment[] }

/** Efeito que um jogador aplica no tabuleiro do outro (mensagem 'vact'). */
export type VAct = {
  op: 'ko' | 'rest' | 'bounce' | 'bottom' | 'power' | 'label' | 'restAll' | 'lifeTrash' | 'lifeToHand' | 'cost' | 'trash' | 'toLife' | 'restDon' | 'returnDon'
  uids?: string[]
  value?: number
  label?: string
  /** Nome da carta que causou o efeito (para o registro). */
  src?: string
  /** Turno em que o efeito foi usado (etiquetas expiram). */
  turn?: number
  /** Custo: vale até o fim deste turno (turn) ou do próximo (turn + 1). */
  until?: number
  /** Quantos DON!! (restDon/returnDon). */
  n?: number
}

let pk = 0
/** Partes do efeito da carta para um momento ([On Play], [On K.O.]…). Só as que têm algo para fazer. */
export function promptFor(c: VCard, timing: Timing | Timing[], effects: Map<string, string | null>): Prompt | null {
  const ts = Array.isArray(timing) ? timing : [timing]
  const segs = parseEffect(effects.get(c.id), effects.get(`trigger:${c.id}`)).filter((s) => ts.includes(s.timing) && (!s.don || (c.don ?? 0) >= s.don))
  if (!segs.length) return null
  return { key: `p${++pk}`, uid: c.uid, id: c.id, timing: ts[0], segs }
}

/** Compara o estado antes/depois de uma ação e devolve os efeitos que dispararam (Ao jogar, Ao ser KO, evento usado). */
export function detectEffects(prev: VState | null, next: VState, logText: string | undefined, byId: Map<string, Card>, effects: Map<string, string | null>): Prompt[] {
  if (!prev) return []
  const out: Prompt[] = []
  const inHand = new Set(prev.hand.map((c) => c.uid))
  const onField = new Set([prev.stage, ...prev.chars].filter(Boolean).map((c) => c!.uid))
  const wasTrash = new Set(prev.trash.map((c) => c.uid))
  const push = (p: Prompt | null) => p && out.push(p)
  // Jogou da mão para o campo: [On Play].
  for (const c of [next.stage, ...next.chars]) if (c && (inHand.has(c.uid) || wasTrash.has(c.uid))) push(promptFor(c, 'onPlay', effects))
  for (const c of next.trash) {
    if (wasTrash.has(c.uid)) continue
    // Personagem que saiu do campo para o lixo: [On K.O.].
    if (onField.has(c.uid) && byId.get(c.id)?.category === 'Character') push(promptFor(c, 'onKO', effects))
    // Evento usado da mão: [Main] (ou [Counter] no turno do oponente).
    if (inHand.has(c.uid) && byId.get(c.id)?.category === 'Event' && logText?.startsWith('usou o evento')) push(promptFor(c, ['main', 'counter'], effects))
  }
  return out
}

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
      for (const u of a.uids ?? []) n = moveTo(n, u, 'trash')
      return { next: n, text: `KO em ${names}${src}.` }
    case 'rest':
      for (const u of a.uids ?? []) n = mapCard(n, u, (c) => ({ ...c, rested: true }))
      return { next: n, text: `descansou ${names}${src}.` }
    case 'bounce':
      for (const u of a.uids ?? []) n = moveTo(n, u, 'hand')
      return { next: n, text: `devolveu ${names} para a sua mão${src}.` }
    case 'bottom':
      for (const u of a.uids ?? []) n = moveTo(n, u, 'deckBottom')
      return { next: n, text: `mandou ${names} para o fundo do seu deck${src}.` }
    case 'power':
      for (const u of a.uids ?? []) n = applyMod(n, u, { kind: 'power', value: a.value })
      return { next: n, text: `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} de poder em ${names}${src}.` }
    case 'label':
      for (const u of a.uids ?? []) n = applyMod(n, u, { kind: 'label', text: a.label, fx: a.turn })
      return { next: n, text: `"${a.label}" em ${names}${src}.` }
    case 'restAll':
      return { next: { ...n, chars: n.chars.map((c) => ({ ...c, rested: true })) }, text: `descansou todos os seus Personagens${src}.` }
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
      for (const u of a.uids ?? []) n = moveTo(n, u, 'trash')
      return { next: n, text: `mandou ${names} para o seu lixo${src}.` }
    case 'toLife':
      for (const u of a.uids ?? []) n = mapCard(moveTo(n, u, 'life'), u, (c) => ({ uid: c.uid, id: c.id }))
      return { next: n, text: `colocou ${names} no topo da sua vida${src}.` }
    case 'restDon': {
      const k = Math.min(a.n ?? 1, n.donActive)
      return { next: { ...n, donActive: n.donActive - k, donRested: n.donRested + k }, text: `descansou ${k} DON!! seu${src}.` }
    }
    case 'returnDon': {
      let k = a.n ?? 1
      const fromA = Math.min(k, n.donActive)
      k -= fromA
      const fromR = Math.min(k, n.donRested)
      return { next: { ...n, donActive: n.donActive - fromA, donRested: n.donRested - fromR, donDeck: n.donDeck + fromA + fromR }, text: `devolveu ${fromA + fromR} DON!! seu ao deck de DON!!${src}.` }
    }
  }
}

/** Calcula o bônus de poder contínuo (cb) de cada carta em campo. Sobrescreve sempre, para não ficar valor velho. */
export function withCont(s: VState, effects: Map<string, string | null>, byId: Map<string, Card>, myTurn: boolean, oppCosts: number[] = []): VState {
  const field = [s.leader, s.stage, ...s.chars].filter(Boolean) as VCard[]
  const costs = s.chars.map((c) => costOf(c, effCost(byId.get(c.id), effects.get(c.id))))
  const ctx = {
    myTurn,
    life: s.life.length,
    maxCostMine: Math.max(0, ...costs),
    maxCostAll: Math.max(0, ...costs, ...oppCosts),
  }
  let team = 0
  for (const c of field) team += teamBonus(effects.get(c.id), c.don ?? 0, ctx)
  let changed = false
  const set = (c: VCard | null) => {
    if (!c) return c
    const card = byId.get(c.id)
    const cb = team + selfBonus(effects.get(c.id), card?.category, c.don ?? 0, ctx)
    if ((c.cb ?? 0) === cb) return c
    changed = true
    return { ...c, cb: cb || undefined }
  }
  const next = { ...s, leader: set(s.leader), chars: s.chars.map((c) => set(c)!) }
  return changed ? next : s
}
