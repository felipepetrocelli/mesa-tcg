/** Jogar a partir de um turno: a mesa montada do replay, com partidas de robôs gravadas como no app. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import type { Deck } from '../../src/features/decks/decks'
import { listId } from '../../src/features/decks/versions'
import { publicMatch } from '../../src/features/highlights/candidate'
import { hiddenOf, pushFrame, withoutHidden, type Frame } from '../../src/features/game/frames'
import type { Match } from '../../src/features/game/history'
import { startFrom, turnPoints } from '../../src/features/game/playFrom'
import { seeded, Sim, type SimState } from '../../src/features/game/sim'
import { newGame, startGame, startTurn, toPublic, type VState } from '../../src/features/game/virtual'

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const texts: Record<string, [string | null, string | null]> = read('../fixtures/effects.json')
const byId = new Map<string, Card>(Object.entries(read('../fixtures/deckCards.json') as Record<string, Card>).map(([id, c]) => [id, { ...c, id, baseId: id }]))
const effects = new Map<string, string | null>()
for (const id of byId.keys()) {
  effects.set(id, texts[id]?.[0] ?? null)
  if (texts[id]?.[1]) effects.set(`trigger:${id}`, texts[id][1])
}
const decks: Deck[] = (read('../../e2e/decks20.json') as Deck[]).map((d) => ({ ...d, updated: 0 }))
const life = (d: Deck) => byId.get(d.leader!)?.cost ?? 5
const x = { decks, meta: () => [], byId }
const hiddenIds = (s: VState) => [...s.hand, ...s.life, ...s.deck].map((c) => c.id).sort()
const all = (s: VState) => [...s.hand, ...s.life, ...s.deck, ...s.trash, ...s.chars, ...(s.stage ? [s.stage] : [])]

/** Partida entre robôs gravada quadro a quadro; `real` é a mesa verdadeira no começo de cada turno. */
function played(i: number, j: number): { m: Match; real: Map<number, [VState, VState]> } {
  const [A, B] = [decks[i], decks[j]]
  const s: SimState = { p: [startTurn(startGame(newGame(A), life(A)), { first: true, turn: 1 }), startGame(newGame(B), life(B))], active: 0, turn: 1, winner: null, tried: [], battle: null }
  const g = new Sim({ byId, effects }, s, seeded(i * 31 + j))
  const real = new Map<number, [VState, VState]>()
  let frames: Frame[] = []
  const shot = () => {
    if (!real.has(g.turn)) real.set(g.turn, [g.p[0], g.p[1]])
    frames = pushFrame(frames, { t: g.turn, a: toPublic(g.p[0]), h: g.p[0].hand.map((c) => c.id), b: toPublic(g.p[1]), n: 0, w: g.active === 0 ? 'a' : 'b', x: { a: hiddenOf(g.p[0]), b: hiddenOf(g.p[1]) } })
  }
  shot()
  for (let n = 0; g.winner == null && n < 3000; n++) {
    g.step()
    shot()
  }
  return { m: { id: 'm', at: 0, upd: 0, kind: 'robo', me: { name: 'Você', deck: A.name, leader: A.leader!, list: listId(A) }, opp: { name: 'Robô', deck: B.name, leader: B.leader! }, result: 'win', turns: g.turn, frames, log: [] }, real }
}
const games = decks.map((_, i) => played(i, (i + 7) % decks.length))

test('partida contra o robô: cada turno volta exatamente como estava', () => {
  for (const { m, real } of games) {
    const pts = turnPoints(m)
    assert.deepEqual(pts.map((p) => p.t), [...real.keys()])
    for (const p of pts) {
      const { start, known } = startFrom(m, p, 'normal', x)
      assert.deepEqual(known.map((k) => k.deck), ['exact', 'exact'])
      for (const sd of [0, 1] as const) {
        const was = real.get(p.t)![sd]
        for (const z of ['hand', 'life', 'deck', 'chars', 'trash'] as const) assert.deepEqual(start.p[sd][z].map((c) => c.id), was[z].map((c) => c.id), `${m.me.deck}, turno ${p.t}, ${z}`)
        assert.deepEqual([start.p[sd].donActive, start.p[sd].donRested, start.p[sd].donDeck], [was.donActive, was.donRested, was.donDeck])
      }
    }
  }
})

test('as cartas escondidas só ficam no começo dos turnos', () => {
  for (const { m, real } of games) assert.equal(m.frames.filter((f) => f.x).length, real.size)
})

