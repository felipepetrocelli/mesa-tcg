import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import dict from '../../src/i18n/en/index.ts'
import { touchWords } from '../../src/i18n/touch.ts'
import { makeTranslator } from '../../src/i18n/tr.ts'

const tr = makeTranslator(dict)

test('inglês: frase inteira, com emoji e pontuação em volta', () => {
  assert.equal(tr('🃏 Meus decks'), '🃏 My decks')
  assert.equal(tr('Passar o turno?'), 'Ending your turn?')
  assert.equal(tr(' Carregando…'), ' Loading…')
  assert.equal(tr('Deck de DON!!'), 'DON!! deck')
})

test('inglês: frases com nomes e números', () => {
  assert.equal(tr('Faltam 3 cartas'), '3 cards missing')
  assert.equal(tr('atacou Monkey.D.Luffy com Roronoa Zoro (6000).'), 'attacked Monkey.D.Luffy with Roronoa Zoro (6000).')
  assert.equal(tr('comprou 2 cartas (efeito de Nami).'), 'drew 2 cards (effect of Nami).')
  assert.equal(tr('jogou Nami da mão.'), 'played Nami from hand.')
  assert.equal(tr('dezembro de 2026'), 'December 2026')
})

test('inglês: frases emendadas são traduzidas por pedaço', () => {
  assert.equal(tr('Libere a câmera, digite seu nome para continuar.'), 'Allow the camera, enter your name to continue.')
})

test('inglês: o que já está em inglês, nome de carta e texto de carta não mudam', () => {
  const cards = JSON.parse(fs.readFileSync(new URL('../fixtures/deckCards.json', import.meta.url), 'utf8')) as unknown
  const texts: string[] = []
  const walk = (x: unknown): void => {
    if (typeof x === 'string') texts.push(x)
    else if (x && typeof x === 'object') Object.values(x).forEach(walk)
  }
  walk(cards)
  assert.ok(texts.length > 200)
  for (const t of texts) assert.equal(tr(t), t)
  for (const v of Object.values(dict)) {
    const t = v.replace(/\{\d?\}/g, '7')
    assert.equal(tr(t), t)
  }
})

test('inglês: todo trecho variável da tradução existe no original', () => {
  for (const [k, v] of Object.entries(dict)) {
    const n = k.match(/\{n?\}/g)?.length ?? 0
    const named = [...v.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1]))
    assert.ok(Math.max(0, ...named) <= n && (v.match(/\{\}/g)?.length ?? 0) <= n, k)
    assert.ok(!(named.length && v.includes('{}')), `${k}: use {} ou {1}, não os dois`)
  }
})

test('celular: o texto fala em tocar e segurar, não em clicar e passar o mouse', () => {
  assert.equal(touchWords('Clique numa carta e depois clique no alvo.', false), 'Toque numa carta e depois toque no alvo.')
  assert.equal(touchWords('Clique adiciona · botão direito tira', false).startsWith('Toque'), true)
  assert.equal(touchWords('Duplo clique joga a carta', false), 'Tocar duas vezes joga a carta')
  assert.equal(touchWords('Mude aqui ou, ao clicar em "Salvar", guarde uma cópia', false), 'Mude aqui ou, ao tocar em "Salvar", guarde uma cópia')
  assert.equal(touchWords('Passe o mouse (no celular, segure) para ler', false), 'Segure para ler')
  assert.equal(touchWords('Click the card, then hover over it', true), 'Tap the card, then hold it')
  assert.equal(touchWords('Meus decks', false), 'Meus decks')
})
