/// <reference lib="webworker" />
import featsData from '../data/cardFeats.json'
import { detectCards, warpCard, feature, flipQuad, rotQuad, type Img, type Quad } from './vision'

const FEAT_LEN: number = featsData.featLen
const bin = atob(featsData.feats)
const feats = new Int8Array(bin.length)
for (let i = 0; i < bin.length; i++) feats[i] = (bin.charCodeAt(i) << 24) >> 24
const COUNT = feats.length / FEAT_LEN

export type RecogResult = {
  quad: Quad
  landscape: boolean
  top: { i: number; score: number }[]
}

function match(f: Float32Array) {
  let b1 = -1, s1 = -Infinity, b2 = -1, s2 = -Infinity, b3 = -1, s3 = -Infinity
  for (let i = 0; i < COUNT; i++) {
    let s = 0
    const o = i * FEAT_LEN
    for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]
    if (s > s1) { b3 = b2; s3 = s2; b2 = b1; s2 = s1; b1 = i; s1 = s }
    else if (s > s2) { b3 = b2; s3 = s2; b2 = i; s2 = s }
    else if (s > s3) { b3 = i; s3 = s }
  }
  return [
    { i: b1, score: s1 / 400 },
    { i: b2, score: s2 / 400 },
    { i: b3, score: s3 / 400 },
  ]
}

function pixels(bmp: ImageBitmap, w: number, h: number): Img {
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h)
  return { data: d.data, width: w, height: h }
}

self.onmessage = (e: MessageEvent<{ bmp: ImageBitmap; id: number }>) => {
  const { bmp, id } = e.data
  const full = pixels(bmp, bmp.width, bmp.height)
  const sw = Math.min(1280, bmp.width)
  const sh = Math.round((bmp.height * sw) / bmp.width)
  const small = sw === bmp.width ? full : pixels(bmp, sw, sh)
  bmp.close()
  const sc = full.width / small.width
  const out: RecogResult[] = []
  for (const d of detectCards(small)) {
    const q = d.quad.map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad
    const cands = d.landscape ? [rotQuad(q), flipQuad(rotQuad(q)), q, flipQuad(q)] : [q, flipQuad(q)]
    let best: ReturnType<typeof match> | null = null
    for (const c of cands) {
      const m = match(feature(warpCard(full, c, 0.05)))
      if (!best || m[0].score > best[0].score) best = m
    }
    out.push({ quad: q, landscape: d.landscape, top: best! })
  }
  ;(self as unknown as Worker).postMessage({ id, results: out, count: COUNT })
}
