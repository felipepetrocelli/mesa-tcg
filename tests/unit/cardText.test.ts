// Tradução do texto das cartas: todas saem em português, sem perder número, nome ou tipo.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { cardTextPt, condTextPt, translateCard } from '../../src/features/decks/cardText'

const cards = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8')) as Record<string, (string | null)[]>
const texts = Object.entries(cards).flatMap(([id, ts]) => ts.filter((t): t is string => !!t && t !== '-').map((t) => [id, t] as const))

test('todas as cartas têm o texto inteiro em português', () => {
  const missed = texts.flatMap(([id, t]) => translateCard(t).missed.map((m) => `${id}: ${m}`))
  assert.deepEqual(missed, [])
})

test('a tradução mantém tipos, nomes, atributos e palavras-chave', () => {
  const list = (t: string) => (t.replace(/＜/g, '<').replace(/＞/g, '>').match(/\{[^}]*\}|"[^"]*"|<[^>]*>|\[(?:Blocker|Rush|Double Attack|Banish|Unblockable|Trigger|Counter|DON!! x\d)\]/g) ?? []).sort()
  for (const [id, t] of texts) assert.deepEqual(list(cardTextPt(t)), list(t), id)
})

test('a tradução mantém custo, poder e quantidades', () => {
  // "your 1 active Leader" vira "seu Líder ativo"; explicações entre parênteses são fixas.
  const nums = (t: string) =>
    (t.replace(/\([^)]*\)/g, '').replace(/your 1 (?=active Leader|Leader)/g, 'your ').replace(/\[(?!DON)[^\]]*\]|\{[^}]*\}|"[^"]*"/g, '').match(/\d+/g) ?? []).sort()
  // Frases em que o português repete ou dispensa o "1".
  const free = new Set(['EB04-011', 'OP07-075', 'OP10-098', 'OP11-092'])
  for (const [id, t] of texts) if (!free.has(id)) assert.deepEqual(nums(cardTextPt(t)), nums(t), `${id}: ${cardTextPt(t)}`)
})

test('não sobra marca interna nem pontuação dobrada', () => {
  for (const [id, t] of texts) assert.doesNotMatch(cardTextPt(t).replace(/\[[^\]]*\]/g, '[]'), /[«»#@?]|undefined|,,| ,| {2}/, id)
})

test('exemplos', () => {
  const ex: [string, string][] = [
    ['[Counter] If you have 2 or less Life cards, up to 1 of your opponent\'s active Characters cannot attack during this turn.', '[Counter] Se você tiver 2 ou menos cartas de Vida, até 1 dos Personagens ativos do oponente não pode atacar durante este turno.'],
    ['[On Play] You may trash 1 card from your hand: K.O. up to 1 of your opponent\'s Characters with a cost of 5 or less.', '[Ao jogar] Você pode descartar 1 carta da sua mão: Nocauteie até 1 dos Personagens do oponente com custo 5 ou menos.'],
    ['[On Play] Add up to 1 DON!! card from your DON!! deck and rest it.', '[Ao jogar] Adicione até 1 DON!! do seu deck de DON!! e descanse esse DON!!.'],
    ['[On Play] Return up to 1 Character with a cost of 8 or less and up to 1 Character with a cost of 3 or less to the owner\'s hand.', '[Ao jogar] Devolva até 1 Personagem com custo 8 ou menos e até 1 Personagem com custo 3 ou menos à mão do dono.'],
    ['[Activate: Main] [Once Per Turn] Up to 1 of your [Monkey.D.Luffy] cards gains +2000 power during this turn.', '[Ativar: Principal] [Uma vez por turno] Até 1 das suas cartas [Monkey.D.Luffy] ganha +2000 de poder durante este turno.'],
  ]
  for (const [en, pt] of ex) assert.equal(cardTextPt(en), pt)
  assert.equal(condTextPt('your Leader is [Nami]'), 'seu Líder for [Nami]')
})

test('frase desconhecida aparece inteira em inglês, e o resto em português', () => {
  assert.equal(cardTextPt('[On Play] Draw 1 card. Sing a song with your opponent.'), '[Ao jogar] Compre 1 carta. Sing a song with your opponent.')
})
