/** Primeira partida guiada: os decks em ordem e as dicas do treinador. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Card } from '../../src/features/decks/cards'
import { countersFor, defensePlan, GUIDED_LIFE, guidedStart, nextTip, type GuidedCtx } from '../../src/features/game/guided'
import { startTurn } from '../../src/features/game/virtual'

const mk = (id: string, name: string, category: string, cost: number, power: number, counter: number | null): [string, Card] => [
  id,
  { id, baseId: id, name, category, colors: ['Red'], cost, power, counter, rarity: '', types: [], packId: '', img: '' },
]
const byId = new Map<string, Card>([
  mk('ST01-001', 'Monkey.D.Luffy', 'Leader', 5, 5000, null),
  mk('ST04-001', 'Kaido', 'Leader', 5, 5000, null),
  mk('ST01-006', 'Chopper', 'Character', 1, 1000, null),
  mk('ST01-009', 'Vivi', 'Character', 2, 4000, 1000),
  mk('ST01-010', 'Franky', 'Character', 4, 6000, 1000),
  mk('ST01-011', 'Brook', 'Character', 2, 3000, 2000),
  mk('ST01-012', 'Luffy', 'Character', 5, 6000, null),
])
const effects = new Map<string, string | null>([['ST01-006', '[Blocker]']])
const intro = ['oi', 'vida', 'mao', 'don', 'turno']
const ctx = (over: Partial<GuidedCtx> = {}): GuidedCtx => {
  const [me, opp] = guidedStart()
  return { me: startTurn(me, { first: true, turn: 1 }), opp, turn: 1, myTurn: true, byId, effects, front: null, frontMine: false, battle: null, plan: null, picking: null, over: false, ...over }
}
const attack = (c: GuidedCtx, power: number) => ({ attackerUid: 'x', attackerId: 'ST04-001', attackerName: 'Kaido', power, target: { kind: 'leader' as const, uid: c.me.leader!.uid, id: 'ST01-001', name: 'Luffy' }, doubleAttack: false, banish: false })

test('decks da guiada: 50 cartas, até 4 cópias, vidas e mão certas', () => {
  for (const s of guidedStart()) {
    const all = [...s.hand, ...s.life, ...s.deck]
    assert.equal(all.length, 50)
    assert.equal(new Set(all.map((c) => c.uid)).size, 50)
    const n = new Map<string, number>()
    for (const c of all) n.set(c.id, (n.get(c.id) ?? 0) + 1)
    assert.ok([...n.values()].every((v) => v <= 4))
    assert.equal(s.hand.length, 5)
    assert.equal(s.life.length, GUIDED_LIFE)
  }
  assert.equal(guidedStart()[0].life.at(-1)!.id, 'ST01-002', 'a vida de cima é o Usopp, que ensina o [Trigger]')
})

test('turno 1: explica, manda jogar o Chopper e depois passar', () => {
  const c = ctx()
  assert.equal(nextTip(c, new Set())?.id, 'oi')
  assert.match(nextTip(c, new Set(intro))!.title, /Jogue Chopper/)
  assert.equal(nextTip(c, new Set([...intro, 'skip:play1']))?.topic, 'pass', 'pular a dica segue adiante')
})

test('defesa: ensina levar dano, counter e bloqueio, e nunca deixa perder tendo counter', () => {
  const c = ctx({ myTurn: false, turn: 4 })
  c.me = { ...c.me, chars: [{ uid: 'chop', id: 'ST01-006' }] }
  c.battle = { attack: attack(c, 6000), mine: true, n: 1 }
  assert.equal(defensePlan(c, new Set()), 'take')
  assert.equal(defensePlan(c, new Set(['take'])), 'counter')
  assert.equal(defensePlan(c, new Set(['take', 'counter'])), 'block')
  assert.equal(defensePlan({ ...c, me: { ...c.me, life: [] } }, new Set()), 'counter')
  // 6000 contra 5000: empate é do atacante, então +1000 não basta.
  assert.deepEqual(countersFor(c, attack(c, 6000))!.map((x) => x.id), ['ST01-011'])
  assert.equal(countersFor(c, attack(c, 20000)), null)
})
