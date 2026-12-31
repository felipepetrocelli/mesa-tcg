/**
 * Laboratório do índice compacto (src/features/camera/bigIndex.ts): tamanho, tempo por busca e concordância com a força bruta.
 * Uso: npx tsx scripts/big-index-lab.ts [quantidade=50000] [varrer]
 * Com `varrer`, compara também outras quantidades de dimensões e tamanhos de peneira (uns 10 minutos).
 *
 * ATENÇÃO: É SIMULAÇÃO. Só os vetores de src/data/cardFeats.json (cartas de One Piece) são de cartas de verdade.
 * - A base cresce até 50 mil misturando duas cartas reais (às vezes espelhadas). Não são artes de Magic.
 * - "moldura" imita o Magic: borda e metade de baixo quase iguais entre as cartas, só a janela da arte muda.
 * - As "fotos" são os próprios vetores estragados (recorte deslocado, gama, luz torta, reflexo e ruído) na grade 8x11,
 *   não quadros de câmera. Quando houver imagens reais do Magic, repita a medição com elas antes de confiar nos limiares.
 */
import { readFileSync } from 'node:fs'
import { DEFAULT_SIEVE, buildBigIndex, readBigIndex, topK, writeBigIndex, type BigIndex } from '../src/features/camera/bigIndex.ts'
import { FEAT_H, FEAT_LEN, FEAT_W, normFeat, quantize } from '../src/features/camera/vision.ts'

const TOTAL = Number(process.argv[2] ?? 50000)
const SWEEP = process.argv.includes('varrer')
const QUERIES = 500
const K = 8 // o recog.worker.ts pede as 8 melhores

let seed = 7
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const pick = <T>(v: T[]) => v[Math.floor(rnd() * v.length)]
const cell = (x: number, y: number) => (y * FEAT_W + x) * 3

const json = JSON.parse(readFileSync(new URL('../src/data/cardFeats.json', import.meta.url), 'utf8')) as { featLen: number; feats: string }
const ids = (JSON.parse(readFileSync(new URL('../src/data/cardPaths.json', import.meta.url), 'utf8')) as { ids: string }).ids.split(',')
if (json.featLen !== FEAT_LEN) throw new Error('cardFeats.json com outro tamanho de vetor')
const raw = new Int8Array(Buffer.from(json.feats, 'base64'))
const cards = ids.map((id, i) => ({ id: id.split('_')[0], f: normFeat(Float32Array.from(raw.subarray(i * FEAT_LEN, (i + 1) * FEAT_LEN))) }))
for (let i = cards.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1))
  ;[cards[i], cards[j]] = [cards[j], cards[i]]
}

const mirror = (f: Float32Array) => {
  const o = new Float32Array(FEAT_LEN)
  for (let y = 0; y < FEAT_H; y++) for (let x = 0; x < FEAT_W; x++) for (let c = 0; c < 3; c++) o[cell(x, y) + c] = f[cell(FEAT_W - 1 - x, y) + c]
  return o
}
const mix = (a: Float32Array, b: Float32Array) => {
  const w = 0.35 + 0.3 * rnd()
  const x = rnd() < 0.5 ? mirror(a) : a, y = rnd() < 0.5 ? mirror(b) : b
  return normFeat(x.map((v, i) => w * v + (1 - w) * y[i]))
}
const framed = (f: Float32Array, frame: Float32Array) => {
  const o = f.slice()
  for (let y = 0; y < FEAT_H; y++)
    for (let x = 0; x < FEAT_W; x++)
      if (y < 1 || y > 5 || x < 1 || x > FEAT_W - 2) for (let c = 0; c < 3; c++) o[cell(x, y) + c] = 0.85 * frame[cell(x, y) + c] + 0.15 * f[cell(x, y) + c]
  return normFeat(o)
}

