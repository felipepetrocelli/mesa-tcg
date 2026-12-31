import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readRiot, type RiotContent } from '../../shared/riftbound.ts'
import { isCardId } from '../../shared/games.ts'
import rift, { readCatalog } from '../../src/games/riftbound/data.ts'
import { riftbound } from '../../src/games/riftbound/index.ts'
import type { DeckList } from '../../src/games/types.ts'

/** Cartas inventadas, no formato da API da Riot (só os nomes das banidas são de verdade). */
let n = 0
const raw = (name: string, type: string, faction: string, over: Record<string, unknown> = {}) => {
  const num = ++n
  return { id: `tst-${String(num).padStart(3, '0')}-100`, collectorNumber: num, name, type, faction, rarity: 'Common', stats: { energy: 2, might: 2, power: 0 }, tags: [], description: '', art: { fullURL: `https://x.rgpub.io/${num}.png` }, ...over }
}
const content: RiotContent = {
  sets: [
    {
      id: 'TST',
      name: 'Teste',
      cards: [
        raw('Loose Cannon', 'Legend', 'fury,chaos', { tags: ['Zuzu'] }),
        raw('Zuzu - Brava', 'Champion Unit', 'fury', { tags: ['Zuzu'] }),
        raw('Kiko, Calmo', 'Champion Unit', 'chaos', { tags: ['Kiko'] }),
        ...Array.from({ length: 13 }, (_, i) => raw(`Tropa ${'ABCDEFGHIJKLM'[i]}`, 'Unit', i % 2 ? 'fury' : 'chaos')),
        raw('Golpe da Zuzu', 'Signature Spell', 'fury', { tags: ['Zuzu'] }),
        raw('Golpe do Kiko', 'Signature Spell', 'fury', { tags: ['Kiko'] }),
        raw('Capa Rara', 'Gear', 'fury', { description: '<p>[Unique] :rb_energy_2:: dá :rb_might:</p>' }),
        raw('Monge', 'Unit', 'calm'),
        raw('Scrapheap', 'Gear', 'chaos'),
        ...['Ponte', 'Vila', 'Torre', 'Star Spring'].map((x) => raw(x, 'Battlefield', 'colorless')),
        raw('Fury Rune', 'Rune', 'fury'),
        raw('Chaos Rune', 'Rune', 'chaos'),
        raw('Calm Rune', 'Rune', 'calm'),
        raw('Recruit', 'Token Unit', 'colorless'),
        raw('Tropa A', 'Unit', 'chaos', { id: 'tst-004a-100' }),
      ],
    },
  ],
}
const { catalog, photos } = readRiot(content)
const all = readCatalog(catalog)
const byId = new Map(all.map((c) => [c.id, c]))
const id = (name: string) => all.find((c) => c.name === name)!.id
const good = (): DeckList => ({
  leader: id('Zuzu, Loose Cannon'),
  cards: { [id('Zuzu, Brava')]: 1, ...Object.fromEntries('ABCDEFGHIJKLM'.split('').map((x) => [id(`Tropa ${x}`), 3])) },
  parts: { runes: { [id('Fury Rune')]: 7, [id('Chaos Rune')]: 5 }, battlefields: { [id('Ponte')]: 1, [id('Vila')]: 1, [id('Torre')]: 1 } },
})
const issues = (f: (d: DeckList) => void, format = 'construido') => {
  const d = good()
  f(d)
  return rift.issues(d, byId, format)
}

test('riftbound: lê o formato da API (nome, tipo, domínios, símbolos, foto)', () => {
  assert.equal(catalog.cards.length, n)
  assert.ok(all.every((c) => isCardId(c.id, 'riftbound')))
  const capa = byId.get(id('Capa Rara'))!
  assert.equal(capa.effect, '[Unique] [2]: dá [Might]')
  assert.equal(photos[capa.id], `https://x.rgpub.io/${Number(capa.more!.num)}.png`)
  const l = byId.get(id('Zuzu, Loose Cannon'))!
  assert.deepEqual([l.category, l.colors, l.more!.champ], ['Legend', ['Fury', 'Chaos'], 'Zuzu'])
  assert.equal(byId.get(id('Recruit'))!.category, 'Token')
  // Foto em `media`, como a API responde hoje.
  assert.deepEqual(Object.values(readRiot({ sets: [{ id: 'A', cards: [{ id: 'a-1', name: 'x', media: [{ url: 'https://y.rgpub.io/a.png' }] }] }] }).photos), ['https://y.rgpub.io/a.png'])
  assert.deepEqual(readRiot({} as RiotContent).catalog, { sets: [], cards: [] })
})

