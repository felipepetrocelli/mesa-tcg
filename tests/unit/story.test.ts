// Imagem para os stories: quem pode compartilhar e o que vai escrito.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Card } from '../../src/features/decks/cards'
import type { Match } from '../../src/features/game/history'

const store = new Map<string, string>([['mesa.name', 'Felipe']])
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } })
Object.assign(import.meta, { env: {} })
const { winStory } = await import('../../src/features/share/story')
const { finalLabel, matchGame } = await import('../../src/features/game/counters')

const byId = new Map([
  ['OP01-001', { name: 'Roronoa Zoro', colors: ['Red'] }],
  ['OP14-020', { name: 'Dracule Mihawk', colors: ['Green'] }],
]) as unknown as Map<string, Card>
const match = (m: Partial<Match>): Match => ({
  id: 'x', at: 1, upd: 1, kind: 'online', me: { name: 'Ana', deck: '', leader: 'OP01-001' }, opp: { name: 'Rival', deck: '', leader: 'OP14-020' }, result: 'win', turns: 9, frames: [], log: [], ...m,
})

test('vitória online: meu nome e os dois líderes, sem o nome do oponente', () => {
  const s = winStory(match({}), byId)!
  assert.equal(s.text, 'Venci uma partida online em 9 turnos')
  assert.equal(s.detail, 'Ana de Roronoa Zoro contra Dracule Mihawk')
  assert.doesNotMatch(JSON.stringify(s), /Rival/)
})
test('partida por câmera: a imagem sabe onde estão as fotos e leva o placar; a digital não tem foto', () => {
  const s = winStory(match({ cam: true, end: { at: 2, life: [3, 0], score: [2, 1] } }), byId)!
  assert.ok(s.kind === 'win')
  assert.deepEqual([s.shots, s.life, s.score], ['x', [3, 0], [2, 1]])
  const d = winStory(match({}), byId)!
  assert.ok(d.kind === 'win' && d.shots === undefined)
})
test('vitória contra o robô diz o nível e usa o nome da tela inicial', () => {
  const s = winStory(match({ kind: 'robo', level: 'hard', me: { name: 'Jogador 1', deck: '', leader: 'OP01-001' } }), byId)!
  assert.equal(s.text, 'Venci o robô difícil em 9 turnos')
  assert.match(s.detail, /^Felipe de/)
})
test('só com câmera (sem líder conhecido) ainda tem imagem', () => {
  assert.equal(winStory(match({ me: { name: 'Ana', deck: '' }, opp: { name: 'Rival', deck: '' } }), byId)!.detail, 'Ana')
})
test('derrota, prática solo e robô × robô não têm imagem', () => {
  for (const m of [{ result: 'loss' }, { result: null }, { kind: 'solo' }, { kind: 'robo', watched: true }] as Partial<Match>[]) assert.equal(winStory(match(m), byId), null)
})
test('partida de Pokémon: a imagem diz o jogo e o placar é de prêmios, com ou sem carta do deck', () => {
  const pk = { cam: true, end: { at: 2, life: [0, 3] } } as Partial<Match>
  const byCard = match({ ...pk, me: { name: 'Ana', deck: '', leader: 'sv3-125' }, opp: { name: 'Rival', deck: '' } })
  const byGame = match({ ...pk, game: 'pokemon', me: { name: 'Ana', deck: '' }, opp: { name: 'Rival', deck: '' } })
  for (const m of [byCard, byGame]) {
    const s = winStory(m, byId)!
    assert.ok(s.kind === 'win' && s.game === 'pokemon')
    assert.equal(s.text, 'Venci uma partida online de Pokémon em 9 turnos')
    assert.equal(finalLabel(matchGame(m)), 'Prêmios no fim')
  }
  // Partida antiga, só com câmera e sem carta: One Piece.
  assert.equal(finalLabel(matchGame(match({ me: { name: 'Ana', deck: '' }, opp: { name: 'Rival', deck: '' } }))), 'Vida final')
})
