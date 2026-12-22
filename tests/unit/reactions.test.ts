import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Card } from '../../src/features/decks/cards'
import { diffMine, reactionPrompts, typeOk } from '../../src/features/game/reactions'
import { detectEffects, endOfTurnPrompts } from '../../src/features/game/effectRun'
import type { VState } from '../../src/features/game/virtual'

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
  ({ leader: { uid: 'l', id: 'L' }, stage: null, chars: chars.map((id) => ({ uid: id.toLowerCase(), id })), hand: [], trash: [], life: [], deck: [], donDeck: 0, donActive: 0, donRested: 0, started: true, lastTurnDone: 0 }) as unknown as VState
const leave = (s: VState, uid: string): VState => ({ ...s, chars: s.chars.filter((c) => c.uid !== uid), trash: [...s.trash, s.chars.find((c) => c.uid === uid)!] })
const rx = (prev: VState, next: VState, log?: string) => reactionPrompts(next, diffMine(prev, next, byId, log), byId, effects, false, 3)

test('filtro: atributo e "without [Blocker]"', () => {
  const f = 'the <Wisdom> attribute and without [Blocker]'
  assert.equal(typeOk('WIS', f, { byId, effects }), true)
  assert.equal(typeOk('BOR', f, { byId, effects }), false, 'Borsalino não é <Wisdom>')
  assert.equal(typeOk('WISB', f, { byId, effects }), false, 'tem [Blocker]')
  assert.equal(typeOk('WIS', 'something the app does not know', { byId, effects }), false, 'filtro desconhecido não dispara')
})

test('Líder Nico Robin: só dispara com K.O. de <Wisdom> sem [Blocker]', () => {
  const a = st(['BOR', 'WIS', 'WISB'])
  assert.equal(rx(a, leave(a, 'bor'), 'Borsalino foi nocauteado (KO).').length, 0, 'Borsalino')
  assert.equal(rx(a, leave(a, 'wisb'), 'KO em WISB.').length, 0, 'com [Blocker]')
  assert.equal(rx(a, leave(a, 'wis'), 'KO em WIS.').length, 1, 'Wisdom sem Blocker')
  // Sair do campo sem K.O. (campo cheio, descarte por efeito) não conta.
  assert.equal(rx(a, leave(a, 'wis'), 'jogou X nos Personagens (pagou 4 DON!!).').length, 0, 'troca com campo cheio')
})

test('[On K.O.] não dispara quando a carta só foi para o lixo', () => {
  const a = st(['BOR'])
  const fx = new Map(effects).set('BOR', "[On K.O.] Draw 1 card.")
  assert.equal(detectEffects(a, leave(a, 'bor'), 'descartou BOR (efeito de Y).', byId, fx, true).length, 0)
  assert.equal(detectEffects(a, leave(a, 'bor'), 'BOR foi nocauteado (KO).', byId, fx, true).length, 1)
})

test('[End of Your Turn] da Nico Robin abre ao passar o turno', () => {
  const p = endOfTurnPrompts(st(['ROB', 'WIS']), effects, 3)
  assert.equal(p.length, 1)
  assert.equal(p[0].id, 'ROB')
  assert.equal(p[0].timing, 'endOfTurn')
})
