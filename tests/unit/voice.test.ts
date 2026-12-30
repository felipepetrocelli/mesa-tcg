import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyVoice, parseAny, parseVoice, type VoiceCmd } from '../../src/features/voice/commands.ts'

const me = { name: 'Eu', life: 5, don: 4, donActive: 2 }
const add = (what: 'life' | 'don' | 'active', n: number): VoiceCmd => ({ kind: 'add', what, n })
const set = (what: 'life' | 'don' | 'active', n: number): VoiceCmd => ({ kind: 'set', what, n })

test('voz: comandos em português, com os jeitos de escrever do navegador', () => {
  for (const [said, want] of [
    ['mesa menos uma vida', add('life', -1)],
    ['Mesa, menos 1 vida.', add('life', -1)],
    ['mesa -1 vida', add('life', -1)],
    ['Mesa perdi duas vidas', add('life', -2)],
    ['mesa mais uma vida', add('life', 1)],
    ['mesa vida quatro', set('life', 4)],
    ['mesa vida em 3', set('life', 3)],
    ['mesa vida zero', set('life', 0)],
    ['mesa mais dois dom', add('don', 2)],
    ['mesa +2 DON!!', add('don', 2)],
    ['mesa menos um don', add('don', -1)],
    ['mesa don 10', set('don', 10)],
    ['mesa usar três dons', add('active', -3)],
    ['mesa menos um don ativo', add('active', -1)],
    ['mesa don ativos 3', set('active', 3)],
    ['mesa ativar 2 don', add('active', 2)],
    ['mesa ativar todos os don', { kind: 'refresh' }],
    ['mesa desfazer', { kind: 'undo' }],
  ] as const) assert.deepEqual(parseVoice(said, 'pt'), want, said)
})

test('voz: comandos em inglês', () => {
  for (const [said, want] of [
    ['table minus one life', add('life', -1)],
    ['Table, life four', set('life', 4)],
    ['table plus two dawn', add('don', 2)],
    ['table use three DON', add('active', -3)],
    ['table minus one active don', add('active', -1)],
    ['table refresh all don', { kind: 'refresh' }],
    ['table undo', { kind: 'undo' }],
  ] as const) assert.deepEqual(parseVoice(said, 'en'), want, said)
})

test('voz: conversa da partida não muda os contadores', () => {
  for (const said of [
    'menos uma vida',
    'perdi uma vida',
    'você está com três vidas né',
    'vou usar três don',
    'ataco o líder com sete mil',
    'tira essa carta da mesa',
    'coloca na mesa menos uma vida',
    'a mesa menos uma vida',
    'mesa boa essa sua',
    'mesa',
    'desfazer',
    'boa noite',
    '',
  ]) assert.equal(parseVoice(said, 'pt'), null, said)
  // Chamou o app, mas a frase continua ou não fecha: avisa e não muda nada.
  for (const said of ['mesa menos uma vida não espera', 'mesa você perdeu uma vida', 'mesa vida', 'mesa menos 30 vidas', 'mesa menos zero vida', 'mesa don 15'])
    assert.equal(parseVoice(said, 'pt'), 'unknown', said)
})

test('voz: usa a primeira leitura do navegador que é um comando', () => {
  assert.deepEqual(parseAny(['mesa menos um a vida', 'mesa menos uma vida'], 'pt'), { heard: add('life', -1), said: 'mesa menos uma vida' })
  assert.equal(parseAny(['essa menos uma vida', 'mesa menos uma vida'], 'pt').heard, null)
  assert.equal(parseAny([], 'pt').heard, null)
})

test('voz: contadores respeitam os limites', () => {
  assert.equal(applyVoice(me, add('life', -7) as never).life, 0)
  assert.deepEqual(applyVoice(me, add('don', 2) as never), { ...me, don: 6, donActive: 4 })
  assert.deepEqual(applyVoice({ ...me, don: 9 }, add('don', 2) as never), { ...me, don: 10, donActive: 3 })
  assert.deepEqual(applyVoice(me, add('don', -3) as never), { ...me, don: 1, donActive: 1 })
  assert.equal(applyVoice(me, add('active', 9) as never).donActive, 4)
  assert.equal(applyVoice(me, add('active', -3) as never).donActive, 0)
  assert.equal(applyVoice(me, { kind: 'refresh' }).donActive, 4)
})
