/** Regras de poucas cartas fora dos momentos comuns, batalha e Eventos [Counter]. Os textos são os oficiais (fixtures/effects.json). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import { playCost } from '../../src/features/game/contFx'
import { counterEvent } from '../../src/features/game/counterEvent'
import { endOfTurnPrompts, withCont } from '../../src/features/game/effectRun'
import { parseEffect, type Action } from '../../src/features/game/effects'
import { deckOut, gameStartPrompt, noPlayByFx, settle, startOfTurnPrompts, turnStart } from '../../src/features/game/fieldRules'
import { handCounter } from '../../src/features/game/handCounter'
import { attackEvents, battleEndEvents, battleEvents, reactionPrompts } from '../../src/features/game/reactions'
import { replaceOptions } from '../../src/features/game/replace'
import { attackBan, cantAttack, DECK_LIMITS, powerOf, validateDeck } from '../../src/features/game/rules'
import { Sim } from '../../src/features/game/sim'
import { canTarget } from '../../src/features/game/targets'
import { applyMod, discardByFx, endBattle, flipLife, startTurn, takeLife, type VCard, type VState } from '../../src/features/game/virtual'

const cards: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const effects = new Map(Object.entries(cards).map(([id, [e]]) => [id, e]))
const card = (id: string, extra: Partial<Card> = {}): Card => ({ id, baseId: id, name: id, category: 'Character', colors: ['Black'], cost: 4, power: 5000, counter: null, rarity: '', types: [], attributes: [], packId: '', img: '', ...extra })
const lib = (...l: Card[]) => new Map(l.map((c) => [c.id, c]))
const v = (id: string, extra: Partial<VCard> = {}): VCard => ({ uid: `u-${id}`, id, ...extra })
const st = (extra: Partial<VState> = {}): VState => ({ evs: [], deckName: '', leader: null, chars: [], stage: null, life: [], hand: [], deck: [v('D1'), v('D2'), v('D3')], trash: [], donDeck: 5, donActive: 0, donRested: 0, mulliganUsed: false, started: true, lastTurnDone: 3, ...extra })

test('Counter da mão: EB01-001, OP17-063 e OP16-118', () => {
  const byId = lib(card('EB01-001', { category: 'Leader' }), card('OP17-063'), card('OP16-118'), card('W', { types: ['Land of Wano'] }), card('W1', { types: ['Land of Wano'], counter: 1000 }), card('X'), card('B', { power: 8000, counter: 1000 }), card('E', { category: 'Event' }))
  const hc = (id: string, s: VState) => handCounter(v(id), s, byId, effects)
  const wano = st({ leader: v('EB01-001') })
  assert.deepEqual([hc('W', wano), hc('W1', wano), hc('X', wano)], [1000, 1000, 0])
  const all = st({ chars: [v('OP17-063')] })
  assert.deepEqual([hc('X', all), hc('W1', all), hc('E', all)], [1000, 1000, 0])
  assert.equal(hc('B', st({ chars: [v('OP16-118')] })), 2000)
})

test('Não pode atacar: P-084 trava a si mesma e, com Líder Buggy, os custos 3 e 4 dos dois lados', () => {
  const byId = lib(card('P-084', { cost: 6 }), card('L', { name: 'Buggy', category: 'Leader' }), card('C3', { cost: 3 }), card('C5', { cost: 5 }))
  const me = withCont(st({ leader: v('L'), chars: [v('P-084'), v('C3'), v('C5')] }), effects, byId, true)
  assert.deepEqual(me.chars.map(cantAttack), [true, true, false])
  assert.ok(attackBan(me, me.chars[1], 'leader', undefined))
  const foe = withCont(st({ chars: [v('C3'), v('C5')] }), effects, byId, true, { life: 0, hand: 0, don: 0, chars: me.chars, leader: me.leader, aura: me.aura })
  assert.deepEqual(foe.chars.map(cantAttack), [true, false])
})

test('Não ataca o Líder no turno em que entra', () => {
  const c = v('X', { playedTurn: 3, ck: ['Não ataca o Líder no turno em que entra'] })
  assert.ok(attackBan(st(), c, 'leader', undefined))
  assert.equal(attackBan(st(), c, 'char', undefined), null)
  assert.equal(attackBan(st({ lastTurnDone: 5 }), c, 'leader', undefined), null)
})

test('OP14-079: meus efeitos não tiram Personagens do oponente, mas ainda mudam o custo', () => {
  const byId = lib(card('OP14-079', { category: 'Leader' }), card('X'))
  const c = { s: st({ leader: v('OP14-079') }), opp: null, myTurn: true, byId, effects }
  const act = (op: 'ko' | 'bounce' | 'cost') => ({ kind: 'target', op, who: 'opp', n: 1, sel: 'Characters' }) as Extract<Action, { kind: 'target' }>
  const ok = (op: 'ko' | 'bounce' | 'cost') => canTarget(act(op), v('X'), false, { uid: 'l', id: 'OP14-079' }, c)
  assert.deepEqual([ok('ko'), ok('bounce'), ok('cost')], [false, false, true])
})

test('Começo do turno: OP05-040 segura custo ≤ 5 dos dois lados; OP13-003 dá 1 DON!! ao Líder', () => {
  const byId = lib(card('OP05-040', { category: 'Stage' }), card('L', { name: 'Donquixote Doflamingo', category: 'Leader' }), card('OP13-003', { category: 'Leader' }), card('C5', { cost: 5 }), card('C6', { cost: 6 }))
  const dofla = withCont(st({ leader: v('L'), stage: v('OP05-040') }), effects, byId, false)
  assert.equal(dofla.aura?.noRefresh, 5)
  const me = st({ leader: v('OP13-003', { rested: true }), chars: [v('C5', { rested: true }), v('C6', { rested: true })], donRested: 2 })
  const n = startTurn(me, { first: false, turn: 5, ...turnStart(me, undefined, dofla.aura, byId, effects) })
  assert.deepEqual(n.chars.map((c) => !!c.rested), [true, false])
  assert.deepEqual([n.leader?.don, n.donActive], [1, 3])
  // Sem nenhum DON!! no campo, os dois entram na área de custo.
  const none = st({ leader: v('OP13-003') })
  assert.equal(startTurn(none, { first: false, turn: 5, ...turnStart(none, undefined, undefined, byId, effects) }).donActive, 2)
})

test('OP11-040: olha 5 no começo do turno só com 8 DON!! ou mais', () => {
  const byId = lib(card('OP11-040', { category: 'Leader' }))
  assert.equal(startOfTurnPrompts(st({ leader: v('OP11-040'), donRested: 7 }), null, byId, effects).length, 0)
  const p = startOfTurnPrompts(st({ leader: v('OP11-040'), donRested: 8 }), null, byId, effects)
  assert.equal(p[0]?.segs[0].actions[0].kind, 'look')
})

test('OP13-079: começa a partida com um Estágio {Mary Geoise} do deck', () => {
  const a = gameStartPrompt(st({ leader: v('OP13-079') }), effects)?.segs[0].actions[0]
  assert.ok(a?.kind === 'play' && a.from === 'deck' && /Mary Geoise/.test(a.filter))
})

test('OP05-100: com um [Monkey.D.Luffy] em campo, não fica no lugar', () => {
  const byId = lib(card('OP05-100'), card('LU', { name: 'Monkey.D.Luffy' }))
  const s = st({ chars: [v('OP05-100')], life: [v('V')] })
  assert.equal(replaceOptions(s, 'u-OP05-100', 'ko', 'effect', false, 4, byId, effects).length, 1)
  const opp = { life: 1, hand: 1, don: 1, chars: [v('LU')], leader: null }
  assert.equal(replaceOptions(s, 'u-OP05-100', 'ko', 'effect', false, 4, byId, effects, opp).length, 0)
})

test('OP10-118: um K.O. de efeito por turno não funciona', () => {
  const byId = lib(card('OP10-118'))
  const s = st({ chars: [v('OP10-118')] })
  const o = replaceOptions(s, 'u-OP10-118', 'ko', 'effect', false, 4, byId, effects)
  assert.equal(o.length, 1)
  assert.ok(o[0].must && !o[0].costs.length)
  assert.equal(replaceOptions(s, 'u-OP10-118', 'ko', 'battle', false, 4, byId, effects).length, 0)
  s.chars[0].ropt = 4
  assert.equal(replaceOptions(s, 'u-OP10-118', 'ko', 'effect', false, 4, byId, effects).length, 0)
})

test('OP12-036 não entra por efeito; ST33-004 fica mais barata no turno em que descartei por efeito', () => {
  assert.equal(noPlayByFx('OP12-036', effects), true)
  const byId = lib(card('ST33-004', { cost: 5 }), card('X'))
  const s = st({ hand: [v('X'), v('ST33-004')] })
  const cost = (x: VState) => playCost(byId.get('ST33-004')!, x, byId, effects)
  assert.equal(cost(s), 5)
  const d = discardByFx(s, 'u-X', 'mine')
  assert.equal(cost(d), 2)
  assert.equal(cost({ ...d, lastTurnDone: 5 }), 5)
})

test('OP09-022: Personagens entram descansados; ST13-003: vida virada para cima vai para o fundo do deck', () => {
  const s = st({ leader: v('OP09-022'), hand: [v('X')] })
  assert.equal(settle(s, { ...s, hand: [], chars: [v('X', { rested: false })] }, effects).chars[0].rested, true)
  const b = flipLife(st({ leader: v('ST13-003'), life: [v('A'), v('B')] }), true, 1)[0]
  const n = settle(b, takeLife(b), effects)
  assert.deepEqual([n.hand.length, n.deck.at(-1)?.id], [0, 'B'])
  const m = settle(n, takeLife(n), effects)
  assert.deepEqual(m.hand.map((c) => c.id), ['A'])
})

test('Deck vazio: perde, vence (OP03-040) ou perde só no fim do turno (OP15-022)', () => {
  const r = (id: string) => deckOut(st({ leader: v(id), deck: [] }), effects)
  assert.deepEqual([r('OP14-079'), r('OP03-040'), r('P-117'), r('OP15-022')], ['lose', 'win', 'win', 'later'])
  assert.equal(deckOut(st({ leader: v('OP15-022') }), effects), null)
})

test('Regra de deck do Líder', () => {
  const ids = Object.keys(cards).filter((id) => /you (?:cannot include|can only include)/.test(cards[id][0] ?? ''))
  assert.deepEqual(ids.sort(), Object.keys(DECK_LIMITS).sort())
  const byId = lib(card('OP12-001', { category: 'Leader' }), card('A', { cost: 4 }), card('B', { cost: 5 }))
  const errs = validateDeck({ leader: 'OP12-001', cards: { A: 4, B: 4 } }, byId)
  assert.deepEqual(errs.filter((e) => /com este Líder/.test(e)).length, 1)
})

test('Batalha: ST05-010 ganha poder antes do dano; ST02-010, OP04-047 e ST08-013 agem no fim', () => {
  const byId = lib(card('ST05-010'), card('ST02-010'), card('OP04-047'), card('ST08-013'), card('S', { attributes: ['Strike'], cost: 5 }), card('T', { attributes: ['Slash'], cost: 6 }))
  const run = (id: string, ev: Parameters<typeof reactionPrompts>[1]) => reactionPrompts(st({ chars: [v(id, { don: 1 })] }), ev, byId, effects, true, 5)
  assert.equal(run('ST05-010', battleEvents(v('ST05-010'), v('S')).atk).length, 1)
  assert.equal(run('ST05-010', battleEvents(v('ST05-010'), v('T')).atk).length, 0)
  const end = (id: string, foe: string, gone = false) => run(id, battleEndEvents(v(id), v(foe), gone, false).atk)
  assert.deepEqual(end('ST02-010', 'T')[0]?.segs[0].actions.map((a) => a.kind), ['setActive'])
  assert.equal(end('OP04-047', 'T').length, 0)
  const a = end('OP04-047', 'S')[0]?.segs[0].actions[0]
  assert.ok(a?.kind === 'target' && a.op === 'bottom' && a.only?.[0] === 'u-S')
  const k = end('ST08-013', 'T')[0]?.segs[0].actions
  assert.ok(k[0].kind === 'target' && k[0].op === 'ko' && k[0].only?.[0] === 'u-T')
  assert.equal(k.length, 2)
  // Já saiu do campo na batalha: nada a fazer.
  assert.equal(end('ST08-013', 'T', true).length, 0)
})

test('"When your opponent attacks" vale também contra Personagens; OP11-088 confere o atributo', () => {
  const byId = lib(card('OP09-001', { category: 'Leader' }), card('OP11-088'), card('X'), card('S', { attributes: ['Slash'] }), card('K', { attributes: ['Strike'] }))
  const s = st({ leader: v('OP09-001'), chars: [v('OP11-088'), v('X')] })
  const p = (atk: string) => reactionPrompts(s, attackEvents(v(atk), v('X'), 'char').def, byId, effects, false, 4).map((x) => x.id)
  assert.deepEqual(p('S'), ['OP09-001', 'OP11-088'])
  assert.deepEqual(p('K'), ['OP09-001'])
})

test('OP12-020: só desvira o Líder se ele já batalhou com um Personagem neste turno', async () => {
  const { checkCond } = await import('../../src/features/game/contFx')
  const byId = lib(card('OP12-020', { category: 'Leader' }))
  const c = { s: st(), opp: null, myTurn: true, byId, effects, turn: 5 }
  const cond = parseEffect(cards['OP12-020'][0]).flatMap((g) => g.actions).find((a) => a.kind === 'setActive')!.cond!
  assert.equal(checkCond(cond, v('OP12-020'), undefined, c), false)
  assert.equal(checkCond(cond, v('OP12-020', { bt: 5 }), undefined, c), true)
})

test('"During this battle" some quando a batalha acaba; "during this turn" fica', () => {
  let s = st({ chars: [v('X')] })
  s = applyMod(s, 'u-X', { kind: 'power', value: 4000, battle: true })
  s = applyMod(s, 'u-X', { kind: 'power', value: 1000 })
  s = applyMod(s, 'u-X', { kind: 'label', text: 'Não é KO em batalha', battle: true, fx: 3 })
  assert.equal(powerOf(s.chars[0], card('X'), false), 10000)
  s = endBattle(s)
  assert.equal(powerOf(s.chars[0], card('X'), false), 6000)
  assert.equal(s.chars[0].tags?.length, 0)
})

test('Evento [Counter]: a janela paga o custo e dá o poder; o resto vai para a fila', () => {
  const ids = ['EB05-030', 'OP04-116', 'OP05-038', 'OP06-096', 'ST05-017', 'OP08-096', 'EB04-020']
  const byId = lib(card('L', { category: 'Leader' }), ...ids.map((id) => card(id, { category: 'Event', cost: 1 })))
  const s = st({ leader: v('L'), hand: ids.map((id) => v(id)), life: Array.from({ length: 5 }, (_, i) => v(`V${i}`)) })
  const c = { s, opp: { life: 5, hand: 0, don: 0, chars: [], leader: null }, myTurn: false, byId, effects, turn: 4 }
  const e = (id: string) => counterEvent(v(id), byId.get(id), s.leader, c)!
  assert.deepEqual([e('EB05-030').value, e('EB05-030').extra?.actions.map((a) => a.kind)], [1000, ['draw']])
  // Condição não cumprida (10 vidas somadas): não abre janela à toa.
  assert.deepEqual([e('OP04-116').value, e('OP04-116').extra], [6000, null])
  assert.deepEqual(e('OP05-038').extra?.actions.map((a) => [a.kind, a.need]), [['trashHand', undefined], ['donActive', [0]]])
  // Custo que a janela não cobra (vida para a mão): tudo pela fila.
  assert.deepEqual([e('OP06-096').value, e('OP06-096').extra?.actions.length], [0, 2])
  // Poder que depende da carta descartada do deck, ou de um tipo que o Líder não tem: não soma sozinho.
  assert.equal(e('OP08-096').value, 0)
  assert.equal(e('EB04-020').value, 0)
})

test('Simulador: evento [Counter] resolve o resto antes do dano e o poder não sobra para a próxima batalha', () => {
  const byId = lib(card('L', { category: 'Leader', power: 5000 }), card('EB05-030', { category: 'Event', cost: 1 }), card('A', { power: 5000 }), card('D1'), card('D2'), card('D3'))
  const D = st({ leader: v('L'), hand: [v('EB05-030')], donActive: 1, life: [v('D1')] })
  const A = st({ leader: { uid: 'al', id: 'L' }, chars: [v('A', { rested: true })] })
  const sim = new Sim({ byId, effects }, { p: [A, D], active: 0, turn: 5, winner: null, tried: [], battle: { atk: 'u-A', atkId: 'A', power: 5000, doubleAttack: false, banish: false, unblockable: false, target: { kind: 'leader', uid: 'u-L' }, defender: 1 } }, () => 0.5)
  sim.defend({ blocker: null, use: ['u-EB05-030'] })
  const d = sim.p[1]
  assert.deepEqual([d.life.length, d.hand.length, d.donRested, d.deck.length], [1, 1, 1, 2])
  assert.equal(powerOf(d.leader!, byId.get('L'), false), 5000)
})

test('Fim do turno: OP06-006 e OP08-074 viram efeito na fila', () => {
  for (const [id, kind] of [['OP06-006', 'target'], ['OP08-074', 'donMatch']]) {
    const a = parseEffect(cards[id][0]).flatMap((g) => g.actions).find((x) => x.kind === 'leaderLabel')
    assert.ok(a?.kind === 'leaderLabel', id)
    const s = applyMod(st({ leader: v('L') }), 'u-L', { kind: 'label', text: a.label, fx: 4 })
    assert.equal(endOfTurnPrompts(s, effects, 5)[0]?.segs[0].actions[0].kind, kind)
  }
})
