import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isCardId } from '../../shared/games.ts'
import ygo, { coverOf, printCode, readCatalog, toYdk, type RawLimits, type RawYgo } from '../../src/games/yugioh/data.ts'
import { yugioh } from '../../src/games/yugioh/index.ts'
import type { DeckList } from '../../src/games/types.ts'

const raw = JSON.parse(readFileSync('public/yugioh/cards.json', 'utf8')) as RawYgo
const limits = JSON.parse(readFileSync('public/yugioh/limits.json', 'utf8')) as RawLimits[]
// Limites fixos no teste: a lista de verdade muda várias vezes por ano.
const konami = (name: string) => String(raw.cards.find((c) => c[2] === name)![1])
const all = readCatalog(raw, [
  { format: 'tcg', date: '2026-10-19', regulation: { [konami('Pot of Greed')]: 0, [konami('Monster Reborn')]: 1 } },
  { format: 'ocg', date: '2026-10-01', regulation: {} },
  { format: 'genesys', date: '2026-12-30', regulation: { [konami('Pot of Greed')]: 60 } },
], true)
const byId = new Map(all.map((c) => [c.id, c]))
const find = (name: string) => all.find((c) => (c.enName ?? c.name) === name)!
const id = (name: string) => find(name).id
/** 40 cartas que valem em todos os formatos. */
const fill = (n = 40) => {
  const out: Record<string, number> = {}
  for (const c of all) {
    if (n <= 0) break
    if (ygo.partOf(c) !== 'main' || c.more?.copyOf || c.more?.scale !== undefined || Number(c.more?.region) !== 3) continue
    out[c.id] = Math.min(3, n)
    n -= 3
  }
  return out
}
const deck = (cards: Record<string, number>, extra = {}, side = {}): DeckList => ({ leader: null, cards, parts: { extra, side } })

test('catálogo: códigos válidos, sem repetir, e a lista de proibidas aponta para cartas que existem', () => {
  assert.equal(byId.size, all.length)
  assert.ok(all.length > 14000)
  assert.ok(all.every((c) => isCardId(c.id, 'yugioh')))
  const have = new Set(raw.cards.map((c) => String(c[1])))
  for (const l of limits) assert.deepEqual(Object.keys(l.regulation).filter((k) => !have.has(k)), [], l.format)
  const dm = byId.get('ygo:46986414')!
  assert.deepEqual([dm.name, dm.enName, dm.cost, dm.power, dm.colors[0]], ['Mago Negro', 'Dark Magician', 7, 2500, 'DARK'])
})

test('deck: tamanhos das três partes', () => {
  assert.deepEqual(ygo.issues(deck(fill()), byId, 'tcg'), [])
  assert.match(ygo.issues(deck(fill(39)), byId, 'tcg')[0], /Faltam 1 cartas no Deck Principal/)
  assert.match(ygo.issues(deck(fill(61)), byId, 'tcg')[0], /1 cartas a mais/)
  assert.match(ygo.issues(deck({ ...fill(), [id('Stardust Dragon')]: 1 }), byId, 'tcg')[0], /parte errada/)
  assert.deepEqual(ygo.issues(deck(fill(), { [id('Stardust Dragon')]: 1 }), byId, 'tcg'), [])
})

test('deck: 3 cópias pelo nome, somando as partes, e "Harpie Lady 1" conta como "Harpie Lady"', () => {
  const d = deck({ [id('Harpie Lady')]: 2 }, {}, { [id('Harpie Lady 1')]: 1 })
  assert.equal(ygo.room(d, find('Harpie Lady 1'), byId, 'tcg'), 0)
  assert.equal(ygo.room(deck({ [id('Harpie Lady')]: 2 }), find('Harpie Lady 1'), byId, 'tcg'), 1)
  const over = deck({ ...fill(), [id('Harpie Lady')]: 3 }, {}, { [id('Harpie Lady 1')]: 1 })
  assert.match(ygo.issues(over, byId, 'tcg').join(), /Mais de 3 cópias/)
})

test('deck: proibida, limitada e Genesys', () => {
  assert.equal(ygo.room(deck({}), find('Pot of Greed'), byId, 'tcg'), 0)
  assert.equal(ygo.room(deck({}), find('Monster Reborn'), byId, 'tcg'), 1)
  assert.match(ygo.issues(deck({ ...fill(), [id('Pot of Greed')]: 1, [id('Monster Reborn')]: 2 }), byId, 'tcg').join(), /(Proibida|Forbidden): .*Mais de 1 cópia/)
  assert.deepEqual(ygo.issues(deck({ ...fill(), [id('Pot of Greed')]: 1 }), byId, 'genesys'), [])
  assert.match(ygo.issues(deck({ ...fill(), [id('Pot of Greed')]: 2 }), byId, 'genesys').join(), /120 pontos/)
  assert.match(ygo.issues(deck(fill(), { [id('Decode Talker')]: 1 }), byId, 'genesys').join(), /Link e Pêndulo/)
  assert.equal(ygo.room(deck({}), find('Pot of Greed'), byId, 'livre'), 3)
})

