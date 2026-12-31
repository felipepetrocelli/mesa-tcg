import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canPair, checkDeck, deckStats, FORMAT_INFO } from '../../src/games/magic/deckRules.ts'
import { magicListText, parseMagicList } from '../../src/games/magic/deckText.ts'
import type { FormatId, MagicCard, MagicDeck } from '../../src/games/magic/types.ts'

const card = (id: string, name: string, more: Partial<MagicCard> = {}): MagicCard =>
  ({ id, name, mana: '{1}', mv: 1, type: 'Artifact', colors: [], identity: [], legal: 'lllllll', prints: [{ sid: id, set: 'tst', num: '1' }], ...more })
const boss = (id: string, name: string, pair?: string, more: Partial<MagicCard> = {}) =>
  card(id, name, { type: 'Legendary Creature — Human', commander: true, ...(pair ? { pair } : {}), ...more })

const CARDS = [
  card('raio', 'Raio Teste', { mana: '{R}', type: 'Instant', colors: ['R'], identity: ['R'] }),
  card('hibrida', 'Hybrid Thing', { mana: '{2}{W/U}{G/P}', mv: 4, type: 'Artifact Creature — Golem', identity: ['W', 'U', 'G'] }),
  card('gigante', 'Big One', { mana: '{10}', mv: 10, type: 'Sorcery' }),
  card('floresta', 'Forest', { mana: '', mv: 0, type: 'Basic Land — Forest', identity: ['G'] }),
  card('neve', 'Snow-Covered Forest', { mana: '', mv: 0, type: 'Basic Snow Land — Forest', identity: ['G'] }),
  card('ermo', 'Wastes', { mana: '', mv: 0, type: 'Basic Land' }),
  card('terra', 'Plain Tower', { mana: '', mv: 0, type: 'Land' }),
  card('ratos', 'Many Rats', { max: Infinity }),
  card('anoes', 'Seven Friends', { max: 7 }),
  card('banida', 'Banned Thing', { legal: 'bbbbbbb' }),
  card('restrita', 'Restricted Thing', { legal: 'lnnnnrn' }),
  card('delver', "Séer of Æther's End // Winged Horror", { type: 'Creature — Human // Creature — Horror', prints: [{ sid: 'd', set: 'tst', num: '2', back: true }] }),
  card('split', 'Hot // Cold', { type: 'Instant // Instant' }),
  card('aventura', 'Nice Giant // Stomp Hard', { type: 'Creature — Giant // Instant — Adventure' }),
  card('numero', '1996 World Test'),
  card('parenteses', 'Erase (Not the Other One)'),
  card('lurrus', 'Lurrus of the Dream-Den', { type: 'Legendary Creature — Cat Nightmare', commander: true }),
  card('lutri', 'Lutri, the Spellchaser', { type: 'Legendary Creature — Otter', commander: true }),
  boss('solo', 'Solo Boss', undefined, { identity: ['G'] }),
  boss('pa', 'Partner A', 'partner', { identity: ['G'] }),
  boss('pb', 'Partner B', 'partner', { identity: ['R'] }),
  boss('wa', 'Will, Test', 'partner with Rowan, Test'),
  boss('wb', 'Rowan, Test', 'partner with Will, Test'),
  boss('ff1', 'Friend A', 'friends forever'),
  boss('ff2', 'Friend B', 'friends forever'),
  boss('bg', 'Hero With Past', 'background'),
  card('past', 'Sad Past', { type: 'Legendary Enchantment — Background', pair: 'is-background' }),
  boss('doc', 'The Test Doctor', 'doctor'),
  boss('comp', 'Test Friend', 'companion-doctor'),
]
const byId = new Map(CARDS.map((c) => [c.id, c]))
const deck = (format: FormatId, main: Record<string, number>, more: Partial<MagicDeck> = {}): MagicDeck => ({ format, commanders: [], main, side: {}, ...more })
const check = (...a: Parameters<typeof deck>) => checkDeck(deck(...a), byId)

test('magic: tamanho, reserva e básicos livres', () => {
  assert.deepEqual(check('modern', { floresta: 20, neve: 20, ermo: 20 }), { ok: true, errors: [], warnings: [], count: 60 })
  assert.match(check('modern', { floresta: 59 }).errors[0], /59 cartas.*pelo menos 60/)
  assert.equal(check('modern', { floresta: 60 }, { side: { ermo: 15 } }).ok, true)
  assert.match(check('modern', { floresta: 60 }, { side: { ermo: 16 } }).errors[0], /reserva/)
  assert.deepEqual([FORMAT_INFO.commander.life, FORMAT_INFO.modern.life], [40, 20])
})

