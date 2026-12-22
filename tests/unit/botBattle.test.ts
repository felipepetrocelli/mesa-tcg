/** O robô usa os efeitos que mudam a batalha: mudar o alvo, [On Your Opponent's Attack], descartar por poder, trocar poder base. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import { effectOptions, searchDecider } from '../../src/features/game/botSearch'
import { seeded, Sim, type SimState } from '../../src/features/game/sim'
import type { VCard, VState } from '../../src/features/game/virtual'

const texts: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const effects = new Map<string, string | null>()
for (const [id, [e, t]] of Object.entries(texts)) {
  effects.set(id, e)
  if (t) effects.set(`trigger:${id}`, t)
}
type Def = Partial<Card> & { id: string }
const V: Def[] = [
  { id: 'L5', category: 'Leader', power: 5000, cost: 5 },
  { id: 'C1', cost: 1, power: 1000 },
  { id: 'C2', cost: 2, power: 3000, counter: 1000 },
  { id: 'C9', cost: 9, power: 9000 },
  { id: 'EV', category: 'Event', cost: 1 },
]
const byId = new Map<string, Card>()
const add = (d: Def) => byId.set(d.id, { name: d.id, category: 'Character', colors: ['Red'], types: [], cost: 1, power: 1000, ...d, baseId: d.id } as unknown as Card)
V.forEach(add)
let k = 0
const c = (id: string, extra: Partial<VCard> = {}): VCard => ({ uid: `${id}#${++k}`, id, ...extra })
const st = (o: Partial<VState> = {}): VState => ({ deckName: '', leader: c('L5'), chars: [], stage: null, life: [c('C1'), c('C1'), c('C1')], hand: [], deck: Array.from({ length: 20 }, () => c('C1')), trash: [], donDeck: 5, donActive: 5, donRested: 0, mulliganUsed: false, started: true, lastTurnDone: 0, ...o })
/** Lado 0 ataca com `atk`; lado 1 defende. */
function attack(def: VState, atkId = 'C9', target: (d: VState) => VCard = (d) => d.leader!, att: Partial<VState> = {}): Sim {
  const a = c(atkId, { playedTurn: 1 })
  const s: SimState = { p: [st({ chars: [a], ...att }), def], active: 0, turn: 5, winner: null, tried: [], battle: null }
  const g = new Sim({ byId, effects }, s, seeded(1))
  const t = target(def)
  g.apply({ kind: 'attack', a, t, target: t.uid === def.leader?.uid ? 'leader' : 'char' })
  return g
}
const real = (id: string, d: Partial<Card>) => add({ id, name: id, ...d })

real('OP14-060', { category: 'Leader', power: 5000, types: ['Donquixote Pirates'] })
real('DQ', { cost: 1, power: 1000, types: ['Donquixote Pirates'] })
real('ST37-012', { cost: 4, power: 10000 })
real('AL', { category: 'Leader', power: 5000, types: ['Alabasta'] })

