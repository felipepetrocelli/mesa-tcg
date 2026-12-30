import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addRows, batchSize, batchTotals, emptyBatch, fixCard, freshCards, readTable, setRow, takeTable, type OnTable } from '../../src/features/decks/cameraBatch.ts'

const T = (...ids: string[]): OnTable[] => ids.map((id) => ({ id, sure: true }))
const list = (b: typeof emptyBatch) => Object.fromEntries(b.rows.map((r) => [r.base, r.n]))

test('câmera na coleção: anota cópias iguais, e a mesma mesa não conta duas vezes', () => {
  const table = T('OP17-087', 'OP17-119_p2', 'OP17-087')
  let b = takeTable(emptyBatch, table)
  assert.deepEqual(list(b), { 'OP17-087': 2, 'OP17-119': 1 })
  assert.equal(freshCards(b, table).length, 0)
  assert.deepEqual(list(takeTable(b, table)), list(b))
  // Uma terceira cópia entrou: só ela é nova.
  b = takeTable(b, [...table, ...T('OP17-087')])
  assert.deepEqual(list(b), { 'OP17-087': 3, 'OP17-119': 1 })
  assert.equal(batchSize(takeTable(b, T('OP17-087'), true)), 5)
})

test('câmera na coleção: falha rápida da leitura não conta de novo; carta retirada e trocada conta', () => {
  let b = takeTable(emptyBatch, T('OP01-016'))
  b = readTable(readTable(b, []), [])
  assert.equal(freshCards(readTable(b, T('OP01-016')), T('OP01-016')).length, 0)
  b = readTable(b, [])
  assert.equal(freshCards(b, T('OP01-016')).length, 1)
})

test('câmera na coleção: corrigir uma carta já anotada troca na lista', () => {
  let b = takeTable(emptyBatch, T('OP01-016', 'OP01-016'))
  b = fixCard(b, 'OP01-016', 'OP02-001_p1')
  assert.deepEqual(list(b), { 'OP02-001': 1, 'OP01-016': 1 })
  assert.equal(freshCards(b, T('OP01-016', 'OP02-001_p1')).length, 0)
  assert.deepEqual(list(fixCard(b, 'OP01-016', null)), { 'OP02-001': 1 })
  // Ainda não anotada: a lista não muda.
  assert.equal(fixCard(emptyBatch, 'OP01-016', 'OP02-001'), emptyBatch)
})

test('câmera na coleção: soma ao que já tinha, até o limite', () => {
  let b = addRows(emptyBatch, [{ id: 'OP01-016', sure: false }, ...T('OP01-017')])
  assert.equal(b.rows.find((r) => r.base === 'OP01-016')?.check, true)
  b = setRow(b, 'OP01-016', 3)
  assert.equal(b.rows.find((r) => r.base === 'OP01-016')?.check, false)
  assert.deepEqual(batchTotals(b, { 'OP01-016': 98, 'OP05-001': 1 }), { 'OP01-016': 99, 'OP01-017': 1 })
  assert.deepEqual(list(setRow(b, 'OP01-017', 0)), { 'OP01-016': 3 })
})
