/** Índice compacto para jogos com muitas artes (src/features/camera/bigIndex.ts). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBigIndex, readBigIndex, rowFeat, topK, writeBigIndex, type Hit } from '../../src/features/camera/bigIndex.ts'
import { FEAT_LEN, normFeat, quantize } from '../../src/features/camera/vision.ts'
import { seeded } from '../../src/features/game/sim.ts'

const COUNT = 600
const rnd = seeded(5)
/** Vetores com estrutura, como os das cartas: 40 "desenhos" combinados e um pouco de detalhe próprio. */
const shapes = Array.from({ length: 40 }, () => Float32Array.from({ length: FEAT_LEN }, () => rnd() - 0.5))
const art = () => {
  const f = Float32Array.from({ length: FEAT_LEN }, () => (rnd() - 0.5) * 0.3)
  shapes.forEach((s, n) => {
    const w = (rnd() - 0.5) / (1 + n / 10)
    for (let j = 0; j < FEAT_LEN; j++) f[j] += w * s[j]
  })
  return normFeat(f)
}
const arts = Array.from({ length: COUNT }, art)
const feats = new Int8Array(COUNT * FEAT_LEN)
arts.forEach((f, r) => feats.set(quantize(f), r * FEAT_LEN))
const photo = (r: number) => normFeat(arts[r].map((v) => v + (rnd() - 0.5) * 0.08))

const dot = (f: Float32Array, v: Int8Array, o: number) => {
  let s = 0
  for (let j = 0; j < FEAT_LEN; j++) s += f[j] * v[o + j]
  return s / 400
}
const brute = (f: Float32Array, k: number): Hit[] =>
  arts.map((_, row) => ({ row, score: dot(f, feats, row * FEAT_LEN) })).sort((a, b) => b.score - a.score).slice(0, k)
const rows = (h: Hit[]) => h.map((x) => x.row)

const ix = buildBigIndex(feats, FEAT_LEN)
const file = writeBigIndex(ix)

test('ida e volta do arquivo: mesmos dados e mesma busca', () => {
  const back = readBigIndex(file)
  assert.deepEqual(back, ix)
  assert.equal(back.count, COUNT)
  const f = photo(3)
  assert.deepEqual(topK(back, f, 8), topK(ix, f, 8))
})

test('50 mil artes cabem em 5 MB', () => {
  const fixed = file.byteLength - COUNT * ix.dims
  assert.ok(fixed + 50_000 * ix.dims <= 5_000_000)
})

test('arquivo inválido, de outra versão, cortado ou com sobra é recusado', () => {
  const changed = (at: number, v: number) => {
    const b = file.slice(0)
    new Uint8Array(b)[at] = v
    return b
  }
  assert.throws(() => readBigIndex(new ArrayBuffer(0)), /incompleto/)
  assert.throws(() => readBigIndex(new TextEncoder().encode('<!doctype html><title>404</title>').buffer as ArrayBuffer), /não é um arquivo/)
  assert.throws(() => readBigIndex(changed(4, 99)), /versão 99/)
  assert.throws(() => readBigIndex(changed(8, 0)), /cabeçalho/)
  assert.throws(() => readBigIndex(file.slice(0, file.byteLength - 1)), /incompleto/)
  const longer = new Uint8Array(file.byteLength + 4)
  longer.set(new Uint8Array(file))
  assert.throws(() => readBigIndex(longer.buffer), /sobra/)
})

test('com todas as dimensões, topK dá as mesmas cartas e notas da força bruta', () => {
  const full = buildBigIndex(feats, FEAT_LEN, { dims: FEAT_LEN })
  for (let r = 0; r < 40; r++) {
    const f = photo(r), a = brute(f, 5), b = topK(full, f, 5, { sieve: COUNT })
    assert.equal(b[0].row, a[0].row)
    b.forEach((h, i) => {
      assert.ok(Math.abs(h.score - a[i].score) < 0.01, `nota ${h.score} x ${a[i].score}`)
      assert.ok(Math.abs(h.score - dot(f, feats, h.row * FEAT_LEN)) < 0.01)
    })
  }
})

test('no formato compacto a 1ª carta é a da força bruta, com nota parecida', () => {
  for (let r = 0; r < COUNT; r += 5) {
    const f = photo(r), a = brute(f, 1)[0], b = topK(ix, f, 8)
    assert.equal(b[0].row, a.row)
    assert.ok(Math.abs(b[0].score - a.score) < 0.08, `nota ${b[0].score} x ${a.score}`)
  }
})

test('a peneira não troca o resultado e devolve em ordem', () => {
  for (let r = 0; r < 60; r++) {
    const f = photo(r), h = topK(ix, f, 8, { sieve: 100 })
    assert.equal(h.length, 8)
    assert.deepEqual(h[0], topK(ix, f, 8, { sieve: COUNT })[0])
    assert.ok(h.every((x, i) => !i || h[i - 1].score >= x.score))
  }
})

test('bônus: soma na nota e a carta do deck não se perde na peneira', () => {
  const f = photo(10)
  const all = topK(ix, f, COUNT, { sieve: COUNT })
  assert.equal(all.length, COUNT)
  const last = all[COUNT - 1]
  // A menos parecida de todas nunca passaria numa peneira de 8.
  const h = topK(ix, f, 8, { sieve: 8, bonus: new Map([[last.row, 3]]) })
  assert.equal(h[0].row, last.row)
  assert.ok(Math.abs(h[0].score - last.score - 3) < 1e-5)
  assert.equal(new Set(rows(h)).size, h.length)
  // Bônus zero não muda nada; posição que não existe é ignorada.
  assert.deepEqual(topK(ix, f, 8, { sieve: COUNT, bonus: new Map([[all[2].row, 0], [COUNT + 5, 9]]) }), all.slice(0, 8))
})

test('artes da mesma carta contam uma vez só', () => {
  const f = photo(10)
  const group = Int32Array.from({ length: COUNT }, (_, r) => r % 50)
  const h = topK(ix, f, 8, { group, sieve: COUNT })
  assert.equal(new Set(h.map((x) => group[x.row])).size, 8)
  const seen = new Set<number>()
  const want = topK(ix, f, COUNT, { sieve: COUNT }).filter((x) => !seen.has(group[x.row]) && seen.add(group[x.row])).slice(0, 8)
  assert.deepEqual(h, want)
})

test('rowFeat devolve a arte no formato de hoje, com a mesma nota', () => {
  const f = photo(20)
  for (const h of topK(ix, f, 8)) assert.ok(Math.abs(dot(f, rowFeat(ix, h.row), 0) - h.score) < 0.01)
  assert.throws(() => rowFeat(ix, COUNT), /posição/)
})
