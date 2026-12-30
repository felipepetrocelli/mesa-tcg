import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import sharp from 'sharp'
import type { Img, Quad } from '../../src/features/camera/vision.ts'

// Reconhecimento de Pokémon: o índice de public/pokemon e o mesmo código do worker, numa mesa montada aqui com fotos pequenas.
type Reply = { id?: number; results?: { top: { id: string }[]; weak?: boolean }[] }
const replies: Reply[] = []
const self = { postMessage: (m: Reply) => void replies.push(m), onmessage: null as unknown as (e: { data: object }) => void }
;(globalThis as unknown as { self: object }).self = self
const W = await import('../../src/features/camera/recog.ts')

const json = readFileSync('public/pokemon/index.json')
const bin = readFileSync('public/pokemon/index.bin')
const J = JSON.parse(json.toString()) as { ids: string; groups: string; cards: string }
const ids = J.ids.split(','), groups = J.groups.split(',').map(Number), cards = J.cards.split(',').map(Number)
const feats = new Int8Array(new Uint8Array(bin).buffer)
const LEN = 264

const SHOWN = ['sv1-196', 'sv3pt5-6', 'swsh1-1', 'sve-2', 'sv4pt5-132', 'me1-95', 'swshp-SWSH001']
/** Mesa 1280x720 lisa, com as cartas um pouco tortas, luz desigual, desfoque e ruído. */
async function table(list: string[]): Promise<Img> {
  const CW = 112, CH = 156, shade = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g"><stop offset="0" stop-opacity="0"/><stop offset="1" stop-opacity=".25"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/></svg>')
  const top = await Promise.all(
    list.map(async (id, i) => {
      const deg = [-7, 4, 0, 9, -3, 184, 6][i % 7]
      const input = await sharp(`tests/unit/fixtures/pokemon/${id}.jpg`).resize(CW, CH, { fit: 'fill' }).ensureAlpha().rotate(deg, { background: '#0000' }).png().toBuffer()
      return { input, left: 70 + (i % 4) * 300, top: 90 + Math.floor(i / 4) * 300 }
    }),
  )
  const flat = await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#2b3138' } }).composite([...top, { input: shade }]).png().toBuffer()
  const { data } = await sharp(flat).blur(0.9).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let seed = 7
  for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = Math.max(0, Math.min(255, data[i] + ((seed = (seed * 16807) % 2147483647) % 13) - 6))
  return { data: new Uint8ClampedArray(data), width: 1280, height: 720 }
}
const read = (im: Img) => W.recognizeFrame(im, im).filter((r) => !r.weak && r.top[0].score >= 0.7).map((r) => r.top[0].id).sort()
const faceOf = (id: string) => ids[ids.indexOf(id) - groups[ids.indexOf(id)]]

test('índice de Pokémon: tamanhos batem e desenho repetido só entre a mesma carta', () => {
  assert.equal(feats.length, ids.length * LEN)
  assert.equal(groups.length, ids.length)
  assert.equal(cards.length, ids.length)
  assert.ok(groups.every((g, i) => i - cards[i] === i - g - cards[i - g]))
})

test('quadro que chega antes do índice espera por ele', async () => {
  const im = await table(SHOWN)
  Object.assign(globalThis, {
    OffscreenCanvas: class {
      getContext = () => ({ drawImage() {}, getImageData: () => im })
    },
    fetch: async (url: string) => new Response(new Uint8Array(url.includes('.json') ? json : bin)),
  })
  self.onmessage({ data: { type: 'prefer', ids: ['sv1-196'], side: 'opp' } })
  self.onmessage({ data: { type: 'frame', bmp: { width: 1280, height: 720, close() {} }, id: 5, side: 'opp' } })
  assert.equal(replies.length, 0)
  self.onmessage({ data: { type: 'index', url: 'https://site/pokemon/index' } })
  for (let i = 0; i < 200 && !replies.length; i++) await new Promise((ok) => setTimeout(ok, 50))
  assert.equal(replies[0]?.id, 5)
  assert.ok(replies[0].results!.some((r) => r.top[0].id === 'sv1-196'))
})

test('lê as cartas da mesa, com e sem a lista do deck', async () => {
  const im = await table(SHOWN)
  W.setIndex(ids, feats, groups, cards)
  for (const deck of [[], SHOWN]) {
    W.setPreferForTest(deck)
    assert.deepEqual(read(im).map(faceOf).sort(), SHOWN.map(faceOf).sort())
  }
})

test('impressões com o mesmo desenho: vale a do deck; sem lista, a mais nova', async () => {
  const im = await table(['sv1-196'])
  const same = ids.filter((id) => faceOf(id) === faceOf('sv1-196'))
  assert.ok(same.length > 1)
  W.setPreferForTest([])
  assert.deepEqual(read(im), [same.at(-1)])
  for (const id of same) {
    W.setPreferForTest([id], same)
    assert.deepEqual(read(im), [id])
  }
  // A 2ª opção é outro desenho: a folga não some por causa das reimpressões.
  const [r] = W.recognizeFrame(im, im)
  assert.notEqual(faceOf(r.top[1].id), faceOf(r.top[0].id))
  W.setPreferForTest([])
})

test('carta fora do índice não vira outra carta', async () => {
  // Sem a energia: tirando a de Fogo, a de Luta é quase igual.
  const old = SHOWN.filter((id) => id !== 'sve-2')
  const im = await table(old)
  const out = new Set(old.map((id) => ids[ids.indexOf(id) - cards[ids.indexOf(id)]]))
  const keep = ids.map((_, i) => i).filter((i) => !out.has(ids[i - cards[i]]))
  const at = new Map(keep.map((i, n) => [i, n]))
  const cut = new Int8Array(keep.length * LEN)
  keep.forEach((i, n) => cut.set(feats.subarray(i * LEN, (i + 1) * LEN), n * LEN))
  W.setIndex(keep.map((i) => ids[i]), cut, keep.map((i, n) => n - at.get(i - groups[i])!), keep.map((i, n) => n - at.get(i - cards[i])!))
  assert.deepEqual(read(im), [])
})

test('carta antiga do deck, indexada no aparelho, é lida', async () => {
  const V = await import('../../src/features/camera/vision.ts')
  const im = await table(['me1-95'])
  const data = await sharp('tests/unit/fixtures/pokemon/me1-95.jpg').ensureAlpha().raw().toBuffer()
  const q: Quad = [{ x: 0, y: 0 }, { x: 170, y: 0 }, { x: 170, y: 237 }, { x: 0, y: 237 }]
  W.setIndex([], new Int8Array(0))
  self.onmessage({ data: { type: 'extra', entries: [{ id: 'xy1-1', feat: Array.from(V.quantize(V.feature(V.warpCard({ data, width: 170, height: 237 }, q)))) }] } })
  assert.deepEqual(read(im), ['xy1-1'])
})
