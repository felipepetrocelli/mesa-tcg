import assert from 'node:assert/strict'
import test from 'node:test'
import { LEVELS, readOutbound, sampleFrom, slowNow, VideoHealth, type Sample } from '../../src/features/online/videoHealth.ts'

const good: Sample = { src: 30, fps: 30, limit: 'none', loss: 0, kbps: 8000 }
const weak: Sample = { src: 30, fps: 13, limit: 'bandwidth', loss: 0, kbps: 1400 }
const feed = (h: VideoHealth, s: Sample, n: number) => {
  for (let i = 0; i < n; i++) h.push(s)
}

test('vídeo lento: separa internet, computador e câmera', () => {
  assert.equal(slowNow(good), null)
  assert.equal(slowNow(weak), 'net')
  assert.equal(slowNow({ ...good, loss: 0.12 }), 'net')
  assert.equal(slowNow({ ...good, fps: 14, limit: 'cpu' }), 'pc')
  // Partida com o Will: 17 quadros estáveis, tudo o que a câmera entrega é enviado.
  assert.equal(slowNow({ ...good, src: 17, fps: 17 }), 'cam')
  // Câmera de 24 ou 25 quadros é normal; navegador que não informa a câmera não acusa ninguém.
  assert.equal(slowNow({ ...good, src: 24, fps: 24 }), null)
  assert.equal(slowNow({ fps: 17 }), null)
})

test('internet fraca: desce a resolução, avisa, e volta ao Full HD quando melhora', () => {
  const h = new VideoHealth()
  feed(h, good, 5)
  h.push(weak)
  assert.equal(h.level, 0, 'uma medição ruim não basta')
  h.push(weak)
  assert.deepEqual([h.level, h.cause], [1, 'net'])
  feed(h, { ...good, kbps: 1500 }, 12)
  assert.deepEqual([h.level, h.cause], [1, 'net'], 'sem folga, continua reduzido e avisando')
  feed(h, good, 12)
  assert.equal(h.level, 0)
  feed(h, good, 8)
  assert.equal(h.cause, null)
})

test('muito ruim: não passa do último degrau', () => {
  const h = new VideoHealth()
  feed(h, weak, 50)
  assert.equal(h.level, LEVELS.length - 1)
})

test('subiu e travou de novo: espera mais para tentar outra vez', () => {
  const h = new VideoHealth()
  const untilUp = () => {
    let n = 0
    while (h.level > 0) {
      h.push(good)
      assert.ok(++n < 1000)
    }
    return n
  }
  feed(h, weak, 2)
  const first = untilUp()
  feed(h, weak, 4)
  assert.equal(h.level, 1)
  assert.ok(untilUp() > first * 1.5)
})

test('câmera lenta: avisa sem mexer na resolução, e o aviso sai quando ela melhora', () => {
  const h = new VideoHealth()
  feed(h, { ...good, src: 17, fps: 17 }, 6)
  assert.deepEqual([h.level, h.cause], [0, 'cam'])
  feed(h, good, 6)
  assert.equal(h.cause, null)
})

test('leitura das estatísticas do navegador', () => {
  const at = (t: number, frames: number) =>
    readOutbound(
      [
        { type: 'outbound-rtp', kind: 'audio', framesSent: 999 },
        { type: 'outbound-rtp', kind: 'video', framesSent: frames, qualityLimitationReason: 'bandwidth' },
        { type: 'media-source', kind: 'video', frames: frames * 2 },
        { type: 'remote-inbound-rtp', kind: 'video', fractionLost: 0.1 },
        { type: 'candidate-pair', nominated: true, state: 'succeeded', availableOutgoingBitrate: 1_500_000 },
      ],
      t,
    )
  assert.deepEqual(sampleFrom(at(0, 0), at(2000, 26)), { src: 26, fps: 13, limit: 'bandwidth', loss: 0.1, kbps: 1500 })
  assert.equal(sampleFrom(null, at(0, 0)), null)
  assert.equal(sampleFrom(at(0, 50), at(2000, 3)), null, 'chamada nova: contagem recomeça')
})
