// Mesa por câmera nos outros jogos: contadores, comandos de voz e marcadores, sem tela.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clickToken, placeToken, sameTool, toolOf } from '../../src/features/camera/tokens.ts'
import { clampCounter, counterChanges, counterOutcome, counterValue, risesToWin, setCounter } from '../../src/features/game/counters.ts'
import { applyVoice, parseVoice, sameCounters } from '../../src/features/voice/commands.ts'
import { GAMES } from '../../src/games/index.ts'
import { onepiece } from '../../src/games/onepiece.ts'
import { pokemon } from '../../src/games/pokemon/index.ts'
import type { CounterDef } from '../../src/games/types.ts'
import { initialFor, initialState, type Token } from '../../src/shared/types.ts'

const life = { pt: 'vidas?', en: 'life', say: { pt: ['uma vida', 'vida'], en: ['one life', 'life'] } } as CounterDef['voice']
/** Um jogo com vida alta, valor livre e outro contador. */
const duel: CounterDef[] = [
  { id: 'life', label: 'Vida', start: 8000, max: 99999, free: true, voice: life },
  { id: 'poison', label: 'Veneno', start: 0, max: 10, voice: { pt: 'venenos?', en: 'poison', say: { pt: ['um veneno', 'veneno'], en: ['one poison', 'poison'] } } },
]
const pk = pokemon.counters

test('contadores: o primeiro mora em life, os outros em extra, com limites', () => {
  let s = initialFor({ counters: duel }, 'Ana')
  assert.deepEqual([s.life, s.extra], [8000, { poison: 0 }])
  s = setCounter(s, duel[0], 8000 - 1750, duel)
  s = setCounter(s, duel[1], 99, duel)
  assert.deepEqual([s.life, counterValue(s, duel[1], duel)], [6250, 10])
  assert.deepEqual(counterChanges(initialFor({ counters: duel }, 'Ana'), s, duel), ['Vida 8000 → 6250', 'Veneno 0 → 10'])
  // Estado de um app antigo, sem o contador: vale o começo dele.
  assert.equal(counterValue(initialState('Ana', 20), duel[1], duel), 0)
  assert.deepEqual(initialFor(pokemon, 'Ana'), { name: 'Ana', life: 6, don: 0, donActive: 0 })
  assert.equal(initialFor(pokemon, 'Ana', 1).life, 1)
  assert.equal(clampCounter(pk[0], 9), 6)
})

test('fim pelo contador: 0 prêmios vence, 0 de vida perde e One Piece segue jogando', () => {
  assert.equal(counterOutcome(initialFor(pokemon, 'A', 0), pokemon), 'win')
  assert.equal(counterOutcome(initialFor(pokemon, 'A', 1), pokemon), null)
  assert.equal(counterOutcome({ ...initialState('A', 0) }, { id: 'yugioh', counters: duel }), 'loss')
  assert.equal(counterOutcome(initialState('A', 0), onepiece), null)
  const points: CounterDef = { id: 'points', label: 'Pontos', start: 0, max: 8, win: 8 }
  assert.ok(risesToWin(points) && !risesToWin(pk[0]))
  assert.equal(counterOutcome(initialState('A', 0), { id: 'riftbound', counters: [points] }), null)
  assert.equal(counterOutcome(initialState('A', 8), { id: 'riftbound', counters: [points] }), 'win')
})

test('voz no Pokémon: prêmios, sem DON!!', () => {
  const add = (n: number) => ({ kind: 'add', what: 'life', n })
  for (const [said, lang, want] of [
    ['Mesa, menos um prêmio', 'pt', add(-1)],
    ['mesa peguei dois prêmios', 'pt', add(-2)],
    ['mesa peguei um prêmio', 'pt', add(-1)],
    ['mesa mais um prêmio', 'pt', add(1)],
    ['mesa, prêmios quatro', 'pt', { kind: 'set', what: 'life', n: 4 }],
    ['mesa prêmios em 3', 'pt', { kind: 'set', what: 'life', n: 3 }],
    ['mesa desfazer', 'pt', { kind: 'undo' }],
    ['table, minus one prize', 'en', add(-1)],
    ['table took two prize cards', 'en', add(-2)],
    ['table prizes four', 'en', { kind: 'set', what: 'life', n: 4 }],
    // "Ganhei um prêmio" pode ser um a menos ou um a mais: não muda nada.
    ['mesa ganhei um prêmio', 'pt', 'unknown'],
    ['mesa prêmios nove', 'pt', 'unknown'],
    ['peguei um prêmio', 'pt', null],
    ['mesa menos uma vida', 'pt', null],
    ['mesa mais dois don', 'pt', null],
  ] as const) assert.deepEqual(parseVoice(said, lang, pk), want, said)
  assert.equal(applyVoice(initialFor(pokemon, 'A'), add(-2) as never, pk).life, 4)
  assert.equal(applyVoice(initialFor(pokemon, 'A', 1), add(-2) as never, pk).life, 0)
})

