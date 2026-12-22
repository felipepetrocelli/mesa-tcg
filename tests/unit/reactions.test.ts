import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Card } from '../../src/features/decks/cards'
import { diffMine, reactionPrompts } from '../../src/features/game/reactions'
import { matchFilter, parseFilter } from '../../src/features/game/cardFilter'
import { detectEffects, endOfTurnPrompts } from '../../src/features/game/effectRun'
import { leaveField, moveTo, type VState } from '../../src/features/game/virtual'

// Casos que o Felipe achou jogando (21/12): Líder Nico Robin EB05-010, Borsalino EB04-058, Nico Robin OP18-031.
const ROBIN_LEADER = "[Once Per Turn] When one of your Characters with the <Wisdom> attribute and without [Blocker] is K.O.'d, add up to 1 card from the top of your deck to the top of your Life cards."
const BORSALINO = '[Blocker] [On Play] K.O. up to 1 of your opponent\'s Characters with a cost of 3 or less.'
const ROBIN_CHAR = "[Opponent's Turn] If your Character would be removed from the field by your opponent's effect, you may rest this Character instead. [End of Your Turn] Set up to 1 of your {Water Seven} type cards and up to 1 of your DON!! cards as active."
const card = (id: string, category: string, attributes: string[], types: string[] = []): Card => ({ id, baseId: id, name: id, category, colors: ['Green'], cost: 4, power: 5000, attributes, types }) as unknown as Card
const byId = new Map<string, Card>([
  ['L', card('L', 'Leader', ['Wisdom'])],
  ['BOR', card('BOR', 'Character', ['Special'])],
  ['WIS', card('WIS', 'Character', ['Wisdom'])],
  ['WISB', card('WISB', 'Character', ['Wisdom'])],
  ['ROB', card('ROB', 'Character', ['Wisdom'], ['Water Seven', 'Straw Hat Crew'])],
])
const effects = new Map<string, string | null>([['L', ROBIN_LEADER], ['BOR', BORSALINO], ['WIS', null], ['WISB', '[Blocker]'], ['ROB', ROBIN_CHAR]])
const st = (chars: string[]): VState =>
  ({ leader: { uid: 'l', id: 'L' }, stage: null, chars: chars.map((id) => ({ uid: id.toLowerCase(), id })), hand: [], trash: [], life: [], deck: [], donDeck: 0, donActive: 0, donRested: 0, started: true, lastTurnDone: 0, evs: [] }) as unknown as VState
/** K.O. de verdade (efeito do oponente ou batalha). */
const ko = (s: VState, uid: string, by: 'opp' | 'battle' = 'opp'): VState => leaveField(s, uid, 'ko', by)
/** Foi para o lixo sem K.O. (custo, descarte, troca com campo cheio). */
const trash = (s: VState, uid: string): VState => moveTo(s, uid, 'trash')
const rx = (prev: VState, next: VState) => reactionPrompts(next, diffMine(prev, next), byId, effects, false, 3)
const ok = (id: string, f: string) => matchFilter(parseFilter(f), byId.get(id)!, { effect: effects.get(id), hasKw: (k) => (effects.get(id) ?? '').includes(`[${k}]`) })

test('filtro: atributo e "without [Blocker]"', () => {
  const f = 'the <Wisdom> attribute and without [Blocker]'
  const f2 = `Characters with ${f}`
  assert.equal(ok('WIS', f2), true)
  assert.equal(ok('BOR', f2), false, 'Borsalino não é <Wisdom>')
  assert.equal(ok('WISB', f2), false, 'tem [Blocker]')
  assert.ok(parseFilter('something the app does not know').unknown, 'filtro desconhecido fica marcado (não dispara)')
})

test('Líder Nico Robin: só dispara com K.O. de <Wisdom> sem [Blocker]', () => {
  const a = st(['BOR', 'WIS', 'WISB'])
  assert.equal(rx(a, ko(a, 'bor')).length, 0, 'Borsalino')
  assert.equal(rx(a, ko(a, 'wisb')).length, 0, 'com [Blocker]')
  assert.equal(rx(a, ko(a, 'wis')).length, 1, 'Wisdom sem Blocker')
  assert.equal(rx(a, ko(a, 'wis', 'battle')).length, 1, 'K.O. em batalha também conta')
  // Sair do campo sem K.O. (campo cheio, descarte por efeito) não conta.
  assert.equal(rx(a, trash(a, 'wis')).length, 0, 'troca com campo cheio')
  assert.equal(rx(a, leaveField(a, 'wis', 'bounce', 'opp')).length, 0, 'voltou para a mão')
})

test('[On K.O.] não dispara quando a carta só foi para o lixo', () => {
  const a = st(['BOR'])
  const fx = new Map(effects).set('BOR', "[On K.O.] Draw 1 card.")
  assert.equal(detectEffects(a, trash(a, 'bor'), undefined, byId, fx, true).length, 0)
  assert.equal(detectEffects(a, ko(a, 'bor'), undefined, byId, fx, true).length, 1)
  assert.equal(detectEffects(a, ko(a, 'bor', 'battle'), undefined, byId, fx, true).length, 1)
})

test('[End of Your Turn] da Nico Robin abre ao passar o turno', () => {
  const p = endOfTurnPrompts(st(['ROB', 'WIS']), effects, 3)
  assert.equal(p.length, 1)
  assert.equal(p[0].id, 'ROB')
  assert.equal(p[0].timing, 'endOfTurn')
})
