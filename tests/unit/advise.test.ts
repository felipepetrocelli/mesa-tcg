/** Dica do treino (src/features/game/advise.ts): a jogada do robô difícil, com o motivo. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import { advise, type Tip } from '../../src/features/game/advise'
import { candidates, hideFrom } from '../../src/features/game/botSearch'
import { other, seeded, shuffleWith, Sim, type Cards, type FxAsk, type FxPoint, type SimState, type TrigPoint } from '../../src/features/game/sim'
import { newGame, startGame, startTurn, type VState } from '../../src/features/game/virtual'

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const texts: Record<string, [string | null, string | null]> = read('../fixtures/effects.json')
const byId = new Map<string, Card>(Object.entries(read('../fixtures/deckCards.json') as Record<string, Card>).map(([id, c]) => [id, { ...c, id, baseId: id }]))
const effects = new Map<string, string | null>()
for (const id of byId.keys()) {
  effects.set(id, texts[id]?.[0] ?? null)
  if (texts[id]?.[1]) effects.set(`trigger:${id}`, texts[id][1])
}
const x: Cards = { byId, effects }
type D = { name: string; leader: string; cards: Record<string, number> }
const decks: D[] = read('../../e2e/decks20.json')
function side(d: D, seed: number): VState {
  const s = newGame({ ...d, updated: 0 } as never)
  const all = shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), seeded(seed))
  return startGame({ ...s, hand: all.slice(0, 5), deck: all.slice(5) }, byId.get(d.leader)?.cost ?? 5)
}
function middle(d: D, seed: number, turn = 6): Sim {
  const g = new Sim(x, { p: [startTurn(side(d, seed), { first: true, turn: 1 }), side(d, seed + 1)], active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(seed))
  g.play(turn)
  return g
}
const o = { ms: 60_000, sims: 60, seed: 3 }
const few = { ...o, sims: 16 }
const ok = (t: Tip, where: string) => {
  const all = [t.text, ...t.why, ...t.odds.map((q) => q.text)].join(' | ')
  if (process.env.VER) console.log(where, JSON.stringify(t, null, 1))
  assert.ok(t.text && t.odds.length && t.odds.every((q) => q.win >= 0 && q.win <= 1), where)
  assert.doesNotMatch(all, /undefined|NaN|\?|\[object/, `${where}: ${all}`)
  assert.equal(`${t.odds[0].text}.`, t.text, where)
}

test('dica do turno: joga, dá DON!!, ataca ou passa com motivo, em partidas dos 20 decks', () => {
  const kinds = new Set<string>()
  for (const [i, d] of decks.entries()) {
    const g = middle(d, 40 + i, 5 + (i % 4))
    for (let k = 0; k < 2 && g.winner == null; k++) {
      if (!g.battle) {
        const t = advise(x, g.snapshot(), { kind: 'move' }, few)
        ok(t, d.name)
        assert.ok(t.why.length, `${d.name}: ${t.text} sem motivo`)
        kinds.add(t.text.split(' ')[0])
      } else ok(advise(x, g.snapshot(), { kind: 'defense' }, few), `${d.name} (defesa)`)
      g.step()
    }
  }
  for (const k of ['Jogar', 'Atacar', 'Dar']) assert.ok(kinds.has(k), `nenhuma dica de "${k}"`)
})

test('dica não espia: trocar o que está escondido não muda nada', () => {
  const s = middle(decks[0], 42).snapshot()
  const swapped = hideFrom(s, s.active, seeded(999))
  assert.notDeepEqual(swapped.p[other(s.active)].hand, s.p[other(s.active)].hand)
  assert.deepEqual(advise(x, swapped, { kind: 'move' }, o), advise(x, s, { kind: 'move' }, o))
})

test('oponente sem vidas nem mão: a dica é atacar o Líder para vencer', () => {
  const s = middle(decks[0], 42, 7).snapshot()
  const me = s.active
  const foe = other(me)
  s.p[foe] = { ...s.p[foe], life: [], hand: [], chars: [], stage: null }
  s.p[me] = { ...s.p[me], hand: [], donActive: 0, chars: [] }
  const t = advise({ byId, effects: new Map(effects).set(s.p[me].leader!.id, null) }, s, { kind: 'move' }, o)
  assert.match(t.text, /^Atacar o Líder com o seu Líder/)
  assert.match(t.why.join(' '), /vence ainda neste turno.*sem vidas/)
  assert.deepEqual(t.uids, [s.p[me].leader!.uid, s.p[foe].leader!.uid])
})

test('defesa: sem vidas, a dica segura o ataque em vez de perder', () => {
  const s = middle(decks[0], 42, 7).snapshot()
  const A = s.active
  const D = other(A)
  const blank = [...byId.values()].find((c) => c.category === 'Character' && c.counter === 2000)!
  s.p[D] = { ...s.p[D], life: [], chars: [], hand: [1, 2, 3].map((n) => ({ uid: `t${n}`, id: blank.id })) }
  const L = s.p[A].leader!
  const battle: SimState['battle'] = { atk: L.uid, atkId: L.id, power: 5000, doubleAttack: false, banish: false, unblockable: false, target: { kind: 'leader', uid: s.p[D].leader!.uid }, defender: D }
  const t = advise(x, { ...s, battle }, { kind: 'defense' }, o)
  assert.match(t.text, /^Usar /)
  assert.match(t.why.join(' '), /você perde a partida.*de counter: \d+ de defesa contra \d+/)
  assert.ok(t.uids.length && t.uids.every((u) => u.startsWith('t')))
})

test('efeito e [Trigger]: a dica recusa um custo que só atrapalha e nomeia as cartas', () => {
  const s = middle(decks[0], 42).snapshot()
  const me = s.active
  const L = s.p[me].leader!
  const stop = (text: string, kind: FxAsk['kind']) => {
    const fake: Cards = { byId, effects: new Map(effects).set(L.id, text) }
    const g = new Sim(fake, s, seeded(1))
    const hits: { pt: FxPoint; ask: FxAsk }[] = []
    g.decider[me] = { effect: (_, pt, ask) => (ask.kind === kind && hits.push({ pt, ask }), null), trigger: () => true }
    g.apply({ kind: 'activate', c: L })
    return { fake, ...hits[0] }
  }
  const bad = stop('[Activate: Main] You may trash 2 cards from your hand: Give this Leader -5000 power during this turn.', 'use')
  const t = advise(bad.fake, s, { kind: 'effect', pt: bad.pt, ask: bad.ask }, { ...o, sims: 300 })
  ok(t, 'usar')
  assert.deepEqual(t.choice, { kind: 'use', use: false })
  const pick = stop('[Activate: Main] Trash 1 card from your hand.', 'pick')
  const t2 = advise(pick.fake, s, { kind: 'effect', pt: pick.pt, ask: pick.ask }, o)
  ok(t2, 'escolher')
  assert.match(t2.text, /^Escolher /)
  // [Trigger]: a carta já está na mão, esperando a decisão.
  const id = [...byId.keys()].find((k) => effects.get(`trigger:${k}`)?.includes('Draw'))!
  const c = { uid: 'trg', id }
  const p: SimState['p'] = [...s.p]
  p[me] = { ...p[me], hand: [...p[me].hand, c] }
  const pt: TrigPoint = { side: me, cards: [c], queue: [] }
  ok(advise(x, { ...s, p }, { kind: 'trigger', pt }, o), 'trigger')
})

test('candidatas respeitam "não pode atacar o Líder" e "não joga cartas neste turno"', () => {
  const s = middle(decks[0], 42, 7).snapshot()
  const me = s.active
  const tag = (t: string): SimState => {
    const p: SimState['p'] = [...s.p]
    p[me] = { ...p[me], donActive: 10, leader: { ...p[me].leader!, tags: [{ t }] } }
    return { ...s, p }
  }
  const list = (st: SimState) => candidates(new Sim(x, st, seeded(1)))
  assert.ok(!list(tag('Não ataca o Líder neste turno')).some((m) => m.kind === 'attack' && m.target === 'leader'))
  assert.ok(!list(tag('Não joga cartas da mão neste turno')).some((m) => m.kind === 'play'))
})