test('magic: cópias somam principal e reserva; a carta pode mudar o limite', () => {
  assert.equal(check('modern', { floresta: 57, raio: 3 }, { side: { raio: 1 } }).ok, true)
  assert.match(check('modern', { floresta: 57, raio: 3 }, { side: { raio: 2 } }).errors[0], /Raio Teste: tem 5/)
  assert.equal(check('modern', { ratos: 53, anoes: 7 }).ok, true)
  assert.equal(check('modern', { ratos: 52, anoes: 8 }).errors.length, 1)
})

test('magic: banida, restrita e fora do formato', () => {
  assert.match(check('modern', { floresta: 59, banida: 1 }).errors[0], /banida no Modern/)
  assert.match(check('modern', { floresta: 59, restrita: 1 }).errors[0], /não vale no Modern/)
  assert.equal(check('vintage', { floresta: 59, restrita: 1 }).ok, true)
  assert.match(check('vintage', { floresta: 59, restrita: 1 }, { side: { restrita: 1 } }).errors[0], /restrita/)
})

test('magic: casual só avisa, e carta desconhecida não trava', () => {
  const r = check('casual', { raio: 9, banida: 1 })
  assert.equal(r.ok, true)
  assert.equal(r.warnings.length, 2)
  const u = check('commander', { floresta: 90, sumiu: 9 }, { commanders: ['fantasma'] })
  assert.deepEqual([u.ok, u.warnings.length, u.count], [true, 1, 100])
})

test('magic: commander tem 100 exatas, 1 cópia e identidade de cor', () => {
  const lead = { commanders: ['solo'] }
  assert.deepEqual(check('commander', { floresta: 99 }, lead), { ok: true, errors: [], warnings: [], count: 100 })
  assert.equal(check('commander', { floresta: 100 }, lead).ok, false)
  assert.match(check('commander', { floresta: 97, terra: 2 }, lead).errors[0], /máximo é 1/)
  assert.match(check('commander', { floresta: 98, solo: 1 }, lead).errors[0], /Solo Boss: tem 2/)
  assert.match(check('commander', { floresta: 98, raio: 1 }, lead).errors[0], /identidade/)
  assert.equal(check('commander', { floresta: 97, raio: 1 }, { commanders: ['pa', 'pb'] }).ok, true)
  assert.match(check('commander', { floresta: 100 }).errors[0], /Escolha o comandante/)
  assert.match(check('commander', { ermo: 99 }, { commanders: ['raio'] }).errors[0], /não pode ser comandante/)
  assert.equal(check('commander', { ermo: 99 }, { commanders: ['past'] }).ok, false)
})

test('magic: no commander a reserva só aceita o companion', () => {
  const side = (id: string) => check('commander', { floresta: 99 }, { commanders: ['solo'], side: { [id]: 1 } })
  assert.deepEqual([side('lurrus').ok, side('lurrus').warnings.length], [true, 1])
  assert.match(side('lutri').errors[0], /companion/)
  assert.match(side('terra').errors[0], /não usa reserva/)
})

test('magic: pares de comandantes', () => {
  const pair = (a: string, b: string) => {
    const r = canPair(byId.get(a)!, byId.get(b)!)
    assert.equal(canPair(byId.get(b)!, byId.get(a)!), r)
    return r
  }
  for (const [a, b] of [['pa', 'pb'], ['wa', 'wb'], ['ff1', 'ff2'], ['bg', 'past'], ['doc', 'comp']]) assert.ok(pair(a, b), `${a}+${b}`)
  for (const [a, b] of [['pa', 'solo'], ['pa', 'wa'], ['pa', 'ff1'], ['bg', 'comp'], ['doc', 'pa'], ['pa', 'pa'], ['bg', 'bg']]) assert.ok(!pair(a, b), `${a}+${b}`)
})

test('magic: números do deck', () => {
  const s = deckStats(deck('casual', { raio: 4, hibrida: 2, gigante: 1, floresta: 10 }, { side: { raio: 4 } }), byId)
  assert.deepEqual(s.curve, [0, 4, 0, 0, 2, 0, 0, 1])
  assert.deepEqual(s.colors, { W: 2, U: 2, B: 0, R: 4, G: 2 })
  assert.deepEqual([s.types.Terreno, s.types.Criatura, s.types.Artefato, s.types['Mágica instantânea'], s.types.Feitiço], [10, 2, 0, 4, 1])
})

