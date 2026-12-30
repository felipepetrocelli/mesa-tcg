import { FACELESS, zoneAt } from './zones'

/** Imagem pequena da câmera (RGBA), no tamanho LIGHT_W × LIGHT_H. */
export const LIGHT_W = 320
export const LIGHT_H = 180
type Img = { data: Uint8ClampedArray; width: number; height: number }

export type LightKind = 'dark' | 'bright' | 'glare' | 'shadow'
export type Point = { x: number; y: number }
/** `area` diz onde está o problema: 4 cantos, em fração da imagem (0 a 1). */
export type LightProblem = { kind: LightKind; area?: Point[] }

/** Lado do bloco (em pixels da imagem pequena) usado para procurar sombra. */
const B = 4
const GW = LIGHT_W / B
const GH = LIGHT_H / B

const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)

/** Grupos de vizinhos (8 direções) marcados em `on`. */
function groups(on: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(on.length)
  const out: number[][] = []
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || seen[s]) continue
    const g = [s]
    seen[s] = 1
    for (let k = 0; k < g.length; k++) {
      const x = g[k] % w
      const y = (g[k] - x) / w
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          const n = ny * w + nx
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !on[n] || seen[n]) continue
          seen[n] = 1
          g.push(n)
        }
    }
    out.push(g)
  }
  return out
}

/** Cor (em luz linear) de cada bloco, pela metade mais clara dele: os traços pretos do desenho não contam. */
function blocks(img: Img): Float32Array {
  const d = img.data
  const c = new Float32Array(GW * GH * 3)
  const sum = new Float32Array(B * B)
  const at = new Int32Array(B * B)
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      let mean = 0
      for (let j = 0, n = 0; j < B; j++)
        for (let i = 0; i < B; i++, n++) {
          const k = ((y * B + j) * LIGHT_W + x * B + i) * 4
          at[n] = k
          sum[n] = linear[d[k]] + linear[d[k + 1]] + linear[d[k + 2]]
          mean += sum[n] / (B * B)
        }
      const o = (y * GW + x) * 3
      let n = 0
      for (let i = 0; i < B * B; i++) {
        if (sum[i] < mean * 0.999) continue
        n++
        for (let k = 0; k < 3; k++) c[o + k] += linear[d[at[i] + k]]
      }
      for (let k = 0; k < 3; k++) c[o + k] /= n || 1
    }
  return c
}

/** Pontos olhados de cada lado da linha, em pixels: ao longo dela e para fora (pula a borda, que é esfumada). */
const ALONG = [-8, -4, 0, 4, 8]
const ACROSS = [6, 10, 14, 18, 22]
/** Mais longe da linha: a sombra continua lá, uma carta ou uma fileira de cartas já acabou. */
const FAR = [42, 48, 54, 60]
const STEP = 8
const ANGLES = 12
const NX = LIGHT_W / STEP
const NY = Math.floor(LIGHT_H / STEP)

/** Escuro contra claro (logaritmo) a partir do qual pode ser sombra: 0,64 da luz. */
const DROP = -0.45

type ShadowLine = { score: number; from: Point; to: Point; /** Para que lado fica o escuro. */ dark: Point }

/**
 * Beiradas de sombra: linhas compridas em que um lado é mais escuro que o outro sempre na mesma proporção e sem mudar de cor.
 * Desenho do playmat e cartas também têm lados claros e escuros, mas a proporção muda ao longo da linha.
 */
