/** Torneio: quem é quem, com e sem conta, em mais de um aparelho. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joinLobby, needsAccount, newLobby, seatOf } from '../../src/features/tourney/tourney.ts'

const PC = ['u:ana', 'pc'], PHONE = ['u:ana', 'celular']

test('torneio criado sem login passa para a conta depois do login, e o outro aparelho reconhece', () => {
  const t = newLobby('Copa', 'swiss', 'Ana', 'pc')
  assert.equal(needsAccount(t, ['pc']), false)
  assert.equal(seatOf(t, PHONE), -1)
  assert.equal(needsAccount(t, PC), true)
  const x = joinLobby(t, 'Ana', PC)
  assert.deepEqual([x.owner, x.pids, x.players], ['u:ana', ['u:ana'], ['Ana']])
  assert.equal(needsAccount(x, PC), false)
  assert.equal(seatOf(x, PHONE), 0)
})

test('a mesma conta em dois aparelhos ocupa um lugar só, e quem entra não vira dono', () => {
  let t = newLobby('Copa', 'swiss', 'Ana', 'u:ana')
  t = joinLobby(t, 'Beto', ['u:beto', 'b1'])
  t = joinLobby(t, 'Beto', ['u:beto', 'b2'])
  t = joinLobby(t, 'Beto', ['visita'])
  assert.deepEqual([t.owner, t.pids, t.players], ['u:ana', ['u:ana', 'u:beto', 'visita'], ['Ana', 'Beto', 'Beto 2']])
})
