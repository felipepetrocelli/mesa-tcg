/**
 * Índice compacto para jogos com dezenas de milhares de artes (Magic).
 * Em vez da impressão digital inteira (264 bytes por carta), guarda só a projeção dela nas direções em que
 * as cartas mais diferem entre si (PCA), em int8: 96 bytes por carta, ~4,9 MB para 50 mil artes.
 * A busca tem duas etapas: uma peneira com as primeiras dimensões e a conta completa só nas que passaram.
 *
 * Sem tela e sem dependências: o mesmo código roda no navegador (ler e buscar) e no Node (gerar o arquivo).
 * O índice só conhece a POSIÇÃO de cada arte; os nomes ficam em outro arquivo, na mesma ordem.
 */

/** Escala da impressão digital int8 (a mesma de quantize() em vision.ts). */
const FEAT_SCALE = 400
/** "PMBI" lido como número (little-endian). */
const MAGIC = 0x49424d50
export const BIG_INDEX_VERSION = 1
const HEADER = 16
const BASE_SCALE = 32767

export const DEFAULT_DIMS = 96
export const DEFAULT_COARSE = 32
/** Quantas artes passam da peneira para a conta completa. */
export const DEFAULT_SIEVE = 400

export type BigIndex = {
  /** Quantidade de artes. */
  count: number
  /** Tamanho da impressão digital de entrada (264). */
  featLen: number
  /** Dimensões guardadas por arte. */
  dims: number
  /** Quantas delas a peneira usa. */
  coarse: number
  /** Quanto vale 1 unidade do int8 em cada dimensão. */
  scales: Float32Array
  /** Base da projeção, uma dimensão após a outra (int16, 32767 = 1). */
  base: Int16Array
  /** Primeiras dimensões de cada arte (peneira), juntas para a leitura ser rápida. */
  head: Int8Array
  /** As outras dimensões. */
  tail: Int8Array
}

export type Hit = { row: number; score: number }

export type TopKOptions = {
  /** Bônus por posição (lista do deck). Essas artes nunca caem na peneira. */
  bonus?: ReadonlyMap<number, number>
  /** Número da carta de cada posição: artes da mesma carta contam uma vez só (fica a melhor). */
  group?: ArrayLike<number>
  /** Quantas passam da peneira; igual ou maior que count = compara com todas. */
  sieve?: number
}

// ---------- Gerar (Node) ----------

/** Autovetores de uma matriz simétrica n x n (Jacobi), do maior para o menor autovalor. Um por linha. */
function eigenvectors(a: Float64Array, n: number): Float64Array {
  const v = new Float64Array(n * n)
  for (let i = 0; i < n; i++) v[i * n + i] = 1
  let total = 0
  for (let i = 0; i < a.length; i++) total += a[i] * a[i]
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p * n + q] ** 2
    if (off <= total * 1e-18) break
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q]
        if (Math.abs(apq) < 1e-300) continue
        const th = (a[q * n + q] - a[p * n + p]) / (2 * apq)
        const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1))
        const c = 1 / Math.sqrt(t * t + 1), s = t * c
        for (let i = 0; i < n; i++) {
          const x = a[i * n + p], y = a[i * n + q]
          a[i * n + p] = c * x - s * y
          a[i * n + q] = s * x + c * y
        }
        for (let i = 0; i < n; i++) {
          const x = a[p * n + i], y = a[q * n + i]
          a[p * n + i] = c * x - s * y
          a[q * n + i] = s * x + c * y
          const vx = v[p * n + i], vy = v[q * n + i]
          v[p * n + i] = c * vx - s * vy
          v[q * n + i] = s * vx + c * vy
        }
      }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => a[q * n + q] - a[p * n + p])
  const out = new Float64Array(n * n)
  order.forEach((p, i) => out.set(v.subarray(p * n, p * n + n), i * n))
  return out
}

/**
 * Monta o índice a partir das impressões digitais int8 (as de quantize(), uma após a outra).
 * Pesado (alguns segundos com 50 mil): é para o script que gera o arquivo, não para o navegador.
 */
