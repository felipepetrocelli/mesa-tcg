import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanNote, mergeNotes, notesFor, type LocalNote, type Note } from '../../shared/notes.ts'

const L = (text: string, rev: number, dirty = true): LocalNote => ({ foe: 'A', mine: '', text, rev, at: 5, ...(dirty ? { dirty } : {}) })
const C = (text: string, rev: number): Note => ({ foe: 'A', mine: '', text, rev })
const one = (l: LocalNote[], c: Note[], s?: Note[]) => {
  const r = mergeNotes(l, c, s)
  assert.ok(r.length <= 1)
  return r[0] && [r[0].text, r[0].rev, !!r[0].dirty]
}

test('juntar anotações: nenhum texto se perde', () => {
  // Sem mudança aqui, vale a conta: texto novo entra, apagada em outro aparelho sai.
  assert.deepEqual(one([], [C('x', 1)]), ['x', 1, false])
  assert.deepEqual(one([L('x', 1, false)], [C('y', 2)]), ['y', 2, false])
  assert.equal(one([L('x', 1, false)], []), undefined)
  // Mudou só aqui.
  assert.deepEqual(one([L('novo', 0)], []), ['novo', 0, true])
  assert.deepEqual(one([L('novo', 1)], [C('x', 1)]), ['novo', 1, true])
  // Mandou e a conta gravou: não está mais pendente, e o espaço que a pessoa digitou no fim fica.
  assert.deepEqual(one([L('novo ', 1)], [C('novo', 2)], [C('novo', 1)]), ['novo ', 2, false])
  // Continuou digitando enquanto a resposta vinha: não é conflito.
  assert.deepEqual(one([L('xyz', 1)], [C('ab', 2)], [C('ab', 1)]), ['xyz', 2, true])
  assert.deepEqual(one([L('voltou', 1)], [], [C('', 1)]), ['voltou', 0, true])
  // Mudou nos dois: ficam os dois textos.
  assert.deepEqual(one([L('do PC', 1)], [C('do celular', 2)]), ['do celular\n\ndo PC', 2, true])
  assert.deepEqual(one([L('a e b', 1)], [C('a', 2)]), ['a e b', 2, true])
  assert.deepEqual(one([L('a', 1)], [C('a e b', 2)]), ['a e b', 2, false])
  // Apagada de um lado, mudada do outro.
  assert.deepEqual(one([L('', 1)], [C('mudou', 2)]), ['mudou', 2, false])
  assert.deepEqual(one([L('mudou', 1)], []), ['mudou', 0, true])
  // Apagada aqui: espera a conta saber e some.
  assert.deepEqual(one([L('', 1)], [C('x', 1)]), ['', 1, true])
  assert.equal(one([L('', 1)], [], [C('', 1)]), undefined)
})

test('anotações contra um Líder: a do meu Líder primeiro, arte alternativa vale', () => {
  const n = (foe: string, mine: string, text = 'x'): Note => ({ foe, mine, text, rev: 1 })
  const all = [n('A', 'M2'), n('A', ''), n('A', 'M1'), n('B', ''), n('A', 'M3', ' ')]
  assert.deepEqual(notesFor(all, 'A_p1', 'M1_p2').map((x) => x.mine), ['M1', '', 'M2'])
  assert.deepEqual(notesFor(all, 'A').map((x) => x.mine), ['', 'M2', 'M1'])
  assert.deepEqual(notesFor(all, 'C'), [])
})

test('texto da anotação: corte não deixa meio emoji', () => {
  assert.equal(cleanNote(` a\0b `), 'ab')
  assert.equal(cleanNote('x'.repeat(3999) + '😀'), 'x'.repeat(3999))
  assert.equal(cleanNote('ok 😀'), 'ok 😀')
})