/** Estraga o vetor como a câmera faria. s = 1 é uma foto ruim. */
function photo(f: Float32Array, s: number): Float32Array {
  const dx = gauss() * 0.22 * s, dy = gauss() * 0.22 * s, zx = 1 + gauss() * 0.03 * s, zy = 1 + gauss() * 0.03 * s
  const gamma = Math.exp(gauss() * 0.25 * s), tx = gauss() * 0.03 * s, ty = gauss() * 0.03 * s
  const gx = rnd() * FEAT_W, gy = rnd() * FEAT_H, glare = rnd() * 0.45 * s
  const o = new Float32Array(FEAT_LEN)
  // Média 0 e norma 1 → cor aproximada (desvio de 45 em volta de 120).
  const lum = (x: number, y: number, c: number) => Math.min(1, Math.max(1 / 255, (f[cell(x, y) + c] * Math.sqrt(FEAT_LEN) * 45 + 120) / 255))
  for (let y = 0; y < FEAT_H; y++)
    for (let x = 0; x < FEAT_W; x++) {
      const px = Math.min(FEAT_W - 1, Math.max(0, (x - 3.5) * zx + 3.5 + dx)), py = Math.min(FEAT_H - 1, Math.max(0, (y - 5) * zy + 5 + dy))
      const x0 = Math.min(FEAT_W - 2, Math.floor(px)), y0 = Math.min(FEAT_H - 2, Math.floor(py)), fx = px - x0, fy = py - y0
      const shine = glare * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / 3)
      for (let c = 0; c < 3; c++) {
        const v = (lum(x0, y0, c) * (1 - fx) + lum(x0 + 1, y0, c) * fx) * (1 - fy) + (lum(x0, y0 + 1, c) * (1 - fx) + lum(x0 + 1, y0 + 1, c) * fx) * fy
        o[cell(x, y) + c] = Math.min(1, Math.max(0, v ** gamma * (1 + tx * (x - 3.5) + ty * (y - 5)) + shine + gauss() * 0.04 * s))
      }
    }
  return normFeat(o)
}
/** Manchas suaves de cor: um playmat com desenho, sem carta nenhuma. */
function playmat(): Float32Array {
  const spots = Array.from({ length: 6 }, () => ({ x: rnd() * FEAT_W, y: rnd() * FEAT_H, r: 3 + rnd() * 12, c: [gauss(), gauss(), gauss()] }))
  const o = new Float32Array(FEAT_LEN)
  for (let y = 0; y < FEAT_H; y++) for (let x = 0; x < FEAT_W; x++) for (const s of spots) for (let c = 0; c < 3; c++) o[cell(x, y) + c] += s.c[c] * Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / s.r)
  return normFeat(o)
}

type Hit = { row: number; score: number }
/** A conta de hoje: todas as cartas, 264 dimensões, uma vaga por carta. */
function brute(f: Float32Array, feats: Int8Array, group: Int32Array, bonus?: Map<number, number>): Hit[] {
  const best: Hit[] = []
  for (let r = 0, o = 0; r < group.length; r++, o += FEAT_LEN) {
    let s = 0
    for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]
    const score = s / 400 + (bonus?.get(r) ?? 0)
    if (best.length === K && score <= best[K - 1].score) continue
    const i = best.findIndex((b) => group[b.row] === group[r])
    if (i >= 0) {
      if (best[i].score >= score) continue
      best.splice(i, 1)
    }
    best.push({ row: r, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > K) best.pop()
  }
  return best
}
const pct = (n: number, of = QUERIES) => `${((100 * n) / of).toFixed(1)}%`
const lead = (h: Hit[]) => h[0].score - h[1].score
/** As réguas do app: carta certa sozinha (finderMode) e nota mínima (SURE). */
const certain = (h: Hit[]) => h[0].score >= 0.85 && lead(h) >= 0.15
const sure = (h: Hit[]) => h[0].score >= 0.76

function ms(run: (i: number) => void, n: number) {
  for (let i = 0; i < Math.min(30, n); i++) run(i)
  const t = performance.now()
  for (let i = 0; i < n; i++) run(i)
  return (performance.now() - t) / n
}