test('riftbound: deck certo passa e cada regra acusa o seu erro', () => {
  assert.deepEqual(issues(() => {}), [])
  assert.match(issues((d) => (d.leader = null))[0], /Falta a lenda/)
  assert.match(issues((d) => { d.cards[id('Zuzu, Brava')] = 0; d.cards[id('Kiko, Calmo')] = 1 }).join(), /Falta um campeão Zuzu/)
  // Cópias contam a reserva e a outra impressão da mesma carta.
  assert.match(issues((d) => (d.parts!.side = { 'rift:tst-004a-100': 1 })).join(), /Mais de 3 cópias: Tropa A/)
  assert.match(issues((d) => (d.parts!.side = { [id('Monge')]: 1 })).join(), /Fora dos domínios da lenda: Monge/)
  assert.match(issues((d) => (d.parts!.side = { [id('Golpe do Kiko')]: 1 })).join(), /Assinatura de outro campeão/)
  assert.match(issues((d) => (d.parts!.side = { [id('Golpe da Zuzu')]: 4 })).join(), /Mais de 3 cartas de assinatura/)
  assert.match(issues((d) => (d.parts!.side = { [id('Capa Rara')]: 2 })).join(), /Só cabe 1 cópia: Capa Rara/)
  assert.match(issues((d) => (d.parts!.runes = { [id('Calm Rune')]: 12 })).join(), /Fora dos domínios da lenda: Calm Rune/)
  assert.match(issues((d) => (d.parts!.runes = { [id('Fury Rune')]: 10 })).join(), /Runas: faltam 2/)
  assert.match(issues((d) => (d.parts!.battlefields = { [id('Ponte')]: 2, [id('Vila')]: 1 })).join(), /Campo de batalha repetido: Ponte/)
  const banned = (d: DeckList) => (d.parts!.battlefields = { [id('Ponte')]: 1, [id('Vila')]: 1, [id('Star Spring')]: 1 })
  assert.match(issues(banned).join(), /Banidas: Star Spring/)
  assert.deepEqual(issues(banned, 'livre'), [])
})

test('riftbound: cópias que ainda cabem e parte de cada carta', () => {
  const card = (name: string) => byId.get(id(name))!
  const empty: DeckList = { leader: null, cards: {} }
  assert.deepEqual(['Tropa A', 'Capa Rara', 'Fury Rune', 'Ponte', 'Recruit', 'Zuzu, Loose Cannon'].map((x) => rift.room(empty, card(x), byId, 'construido')), [3, 1, 12, 1, 0, 1])
  assert.equal(rift.room(good(), card('Tropa A'), byId, 'construido'), 0)
  assert.deepEqual(['Tropa A', 'Fury Rune', 'Ponte', 'Zuzu, Loose Cannon'].map((x) => rift.partOf(card(x))), ['main', 'runes', 'battlefields', 'lead'])
})

test('riftbound: exporta e importa a mesma lista', () => {
  const d = good()
  d.parts!.side = { [id('Golpe da Zuzu')]: 2 }
  const back = rift.parse(rift.toText(d, byId), byId)
  assert.deepEqual(back, { deck: d, unknown: [], guessed: [] })
  const by = rift.parse('Legend: Loose Cannon\nChampion:\n1 Zuzu, Brava\nMainDeck:\n3x Tropa B\nSideboard:\n2 Tropa C\nRunes:\n7 Fury Rune\n1 Nada Disso', byId)
  assert.equal(by.deck.leader, id('Zuzu, Loose Cannon'))
  assert.deepEqual(by.deck.cards, { [id('Zuzu, Brava')]: 1, [id('Tropa B')]: 3 })
  assert.deepEqual(by.deck.parts, { side: { [id('Tropa C')]: 2 }, runes: { [id('Fury Rune')]: 7 } })
  assert.deepEqual(by.unknown, ['Nada Disso'])
})

test('riftbound: desligado e sem o que a Riot proíbe', () => {
  assert.equal(riftbound.off, true)
  for (const f of ['ranking', 'meta', 'matchups', 'deckScore'] as const) assert.ok(riftbound.without!.includes(f))
  assert.match(riftbound.legal!, /Riot Games does not endorse or sponsor this project\./)
  // Nenhuma foto vem de fora da nossa API, que só repassa as da Riot.
  assert.ok(riftbound.images('rift:tst-001-100').every((u) => u.startsWith('/api/riftbound/img/')))
  assert.equal(riftbound.index, null)
})
