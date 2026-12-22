/**
 * Leitor de efeitos (src/features/game/effects.ts) contra o texto de todas as cartas.
 * - nenhuma parte de efeito pode ficar sem ação (seria "resolva manualmente");
 * - o resultado de cada carta é comparado com tests/fixtures/actions.snap.json:
 *   mudou de propósito? rode `npm run test:update` e confira a diferença no git.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseEffect } from '../../src/features/game/effects'

const FIX = new URL('../fixtures/', import.meta.url)
const cards: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('effects.json', FIX), 'utf8'))
const parse = (id: string) => parseEffect(cards[id][0], cards[id][1])

test('toda parte de efeito tem ação automática', () => {
  const miss: string[] = []
  for (const id of Object.keys(cards))
    for (const s of parse(id)) if (s.timing !== 'continuous' && s.text.trim() && !s.actions.length) miss.push(`${id} [${s.timing}] ${s.text.slice(0, 80)}`)
  assert.deepEqual(miss, [])
})

test('resultado igual ao registrado (snapshot)', () => {
  const now: Record<string, unknown> = {}
  for (const id of Object.keys(cards).sort()) now[id] = parse(id).map((s) => ({ t: s.timing, ...(s.turn ? { turn: s.turn } : {}), ...(s.don ? { don: s.don } : {}), a: s.actions }))
  const file = new URL('actions.snap.json', FIX)
  if (process.env.UPDATE || !fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(now, null, 0).replace(/\],"/g, '],\n"'))
    return
  }
  const old = JSON.parse(fs.readFileSync(file, 'utf8'))
  const diff = Object.keys({ ...old, ...now }).filter((id) => JSON.stringify(old[id]) !== JSON.stringify(now[id]))
  assert.deepEqual(diff, [], `cartas com resultado diferente: ${diff.slice(0, 20).join(', ')}`)
})
