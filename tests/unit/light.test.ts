import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkLight, LIGHT_H as H, LIGHT_W as W } from '../../src/features/camera/light.ts'

// Aviso de luz ruim, em mesas desenhadas aqui (as medidas foram ajustadas com fotos de mesas de verdade).
type Paint = (x: number, y: number) => number[]
/** Playmat com desenho: manchas claras e escuras da mesma cor, sempre iguais. */
const art: Paint = (x, y) => {
  const v = 0.72 + 0.13 * Math.sin(x / 5 + Math.sin(y / 9) * 2) + 0.12 * Math.sin(y / 4 + x / 13)
  return [205 * v, 180 * v, 200 * v]
}
const shot = (paint: Paint) => {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...paint(x, y), 255], (y * W + x) * 4)
  return checkLight({ data, width: W, height: H }).map((p) => p.kind)
}
/** Luz de cada ponto: 1 no claro, `k` na sombra, com a borda esfumada. */
const soft = (d: number, k: number) => k + (1 - k) / (1 + Math.exp(-d / 2))
const lit = (paint: Paint, k: (x: number, y: number) => number): Paint => (x, y) => paint(x, y).map((v) => v * k(x, y))
const spot = (paint: Paint, cx: number, cy: number): Paint => (x, y) => (Math.hypot((x - cx) / 11, (y - cy) / 7) < 1 ? [255, 255, 255] : paint(x, y))

test('luz boa: nenhum aviso, com playmat desenhado, liso ou preto com cartas', () => {
  assert.deepEqual(shot(art), [])
  assert.deepEqual(shot(() => [150, 150, 155]), [])
  // fileira de cartas claras num playmat preto
  assert.deepEqual(shot((x, y) => (y > 20 && y < 65 && x > 60 && x < 250 && x % 40 < 34 ? art(x, y) : [42, 43, 46])), [])
})

test('sombra atravessando a mesa', () => {
  assert.deepEqual(shot(lit(art, (x) => soft(170 - x, 0.5))), ['shadow'])
  assert.deepEqual(shot(lit(art, (_, y) => soft(95 - y, 0.5))), ['shadow'])
  assert.deepEqual(shot(lit(art, (x, y) => soft((x - y * 0.5 - 100) * 0.9, 0.5))), ['shadow'])
  assert.deepEqual(shot(lit(art, (x) => soft(170 - x, 0.85))), [], 'sombra fraca não atrapalha')
})

test('fim do playmat numa mesa lisa e escura não é sombra', () => {
  assert.deepEqual(shot((x, y) => (y < 125 ? art(x, y) : [82, 72, 80])), [])
})

test('reflexo numa carta avisa; no deck de DON!!, que o app não lê, não', () => {
  assert.deepEqual(shot(spot(art, 0.39 * W, 0.62 * H)), ['glare'])
  assert.deepEqual(shot(spot(art, 0.08 * W, 0.8 * H)), [])
})

test('mesa escura e imagem estourada', () => {
  assert.deepEqual(shot(lit(art, () => 0.3)), ['dark'])
  assert.deepEqual(shot(() => [250, 250, 250]), ['bright'])
})
