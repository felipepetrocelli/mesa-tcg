/**
 * Calibra a chance de vitória da análise pós-partida (WEIGHTS em analysis.ts) com partidas entre robôs normais.
 * Uso: npx tsx scripts/analysis-fit.ts <cards.json> [partidas]
 *   cards.json = catálogo https://raw.githubusercontent.com/buhbbl/punk-records/HEAD/english/index/cards_by_id.json
 * Mostra o acerto em 1 de cada 5 partidas, que ficam fora do ajuste, e depois os pesos ajustados com todas.
 */
import fs from 'node:fs'
import type { Card } from '../src/features/decks/cards'
import { winFeatures } from '../src/features/game/analysis'
import { botWantsMulligan } from '../src/features/game/bot'
import { seeded, shuffleWith, Sim } from '../src/features/game/sim'
import { newGame, startGame, startTurn, toPublic, type VState } from '../src/features/game/virtual'

const [file, N = '8000'] = process.argv.slice(2)
const byId = new Map<string, Card>()
for (const c of Object.values(JSON.parse(fs.readFileSync(file, 'utf8'))) as (Card & { card_id: string })[]) byId.set(c.card_id, { ...c, id: c.card_id, baseId: c.card_id.split('_')[0], types: c.types ?? [], colors: c.colors ?? [] })
const effects = new Map<string, string | null>()
for (const [id, [e, t]] of Object.entries(JSON.parse(fs.readFileSync('tests/fixtures/effects.json', 'utf8')) as Record<string, [string | null, string | null]>)) {
  effects.set(id, e)
  if (t) effects.set(`trigger:${id}`, t)
}
type D = { name: string; leader: string; cards: Record<string, number> }
const decks = JSON.parse(fs.readFileSync('e2e/decks20.json', 'utf8')) as D[]
function setup(d: D, seed: number): VState {
  const rng = seeded(seed)
  let s = newGame({ ...d, updated: 0 } as never)
  const deal = (all: VState['deck']) => ({ ...s, hand: all.slice(0, 5), deck: all.slice(5) })
  s = deal(shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), rng))
  if (botWantsMulligan(s, byId)) s = { ...deal(shuffleWith([...s.deck, ...s.hand], rng)), mulliganUsed: true }
  return startGame(s, byId.get(d.leader)?.cost ?? 5)
}

type Row = { g: number; t: number; x: number[]; y: number }
const rows: Row[] = []
const pick = seeded(42)
for (let g = 0; g < Number(N); g++) {
  const [d1, d2] = [0, 1].map(() => decks[Math.floor(pick() * decks.length)])
  const p: [VState, VState] = [startTurn(setup(d1, g * 13 + 1), { first: true, turn: 1 }), setup(d2, g * 13 + 7)]
  const m = new Sim({ byId, effects }, { p, active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(g + 99))
  const ends: { t: number; x: number[]; next: 0 | 1 }[] = []
  for (let i = 0; m.winner == null && m.turn < 60 && i < 4000; i++) {
    const { turn, active } = m
    const before = [m.p[0], m.p[1]]
    m.step()
    // Virou o turno: a foto é a do fim do turno que passou.
    if (m.turn !== turn && m.active !== active) ends.push({ t: turn, x: winFeatures(toPublic(before[m.active]), toPublic(before[active]), turn, byId), next: m.active })
  }
  if (m.winner != null) for (const e of ends) rows.push({ g, t: e.t, x: e.x, y: m.winner === e.next ? 1 : 0 })
}

const prob = (w: number[], x: number[]) => 1 / (1 + Math.exp(-x.reduce((s, v, i) => s + v * w[i], 0)))
/** Regressão logística (Newton). */
function fit(data: Row[]): number[] {
  const n = data[0].x.length
  const w = Array<number>(n).fill(0)
  for (let it = 0; it < 12; it++) {
    const a = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === j ? 1e-6 : 0)))
    for (const { x, y } of data) {
      const p = prob(w, x)
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) a[i][j] += p * (1 - p) * x[i] * x[j]
        a[i][n] += x[i] * (y - p)
      }
    }
    for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) if (r !== i) {
      const f = a[r][i] / a[i][i]
      for (let j = i; j <= n; j++) a[r][j] -= f * a[i][j]
    }
    for (let i = 0; i < n; i++) w[i] += a[i][n] / a[i][i]
  }
  return w
}
const w = fit(rows.filter((r) => r.g % 5 !== 0))
const test = rows.filter((r) => r.g % 5 === 0)
const report = (name: string, l: Row[]) => console.log(name, `${l.length} turnos, acerta ${((l.filter((r) => prob(w, r.x) > 0.5 === (r.y === 1)).length / l.length) * 100).toFixed(1)}%`)
report('turnos 1 a 3:', test.filter((r) => r.t <= 3))
report('turnos 4 a 6:', test.filter((r) => r.t >= 4 && r.t <= 6))
report('turno 7 em diante:', test.filter((r) => r.t >= 7))
for (let b = 0; b < 10; b++) {
  const l = test.filter((r) => Math.min(9, Math.floor(prob(w, r.x) * 10)) === b)
  if (l.length) console.log(`previsto ${b * 10}-${b * 10 + 10}%: venceu ${((l.filter((r) => r.y).length / l.length) * 100).toFixed(0)}% (${l.length})`)
}
console.log('WEIGHTS =', JSON.stringify(fit(rows).map((v) => +v.toFixed(3))))
