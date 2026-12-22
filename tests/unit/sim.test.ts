/** Motor sem tela (src/features/game/sim.ts) e robô difícil (src/features/game/botSearch.ts), com os 20 decks do campeonato. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import { candidates, effectOptions, hideFrom, searchDecider, searchDefense, searchEffect, searchMove } from '../../src/features/game/botSearch'
import { other, seeded, shuffleWith, Sim, type Cards, type FxAsk, type FxPoint, type Side, type SimState } from '../../src/features/game/sim'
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
const start = (d: D, seed: number): SimState => ({ p: [startTurn(side(d, seed), { first: true, turn: 1 }), side(d, seed + 1)], active: 0, turn: 1, winner: null, tried: [], battle: null })
const don = (s: VState) => s.donDeck + s.donActive + s.donRested + [s.leader, s.stage, ...s.chars].reduce((t, c) => t + (c?.don ?? 0), 0)
const cards = (s: VState) => [...s.hand, ...s.deck, ...s.life, ...s.trash, ...s.chars, ...(s.stage ? [s.stage] : [])]

test('todas as cartas dos decks têm dados', () => {
  assert.deepEqual(decks.flatMap((d) => [d.leader, ...Object.keys(d.cards)]).filter((id) => !byId.has(id)), [])
})

test('partidas inteiras sem tela: 50 cartas, DON!! certo, até 5 Personagens, sempre com vencedor', () => {
  for (const [i, d] of decks.entries())
    for (let k = 0; k < 4; k++) {
      const g = new Sim(x, start(d, i * 100 + k * 10), seeded(i + k))
      const total = g.p.map(don)
      for (let n = 0; g.winner == null && n < 3000; n++) {
        g.step()
        for (const s of [0, 1] as Side[]) {
          const c = cards(g.p[s])
          assert.equal(c.length, 50, `${d.name}: ${c.length} cartas`)
          assert.equal(new Set(c.map((v) => v.uid)).size, 50, `${d.name}: carta repetida`)
          assert.equal(don(g.p[s]), total[s], `${d.name}: DON!!`)
          assert.ok(g.p[s].chars.length <= 5 && g.p[s].donActive >= 0 && g.p[s].donRested >= 0, d.name)
        }
      }
      assert.notEqual(g.winner, null, `${d.name}: partida sem fim`)
    }
})

/** Meio de partida, no turno de alguém com mais de uma opção. */
function middle(d: D, seed: number): Sim {
  const g = new Sim(x, start(d, seed), seeded(seed))
  g.play(6)
  return g
}

test('robô difícil não espia: trocar a mão, a vida e o deck escondidos do oponente não muda a escolha', () => {
  for (const d of decks.slice(0, 6)) {
    const g = middle(d, 42)
    if (g.winner != null) continue
    const s = g.snapshot()
    const o = { ms: 60_000, sims: 40, seed: 3 }
    const swapped = hideFrom(s, s.active, seeded(999))
    assert.notDeepEqual(swapped.p[other(s.active)].hand, s.p[other(s.active)].hand)
    assert.deepEqual(searchMove(x, swapped, o), searchMove(x, s, o), d.name)
  }
})

test('robô difícil só escolhe jogadas da lista e defende com cartas que tem', () => {
  const g = middle(decks[1], 7)
  for (let n = 0; g.winner == null && n < 40; n++) {
    const s = g.snapshot()
    const o = { ms: 60_000, sims: 20, seed: n }
    if (g.battle) {
      const D = g.battle.defender
      const v = searchDefense(x, s, o)
      assert.ok(v.use.every((u) => g.p[D].hand.some((c) => c.uid === u)))
      assert.ok(!v.blocker || g.p[D].chars.some((c) => c.uid === v.blocker && !c.rested))
      g.defend(v)
    } else {
      const mv = searchMove(x, s, o)
      assert.ok(candidates(g).some((c) => c.kind === mv.kind))
      g.apply(mv)
    }
  }
})

test('fim de turno: o motor resolve [End of Your Turn] antes de passar', () => {
  const fake: Cards = { byId, effects: new Map(effects) }
  const s = start(decks[0], 5)
  fake.effects.set(s.p[0].leader!.id, '[End of Your Turn] Draw 1 card.')
  const g = new Sim(fake, s, seeded(1))
  const n = s.p[0].hand.length
  g.passTurn()
  assert.equal(g.p[0].hand.length, n + 1)
  assert.equal(g.active, 1)
})

const quick = { ms: 60_000, sims: 40, seed: 3 }

