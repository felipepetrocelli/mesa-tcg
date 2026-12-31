// Monta o índice de reconhecimento de um jogo: baixa as fotos, tira a impressão digital de cada uma e grava <out>.json e <out>.bin.
// Formato (lido pelo recog.worker): json = { v: versão do .bin, ids: 'a,b,c', groups: '0,0,1', cards: '0,0,1' }, bin = int8, FEAT_LEN por foto. Uma carta pode ter várias fotos (repita o id).
// Só baixa o que ainda não está no índice.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import { buildBigIndex, writeBigIndex } from '../../src/features/camera/bigIndex.ts'
import { warpCard, feature, quantize, FEAT_LEN, type Quad, type Win } from '../../src/features/camera/vision.ts'

/** Impressões com o mesmo desenho (promo com carimbo, reimpressão): empatam sempre, então contam como a mesma carta na hora de medir a folga. */
const ALIKE = 0.97
const Q: Quad = [{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 335 }, { x: 0, y: 335 }]

/** `card`: o que identifica a carta (nome); só fotos da mesma carta são juntadas em `groups`. `keepDir`: guarda as fotos reduzidas, para testes, e usa as que já estão lá. `win`: parte da carta que o índice olha. */
export async function buildIndex(out: string, items: { id: string; url: string; card: string }[], keepDir?: string, win?: Win) {
  mkdirSync(dirname(out), { recursive: true })
  if (keepDir) mkdirSync(keepDir, { recursive: true })
  const key = (x: { id: string }, n: number) => (n ? `${x.id}#${n}` : x.id)
  const nth = new Map<string, number>()
  const want = items.map((x) => {
    const n = nth.get(x.id) ?? 0
    nth.set(x.id, n + 1)
    return { ...x, key: key(x, n) }
  })
  const feats = new Map<string, Int8Array>()
  if (existsSync(`${out}.json`)) {
    const seen = new Map<string, number>()
    const bin = new Int8Array(new Uint8Array(readFileSync(`${out}.bin`)).buffer)
    ;(JSON.parse(readFileSync(`${out}.json`, 'utf8')) as { ids: string }).ids.split(',').forEach((id, i) => {
      const n = seen.get(id) ?? 0
      seen.set(id, n + 1)
      feats.set(key({ id }, n), bin.slice(i * FEAT_LEN, (i + 1) * FEAT_LEN))
    })
  }
  const todo = want.filter((x) => !feats.has(x.key))
  console.log(want.length, 'fotos,', todo.length, 'para baixar')
  const fail: string[] = []
  let done = 0
  async function one(x: (typeof want)[number]) {
    for (let t = 0; t < 3; t++)
      try {
        const kept = keepDir && join(keepDir, `${x.key.replace(/[^\w.-]/g, '~')}.jpg`)
        let photo: Buffer
        if (kept && existsSync(kept)) photo = readFileSync(kept)
        else {
          const r = await fetch(x.url, { headers: { 'User-Agent': 'PlaymatLive/1.0', Accept: 'image/*' } })
          if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error(String(r.status))
          photo = await sharp(Buffer.from(await r.arrayBuffer())).resize(240, 335, { fit: 'fill' }).flatten().jpeg({ quality: 88 }).toBuffer()
          if (kept) writeFileSync(kept, photo)
        }
        const data = await sharp(photo).ensureAlpha().raw().toBuffer()
        feats.set(x.key, quantize(feature(warpCard({ data: new Uint8ClampedArray(data), width: 240, height: 335 }, Q, undefined, win))))
        return
      } catch (e) {
        if (t === 2 || String(e).includes('404')) return void fail.push(x.key)
        await new Promise((ok) => setTimeout(ok, 1500 * (t + 1)))
      }
  }
  let next = 0
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < todo.length) {
        await one(todo[next++])
        if (++done % 500 === 0) console.log(done)
      }
    }),
  )
  const got = want.filter((x) => feats.has(x.key))
  const bin = new Int8Array(got.length * FEAT_LEN)
  got.forEach((x, i) => bin.set(feats.get(x.key)!, i * FEAT_LEN))
  const group = got.map((_, i) => i)
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])))
  const norm = got.map((_, i) => Math.hypot(...bin.subarray(i * FEAT_LEN, (i + 1) * FEAT_LEN)))
  const byCard = new Map<string, number[]>()
  got.forEach((x, i) => byCard.set(x.card, [...(byCard.get(x.card) ?? []), i]))
  // Só junta fotos da mesma carta: duas cartas diferentes e parecidas continuam sendo uma dúvida.
  for (const list of byCard.values())
    for (const i of list)
      for (const j of list) {
        if (j <= i) continue
        let s = 0
        for (let k = 0; k < FEAT_LEN; k++) s += bin[i * FEAT_LEN + k] * bin[j * FEAT_LEN + k]
        if (s / (norm[i] * norm[j]) > ALIKE) group[Math.max(root(i), root(j))] = Math.min(root(i), root(j))
      }
  writeFileSync(`${out}.bin`, new Uint8Array(bin.buffer))
  // groups: quantas posições atrás está a primeira foto do grupo (0 = é ela mesma); cards: a primeira da mesma carta, com qualquer desenho.
  writeFileSync(`${out}.json`, JSON.stringify({ v: createHash('sha256').update(new Uint8Array(bin.buffer)).digest('hex').slice(0, 10), ids: got.map((x) => x.id).join(','), groups: got.map((_, i) => i - root(i)).join(','), cards: got.map((x, i) => i - byCard.get(x.card)![0]).join(',') }))
  console.log(got.length, 'no índice;', got.filter((_, i) => root(i) !== i).length, 'repetem o desenho de outra; sem foto:', fail.length, fail.slice(0, 40).join(' '))
}

/** Grava em `out` a versão compacta (bigIndex.ts) do índice `raw`, para jogo com dezenas de milhares de fotos. `win` é o mesmo do `buildIndex`. */
export function compactIndex(raw: string, out: string, win?: Win) {
  mkdirSync(dirname(out), { recursive: true })
  const bin = new Uint8Array(writeBigIndex(buildBigIndex(new Int8Array(new Uint8Array(readFileSync(`${raw}.bin`)).buffer), FEAT_LEN)))
  writeFileSync(`${out}.bin`, bin)
  writeFileSync(`${out}.json`, JSON.stringify({ ...JSON.parse(readFileSync(`${raw}.json`, 'utf8')), v: createHash('sha256').update(bin).digest('hex').slice(0, 10), big: true, win }))
  console.log((bin.length / 1e6).toFixed(1), 'MB')
}
