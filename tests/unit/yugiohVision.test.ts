import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import sharp from 'sharp'
import type { Img, Quad } from '../../src/features/camera/vision.ts'
import { YGO_ART, YGO_RATIO } from '../../src/games/yugioh/art.ts'
import { yugioh } from '../../src/games/yugioh/index.ts'

// Reconhecimento de Yu-Gi-Oh!: o índice de public/yugioh e o código do worker.
// Nenhuma foto de carta entra no repositório (docs/yugioh.md): as cartas da mesa são desenhos feitos aqui, somados ao índice de verdade.
;(globalThis as unknown as { self: object }).self = { postMessage() {} }
const W = await import('../../src/features/camera/recog.ts')
const V = await import('../../src/features/camera/vision.ts')

const LEN = 264, CW = 158, CH = Math.round(CW * YGO_RATIO)
const J = JSON.parse(readFileSync('public/yugioh/index.json', 'utf8')) as { ids: string; cards: string }
const ids = J.ids.split(','), cards = J.cards.split(',').map(Number)
const feats = new Int8Array(new Uint8Array(readFileSync('public/yugioh/index.bin')).buffer)

let seed = 5
const rnd = (n: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647) * n
const blobs = (w: number, h: number, n: number, light: number) =>
  Array.from({ length: n }, () => `<ellipse cx="${rnd(w)}" cy="${rnd(h)}" rx="${w * (0.08 + rnd(0.25))}" ry="${h * (0.08 + rnd(0.25))}" fill="hsl(${rnd(360)},${40 + rnd(50)}%,${light - 25 + rnd(50)}%)"/>`).join('')
/** Carta inventada: moldura igual para todas, só a ilustração muda. */
const drawCard = () => {
  const [x0, y0, x1, y1] = YGO_ART, w = (x1 - x0) * CW, h = (y1 - y0) * CH
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}"><rect width="${CW}" height="${CH}" fill="#33261c"/><rect x="5" y="5" width="${CW - 10}" height="${CH - 10}" fill="#b5713a"/><rect x="12" y="${CH * 0.75}" width="${CW - 24}" height="${CH * 0.2}" fill="#efe2cf"/><svg x="${x0 * CW}" y="${y0 * CH}" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${rnd(360)},50%,30%)"/>${blobs(w, h, 14, 50)}</svg></svg>`)).png().toBuffer()
}
const raw = async (b: Buffer): Promise<Img> => {
  const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
}
const Q: Quad = [{ x: 0, y: 0 }, { x: CW, y: 0 }, { x: CW, y: CH }, { x: 0, y: CH }]
const drawn = await Promise.all(Array.from({ length: 8 }, drawCard))
const mine = drawn.map((_, i) => `ygo:t${i}`)
const all = new Int8Array(feats.length + drawn.length * LEN)
all.set(feats)
for (const [i, b] of drawn.entries()) all.set(V.quantize(V.artFeature(await raw(b), Q, YGO_ART)), feats.length + i * LEN)

/** Mesa 1920x1080: em pé, deitadas (defesa) e de cabeça para baixo. */
async function table(mat: string): Promise<Img> {
  const top = await Promise.all(
    drawn.map(async (b, i) => {
      const input = await sharp(b).rotate([0, 90, 180, -4, 94, 3, 270, 176][i], { background: '#0000' }).png().toBuffer()
      const m = await sharp(input).metadata()
      return { input, left: Math.round(280 + (i % 4) * 440 - m.width / 2), top: Math.round(280 + Math.floor(i / 4) * 480 - m.height / 2) }
    }),
  )
  const flat = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${mat}</svg>`)).composite(top).png().toBuffer()
  return raw(await sharp(flat).blur(1).png().toBuffer())
}
const read = async (im: Img) => {
  const small = await raw(await sharp(Buffer.from(im.data), { raw: { width: im.width, height: im.height, channels: 4 } }).resize(1280).png().toBuffer())
  return W.recognizeFrame(small, im).filter((r) => !r.weak && r.top[0].score >= 0.7).map((r) => r.top[0].id).sort()
}

test('índice: tamanhos batem, só cartas do catálogo e o verso como "não é carta"', () => {
  const cat = JSON.parse(readFileSync('public/yugioh/cards.json', 'utf8')) as { cards: [string][] }
  const have = new Set(cat.cards.map((c) => `ygo:${c[0]}`))
  assert.equal(feats.length, ids.length * LEN)
  assert.equal(cards.length, ids.length)
  assert.deepEqual(ids.filter((id) => !have.has(id)), [W.NOT_CARD])
  assert.ok(new Set(ids).size > have.size - 20)
  assert.ok(cards.every((back, i) => back >= 0 && cards[i - back] === 0))
  // Carta sem foto no banco vinha com a foto do verso: toda carta virada para baixo era lida como ela.
  const at = ids.indexOf(W.NOT_CARD) * LEN
  for (let i = 0; i < ids.length; i++) {
    if (i * LEN === at) continue
    let s = 0
    for (let k = 0; k < LEN; k++) s += feats[at + k] * feats[i * LEN + k]
    assert.ok(s / 400 ** 2 < 0.9, ids[i])
  }
})

test('lê cartas em pé, deitadas e de cabeça para baixo, no playmat liso e no desenhado', async () => {
  W.setIndex([...ids, ...mine], all, undefined, [...cards, ...mine.map(() => 0)])
  W.setArtForTest(yugioh.artWindow!, yugioh.cardRatio)
  assert.deepEqual(await read(await table('<rect width="100%" height="100%" fill="#26313f"/>')), mine)
  const waves = Array.from({ length: 26 }, (_, i) => `<path d="M0 ${i * 45} Q 480 ${i * 45 - 120} 960 ${i * 45} T 1920 ${i * 45}" stroke="hsl(${260 + i * 3},25%,${i % 2 ? 35 : 78}%)" stroke-width="22" fill="none"/>`).join('')
  assert.deepEqual(await read(await table(`<rect width="100%" height="100%" fill="#b9a9c4"/>${waves}`)), mine)
})
