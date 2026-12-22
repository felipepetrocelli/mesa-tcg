/**
 * Auditoria de todos os efeitos (scripts/audit-effects.ts): nada do texto das cartas pode ficar
 * esquecido sem o jogador saber. Se um número subir, rode `npx tsx scripts/audit-effects.ts --all`.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { auditEffects } from '../../scripts/audit-effects'

const cards = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const a = auditEffects(cards)

test('toda parte de efeito tem ação', () => assert.deepEqual(a.noAction, []))
test('todo filtro de carta é entendido', () => assert.deepEqual(a.unknownFilter, []))
test('toda frase "would … instead" vira regra de ficar em campo', () => assert.deepEqual(a.missedReplace, []))
test('toda frase "When …" vira reação', () => assert.deepEqual(a.missedReactions, []))
test('"If the revealed card …" sempre tem a carta revelada antes', () => assert.deepEqual(a.revealNoSource, []))
test('só as partes conhecidas ficam para o jogador fazer à mão', () =>
  // OP06-006 e OP08-074: "no fim deste turno" com escolha/contagem que o app ainda não agenda (aparece "✋ Faça à mão").
  assert.deepEqual(a.manual.map((x) => x.split(' ')[0]).sort(), ['OP06-006', 'OP08-074']))
