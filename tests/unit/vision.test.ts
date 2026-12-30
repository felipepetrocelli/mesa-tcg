import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Img } from '../../src/features/camera/vision.ts'

// Reconhecimento pela câmera (o mesmo código do worker), numa mesa desenhada aqui.
;(globalThis as unknown as { self: object }).self = { postMessage() {} }
const W = await import('../../src/features/camera/recog.worker.ts')

const ids = (JSON.parse(readFileSync('src/data/cardPaths.json', 'utf8')) as { ids: string }).ids.split(',')
const F = JSON.parse(readFileSync('src/data/cardFeats.json', 'utf8')) as { featLen: number; feats: string }
const feats = new Int8Array(Uint8Array.from(Buffer.from(F.feats, 'base64')).buffer)

const CW = 128, CH = 179
const mat = (): Img => {
  const data = new Uint8ClampedArray(1280 * 720 * 4)
  for (let i = 0; i < 1280 * 720; i++) data.set([42, 48, 54, 255], i * 4)
  return { data, width: 1280, height: 720 }
}
/** Desenha a carta do índice (as cores médias que o app guarda dela). */
function card(im: Img, id: string, x0: number, y0: number) {
  const o = ids.indexOf(id) * F.featLen
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      const c = (Math.floor((y / CH) * 11) * 8 + Math.floor((x / CW) * 8)) * 3
      const edge = x < 4 || y < 4 || x >= CW - 4 || y >= CH - 4
      for (let k = 0; k < 3; k++) im.data[((y0 + y) * im.width + x0 + x) * 4 + k] = edge ? 230 : 150 + feats[o + c + k] * 1.6
    }
}
/** Faixa de luz lisa, mais clara de um lado: sem carta nenhuma. */
function glare(im: Img, x0: number, y0: number, w: number, h: number) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) im.data[((y0 + y) * im.width + x0 + x) * 4 + k] += 100 - (14 * x) / w
}
const A = 'OP17-119', B = 'OP18-092', C = 'EB05-047'
const table = () => {
  const im = mat()
  card(im, A, 200, 100)
  card(im, B, 500, 100)
  card(im, C, 800, 100)
  return im
}
const seen = (im: Img) => W.recognizeFrame(im, im).filter((r) => r.top[0].score >= 0.7).map((r) => r.top[0].id.split('_')[0]).sort()

test('acha as cartas da mesa', () => assert.deepEqual(seen(table()), [C, A, B].sort()))

test('playmat vazio com reflexo não vira carta', () => {
  for (const [w, h] of [[2 * CH, Math.round(CW * 0.75)], [CW, CH], [2 * CW, CH]]) {
    const im = table()
    glare(im, 300, 420, w, h)
    assert.equal(W.recognizeFrame(im, im).length, 3, `faixa ${w}x${h}: ${W.recognizeFrame(im, im).map((r) => r.top[0].id + ' ' + r.top[0].score.toFixed(2))}`)
  }
})

test('foto do playmat tirada com carta na mesa não esconde a carta', () => {
  const ref = mat()
  card(ref, A, 200, 100)
  W.setBgRefForTest(ref)
  assert.deepEqual(seen(table()), [C, A, B].sort())
  W.setBgRefForTest(null)
})

test('DON!! marcado pelo jogador deixa de ser lido, e as outras cartas continuam', () => {
  const im = table()
  const don = W.recognizeFrame(im, im).find((r) => r.top[0].id.startsWith(B))!
  W.setLearnedForTest([{ id: W.NOT_CARD, feat: don.feat }])
  assert.deepEqual(seen(im), [W.NOT_CARD, C, A].sort())
  W.setLearnedForTest([])
})

test('com a lista do deck do oponente, leitura fraca (DON!!, verso) não conta como carta', () => {
  const im = mat()
  card(im, A, 200, 100)
  card(im, B, 500, 100)
  // Um DON!!: colorido, mas sem ser nenhuma carta.
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) for (let k = 0; k < 3; k++) im.data[((100 + y) * 1280 + 800 + x) * 4 + k] = 150 + 90 * Math.sin(x / 9 + k) * Math.cos(y / 13 - k)
  W.setPreferForTest([A, B])
  const r = W.recognizeFrame(im, im)
  W.setPreferForTest([])
  assert.equal(r.length, 3)
  assert.deepEqual(r.filter((x) => !x.weak).map((x) => x.top[0].id.split('_')[0]).sort(), [A, B].sort())
})