function shadowLine(img: Img): ShadowLine | null {
  const c = blocks(img)
  let best: ShadowLine | null = null
  const D = new Float32Array(NX * NY)
  const E = new Float32Array(NX * NY)
  const lum = (x: number, y: number) => {
    const gx = Math.round(x)
    const gy = Math.round(y)
    if (gx < 0 || gy < 0 || gx >= LIGHT_W || gy >= LIGHT_H) return 0
    const k = (gy * LIGHT_W + gx) * 4
    return linear[img.data[k]] + linear[img.data[k + 1]] + linear[img.data[k + 2]] + 0.006
  }
  /** Quanto desenho há de um lado da linha: diferença média, em proporção, entre pontos vizinhos. */
  const detail = (x: number, y: number, nx: number, ny: number) => {
    let sum = 0
    let n = 0
    for (let b = 10; b <= 60; b += 2) {
      const p = lum(x + b * nx, y + b * ny)
      const q = lum(x + (b + 2) * nx, y + (b + 2) * ny)
      if (!p || !q) break
      sum += Math.min(0.5, Math.abs(Math.log(p / q)))
      n++
    }
    return n ? sum / n : 0
  }
  const A = [0, 0, 0]
  const Z = [0, 0, 0]
  const side = (to: number[], x: number, y: number, ux: number, uy: number, nx: number, ny: number, across: number[]) => {
    to[0] = to[1] = to[2] = 0
    let n = 0
    for (const b of across)
      for (const a of ALONG) {
        const gx = Math.floor((x + a * ux + b * nx) / B)
        const gy = Math.floor((y + a * uy + b * ny) / B)
        if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue
        const o = (gy * GW + gx) * 3
        for (let k = 0; k < 3; k++) to[k] += c[o + k]
        n++
      }
    for (let k = 0; k < 3; k++) to[k] /= n || 1
    return n >= across.length * 3
  }
  for (let t = 0; t < ANGLES; t++) {
    const th = (t * Math.PI) / ANGLES
    const ux = Math.cos(th)
    const uy = Math.sin(th)
    D.fill(0)
    E.fill(0)
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const x = i * STEP + STEP / 2
        const y = j * STEP + STEP / 2
        if (!side(A, x, y, ux, uy, -uy, ux, ACROSS) || !side(Z, x, y, ux, uy, uy, -ux, ACROSS)) continue
        const sA = A[0] + A[1] + A[2]
        const sZ = Z[0] + Z[1] + Z[2]
        const [lo, hi] = sA < sZ ? [A, Z] : [Z, A]
        if (Math.max(...lo) < 0.02 || Math.max(...hi) < 0.1) continue // preto não diz nada: pode ser a mesa ou um sleeve
        const r = lo.map((v, k) => (v + 0.002) / (hi[k] + 0.002))
        if (Math.max(...r) / Math.min(...r) > 1.5) continue // mudou de cor: é outro objeto
        D[j * NX + i] = Math.log(sA / sZ)
        if (!side(A, x, y, ux, uy, -uy, ux, FAR) || !side(Z, x, y, ux, uy, uy, -ux, FAR)) continue
        E[j * NX + i] = Math.log((A[0] + A[1] + A[2] + 0.006) / (Z[0] + Z[1] + Z[2] + 0.006))
      }
    for (let o = -180; o <= 180; o += 6) {
      const v: number[] = []
      const far: number[] = []
      const texA: number[] = []
      const texZ: number[] = []
      const px: number[] = []
      const py: number[] = []
      for (let a = -184; a <= 184; a += STEP) {
        const x = LIGHT_W / 2 + a * ux - o * uy
        const y = LIGHT_H / 2 + a * uy + o * ux
        if (x < 0 || y < 0 || x >= LIGHT_W || y >= NY * STEP) continue
        const k = Math.floor(y / STEP) * NX + Math.floor(x / STEP)
        v.push(D[k])
        far.push(E[k])
        texA.push(D[k] ? detail(x, y, -uy, ux) : 0)
        texZ.push(D[k] ? detail(x, y, uy, -ux) : 0)
        px.push(x)
        py.push(y)
      }
      for (const sg of [1, -1])
        for (let i = 0; i < v.length; i++) {
          let hit = 0
          let deep = 0
          let s1 = 0
          let s2 = 0
          let inDark = 0
          let inLight = 0
          for (let j = i; j < v.length; j++) {
            const d = v[j] * sg
            if (d < DROP) {
              hit++
              s1 += d
              s2 += d * d
              inDark += (sg > 0 ? texA : texZ)[j]
              inLight += (sg > 0 ? texZ : texA)[j]
            }
            if (far[j] * sg < -0.3) deep++
            const n = j - i + 1
            const len = (n * STEP) / LIGHT_H
            if (len < 0.5 || hit / n < 0.85 || deep / n < 0.7) continue
            const m = s1 / hit
            const sd = Math.sqrt(Math.max(0, s2 / hit - m * m))
            const ratio = Math.exp(m)
            // Perto da borda da imagem quem muda de claro para escuro é o fim do playmat.
            const mx = (px[i] + px[j]) / 2 / LIGHT_W
            const my = (py[i] + py[j]) / 2 / LIGHT_H
            if (ratio > MAX_RATIO || ratio < 0.12 || sd > 0.3 || mx < 0.25 || mx > 0.75 || my < 0.22 || my > 0.78) continue
            if (inDark < inLight * MIN_DETAIL) continue
            const score = len / (0.2 + sd)
            if (best && best.score >= score) continue
            best = { score, from: { x: px[i], y: py[i] }, to: { x: px[j], y: py[j] }, dark: { x: -uy * sg, y: ux * sg } }
          }
        }
    }
  }
  return best
}

