import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import data, { coverOf, isBasic, readCatalog } from '../../src/games/pokemon/data.ts'
import { mainPrint } from '../../src/games/kit.ts'
import { deckProgress, ownDeck } from '../../src/features/decks/collection.ts'
import { decksOf, mergeDecks, withPart } from '../../src/features/decks/deckParts.ts'
import { drawsBy, noneOdds, redealOdds, type Marked, type Want } from '../../src/features/decks/handOdds.ts'
import { isFull } from '../../src/features/decks/deckParts.ts'
import { listId, trackVersion } from '../../src/features/decks/versions.ts'
import { pokemon } from '../../src/games/pokemon/index.ts'
import { GAMES } from '../../src/games/index.ts'
import { REGISTERED } from '../../src/games/current.ts'
import { gameOfCard } from '../../shared/games.ts'
import { hasSample } from '../../src/shared/officialArt.ts'
import type { Deck } from '../../src/features/decks/decks.ts'
import type { DeckList } from '../../src/games/types.ts'

const all = readCatalog(JSON.parse(readFileSync('public/pokemon/cards.json', 'utf8')), true)
const byId = new Map(all.map((c) => [c.id, c]))
const deck = (cards: Record<string, number>): DeckList => ({ leader: null, cards })
const issues = (cards: Record<string, number>, format = 'standard') => data.issues(deck(cards), byId, format)
/** 60 cartas válidas no Padrão. */
const FULL = { 'me1-125': 4, 'me1-114': 4, 'me3-1': 4, 'sve-2': 48 }

test('Pokémon: 60 cartas, 4 por nome e Energia Básica sem limite', () => {
  assert.deepEqual(issues(FULL), [])
  assert.deepEqual(issues({ ...FULL, 'sve-2': 47 }), ['Falta 1 carta'])
  assert.deepEqual(issues({ ...FULL, 'sve-2': 50 }), ['2 cartas a mais'])
  // Reimpressão conta no mesmo limite de 4.
  assert.deepEqual(issues({ ...FULL, 'sv4pt5-89': 1, 'sve-2': 47 }), ['Mais de 4 cópias: Doce Raro'])
  assert.equal(data.room(deck({ 'me1-125': 3 }), byId.get('sv4pt5-89')!, byId, 'livre'), 1)
  assert.equal(data.room(deck({ 'me1-125': 4 }), byId.get('sv4pt5-89')!, byId, 'livre'), 0)
  assert.equal(data.room(deck({ 'sve-2': 30 }), byId.get('sve-2')!, byId, 'livre'), 30)
  // "Charizard" e "Charizard ex" são nomes diferentes; "Pikachu δ" é um Pikachu.
  assert.equal(data.room(deck({ 'base1-4': 4 }), byId.get('sv4pt5-54')!, byId, 'livre'), 4)
  const delta = all.find((c) => c.name === 'Pikachu δ')!
  assert.equal(data.room(deck({ 'base1-58': 4 }), delta, byId, 'livre'), 0)
})

test('Pokémon: precisa de um Básico; Bebê e carta sem estágio na fonte contam', () => {
  assert.deepEqual(issues({ 'me1-125': 4, 'sve-2': 56 }), ['Falta um Pokémon Básico'])
  assert.ok(isBasic(byId.get('me5-42')!))
  assert.ok(isBasic(all.find((c) => c.types.includes('Baby'))!))
  assert.ok(!isBasic(byId.get('sv4pt5-54')!))
  assert.ok(all.filter((c) => c.category === 'Pokémon' && !c.types.length).length === 0)
})

test('Pokémon: ÁS TÁTICO, Radiante e Estrela Prisma', () => {
  const ace = all.filter((c) => c.types.includes('ACE SPEC') && c.packId === 'sv5' && c.same === c.id).slice(0, 2)
  assert.equal(ace.length, 2)
  assert.ok(issues({ [ace[0].id]: 1, [ace[1].id]: 1 }, 'livre').includes('Só cabe 1 carta ÁS TÁTICO (ACE SPEC)'))
  assert.equal(data.room(deck({ [ace[0].id]: 1 }), ace[1], byId, 'livre'), 0)
  assert.equal(data.room(deck({}), ace[1], byId, 'livre'), 1)
  const rad = all.filter((c) => c.types.includes('Radiant')).slice(0, 2)
  assert.ok(issues({ [rad[0].id]: 1, [rad[1].id]: 1 }, 'livre').includes('Só cabe 1 Pokémon Radiante'))
  const prism = all.filter((c) => c.types.includes('Prism Star') && c.same === c.id)
  assert.equal(data.room(deck({ [prism[0].id]: 1 }), prism[0], byId, 'livre'), 0)
  assert.equal(data.room(deck({ [prism[0].id]: 1 }), prism[1], byId, 'livre'), 1)
  assert.ok(issues({ [prism[0].id]: 2 }, 'livre').some((x) => x.startsWith('Só cabe 1 cópia de cada Estrela Prisma')))
})