/** Playmat com desenho: manchas de cor e traços escuros por toda a mesa. */
const drawnMat = (): Img => {
  const im = mat()
  for (let y = 0; y < 720; y++)
    for (let x = 0; x < 1280; x++) {
      const line = Math.abs(Math.sin(x / 37 + Math.sin(y / 53) * 3) + Math.cos(y / 41 + Math.sin(x / 71) * 2)) < 0.12
      const wash = 40 * Math.sin(x / 160 + y / 90)
      const c = line ? [50, 35, 60] : [185 + wash, 160 + wash / 2, 195 - wash]
      im.data.set([...c, 255], (y * 1280 + x) * 4)
    }
  return im
}
/** Põe a carta torta (graus) com o centro em cx, cy. */
function tilted(im: Img, id: string, cx: number, cy: number, deg: number) {
  const one = mat()
  card(one, id, 0, 0)
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180)
  for (let y = -130; y < 130; y++)
    for (let x = -130; x < 130; x++) {
      const u = Math.round(x * c + y * s + CW / 2), v = Math.round(-x * s + y * c + CH / 2)
      if (u < 0 || v < 0 || u >= CW || v >= CH) continue
      const k = (v * 1280 + u) * 4
      im.data.set(one.data.subarray(k, k + 4), ((cy + y) * 1280 + cx + x) * 4)
    }
}

test('playmat com desenho: acha cartas retas, tortas e deitadas, e nada quando está vazio', () => {
  const im = drawnMat()
  assert.equal(W.recognizeFrame(im, im).filter((r) => !r.weak).length, 0)
  tilted(im, A, 250, 200, 0)
  tilted(im, B, 550, 220, 13)
  tilted(im, C, 900, 200, -17)
  tilted(im, A, 400, 520, 90)
  // Duas leituras: a segunda já usa o tamanho de carta achado na primeira.
  for (let i = 0; i < 2; i++) {
    const r = W.recognizeFrame(im, im).filter((x) => !x.weak)
    assert.deepEqual(r.map((x) => x.top[0].id.split('_')[0]).sort(), [A, A, B, C].sort())
    assert.equal(r.filter((x) => x.landscape).length, 1)
  }
})

test('playmat com desenho: mesa parada não procura de novo, e o que muda na mesa aparece na leitura', () => {
  W.forgetForTest()
  const good = (im: Img) => W.recognizeFrame(im, im).filter((x) => !x.weak).map((x) => x.top[0].id.split('_')[0]).sort()
  const mesa = (...cards: [string, number][]) => {
    const im = drawnMat()
    for (const [id, x] of cards) tilted(im, id, x, 220, 0)
    return im
  }
  const three = mesa([A, 250], [B, 550], [C, 900])
  const timed = (im: Img) => {
    const t = performance.now()
    assert.deepEqual(good(im), [A, B, C].sort())
    return performance.now() - t
  }
  const first = timed(three)
  const again = timed(three)
  assert.ok(again < first / 3, `quadro igual: ${again.toFixed(0)} ms, primeira leitura: ${first.toFixed(0)} ms`)
  // A câmera clareou sozinha: continua valendo.
  const light = { ...three, data: three.data.map((v, i) => (i % 4 === 3 ? v : v * 1.05)) }
  assert.deepEqual(good(light), [A, B, C].sort())
  // Saiu uma carta, entrou outra no lugar, saiu tudo.
  assert.deepEqual(good(mesa([A, 250], [C, 900])), [A, C].sort())
  assert.deepEqual(good(mesa([A, 250], [B, 900])), [A, B].sort())
  assert.deepEqual(good(mesa()), [])
  assert.deepEqual(good(three), [A, B, C].sort())
  // A mesa do oponente e a minha não se misturam.
  assert.equal(W.recognizeFrame(mesa(), mesa(), 'mine').filter((x) => !x.weak).length, 0)
  W.forgetForTest()
})
