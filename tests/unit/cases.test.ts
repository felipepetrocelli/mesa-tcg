/** Casos que o Felipe relatou na revisão dos efeitos (22/12). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { computeCont } from '../../src/features/game/contFx'
import type { Card } from '../../src/features/decks/cards'
import type { VState } from '../../src/features/game/virtual'

const cards: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const effects = new Map(Object.entries(cards).map(([id, [e]]) => [id, e]))
const card = (id: string, extra: Partial<Card> = {}) => ({ id, name: id, category: 'Character', colors: ['Black'], cost: 6, power: 8000, types: [], ...extra }) as unknown as Card
const state = (ids: string[]): VState => ({ deckName: '', leader: null, chars: ids.map((id, i) => ({ uid: `u${i}`, id })), stage: null, life: [], hand: [], deck: [], trash: [], donDeck: 0, donActive: 0, donRested: 0, mulliganUsed: false, started: true, lastTurnDone: 0 })

test('Loki OP17-119: +12 de custo sempre e +3000 de poder só no turno do oponente', () => {
  const byId = new Map([['OP17-119', card('OP17-119')]])
  const s = state(['OP17-119'])
  const mine = computeCont({ s, opp: null, myTurn: true, byId, effects }).mine.get('u0')
  const opp = computeCont({ s, opp: null, myTurn: false, byId, effects }).mine.get('u0')
  assert.deepEqual([mine?.cost, mine?.power], [12, 0])
  assert.deepEqual([opp?.cost, opp?.power], [12, 3000])
})

test('Desvirar (Líder Nico Robin): só aparecem as cartas viradas que servem', async () => {
  const { canTarget } = await import('../../src/features/game/targets')
  const { parseEffect } = await import('../../src/features/game/effects')
  const robin = Object.keys(cards).find((id) => /Set up to 1 of your Characters with the <Wisdom> attribute and 6000 power or less as active/.test(cards[id][0] ?? ''))!
  const a = parseEffect(cards[robin][0]).flatMap((g) => g.actions).find((x) => x.kind === 'target' && x.op === 'active')
  assert.ok(a && a.kind === 'target')
  const wis = (id: string, power: number) => card(id, { attributes: ['Wisdom'], power } as Partial<Card>)
  const byId = new Map([['A', wis('A', 5000)], ['B', wis('B', 5000)], ['C', wis('C', 7000)], ['D', card('D', { attributes: ['Strike'], power: 5000 } as Partial<Card>)]])
  const s = state(['A', 'B', 'C', 'D'])
  s.chars = s.chars.map((c) => (c.id === 'A' ? c : { ...c, rested: true }))
  const c = { s, opp: null, myTurn: true, byId, effects }
  const ok = s.chars.filter((v) => canTarget(a, v, true, { uid: 'L', id: robin }, c)).map((v) => v.id)
  assert.deepEqual(ok, ['B'])
})

test('"would be K.O.\'d … instead" só vale para K.O., não para voltar à mão; "by your opponent\'s effect" não vale em batalha', async () => {
  const { replaceOptions } = await import('../../src/features/game/replace')
  const byId = new Map([['ST22-012', card('ST22-012')], ['X', card('X', { category: 'Event' } as Partial<Card>)]])
  const s = { ...state(['ST22-012']), hand: [{ uid: 'h1', id: 'X' }] }
  assert.equal(replaceOptions(s, 'u0', 'ko', 'effect', false, 3, byId, effects).length, 1)
  assert.equal(replaceOptions(s, 'u0', 'bounce', 'effect', false, 3, byId, effects).length, 0)
  assert.equal(replaceOptions(s, 'u0', 'ko', 'battle', false, 3, byId, effects).length, 0)
  // Sem carta na mão para pagar: não aparece.
  assert.equal(replaceOptions({ ...s, hand: [] }, 'u0', 'ko', 'effect', false, 3, byId, effects).length, 0)
})

test('"would be removed from the field" vale para K.O., voltar à mão e fundo do deck', async () => {
  const { replaceOptions } = await import('../../src/features/game/replace')
  const byId = new Map([['OP10-037', card('OP10-037', { types: ['ODYSSEY'] } as Partial<Card>)], ['O', card('O', { types: ['ODYSSEY'] } as Partial<Card>)]])
  const s = state(['OP10-037', 'O'])
  for (const op of ['ko', 'bounce', 'bottom']) assert.equal(replaceOptions(s, 'u0', op, 'effect', false, 3, byId, effects).length, 1, op)
  // Já usou neste turno ([Once Per Turn]).
  s.chars[0] = { ...s.chars[0], ropt: 3 }
  assert.equal(replaceOptions(s, 'u0', 'ko', 'effect', false, 3, byId, effects).length, 0)
})

test('Descansar só mostra cartas ativas; K.O. respeita "cost of N or less"', async () => {
  const { canTarget } = await import('../../src/features/game/targets')
  const byId = new Map([['A', card('A', { cost: 3 })], ['B', card('B', { cost: 3 })], ['C', card('C', { cost: 6 })]])
  const s = state(['A', 'B', 'C'])
  s.chars[1] = { ...s.chars[1], rested: true }
  const c = { s, opp: null, myTurn: true, byId, effects }
  const src = { uid: 'L', id: 'L' }
  const rest = { kind: 'target', op: 'rest', who: 'opp', n: 1 } as const
  assert.deepEqual(s.chars.filter((v) => canTarget(rest, v, false, src, c)).map((v) => v.id), ['A', 'C'])
  const ko = { kind: 'target', op: 'ko', who: 'opp', n: 1, sel: "Character with a cost of 4 or less" } as const
  assert.deepEqual(s.chars.filter((v) => canTarget(ko, v, false, src, c)).map((v) => v.id), ['A', 'B'])
})

test('OP03-083: olhar 5 e mandar até 2 para o lixo', async () => {
  const { parseEffect } = await import('../../src/features/game/effects')
  const a = parseEffect(cards['OP03-083'][0]).flatMap((g) => g.actions)
  assert.deepEqual(a, [{ kind: 'look', n: 5, take: 2, filter: '', rest: 'bottom', to: 'trash' }])
})

test('OP10-033: DON!! do oponente que não desviram no próximo Refresh', async () => {
  const { startTurn } = await import('../../src/features/game/virtual')
  const s = { ...state([]), leader: { uid: 'L', id: 'L', tags: [{ t: 'DON!! não desviram: 1', fx: 4 }] }, donActive: 0, donRested: 5, donDeck: 5, deck: [{ uid: 'd', id: 'd' }] }
  const n = startTurn(s, { first: false, turn: 5 })
  assert.equal(n.donRested, 1)
  assert.equal(n.leader?.tags?.length ?? 0, 0)
})

test('Etiqueta "vai para o lixo no fim do turno" vira parte do fim do turno', async () => {
  const { endOfTurnPrompts } = await import('../../src/features/game/effectRun')
  const { EOT_TRASH } = await import('../../src/features/game/effects')
  const s = state(['A'])
  s.chars[0] = { ...s.chars[0], tags: [{ t: EOT_TRASH }] }
  const p = endOfTurnPrompts(s, new Map(), 3)
  assert.equal(p.length, 1)
  assert.deepEqual(p[0].segs[0].actions, [{ kind: 'trashSelf' }])
})

test('Proibições do Líder: não jogar Personagens custo 5+, não atacar o Líder', async () => {
  const { attackBan, playBan } = await import('../../src/features/game/rules')
  const s = { leader: { uid: 'L', id: 'L', tags: [{ t: 'Não joga Personagens de custo ≥ 5 neste turno' }, { t: 'Não ataca o Líder neste turno' }] } }
  assert.ok(playBan(s, card('X', { cost: 5 })))
  assert.equal(playBan(s, card('X', { cost: 4 })), null)
  assert.ok(attackBan(s, { uid: 'a', id: 'a' }, 'leader', undefined))
  assert.equal(attackBan(s, { uid: 'a', id: 'a' }, 'char', card('Y')), null)
})

test('"Reveal 1 card … If that card\'s type includes X": revela de verdade e confere a carta', async () => {
  const { parseEffect, revealedFilter, matchesFilter } = await import('../../src/features/game/effects')
  const a = parseEffect(cards['ST22-012'][0]).find((g) => g.timing === 'whenAttacking')!.actions
  assert.equal(a[0].kind, 'revealTop')
  const f = revealedFilter(a[1].cond!)!
  assert.ok(matchesFilter(card('W', { types: ['Whitebeard Pirates'] } as Partial<Card>), false, f))
  assert.ok(!matchesFilter(card('N', { types: ['Navy'] } as Partial<Card>), false, f))
  assert.equal(revealedFilter('the revealed card has a cost of 4 or more'), 'card with a cost of 4 or more')
  assert.equal(revealedFilter('the revealed card has the chosen cost'), null)
})

test('"You may K.O. 1 of your … Characters:" cobra um personagem só', async () => {
  const { parseEffect } = await import('../../src/features/game/effects')
  for (const id of ['ST38-001', 'EB05-049', 'OP05-087', 'OP06-083', 'OP14-079', 'OP14-080']) {
    const costs = parseEffect(cards[id][0], cards[id][1]).map((s) => s.actions.filter((a) => a.kind === 'target' && a.op === 'ko' && a.who === 'mine').length)
    assert.equal(Math.max(...costs), 1, id)
  }
})

test('"set up to N of your DON!! cards as active at the end of this turn" espera o fim do turno', async () => {
  const { parseEffect } = await import('../../src/features/game/effects')
  const { endOfTurnPrompts } = await import('../../src/features/game/effectRun')
  const a = parseEffect(cards['OP14-031'][0]).find((g) => g.timing === 'onPlay')!.actions[1]
  assert.deepEqual(a, { kind: 'leaderLabel', label: 'No fim do turno: ative até 5 DON!!' })
  const s = state([])
  s.leader = { ...s.leader!, tags: [{ t: 'No fim do turno: ative até 5 DON!!' }] }
  assert.deepEqual(endOfTurnPrompts(s, new Map(), 3)[0].segs[0].actions, [{ kind: 'donActive', n: 5 }])
})

test('evento com [Main] e [Counter]: usado no meu turno, só o [Main] vale', async () => {
  const { detectEffects } = await import('../../src/features/game/effectRun')
  const id = 'OP12-037'
  const prev = { ...state([]), hand: [{ uid: 'e', id }] }
  const next = { ...prev, hand: [], trash: [{ uid: 'e', id }] }
  const found = (mine: boolean) => detectEffects(prev, next, 'usou o evento X', new Map([[id, card(id, { category: 'Event' })]]), new Map([[id, cards[id][0]]]), mine).flatMap((p) => p.segs.map((g) => g.timing))
  assert.deepEqual(found(true), ['main'])
  assert.deepEqual(found(false), ['counter'])
})

test('DON!! dado por efeito só vai para quem o texto permite: o do Enel é para Personagem, não para o Líder', async () => {
  const { canGiveDon } = await import('../../src/features/game/conditions')
  const { parseEffect } = await import('../../src/features/game/effects')
  const give = parseEffect(cards['OP15-058'][0]).flatMap((g) => g.actions).find((a) => a.kind === 'giveDon')
  assert.ok(give && give.kind === 'giveDon')
  const byId = new Map([['OP15-058', card('OP15-058', { category: 'Leader' } as Partial<Card>)], ['A', card('A')]])
  const s = { ...state(['A']), leader: { uid: 'L', id: 'OP15-058' } }
  const c = { s, opp: null, myTurn: true, byId, effects }
  assert.equal(canGiveDon(give.to, s.leader, true, c, 'L'), false)
  assert.equal(canGiveDon(give.to, s.chars[0], false, c, 'L'), true)
})

test('custo de nocautear um Personagem seu: sem Personagem que sirva, não paga e não compra', async () => {
  const { seeded, Sim } = await import('../../src/features/game/sim')
  const { candidates, startMove } = await import('../../src/features/game/botSearch')
  const { rootOf } = await import('../../src/features/game/puzzleCheck')
  const deckCards = JSON.parse(fs.readFileSync(new URL('../fixtures/deckCards.json', import.meta.url), 'utf8')) as Record<string, Card>
  const byId = new Map(Object.entries(deckCards).map(([id, c]) => [id, { ...c, id, baseId: id }]))
  const hand = (chars: string[]) => {
    const root = rootOf({ level: 1, turn: 5, me: { leader: 'ST38-001', chars, hand: [], life: ['OP18-050'], deck: 'OP18-050x40', don: 0 }, opp: { leader: 'OP13-001', hand: [], life: ['OP18-093'], deck: 'OP18-093x40', don: 0 } })
    const g = new Sim({ byId, effects }, root, seeded(1))
    const act = candidates(g).find((m) => m.kind === 'activate')
    if (act) startMove(g, act)
    return g.snapshot().p[0].hand.length
  }
  assert.equal(hand([]), 0)
  assert.equal(hand(['OP17-095']), 0, 'Zoro não é Baroque Works')
  assert.equal(hand(['OP18-050']), 1)
})
