import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import sharp from 'sharp'
import { readBigIndex, rowFeat } from '../../src/features/camera/bigIndex.ts'
import { FEAT_H, FEAT_LEN, FEAT_W, type Img, type Win } from '../../src/features/camera/vision.ts'

// Reconhecimento de Magic: o índice de public/magic e o mesmo código do worker.
// Sem fotos no repositório: a ilustração de cada carta é pintada de volta a partir da impressão digital que está no índice.
;(globalThis as unknown as { self: object }).self = { postMessage() {} }
const W = await import('../../src/features/camera/recog.ts')

const J = JSON.parse(readFileSync('public/magic/index.json', 'utf8')) as { ids: string; groups: string; cards: string; win: Win; big: boolean }
const ids = J.ids.split(','), groups = J.groups.split(',').map(Number), cards = J.cards.split(',').map(Number)
const big = readBigIndex(new Uint8Array(readFileSync('public/magic/index.bin')).buffer)
W.setIndex(ids, big, groups, cards, J.win)
const CW = 240, CH = 335
const cardAt = (i: number) => i - cards[i]
const cardOf = (id: string) => cardAt(ids.indexOf(id))

/** Carta de mentira: borda preta, moldura, a ilustração borrada da linha `row` do índice e a caixa de texto. */
async function fake(row: number, w: number, h: number, deg: number) {
  const f = rowFeat(big, row), peak = Math.max(...f.map(Math.abs)), px = Buffer.alloc(f.length)
  f.forEach((v, i) => (px[i] = Math.round(128 + (v / peak) * 120)))
  const [x0, y0, x1, y1] = J.win, aw = Math.round((x1 - x0) * CW), ah = Math.round((y1 - y0) * CH)
  const art = await sharp(px, { raw: { width: FEAT_W, height: FEAT_H, channels: 3 } }).resize(aw, ah, { fit: 'fill', kernel: 'nearest' }).png().toBuffer()
  const lines = Array.from({ length: 6 }, (_, i) => `<rect x="24" y="${212 + i * 16}" width="${180 - (i % 3) * 30}" height="4" fill="#333"/>`).join('')
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}"><rect width="100%" height="100%" rx="10" fill="#111"/><rect x="10" y="10" width="220" height="308" fill="#8d8a80"/><rect x="16" y="202" width="208" height="106" fill="#ddd8c8"/>${lines}</svg>`)
  const card = await sharp(frame).composite([{ input: art, left: Math.round(x0 * CW), top: Math.round(y0 * CH) }]).png().toBuffer()
  return sharp(card).resize(w, h, { fit: 'fill' }).ensureAlpha().rotate(deg, { background: '#0000' }).png().toBuffer({ resolveWithObject: true })
}
async function table(rows: number[], bg: string): Promise<Img> {
  const put = await Promise.all(
    rows.map(async (row, i) => {
      const { data, info } = await fake(row, 112, 156, [-6, 4, 90, 0, 184, 8][i % 6])
      return { input: data, left: 200 + (i % 3) * 380 - (info.width >> 1), top: 190 + Math.floor(i / 3) * 330 - (info.height >> 1) }
    }),
  )
  const flat = await sharp({ create: { width: 1280, height: 720, channels: 3, background: bg } }).composite(put).png().toBuffer()
  const data = await sharp(flat).blur(0.8).ensureAlpha().raw().toBuffer()
  return { data: new Uint8ClampedArray(data), width: 1280, height: 720 }
}
const read = (im: Img) => W.recognizeFrame(im, im).filter((r) => !r.weak && r.top[0].score >= 0.7).map((r) => cardOf(r.top[0].id)).sort((a, b) => a - b)

test('índice de Magic: compacto, só da ilustração e com os tamanhos certos', () => {
  assert.ok(J.big && J.win.length === 4)
  assert.equal(big.count, ids.length)
  assert.equal(groups.length, ids.length)
  assert.equal(cards.length, ids.length)
  assert.ok(ids.every((id) => /^mtg:[0-9a-f]{32}$/.test(id)))
  assert.ok(readFileSync('public/magic/index.bin').length < 25e6)
})

const ROWS = [1200, 9000, 17500, 26000, 35500, 47000]
for (const [name, bg] of [['claro', '#8a7f70'], ['escuro, quase da cor da borda', '#23272c']])
  test(`lê as cartas em playmat ${name}, tortas, viradas e de cabeça para baixo`, async () => {
    const im = await table(ROWS, bg)
    assert.deepEqual(read(im), ROWS.map(cardAt).sort((a, b) => a - b))
  })

test('carta que não está no índice não vira outra carta', async () => {
  const out = new Set(ROWS.map(cardAt))
  const keep = ids.map((_, i) => i).filter((i) => i % 6 === 0 && !out.has(cardAt(i)))
  const some = new Int8Array(keep.length * FEAT_LEN)
  keep.forEach((row, n) => some.set(rowFeat(big, row), n * FEAT_LEN))
  W.setIndex(keep.map((i) => ids[i]), some, keep.map(() => 0), keep.map(() => 0), J.win)
  const im = await table(ROWS, '#8a7f70')
  assert.deepEqual(read(im), [])
})