export function buildBigIndex(feats: Int8Array, featLen: number, opts: { dims?: number; coarse?: number } = {}): BigIndex {
  const dims = opts.dims ?? Math.min(DEFAULT_DIMS, featLen)
  const coarse = opts.coarse ?? Math.min(DEFAULT_COARSE, dims)
  const count = feats.length / featLen
  if (!Number.isInteger(count) || count < 1) throw new Error('Índice: as impressões digitais não fecham com o tamanho informado')
  if (!(Number.isInteger(dims) && dims >= 1 && dims <= featLen && Number.isInteger(coarse) && coarse >= 1 && coarse <= dims)) throw new Error('Índice: dimensões inválidas')
  // Sem tirar a média: o que é comum a todas (moldura) vira a 1ª direção, e o produto continua comparável ao cosseno.
  const cov = new Float64Array(featLen * featLen)
  for (let r = 0; r < count; r++) {
    const o = r * featLen
    for (let i = 0; i < featLen; i++) {
      const x = feats[o + i]
      if (x) for (let j = i; j < featLen; j++) cov[i * featLen + j] += x * feats[o + j]
    }
  }
  for (let i = 0; i < featLen; i++) for (let j = 0; j < i; j++) cov[i * featLen + j] = cov[j * featLen + i]
  const vec = eigenvectors(cov, featLen)
  const base = new Int16Array(dims * featLen)
  for (let i = 0; i < base.length; i++) base[i] = Math.round(vec[i] * BASE_SCALE)

  const proj = new Float32Array(count * dims)
  const scales = new Float32Array(dims)
  for (let r = 0; r < count; r++) {
    const o = r * featLen, p = r * dims
    let full = 0, kept = 0
    for (let j = 0; j < featLen; j++) full += feats[o + j] ** 2
    for (let d = 0; d < dims; d++) {
      let s = 0
      for (let j = 0; j < featLen; j++) s += base[d * featLen + j] * feats[o + j]
      s /= BASE_SCALE
      proj[p + d] = s
      kept += s * s
    }
    // Devolve à carta o tamanho que ela perdeu na projeção. Só à carta: fazer o mesmo com o que a câmera vê
    // aumentaria a nota do que não é carta (playmat), que é justamente quem mais perde na projeção.
    const k = kept > 0 ? Math.sqrt(full / kept) / FEAT_SCALE : 0
    for (let d = 0; d < dims; d++) {
      proj[p + d] *= k
      scales[d] = Math.max(scales[d], Math.abs(proj[p + d]) / 127)
    }
  }
  const rest = dims - coarse
  const head = new Int8Array(count * coarse), tail = new Int8Array(count * rest)
  for (let r = 0; r < count; r++)
    for (let d = 0; d < dims; d++) {
      const q = scales[d] ? Math.max(-127, Math.min(127, Math.round(proj[r * dims + d] / scales[d]))) : 0
      if (d < coarse) head[r * coarse + d] = q
      else tail[r * rest + d - coarse] = q
    }
  return { count, featLen, dims, coarse, scales, base, head, tail }
}

// ---------- Arquivo ----------

const fileSize = (count: number, featLen: number, dims: number) => HEADER + dims * 4 + dims * featLen * 2 + count * dims

/**
 * Arquivo (little-endian): "PMBI", versão u16, featLen u16, dims u16, coarse u16, count u32;
 * depois scales (f32), base (i16), head e tail (i8).
 */
export function writeBigIndex(ix: BigIndex): ArrayBuffer {
  const { count, featLen, dims, coarse } = ix
  const buf = new ArrayBuffer(fileSize(count, featLen, dims))
  const h = new DataView(buf)
  h.setUint32(0, MAGIC, true)
  h.setUint16(4, BIG_INDEX_VERSION, true)
  h.setUint16(6, featLen, true)
  h.setUint16(8, dims, true)
  h.setUint16(10, coarse, true)
  h.setUint32(12, count, true)
  let o = HEADER
  new Float32Array(buf, o, dims).set(ix.scales)
  o += dims * 4
  new Int16Array(buf, o, dims * featLen).set(ix.base)
  o += dims * featLen * 2
  new Int8Array(buf, o, count * coarse).set(ix.head)
  o += count * coarse
  new Int8Array(buf, o, count * (dims - coarse)).set(ix.tail)
  return buf
}

/** Lê o arquivo sem copiar nada (o índice aponta para dentro do buffer). Arquivo estranho, de outra versão ou cortado dá erro. */
export function readBigIndex(buf: ArrayBuffer): BigIndex {
  if (buf.byteLength < HEADER) throw new Error('Índice de cartas: arquivo incompleto')
  const h = new DataView(buf)
  if (h.getUint32(0, true) !== MAGIC) throw new Error('Índice de cartas: não é um arquivo de índice')
  const version = h.getUint16(4, true)
  if (version !== BIG_INDEX_VERSION) throw new Error(`Índice de cartas: versão ${version} não suportada`)
  const featLen = h.getUint16(6, true), dims = h.getUint16(8, true), coarse = h.getUint16(10, true), count = h.getUint32(12, true)
  if (!count || !dims || dims > featLen || !coarse || coarse > dims) throw new Error('Índice de cartas: cabeçalho inválido')
  if (buf.byteLength !== fileSize(count, featLen, dims)) throw new Error('Índice de cartas: arquivo incompleto ou com sobra')
  let o = HEADER
  const scales = new Float32Array(buf, o, dims)
  if (!scales.every((s) => Number.isFinite(s) && s >= 0)) throw new Error('Índice de cartas: escalas inválidas')
  o += dims * 4
  const base = new Int16Array(buf, o, dims * featLen)
  o += dims * featLen * 2
  const head = new Int8Array(buf, o, count * coarse)
  o += count * coarse
  return { count, featLen, dims, coarse, scales, base, head, tail: new Int8Array(buf, o, count * (dims - coarse)) }
}