test('mudar o alvo: com o Líder na última vida, o ataque vai para o Personagem mais barato', () => {
  const dq = c('DQ')
  const g = attack(st({ leader: c('OP14-060'), chars: [dq], life: [] }))
  assert.deepEqual(g.battle!.target, { kind: 'char', uid: dq.uid })
  assert.equal(g.p[1].donActive, 4, 'pagou DON!! −1')
  g.defend({ blocker: null, use: [] })
  assert.equal(g.winner, null)
})
test('mudar o alvo de volta para o Líder também vale (salva um Personagem caro)', () => {
  const big = c('C9', { rested: true })
  const g = attack(st({ leader: c('OP14-060'), chars: [big], life: [c('C1'), c('C1'), c('C1')] }), 'C9', () => big)
  assert.equal(g.battle!.target.kind, 'leader')
})
test('mudar o alvo: não gasta quando o ataque nem passa', () => {
  const g = attack(st({ leader: c('OP14-060'), chars: [c('DQ')] }), 'C1')
  assert.equal(g.battle!.target.kind, 'leader')
  assert.equal(g.p[1].donActive, 5)
})
test('ST37-012: puxa o ataque para si quando aguenta', () => {
  const v = c('ST37-012')
  const g = attack(st({ leader: c('AL'), chars: [v], hand: [c('EV'), c('EV')], life: [c('C1')] }))
  assert.equal(g.battle!.target.uid, v.uid)
  assert.equal(g.p[1].hand.length, 1)
})
test('ST36-005: mudar o alvo só com uma vida virada para cima para pagar', () => {
  real('ST36-005', { category: 'Stage' })
  real('KID', { name: 'Eustass"Captain"Kid', cost: 3, power: 10000 })
  const kid = c('KID')
  for (const up of [true, false]) {
    const g = attack(st({ stage: c('ST36-005'), chars: [kid], life: [c('C1'), c('C1', up ? { up: true } : {})] }))
    assert.equal(g.battle!.target.uid === kid.uid, up)
  }
})
test('No ataque do oponente: −poder vai no atacante e só quando muda o resultado', () => {
  real('OP12-008', { cost: 3, power: 4000 })
  const def = () => st({ chars: [c('OP12-008', { rested: true })], hand: [c('EV'), c('EV'), c('EV')], life: [c('C1')] })
  real('A6', { cost: 5, power: 6000 })
  const g = attack(def(), 'A6', (d) => d.leader!, {})
  assert.equal(g.p[1].hand.length, 2, 'descartou 1')
  assert.equal(g.p[0].chars[0].boost, -2000)
  assert.equal(attack(def(), 'C9').p[1].hand.length, 3, '9000 − 2000 ainda acerta: não gasta')
})
test('trocar o poder na defesa (OP14-009): Líder de 5000 segura com o poder de 9000', () => {
  real('OP14-009', { cost: 9, power: 10000 })
  const g = attack(st({ chars: [c('OP14-009')], hand: [c('EV'), c('EV'), c('EV')], life: [] }))
  assert.equal(g.p[1].leader!.bb, 5000)
  assert.equal(g.p[1].hand.length, 1)
  g.defend({ blocker: null, use: [] })
  assert.equal(g.winner, null)
  assert.ok(!g.p[1].leader!.bb, 'só nesta batalha')
})
test('descartar para ganhar poder: o mínimo que segura, no Líder', () => {
  real('OP15-002', { category: 'Leader', power: 5000 })
  real('A6', { cost: 5, power: 6000 })
  const g = attack(st({ leader: c('OP15-002'), hand: [c('EV'), c('EV'), c('EV'), c('C2')], life: [] }), 'A6')
  assert.equal(g.p[1].leader!.bb, 2000)
  assert.deepEqual(g.p[1].hand.map((h) => h.id), ['EV', 'C2'])
})
test('trocar o poder base de 2 Personagens (OP14-001): quem ataca fica com o maior', () => {
  real('OP14-001', { category: 'Leader', power: 5000 })
  real('SNb', { cost: 8, power: 9000, types: ['Supernovas'] })
  real('SNs', { cost: 1, power: 2000, types: ['Supernovas'] })
  const L = c('OP14-001')
  const big = c('SNb', { playedTurn: 5 })
  const small = c('SNs', { playedTurn: 1 })
  const run = (chars: VCard[]) => {
    const g = new Sim({ byId, effects }, { p: [st({ leader: L, chars }), st()], active: 0, turn: 5, winner: null, tried: [], battle: null }, seeded(1))
    g.apply({ kind: 'activate', c: L })
    return g.p[0].chars.map((v) => v.boost ?? 0)
  }
  assert.deepEqual(run([big, small]), [-7000, 7000])
  assert.deepEqual(run([{ ...big, playedTurn: 1 }, { ...small, playedTurn: 5 }]), [0, 0], 'só pioraria: não usa')
})
test('OP14-017: troca o poder de 2 do oponente numa ação só', () => {
  real('OP14-017', { category: 'Event', cost: 1 })
  const ev = c('OP14-017')
  const foes = [c('C9', { rested: true }), c('C1')]
  const g = new Sim({ byId, effects }, { p: [st({ hand: [ev] }), st({ chars: foes })], active: 0, turn: 5, winner: null, tried: [], battle: null }, seeded(1))
  g.apply({ kind: 'play', c: ev, cost: 1, zone: 'trash' })
  assert.deepEqual(g.p[1].chars.map((v) => v.boost), [-8000, 8000])
})
test('mostrar cartas da mão paga o custo; a carta do ST22-001 fica no topo do deck', () => {
  real('ST22-001', { category: 'Leader', power: 5000 })
  real('WB', { types: ['Whitebeard Pirates'] })
  const L = c('ST22-001')
  const wb = c('WB')
  const s = st({ leader: L, hand: [wb] })
  const g = new Sim({ byId, effects }, { p: [s, st()], active: 0, turn: 5, winner: null, tried: [], battle: null }, seeded(1))
  g.apply({ kind: 'activate', c: L })
  assert.deepEqual(g.p[0].hand.map((h) => h.uid), [s.deck[0].uid])
  assert.equal(g.p[0].deck[0].uid, wb.uid)
})
test('pedidos ao oponente acontecem: mão no fundo do deck, Personagem devolvido, mão nova', () => {
  const play = (id: string, me: Partial<VState>, foe: Partial<VState>) => {
    real(id, { cost: 1 })
    const x = c(id)
    const g = new Sim({ byId, effects }, { p: [st({ ...me, hand: [x, ...(me.hand ?? [])] }), st(foe)], active: 0, turn: 5, winner: null, tried: [], battle: null }, seeded(1))
    g.apply({ kind: 'play', c: x, cost: 1, zone: 'chars' })
    return g.p[1]
  }
  const five = () => Array.from({ length: 5 }, () => c('C2'))
  const a = play('EB03-026', {}, { hand: five() })
  assert.deepEqual([a.hand.length, a.deck.length, a.deck.at(-1)!.id], [4, 21, 'C2'])
  const b = play('OP06-051', { hand: [c('EV'), c('EV'), c('EV')] }, { chars: [c('C9'), c('C1')] })
  assert.deepEqual([b.chars.map((v) => v.id), b.hand.map((v) => v.id)], [['C9'], ['C1']])
  const d = play('OP06-047', {}, { hand: [c('C9')] })
  assert.deepEqual([d.hand.length, d.deck.length], [5, 16])
  const e = play('OP11-091', {}, { trash: [c('EV'), c('C1'), c('EV'), c('EV')] })
  assert.deepEqual(e.trash.map((v) => v.id), ['C1'])
})
test('robô difícil pode recusar ou trocar o alvo escolhido (as opções entram na busca)', () => {
  const dq = c('DQ')
  const asked: string[] = []
  const d = st({ leader: c('OP14-060'), chars: [dq], life: [] })
  const a = c('C9', { playedTurn: 1 })
  const g = new Sim({ byId, effects }, { p: [st({ chars: [a] }), d], active: 0, turn: 5, winner: null, tried: [], battle: null }, seeded(1))
  const dec = searchDecider(() => ({ ms: 60_000, sims: 24, seed: 3 }))
  g.decider[1] = { effect: (s, pt, ask) => (asked.push(ask.kind), dec.effect(s, pt, ask)), trigger: () => true }
  g.apply({ kind: 'attack', a, t: d.leader!, target: 'leader' })
  assert.deepEqual(asked, ['use', 'pick'])
  assert.equal(g.battle!.target.uid, dq.uid)
  const pairs = effectOptions({ kind: 'pick', base: ['a', 'b'], cands: ['a', 'b', 'c', 'd'].map((uid) => ({ uid, name: uid, cost: 1 })), max: 2, exact: true, known: {} })
  assert.equal(pairs.length, 6)
})