/** Mancha estourada a partir da qual o texto da carta some: perto de um décimo de uma carta. */
const GLARE = 80
/** Só avisa de sombra que tira mais da metade da luz. */
const MAX_RATIO = 0.43
/**
 * A sombra escurece o desenho mas não o apaga: o lado escuro tem quase tanto detalhe quanto o claro (nas fotos de mesa, 0,64 ou mais).
 * A mesa lisa em volta do playmat e o fundo liso em volta das cartas têm bem menos (até 0,51).
 */
const MIN_DETAIL = 0.62

/** Problemas de luz da mesa, do que mais atrapalha para o que menos atrapalha. Vazio: a luz está boa. */
export function checkLight(img: Img): LightProblem[] {
  const d = img.data
  const n = LIGHT_W * LIGHT_H
  const hist = new Uint32Array(256)
  const blown = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const r = d[i * 4]
    const g = d[i * 4 + 1]
    const b = d[i * 4 + 2]
    hist[Math.round(0.299 * r + 0.587 * g + 0.114 * b)]++
    if (Math.min(r, g, b) >= 245) blown[i] = 1
  }
  const pct = (q: number) => {
    let sum = 0
    for (let i = 0; i < 256; i++) if ((sum += hist[i]) >= n * q) return i
    return 255
  }
  // Pelo ponto mais claro, e não pela média: um playmat preto com luz boa também tem média baixa.
  if (pct(0.99) < 90) return [{ kind: 'dark' }]
  if (pct(0.5) > 225 || blown.reduce((a, b) => a + b, 0) > n * 0.15) return [{ kind: 'bright' }]

  const out: LightProblem[] = []
  let worst = GLARE - 1
  // Com a imagem toda muito clara, a mancha branca costuma ser o próprio desenho do playmat.
  for (const g of pct(0.95) < 235 ? groups(blown, LIGHT_W, LIGHT_H) : []) {
    if (g.length <= worst) continue
    let x0 = LIGHT_W, y0 = LIGHT_H, x1 = 0, y1 = 0
    for (const c of g) {
      const x = c % LIGHT_W
      const y = (c - x) / LIGHT_W
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1)
    }
    const zone = zoneAt((x0 + x1) / 2 / LIGHT_W, (y0 + y1) / 2 / LIGHT_H)
    // Fora das zonas não há carta; em DON!!, deck e lixo o app não lê o texto.
    if (!zone || FACELESS.has(zone)) continue
    worst = g.length
    const p = 3
    const at = (x: number, y: number) => ({ x: Math.max(0, Math.min(1, x / LIGHT_W)), y: Math.max(0, Math.min(1, y / LIGHT_H)) })
    out[0] = { kind: 'glare', area: [at(x0 - p, y0 - p), at(x1 + p, y0 - p), at(x1 + p, y1 + p), at(x0 - p, y1 + p)] }
  }
  const s = shadowLine(img)
  if (s) {
    const at = (p: Point, k: number) => ({ x: (p.x + s.dark.x * k) / LIGHT_W, y: (p.y + s.dark.y * k) / LIGHT_H })
    out.push({ kind: 'shadow', area: [at(s.from, 0), at(s.to, 0), at(s.to, 60), at(s.from, 60)] })
  }
  return out
}

export const LIGHT_TEXT: Record<LightKind, string> = {
  dark: 'Está escuro. Acenda uma luz acima da mesa.',
  bright: 'Claro demais: a imagem está estourada. Diminua a luz ou afaste a lâmpada.',
  glare: 'Reflexo forte nas cartas. Mude a luz de lugar ou incline um pouco a câmera; sleeves brilhantes refletem mais.',
  shadow: 'Parece haver sombra na mesa. Acenda outra luz do lado escuro ou mude a lâmpada de lugar.',
}