test('voz com números grandes e um segundo contador', () => {
  assert.deepEqual(parseVoice('mesa menos 1.750 vidas', 'pt', duel), { kind: 'add', what: 'life', n: -1750 })
  assert.deepEqual(parseVoice('mesa perdi mil vidas', 'pt', duel), { kind: 'add', what: 'life', n: -1000 })
  assert.deepEqual(parseVoice('mesa mais um veneno', 'pt', duel), { kind: 'add', what: 'poison', n: 1 })
  const a = initialFor({ counters: duel }, 'A')
  const b = applyVoice(a, { kind: 'add', what: 'poison', n: 1 }, duel)
  assert.equal(b.extra?.poison, 1)
  assert.ok(!sameCounters(a, b) && sameCounters(a, { ...a }))
})

const dmg = (value: number) => toolOf(pokemon.tokens[0].tools.find((t) => t.value === value)!)
const at = { x: 0.5, y: 0.5 }

test('dano: soma de 10 em 10, junta com o valor escolhido, cura e some em 0', () => {
  let l = placeToken([], dmg(20), at, 'a')!
  assert.deepEqual(l, [{ kind: 'count', value: 20, step: 10, color: dmg(20).color, id: 'a', ...at }])
  l = clickToken(l, l[0], false, null)!
  assert.equal(l[0].value, 30)
  l = clickToken(l, l[0], false, dmg(100))!
  assert.equal(l[0].value, 130)
  l = clickToken(l, l[0], false, dmg(-30))!
  assert.equal(clickToken(l, l[0], true, null)![0].value, 90)
  assert.deepEqual(clickToken([{ ...l[0], value: 10 }], l[0], true, null), [])
  // Cura no vazio não põe marcador.
  assert.equal(placeToken([], dmg(-10), at, 'b'), null)
})

test('marcadores de One Piece continuam iguais: poder de 1000 em 1000 e contador que fica em 0', () => {
  const p: Token = { id: 'p', kind: 'power', value: 1000, ...at }
  const c: Token = { id: 'c', kind: 'count', value: 0, color: '#3498db', ...at }
  assert.equal(clickToken([p], p, true, null)![0].value, 0)
  assert.equal(clickToken([c], c, true, null)![0].value, 0)
  assert.equal(clickToken([c], c, false, dmg(50))![0].value, 1)
  assert.equal(clickToken([c], { ...c, kind: 'label' }, false, null), null)
})

test('cada jogo: marcadores sem repetição, zonas dentro da mesa e contadores que cabem', () => {
  for (const g of Object.values(GAMES)) {
    const tools = g.tokens.flatMap((r) => r.tools.map(toolOf))
    tools.forEach((t, i) => assert.ok(!tools.slice(0, i).some((x) => sameTool(x, t)), `${g.id}: ${JSON.stringify(t)}`))
    for (const t of tools) assert.ok((t.text ?? '').length <= 24, t.text)
    for (const z of g.zones) assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.w <= 1 && z.y + z.h <= 1, `${g.id}: ${z.id}`)
    for (const f of g.faceless) assert.ok(g.zones.some((z) => z.id === f), `${g.id}: ${f}`)
    for (const c of g.counters) {
      assert.equal(clampCounter(c, c.start), c.start, `${g.id}: ${c.id}`)
      if (c.zone) assert.ok(g.zones.some((z) => z.id === c.zone))
    }
  }
})