// ---------- Buscar ----------

/** Leva a impressão digital da câmera (float, norma 1) para as dimensões do índice, já na escala do int8. */
function project(ix: BigIndex, f: ArrayLike<number>): Float32Array {
  const { dims, featLen, base, scales } = ix
  if (f.length !== featLen) throw new Error('Índice de cartas: impressão digital de outro tamanho')
  const q = new Float32Array(dims)
  for (let d = 0, o = 0; d < dims; d++, o += featLen) {
    let s = 0
    for (let j = 0; j < featLen; j++) s += base[o + j] * f[j]
    q[d] = (s / BASE_SCALE) * scales[d]
  }
  return q
}

/** Faixas do histograma que acha a nota de corte da peneira sem ordenar tudo (notas de -2 a 2). */
const BINS = 4096
const hist = new Uint32Array(BINS)
let scratch = new Float32Array(0)

/**
 * As k artes mais parecidas, da melhor para a pior. score está na escala do cosseno de hoje
 * (dot()/400 em recog.worker.ts), somado ao bônus.
 */
export function topK(ix: BigIndex, f: ArrayLike<number>, k: number, opts: TopKOptions = {}): Hit[] {
  const { count, dims, coarse, head, tail } = ix
  const { bonus, group } = opts
  const sieve = Math.max(k, opts.sieve ?? DEFAULT_SIEVE)
  if (k < 1) return []
  const q = project(ix, f)
  const rest = dims - coarse
  if (scratch.length < count) scratch = new Float32Array(count)
  const part = scratch
  const all = sieve >= count
  if (!all) hist.fill(0)
  for (let r = 0, o = 0; r < count; r++, o += coarse) {
    // Quatro somas em paralelo: cerca de 20% mais rápido que uma só.
    let a = 0, b = 0, c = 0, e = 0, d = 0
    for (; d + 3 < coarse; d += 4) {
      const p = o + d
      a += q[d] * head[p]; b += q[d + 1] * head[p + 1]; c += q[d + 2] * head[p + 2]; e += q[d + 3] * head[p + 3]
    }
    for (; d < coarse; d++) a += q[d] * head[o + d]
    const s = a + b + c + e
    part[r] = s
    if (!all) hist[binOf(s)]++
  }
  // Nota de corte: a faixa em que se completam as `sieve` melhores (a faixa entra inteira).
  let cut = 0
  if (!all) for (let n = 0, b = BINS - 1; b >= 0; b--) if ((n += hist[b]) >= sieve) { cut = b; break }

  const best: Hit[] = []
  const consider = (row: number, plus: number) => {
    let score = part[row] + plus
    for (let d = 0, o = row * rest; d < rest; d++) score += q[coarse + d] * tail[o + d]
    if (best.length === k && score <= best[k - 1].score) return
    if (group) {
      const g = group[row]
      const same = best.findIndex((b) => group[b.row] === g)
      if (same >= 0) {
        if (best[same].score >= score) return
        best.splice(same, 1)
      }
    }
    let i = best.length
    while (i > 0 && best[i - 1].score < score) i--
    best.splice(i, 0, { row, score })
    if (best.length > k) best.pop()
  }
  for (let r = 0; r < count; r++) if ((all || binOf(part[r]) >= cut) && !bonus?.has(r)) consider(r, 0)
  // As do deck são sempre comparadas por inteiro, passando ou não na peneira.
  if (bonus) for (const [r, plus] of bonus) if (r >= 0 && r < count) consider(r, plus)
  return best
}

function binOf(s: number): number {
  const b = ((s + 2) * (BINS / 4)) | 0
  return b < 0 ? 0 : b >= BINS ? BINS - 1 : b
}

/**
 * A arte de volta ao formato de hoje (int8, 264 valores): dot(f, rowFeat(ix, row), 0) / 400 dá a mesma nota de topK, sem o bônus.
 * Para comparar muitas vezes com poucas cartas (ajuste fino do recorte), sai bem mais barato que projetar cada recorte.
 */
export function rowFeat(ix: BigIndex, row: number): Int8Array {
  const { dims, coarse, featLen, base, scales, head, tail } = ix
  if (!(Number.isInteger(row) && row >= 0 && row < ix.count)) throw new Error('Índice de cartas: posição inválida')
  const f = new Float32Array(featLen)
  for (let d = 0; d < dims; d++) {
    const v = ((d < coarse ? head[row * coarse + d] : tail[row * (dims - coarse) + d - coarse]) * scales[d] * FEAT_SCALE) / BASE_SCALE
    if (v) for (let j = 0, o = d * featLen; j < featLen; j++) f[j] += v * base[o + j]
  }
  const out = new Int8Array(featLen)
  for (let j = 0; j < featLen; j++) out[j] = Math.max(-127, Math.min(127, Math.round(f[j])))
  return out
}