test('Pokémon: formatos', () => {
  const why = (id: string, f: string) => data.cardIssue(byId.get(id)!, f)
  assert.equal(why('sv1-181', 'standard'), 'Fora do Padrão')
  assert.equal(why('sv1-181', 'expandido'), null)
  assert.equal(why('base1-4', 'expandido'), 'Fora do Expandido')
  assert.equal(why('base1-4', 'livre'), null)
  // Reimpressão comemorativa não traz a carta antiga para o formato.
  assert.equal(why('cel25c-4A', 'expandido'), 'Fora do Expandido')
  // Impressão antiga de carta que voltou vale; Energia Básica vale sempre.
  assert.equal(why('ex2-88', 'standard'), null)
  assert.equal(why('base1-98', 'standard'), null)
  // Proibida no Expandido, em qualquer arte.
  assert.equal(why('xy6-77a', 'expandido'), 'Proibida')
  assert.equal(why('xy6-77a', 'livre'), null)
  assert.deepEqual(issues({ ...FULL, 'sve-2': 44, 'sv1-181': 4 }), ['Fora do Padrão: Bola de Ninho'])
})

test('Pokémon: importa a lista do Pokémon TCG Live', () => {
  const text = `Pokémon: 3
4 Charizard ex OBF 125
2 Pikachu ex PR-SV 45
1 Pikachu SVP 27

Trainer: 2
4 Nest Ball SVI 181 PH
* 2 Boss's Orders (Ghetsis) PAL 172

Energy: 2
8 Basic {R} Energy SVE 2
3 Basic Fire Energy SVE 10

Total Cards: 24`
  const { deck: d, unknown, guessed } = data.parse(text, byId)
  assert.deepEqual(unknown, [])
  assert.equal(d.cards['sv3-125'], 4)
  assert.equal(d.cards['svp-27'], 1)
  assert.equal(d.cards['sv1-181'], 4)
  assert.equal(d.cards['sv2-172'], 2)
  assert.equal(d.cards['sve-2'], 8)
  assert.equal(d.cards['sve-10'], 3)
  assert.equal(d.leader, 'sv3-125')
  assert.equal(Object.values(d.cards).reduce((a, b) => a + b, 0), 24, guessed.join())
})

test('Pokémon: importa promocionais antigas, só o nome, português e avisa o que não achou', () => {
  const p = (t: string) => data.parse(t, byId)
  assert.deepEqual(p('1 PR-SW 45').deck.cards, p('1 swshp-SWSH045').deck.cards)
  assert.deepEqual(Object.keys(p('4 Rare Candy').deck.cards), ['me1-125'])
  assert.deepEqual(Object.keys(p('Doce Raro x4').deck.cards), ['me1-125'])
  assert.deepEqual(p('10 Energia de Fogo').deck.cards, { 'sve-2': 10 })
  assert.deepEqual(p('10 Basic {G} Energy').deck.cards, { 'sve-1': 10 })
  // Número errado com nome certo: vale o nome, e o jogador é avisado.
  const wrong = p('4 Nest Ball SVI 180')
  assert.deepEqual(Object.keys(wrong.deck.cards), ['sv4pt5-84'])
  assert.equal(wrong.guessed.length, 1)
  assert.deepEqual(p('2 Carta Inventada XYZ 1').unknown, ['Carta Inventada XYZ 1'])
  assert.deepEqual(p('18 Pokémon\n32 Trainer\n10 Energy').unknown, [])
})

test('Pokémon: exportar e importar devolve a mesma carta em todo o catálogo', () => {
  const lost: string[] = []
  for (const c of all) {
    const { deck: d } = data.parse(data.toText(deck({ [c.id]: 1 }), byId), byId)
    const [id] = Object.keys(d.cards)
    if (id !== c.id) lost.push(`${c.id} ${data.tag(c)} ${c.enName ?? c.name} → ${id}`)
  }
  assert.deepEqual(lost, [])
})