test('importar: .ydk, ydke:// e lista em texto', () => {
  const ydk = '#created by x\n#main\n46986414\n46986414\n00483002\n#extra\n44508094\n!side\n83764718\n999999999\n'
  const a = ygo.parse(ydk, byId)
  assert.equal(a.deck.cards['ygo:46986414'], 2)
  assert.equal(a.deck.parts!.extra['ygo:44508094'], 1)
  assert.equal(a.deck.parts!.side['ygo:83764718'], 1)
  assert.ok(a.unknown.includes('999999999'))
  assert.equal(a.deck.leader, 'ygo:46986414')
  const back = ygo.parse(toYdk(a.deck), byId)
  assert.deepEqual(back.deck, a.deck)

  const enc = (l: number[]) => Buffer.from(new Uint32Array(l).buffer).toString('base64')
  const b = ygo.parse(`ydke://${enc([46986414, 46986414])}!${enc([44508094])}!${enc([83764718])}!`, byId)
  assert.deepEqual([b.deck.cards, b.deck.parts, b.unknown], [{ 'ygo:46986414': 2 }, { extra: { 'ygo:44508094': 1 }, side: { 'ygo:83764718': 1 } }, []])

  const t = ygo.parse('Monsters (4)\n3x Dark Magician\n7 Colored Fish\nMago Negro x1\nExtra Deck:\n1 Stardust Dragon\nSide Deck:\n2 Monster Reborn\nNão existe', byId)
  assert.equal(t.deck.cards['ygo:46986414'], 4)
  assert.equal(t.deck.cards[id('7 Colored Fish')], 1)
  assert.equal(t.deck.parts!.side[id('Monster Reborn')], 2)
  assert.deepEqual(t.unknown, ['Não existe'])
  assert.deepEqual(ygo.parse(ygo.toText(t.deck, byId), byId).deck, t.deck)
})

test('busca: nome nos dois idiomas, código de 8 números e código da coleção', () => {
  assert.equal(ygo.search(all, 'mago negro', 5)[0].id, 'ygo:46986414')
  assert.equal(ygo.search(all, 'Dark Magician', 5)[0].enName, 'Dark Magician')
  assert.equal(ygo.search(all, '46986414', 5)[0].id, 'ygo:46986414')
  assert.equal(printCode('lob-en005'), 'LOB-005')
  assert.equal(printCode('SDY-006'), 'SDY-006')
  assert.ok(ygo.search(all, 'LOB-EN005', 5).some((c) => c.enName === 'Dark Magician'))
})

test('foto da nossa cópia (nunca o link da fonte), sem texto da Konami: a carta leva ao banco oficial', () => {
  const dm = byId.get('ygo:46986414')!
  assert.deepEqual(yugioh.images(dm.id), ['/api/yugioh/img/46986414'])
  assert.deepEqual(yugioh.images('ygo:k19092'), [])
  assert.equal(ygo.text, undefined)
  assert.match(ygo.official!.url(dm)!, /^https:\/\/www\.db\.yugioh-card\.com\//)
  assert.ok(!JSON.stringify(raw).includes('ygoprodeck'))
})

test('coleções: com data, e a carta aparece em todas em que saiu', async () => {
  assert.deepEqual(raw.sets.LOB, ['Legend of Blue Eyes White Dragon', '2002-03-08'])
  // Sem data, a tela inicial avisava que as 656 coleções eram novas.
  assert.ok(Object.values(raw.sets).filter(([, d]) => !d).length < 30)
  globalThis.fetch = async () => new Response(JSON.stringify(raw))
  const today = new Date().toISOString().slice(0, 10)
  assert.ok((await ygo.sets()).every((s) => s.date <= today))
  const dm = byId.get('ygo:46986414')!
  assert.equal(ygo.tag(find('Stardust Dragon')), 'TDGS-040')
  assert.deepEqual(['LOB', 'SDY', 'JUSH'].map((s) => ygo.inSet!(dm, s)), [true, true, false])
})

test('capa, filtros e dados da carta', () => {
  assert.equal(coverOf(deck({}), byId), null)
  for (const f of ygo.filters(all)) if (f.id !== 'limit') for (const [v, l] of f.options) assert.ok(all.some((c) => f.test(c, v)), `${f.label}: ${l}`)
  const f = new Map(ygo.facts(byId.get('ygo:46986414')!))
  assert.deepEqual([f.get('Atributo'), f.get('Tipo'), f.get('Nível'), f.get('Código')], ['TREVAS', 'Mago / Normal', '7', '46986414'])
  const link = new Map(ygo.facts(find('Decode Talker')))
  assert.deepEqual([link.get('Link'), link.has('DEF')], ['3', false])
  // As proibidas no duelo por câmera existem no catálogo com esses nomes.
  const s = (n: string) => ygo.stats(deck({ [id(n)]: 1 }), byId).at(-1)![0]
  for (const n of ['Ancient Telescope', 'Senri Eye', 'SPYRAL GEAR - Drone', 'Contact with the Aquamirror']) assert.match(s(n), /duelo por câmera/)
})