test('embaralhar os decks muda só a ordem do que falta comprar', () => {
  const { m } = games[0]
  const p = turnPoints(m)[2]
  const a = startFrom(m, p, 'normal', x).start.p[0]
  const b = startFrom(m, p, 'normal', x, true).start.p[0]
  assert.deepEqual(b.hand.map((c) => c.id), a.hand.map((c) => c.id))
  assert.deepEqual(b.life.map((c) => c.id), a.life.map((c) => c.id))
  assert.deepEqual(b.deck.map((c) => c.id).sort(), a.deck.map((c) => c.id).sort())
  assert.notDeepEqual(b.deck.map((c) => c.id), a.deck.map((c) => c.id))
})

test('sem as cartas escondidas: minha mão certa, as listas dos decks e 50 cartas de cada lado', () => {
  for (const { m, real } of games) {
    const old = withoutHidden(m)
    for (const p of turnPoints(old)) {
      const { start, known } = startFrom(old, p, 'normal', x)
      const was = real.get(p.t)!
      assert.deepEqual(known.map((k) => k.deck), ['list', 'name'])
      assert.deepEqual(start.p[0].hand.map((c) => c.id), was[0].hand.map((c) => c.id))
      for (const sd of [0, 1] as const) {
        assert.deepEqual(hiddenIds(start.p[sd]), hiddenIds(was[sd]), `${m.me.deck}, turno ${p.t}, lado ${sd}`)
        for (const z of ['hand', 'life', 'deck'] as const) assert.equal(start.p[sd][z].length, was[sd][z].length)
        assert.equal(new Set(all(start.p[sd]).map((c) => c.uid)).size, all(was[sd]).length)
      }
    }
  }
})

test('a mão do oponente começa pelas cartas que ele usou logo depois', () => {
  const { m } = games[0]
  const old = withoutHidden(m)
  const p = turnPoints(old).find((q) => q.who === 'b' && q.t >= 4)!
  const uids = new Set([...old.frames[p.i].b!.chars, ...old.frames[p.i].b!.trash].map((c) => c.uid))
  const next = old.frames.slice(p.i).flatMap((f) => f.b!.chars).find((c) => !uids.has(c.uid))!
  assert.ok(startFrom(old, p, 'normal', x).start.p[1].hand.some((c) => c.id === next.id))
})

test('deck que não existe mais: completa com a lista comum do Líder, ou com cartas da cor dele', () => {
  const old = withoutHidden(games[3].m)
  const p = turnPoints(old)[4]
  const list = Object.entries(decks[3].cards).flatMap(([id, n]) => Array<string>(n).fill(id))
  for (const y of [{ decks: [], meta: () => list, byId }, { decks: [], meta: () => [], byId }]) {
    const { start, known } = startFrom(old, p, 'normal', y)
    assert.deepEqual(known.map((k) => k.deck), ['guess', 'guess'])
    for (const [sd, b] of [old.frames[p.i].a!, old.frames[p.i].b!].entries()) assert.deepEqual([start.p[sd].hand.length, start.p[sd].life.length, start.p[sd].deck.length], [b.handCount, b.lifeCount, b.deckCount])
  }
})

test('online: o turno começa quando quem joga já comprou, mesmo que a virada chegue antes', () => {
  const { m } = games[1]
  const k = m.frames.findIndex((f) => f.t === 3)
  const late: Frame = { ...m.frames[k - 1], t: 3, w: 'a' }
  const frames = m.frames.reduce<Frame[]>((l, f, i) => pushFrame(i === k ? pushFrame(l, late) : l, f), [])
  const p = turnPoints({ ...m, frames }).find((q) => q.t === 3)!
  assert.equal(p.i, k + 1)
  assert.ok(frames[p.i].x, 'o quadro certo ficou sem as cartas escondidas')
})

test('partida cortada no começo só deixa jogar de turnos inteiros; só com câmera, de nenhum', () => {
  const { m } = games[2]
  const cut = m.frames.slice(m.frames.findIndex((f) => f.t === 3) + 1)
  assert.equal(turnPoints({ ...m, frames: cut })[0].t, 4)
  assert.deepEqual(turnPoints({ ...m, frames: m.frames.map((f) => ({ ...f, b: null })) }), [])
})

test('a partida mandada para os destaques não leva a ordem dos decks', () => {
  assert.ok(publicMatch({ ...games[0].m, accs: ['ana', 'beto'] }).frames.every((f) => !('x' in f)))
})

test('partidas que continuam de um turno chegam ao fim', () => {
  for (const { m } of games.slice(0, 8)) {
    const old = withoutHidden(m)
    const pts = turnPoints(old)
    const { start } = startFrom(old, pts[Math.floor(pts.length / 2)], 'normal', x)
    const g = new Sim({ byId, effects }, { p: start.p, active: start.active, turn: start.turn, winner: null, tried: [], battle: null }, seeded(5))
    for (let n = 0; g.winner == null && n < 3000; n++) g.step()
    assert.notEqual(g.winner, null)
  }
})