test('Pokémon: busca por código, inglês, português e pedaços do nome', () => {
  const ids = (q: string, n = 5) => data.search(all, q, n).map((c) => c.id)
  assert.equal(ids('SVI 181')[0], 'sv1-181')
  assert.equal(ids('svi 181')[0], 'sv1-181')
  assert.equal(ids('sv1-181')[0], 'sv1-181')
  const names = (q: string) => new Set(data.search(all, q, 3).map((c) => c.enName ?? c.name))
  assert.deepEqual([...names('nest ball')], ['Nest Ball'])
  assert.deepEqual([...names('bola de ninho')], ['Nest Ball'])
  assert.deepEqual([...names('boss orders')], ["Boss's Orders"])
  assert.deepEqual([...names('Nidoran ♀')].map((x) => x.replace(' ', '')).filter((x, i, a) => a.indexOf(x) === i), ['Nidoran♀'])
  assert.deepEqual(ids('   '), [])
})

test('Pokémon: impressão que representa a carta é a comum mais nova', () => {
  const main = (id: string) => mainPrint(all.filter((c) => c.same === byId.get(id)!.same)).id
  assert.equal(main('base1-98'), 'sve-2')
  assert.equal(main('sv1-181'), 'sv4pt5-84')
  assert.equal(main('swsh10-46'), 'swsh10-46')
})

test('Pokémon: carta que representa o deck', () => {
  assert.equal(coverOf(deck({ 'sv4pt5-54': 2, 'me1-125': 4, 'base1-4': 4 }), byId), 'sv4pt5-54')
  assert.equal(coverOf(deck({ 'me1-125': 4 }), byId), null)
})

test('coleção: reimpressão conta, e o Pokémon principal não é uma carta a mais', () => {
  const d = { leader: 'sv4pt5-54', cards: { 'sv4pt5-54': 2, 'sv1-181': 3, 'sv4pt5-84': 1 } }
  const owned = { 'sm1-158': 2, 'sv4pt5-234': 1 }
  const p = deckProgress(d, owned, byId)
  assert.equal(p.total, 6)
  assert.equal(p.have, 3)
  assert.deepEqual(p.missing.map((m) => [m.id, m.n]), [['sv4pt5-54', 1], ['sv1-181', 2]])
  const now = { ...owned, ...ownDeck(d, owned, byId) }
  assert.equal(deckProgress(d, now, byId).missing.length, 0)
  assert.equal(now['sm1-158'], 2)
})

test('decks de vários jogos na mesma lista', () => {
  const mk = (name: string, more: Partial<Deck>): Deck => ({ name, leader: null, cards: {}, updated: 1, ...more })
  const op = mk('luffy', { leader: 'OP01-001' })
  const pk = mk('pikachu', { game: 'pokemon' })
  const old = mk('sem jogo', { cards: { 'sv1-181': 4 } })
  const list = [op, pk, old]
  assert.deepEqual(decksOf(list, 'onepiece'), [op])
  assert.deepEqual(decksOf(list, 'pokemon'), [pk, old])
  assert.deepEqual(mergeDecks(list, 'pokemon', [pk]), [pk, op])
  assert.deepEqual(mergeDecks(list, 'onepiece', []), [pk, old])
})

test('versões: tamanho do jogo, partes e carta que só representa o deck', () => {
  const d: Deck = { name: 'x', game: 'pokemon', leader: 'me3-1', cards: FULL, updated: 1 }
  assert.ok(isFull(d))
  assert.ok(!isFull({ ...d, cards: { ...FULL, 'sve-2': 1 } }))
  assert.equal(listId(d), listId({ ...d, leader: null }))
  const side = withPart(d, 'side', { 'sv1-181': 1 }, pokemon)
  assert.notEqual(listId(side), listId(d))
  assert.deepEqual(trackVersion(side).versions?.[0].parts, { side: { 'sv1-181': 1 } })
  assert.ok(!('parts' in withPart(side, 'side', {}, pokemon)))
  assert.ok(!('parts' in trackVersion(d).versions![0]))
})

