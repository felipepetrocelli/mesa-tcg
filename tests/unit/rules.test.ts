/** Regras que já deram bug: cada caso aqui veio de um problema reportado. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseEffect } from '../../src/features/game/effects'
import { promptFor } from '../../src/features/game/effectRun'

const cards: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const fx = new Map<string, string | null>(Object.entries(cards).flatMap(([id, [e, t]]) => [[id, e] as [string, string | null], [`trigger:${id}`, t] as [string, string | null]]))
const card = (id: string) => ({ uid: 'u1', id })

test('[Your Turn] [On Play] só dispara no seu turno (21/12)', () => {
  assert.equal(parseEffect(cards['OP04-101'][0]).find((s) => s.timing === 'onPlay')?.turn, 'mine')
  assert.ok(promptFor(card('OP04-101'), 'onPlay', fx, undefined, true))
  assert.equal(promptFor(card('OP04-101'), 'onPlay', fx, undefined, false), null)
})

test('[Opponent\'s Turn] [On K.O.] só dispara no turno do oponente', () => {
  const id = Object.keys(cards).find((k) => /^\[Opponent's Turn\] \[On K\.O\.\]/.test(cards[k][0] ?? ''))!
  assert.ok(id)
  assert.ok(promptFor(card(id), 'onKO', fx, undefined, false))
  assert.equal(promptFor(card(id), 'onKO', fx, undefined, true), null)
})

test('[Your Turn] solto antes do momento não vira efeito contínuo', () => {
  for (const [id, [e]] of Object.entries(cards)) for (const s of parseEffect(e)) assert.doesNotMatch(s.text.trim(), /^\[(Your Turn|Opponent's Turn)\]$/, id)
})

test('[Once Per Turn] já usado neste turno não abre de novo', () => {
  const id = Object.keys(cards).find((k) => /^\[Activate: ?Main\] \[Once Per Turn\]/.test(cards[k][0] ?? ''))!
  assert.ok(promptFor({ uid: 'u', id }, 'activateMain', fx, 5))
  assert.equal(promptFor({ uid: 'u', id, opt: 5 }, 'activateMain', fx, 5), null)
})

test('"Choose one" vira botões de opção (17/12)', () => {
  const s = parseEffect(cards['EB01-052'][0]).find((x) => x.timing === 'onPlay')!
  assert.equal(s.actions[0].kind, 'choose')
})

test('[DON!! x1] antes do momento é condição dele', () => {
  const id = Object.keys(cards).find((k) => /^\[DON!! x1\] \[When Attacking\]/.test(cards[k][0] ?? ''))!
  const s = parseEffect(cards[id][0]).find((x) => x.timing === 'whenAttacking')!
  assert.equal(s.don, 1)
  assert.equal(promptFor({ uid: 'u', id, don: 0 }, 'whenAttacking', fx), null)
  assert.ok(promptFor({ uid: 'u', id, don: 1 }, 'whenAttacking', fx))
})