/** Efeito inventado no Líder do turno: devolve onde ele parou para decidir e o que perguntou. */
function stopAt(text: string, kind: FxAsk['kind'], d = decks[0], seed = 42): { x: Cards; s: SimState; pt: FxPoint; ask: FxAsk } {
  const g0 = middle(d, seed)
  const s = g0.snapshot()
  const L = s.p[s.active].leader!
  const fake: Cards = { byId, effects: new Map(effects).set(L.id, text) }
  const g = new Sim(fake, s, seeded(1))
  let hit: { pt: FxPoint; ask: FxAsk } | null = null
  g.decider[s.active] = {
    effect: (_, pt, ask) => {
      if (ask.kind === kind) hit ??= { pt, ask }
      return null
    },
    trigger: () => true,
  }
  g.apply({ kind: 'activate', c: L })
  assert.ok(hit, `não perguntou (${kind})`)
  return { x: fake, s, ...(hit as { pt: FxPoint; ask: FxAsk }) }
}

test('dentro do efeito: recusa um custo opcional que só atrapalha', () => {
  // Descartar 2 cartas para perder poder: a regra fixa usa, a simulação vê que é ruim.
  const bad = stopAt('[Activate: Main] You may trash 2 cards from your hand: Give this Leader -5000 power during this turn.', 'use')
  assert.deepEqual(effectOptions(bad.ask), [{ kind: 'use', use: true }, { kind: 'use', use: false }])
  assert.deepEqual(searchEffect(bad.x, bad.s, bad.pt, bad.ask, { ...quick, sims: 200 }), { kind: 'use', use: false })
})

test('dentro do efeito: não espia o que está escondido e só escolhe carta que serve', () => {
  const { x: f, s, pt, ask } = stopAt('[Activate: Main] Trash 1 card from your hand.', 'pick')
  assert.equal(ask.kind, 'pick')
  if (ask.kind !== 'pick') return
  const me = s.active
  const c = searchEffect(f, s, pt, ask, quick)
  assert.ok(c.kind === 'pick' && c.uids.length === 1 && s.p[me].hand.some((h) => h.uid === c.uids[0]))
  const swapped = hideFrom(s, me, seeded(999))
  assert.notDeepEqual(swapped.p[other(me)].hand, s.p[other(me)].hand)
  assert.deepEqual(searchEffect(f, swapped, pt, ask, quick), c)
})

test('olhando o topo do deck, as cartas vistas continuam lá nas simulações', () => {
  const s = middle(decks[0], 42).snapshot()
  const me = s.active
  const w = hideFrom(s, me, seeded(5), { deckTop: 5 })
  assert.deepEqual(w.p[me].deck.slice(0, 5).map((c) => c.uid), s.p[me].deck.slice(0, 5).map((c) => c.uid))
  assert.notDeepEqual(w.p[me].deck.slice(5).map((c) => c.uid), s.p[me].deck.slice(5).map((c) => c.uid))
})

test('opções de escolha respeitam quantidade exata, soma de custos e nomes diferentes', () => {
  const cands = [['a', 'X', 3], ['b', 'X', 2], ['c', 'Y', 4]].map(([uid, name, cost]) => ({ uid, name, cost }) as { uid: string; name: string; cost: number })
  const pick = (o: Partial<Extract<FxAsk, { kind: 'pick' }>>) => effectOptions({ kind: 'pick', base: ['a'], cands, max: 2, exact: false, known: {}, ...o }).map((c) => (c.kind === 'pick' ? [...c.uids].sort().join('') : ''))
  assert.deepEqual(pick({ exact: true, base: ['a', 'b'] }).sort(), ['ab', 'ac', 'bc'])
  assert.ok(!pick({ total: 5 }).includes('ac') && pick({ total: 5 }).includes('ab'))
  assert.ok(!pick({ distinct: true }).includes('ab') && pick({ distinct: true }).includes('ac'))
})

test('partidas com o robô pensando dentro dos efeitos: 50 cartas, DON!! certo, sem travar', () => {
  for (const [i, d] of decks.slice(0, 6).entries()) {
    const g = new Sim(x, start(d, i * 100), seeded(i))
    const total = g.p.map(don)
    let n = 0
    g.decider = [searchDecider(() => ({ ms: 60_000, sims: 6, seed: ++n })), null]
    for (let k = 0; g.winner == null && k < 3000; k++) {
      g.step()
      for (const s of [0, 1] as Side[]) {
        assert.equal(new Set(cards(g.p[s]).map((v) => v.uid)).size, 50, d.name)
        assert.equal(don(g.p[s]), total[s], `${d.name}: DON!!`)
      }
    }
    assert.notEqual(g.winner, null, `${d.name}: partida sem fim`)
    assert.ok(n > 0, `${d.name}: não perguntou nada`)
  }
})