test('mão de Pokémon: refaz sem Básico, e a conta bate com o sorteio', () => {
  assert.equal(drawsBy(1, true, data.hand!.firstDraws), 1)
  // 8 Básicos em 60: cerca de 35% das mãos não valem.
  assert.ok(Math.abs(noneOdds(60, 8, 7) - 0.3464) < 0.001)
  let seed = 11
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  // A: 4 cópias (Básico); B: 3 cópias (não é). Outros 4 Básicos.
  const pile = [...'AAAABBBBASIC'].slice(0, 7).concat(Array(4).fill('x'), Array(49).fill('-')).map((c, i) => (i < 4 ? 'A' : i < 7 ? 'B' : c))
  const marked: Marked[] = [{ n: 4, good: true }, { n: 3, good: false }]
  const cases: [number, Want][] = [[0, 'any'], [0, 'all'], [3, 'any'], [3, 'all']]
  const hits = cases.map(() => 0)
  let valid = 0
  for (let t = 0; t < 150_000; t++) {
    const p = pile.slice()
    for (let i = 0; i < 10; i++) {
      const j = i + Math.floor(rnd() * (p.length - i))
      ;[p[i], p[j]] = [p[j], p[i]]
    }
    if (!p.slice(0, 7).some((c) => c === 'A' || c === 'x')) continue
    valid++
    cases.forEach(([draws, want], k) => {
      const got = p.slice(0, 7 + draws)
      const [a, b] = [got.includes('A'), got.includes('B')]
      if (want === 'all' ? a && b : a || b) hits[k]++
    })
  }
  cases.forEach(([draws, want], k) => {
    const calc = redealOdds(60, 8, marked, draws, want, 7)
    assert.ok(Math.abs(calc - hits[k] / valid) < 0.01, `${draws} ${want}: ${calc} e ${hits[k] / valid}`)
  })
})

test('Pokémon: todo código do catálogo é reconhecido como Pokémon', () => {
  assert.deepEqual(all.filter((c) => gameOfCard(c.id) !== 'pokemon').map((c) => c.id), [])
})

test('Pokémon: proibidas no Expandido, em todas as impressões da lista oficial', () => {
  // https://www.pokemon.com/us/play-pokemon/about/pokemon-tcg-banned-card-list, lida em 30/12/2026.
  const list = `bw3-67 bw5-110 sm10-165 xy9-98 sm12-83 sm6-83 swsh2-22 swsh45sv-SV013 swsh10tg-TG02 swshp-SWSH022 xy7-74 bw9-101 bw9-115 xy7-75 sm12-194 sm12-265
    sm115-58 sm115-68 sm10-178 sm115-60 xy4-99 xy4-118 sm35-45 smp-SM85 xy5-133 xy5-158 swsh7-83 swsh7-185 swsh7-186 xy2-23 sm10-78 sm5-114 xy9-109 xy1-124 g1-71 sm11-206 sm11-253
    bw5-62 swsh2-165 swsh2-207 xy6-77 xy6-106 sm8-90 sm8-91`.split(/\s+/)
  assert.deepEqual(list.filter((id) => !byId.has(id)), [])
  assert.deepEqual(list.filter((id) => data.cardIssue(byId.get(id)!, 'expandido') !== 'Proibida'), [])
  // Saiu da lista: Lusamine.
  assert.equal(data.cardIssue(byId.get('sm4-96')!, 'expandido'), null)
  assert.equal(new Set(list.map((id) => byId.get(id)!.same)).size, all.filter((c) => c.same === c.id && data.cardIssue(c, 'expandido') === 'Proibida').length)
})

test('Jogos: a lista de registrados é a mesma nos dois arquivos', () => {
  assert.deepEqual([...REGISTERED].sort(), Object.keys(GAMES).sort())
})

test('Pokémon: foto com a marca SAMPLE, sem texto da carta e com link para o site oficial', () => {
  assert.deepEqual(pokemon.images('sv3-125'), ['https://static.dotgg.gg/pokemon/card/sv3-125.webp'])
  // Único conjunto com "_" no nome do arquivo.
  assert.match(pokemon.images('cel25c-2A')[0], /cel25c-2_A\.webp$/)
  assert.ok(hasSample('sv3-125') && hasSample('ygo:2511') && hasSample('OP01-001') && !hasSample('mtg:0000579f7b35'))
  assert.equal(data.text, undefined)
  assert.equal(data.official!.url(byId.get('sv3-125')!), 'https://www.pokemon.com/us/pokemon-tcg/pokemon-cards?cardName=Charizard+ex')
})