function scenario(name: string, total: number, frames: boolean, sweep: boolean) {
  // 500 cartas reais ficam fora do índice e das misturas: são as "cartas que o app não conhece".
  // As fotografadas também não entram nas misturas, senão a base teria "meias cópias" delas, coisa que não existe de verdade.
  const outside = cards.slice(0, QUERIES), known = cards.slice(QUERIES), parents = cards.slice(2 * QUERIES)
  const frame = Array.from({ length: 6 }, (_, i) => cards[600 + i].f)
  const dress = (f: Float32Array) => (frames ? framed(f, pick(frame)) : f)
  const group = new Int32Array(total), feats = new Int8Array(total * FEAT_LEN)
  const groups = new Map<string, number>()
  for (let r = 0; r < total; r++) {
    const real = known[r]
    feats.set(quantize(dress(real ? real.f : mix(pick(parents).f, pick(parents).f))), r * FEAT_LEN)
    const g = real ? real.id : `mistura${r}`
    if (!groups.has(g)) groups.set(g, groups.size)
    group[r] = groups.get(g)!
  }
  const rowF = (r: number) => normFeat(Float32Array.from(feats.subarray(r * FEAT_LEN, (r + 1) * FEAT_LEN)))
  const inGroup = new Set(known.map((c) => c.id))
  const stranger = outside.filter((c) => !inGroup.has(c.id))
  const sets: Record<string, Float32Array[]> = {
    'foto boa': Array.from({ length: QUERIES }, (_, r) => photo(rowF(r), 0.5)),
    'foto ruim': Array.from({ length: QUERIES }, (_, r) => photo(rowF(r), 1)),
    'carta de fora': Array.from({ length: QUERIES }, (_, i) => photo(dress(stranger[i % stranger.length].f), 0.7)),
    playmat: Array.from({ length: QUERIES }, playmat),
  }
  console.log(`\n=== ${name}: ${total} artes (${Math.min(total, known.length)} reais) ===`)
  const truth = Object.fromEntries(Object.entries(sets).map(([k, qs]) => [k, qs.map((q) => brute(q, feats, group))]))
  const q0 = sets['foto boa']
  console.log(`força bruta: ${((total * FEAT_LEN) / 1e6).toFixed(2)} MB, ${ms((i) => brute(q0[i], feats, group), 60).toFixed(2)} ms por busca`)

  const report = (ix: BigIndex, sieve: number, detail: boolean) => {
    const t = ms((i) => topK(ix, q0[i % QUERIES], K, { group, sieve }), 300)
    const parts: string[] = []
    for (const [k, qs] of Object.entries(sets)) {
      const T = truth[k], isCard = k.startsWith('foto')
      const E = qs.map((q) => topK(ix, q, K, { group, sieve }))
      const same = E.filter((e, i) => group[e[0].row] === group[T[i][0].row]).length
      if (!detail) {
        parts.push(`${k} ${pct(same)}`)
        continue
      }
      const full = qs.map((q) => topK(ix, q, K, { group, sieve: Infinity }))
      const lost = E.filter((e, i) => e[0].row !== full[i][0].row).length
      const d = E.map((e, i) => e[0].score - T[i][0].score)
      const mean = d.reduce((a, b) => a + b, 0) / QUERIES, sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / QUERIES)
      const right = (h: Hit[], i: number) => isCard && group[h[0].row] === group[i]
      const both = (fn: (h: Hit[], i: number) => boolean) => `${T.filter(fn).length} → ${E.filter(fn).length}`
      console.log(
        `  ${k}: mesma 1ª ${pct(same)} (peneira perdeu ${lost}); nota ${mean >= 0 ? '+' : ''}${mean.toFixed(3)} ± ${sd.toFixed(3)}, maior alta ${Math.max(...d).toFixed(3)}\n` +
          `     bruta → índice, em ${QUERIES}: ` +
          (isCard ? `1ª é a carta ${both(right)}; ` : '') +
          `nota ≥ 0,76 errada ${both((h, i) => sure(h) && !right(h, i))}; "certeza" ${isCard ? `certa ${both((h, i) => certain(h) && right(h, i))}, ` : ''}errada ${both((h, i) => certain(h) && !right(h, i))}`,
      )
    }
    if (!detail) console.log(`  ${String(ix.dims).padStart(3)} dims, peneira ${ix.coarse}d/${sieve}: ${(writeBigIndex(ix).byteLength / 1e6).toFixed(2)} MB, ${t.toFixed(2)} ms | mesma 1ª: ${parts.join(', ')}`)
    else console.log(`  tempo ${t.toFixed(2)} ms por busca (320 buscas = ${(t * 320).toFixed(0)} ms)`)
  }
  if (sweep) {
    for (const dims of [64, 80, 96, 128]) report(buildBigIndex(feats, FEAT_LEN, { dims }), Infinity, false)
    for (const coarse of [16, 24, 32]) {
      const ix = buildBigIndex(feats, FEAT_LEN, { coarse })
      for (const sieve of [100, 200, 400, 1000]) report(ix, sieve, false)
    }
  }
  const t = performance.now()
  const built = buildBigIndex(feats, FEAT_LEN)
  const made = performance.now() - t
  const file = writeBigIndex(built)
  const t2 = performance.now()
  const ix = readBigIndex(file)
  console.log(`padrão (${ix.dims} dims, peneira ${ix.coarse}d/${DEFAULT_SIEVE}): arquivo ${(file.byteLength / 1e6).toFixed(2)} MB; gerar ${(made / 1000).toFixed(1)} s; ler ${(performance.now() - t2).toFixed(1)} ms`)
  report(ix, DEFAULT_SIEVE, true)

  // Lista do deck: 100 artes com o bônus de hoje (0,05), sendo a carta fotografada uma delas.
  let same = 0, right = 0, bruteRight = 0
  sets['foto ruim'].forEach((q, r) => {
    const bonus = new Map([[r, 0.05]])
    while (bonus.size < 100) bonus.set(Math.floor(rnd() * total), 0.05)
    const a = brute(q, feats, group, bonus), b = topK(ix, q, K, { group, bonus })
    if (group[a[0].row] === group[b[0].row]) same++
    if (group[a[0].row] === group[r]) bruteRight++
    if (group[b[0].row] === group[r]) right++
  })
  console.log(`  com a lista do deck (foto ruim): mesma 1ª ${pct(same)}; 1ª é a carta ${bruteRight} → ${right}`)
}

scenario('só cartas reais', cards.length - QUERIES, false, false)
scenario('misturas', TOTAL, false, SWEEP)
scenario('misturas com moldura de Magic', TOTAL, true, SWEEP)