const parse = (text: string) => {
  const { deck, unknown } = parseMagicList(text, CARDS)
  return { deck, unknown }
}

test('magic: lê os jeitos de escrever uma carta', () => {
  for (const line of ['4 Raio Teste', '4x raio teste', '4 Raio Teste (LEA) 161', '4 Raio Teste (PLST) LEA-161 *F*', '4x Raio Teste (lea) 161 [Burn] ^Have,#37d67a^', '4 Raio Teste <161> [LEA] (F)', '4 Raio Teste #burn', '4 [LEA:161] Raio Teste'])
    assert.deepEqual(parse(line), { deck: deck('casual', { raio: 4 }), unknown: [] }, line)
  for (const name of ["Séer of Æther's End // Winged Horror", 'Seer of Aether’s End', 'SEER OF AETHERS END / Winged Horror']) assert.deepEqual(parse(`2 ${name}`).deck.main, { delver: 2 }, name)
  assert.deepEqual(parse('Raio Teste\n1996 World Test\n2 1996 World Test\n1 Erase (Not the Other One)').deck.main, { raio: 1, numero: 3, parenteses: 1 })
  assert.deepEqual(parse('3 Carta Inventada (ABC) 12\n1 Forest').unknown, ['Carta Inventada'])
})

test('magic: cabeçalhos do Arena, SB: e maybeboard', () => {
  const arena = parse('About\nName Meu Deck\n\nCompanion\n1 Lurrus of the Dream-Den\n\nDeck\n4 Raio Teste\n\n20 Forest\n\nSideboard\n1 Lurrus of the Dream-Den\n2 Wastes\n\nMaybeboard\n1 Big One\n1 Nada Disso')
  assert.deepEqual(arena, { deck: deck('casual', { raio: 4, floresta: 20 }, { side: { lurrus: 1, ermo: 2 } }), unknown: [] })
  assert.deepEqual(parse('4 Raio Teste\nSB: 2 Wastes').deck.side, { ermo: 2 })
  assert.deepEqual(parse('// Creatures (4)\n4 Raio Teste\n\n// Sideboard (2)\n2 Wastes').deck, deck('casual', { raio: 4 }, { side: { ermo: 2 } }))
})

test('magic: linha em branco separa a reserva só sem cabeçalho e até 15 cartas', () => {
  assert.deepEqual(parse('60 Forest\r\n\r\n15 Wastes\r\n').deck, deck('casual', { floresta: 60 }, { side: { ermo: 15 } }))
  assert.deepEqual(parse('40 Forest\n\n20 Wastes').deck.main, { floresta: 40, ermo: 20 })
  assert.deepEqual(parse('Deck\n40 Forest\n\n2 Wastes').deck.side, {})
})

test('magic: acha o comandante', () => {
  const want = deck('commander', { floresta: 99 }, { commanders: ['solo'] })
  for (const text of ['Commander\n1 Solo Boss\n\nDeck\n99 Forest', 'Commander\n1 Solo Boss\n\n99 Forest', '1 Solo Boss\n\n99 Forest', '99 Forest\n\n1 Solo Boss', '99 Forest\nSB: 1 Solo Boss', '1x Solo Boss (tst) 1 [Commander{top}]\n99x Forest [Land]\n1x Big One [Maybeboard{noDeck}{noPrice}]'])
    assert.deepEqual(parse(text).deck, want, text)
  assert.deepEqual(parse('98 Forest\n\n1 Partner A\n1 Partner B').deck.commanders, ['pa', 'pb'])
  assert.equal(parse('100 Forest').deck.format, 'commander')
})

test('magic: o texto exportado volta igual', () => {
  const d = deck('commander', { floresta: 95, delver: 1, split: 1, aventura: 1 }, { commanders: ['pa', 'pb'], side: { lurrus: 1 } })
  const text = magicListText(d, byId)
  assert.equal(text, "Commander\n1 Partner A\n1 Partner B\n\nDeck\n95 Forest\n1 Séer of Æther's End\n1 Hot // Cold\n1 Nice Giant\n\nSideboard\n1 Lurrus of the Dream-Den")
  assert.deepEqual(parse(text), { deck: d, unknown: [] })
})
