/**
 * Laboratório do robô, sem navegador: mede um nível contra o outro em partidas inteiras (motor src/lib/sim.ts).
 * Uso: npx tsx scripts/bot-lab.ts <cards.json> <A> <B> <partidas por deck> [parte] [partes]
 *   cards.json = catálogo https://raw.githubusercontent.com/buhbbl/punk-records/HEAD/english/index/cards_by_id.json
 *   A e B = easy | normal | hard-regras | busca:<partidas simuladas por decisão> | busca+:<idem, pensando também dentro dos efeitos>
 * Cada par de partidas usa o mesmo sorteio com os lados trocados, para a vantagem de começar não contar.
 */
import fs from 'node:fs'
import type { Card } from '../src/features/decks/cards'
import { botWantsMulligan, type BotLevel } from '../src/features/game/bot'
import { other, seeded, shuffleWith, Sim, type Cards, type Side } from '../src/features/game/sim'
import { searchDecider, searchDefense, searchMove } from '../src/features/game/botSearch'
import { newGame, startGame, startTurn, type VState } from '../src/features/game/virtual'

const [file, A = 'normal', B = 'normal', N = '10', part = '0', parts = '1'] = process.argv.slice(2)
const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Record<string, never>>
const fx = JSON.parse(fs.readFileSync('tests/fixtures/effects.json', 'utf8')) as Record<string, [string | null, string | null]>
const byId = new Map<string, Card>()
for (const c of Object.values(raw) as unknown as (Card & { card_id: string; pack_id: string })[]) byId.set(c.card_id, { ...c, id: c.card_id, baseId: c.card_id.split('_')[0], types: c.types ?? [], colors: c.colors ?? [] })
const effects = new Map<string, string | null>()
for (const [id, [e, t]] of Object.entries(fx)) {
  effects.set(id, e)
  if (t) effects.set(`trigger:${id}`, t)
}
const x: Cards = { byId, effects }
type D = { name: string; leader: string; cards: Record<string, number> }
const decks = JSON.parse(fs.readFileSync(process.env.DECKFILE ?? 'e2e/decks20.json', 'utf8')) as D[]
const missing = decks.flatMap((d) => [d.leader, ...Object.keys(d.cards)]).filter((id) => !byId.has(id) || !effects.has(id))
if (missing.length) console.error('sem dados:', [...new Set(missing)].join(' '))

const lvl = (s: string): BotLevel => (s === 'easy' ? 'easy' : s === 'hard-regras' ? 'hard' : 'normal')
function setup(d: D, seed: number, level: BotLevel): VState {
  const rng = seeded(seed)
  let s = newGame({ ...d, updated: 0 } as never)
  const deal = (all: VState['deck']) => ({ ...s, hand: all.slice(0, 5), deck: all.slice(5) })
  s = deal(shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), rng))
  if (botWantsMulligan(s, byId, level)) s = { ...deal(shuffleWith([...s.deck, ...s.hand], rng)), mulliganUsed: true }
  return startGame(s, byId.get(d.leader)?.cost ?? 5)
}
let wins = 0
let n = 0
let pairs = 0
let sq = 0
let first = 0
let turns = 0
const t0 = Date.now()
const kinds = [A, B]
// K0 = primeiro sorteio, para somar partidas novas a uma medição anterior.
const k0 = Number(process.env.K0 ?? 0)
for (let k = k0; k < k0 + Number(N); k++)
  for (let di = 0; di < decks.length; di++) {
    if ((k * decks.length + di) % Number(parts) !== Number(part)) continue
    const seed = k * 1000 + di * 17 + 5
    // Espelho (mesmo deck dos dois lados) ou, com CROSS=1, contra outro deck.
    const d2 = process.env.CROSS ? decks[(di + 1 + (k % (decks.length - 1))) % decks.length] : decks[di]
    let pw = 0
    for (const sideA of [0, 1] as Side[]) {
      const lv: [BotLevel, BotLevel] = sideA === 0 ? [lvl(A), lvl(B)] : [lvl(B), lvl(A)]
      const p: [VState, VState] = [setup(decks[di], seed, lv[0]), setup(d2, seed + 7777, lv[1])]
      p[0] = startTurn(p[0], { first: true, turn: 1 })
      const g = new Sim(x, { p, active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(seed + 99), lv)
      kinds.forEach((kd, j) => {
        const [k0, v] = kd.split(':')
        let c = 0
        if (k0 === 'busca+') g.decider[j === 0 ? sideA : other(sideA)] = searchDecider(() => ({ ms: 60_000, sims: Math.ceil(Number(v) / 2), seed: seed * 17 + ++c }))
      })
      for (let i = 0; g.winner == null && g.turn < 80 && i < 4000; i++) {
        const who = g.battle ? g.battle.defender : g.active
        const kind = kinds[who === sideA ? 0 : 1]
        const [k0, v] = kind.split(':')
        if (!k0.startsWith('busca')) g.step()
        else {
          const o = { ms: 60_000, sims: Number(v), seed: seed * 31 + i }
          if (g.battle) g.defend(searchDefense(x, g.snapshot(), o))
          else g.apply(searchMove(x, g.snapshot(), o))
        }
      }
      for (const s of g.p) {
        const cards = s.hand.length + s.deck.length + s.life.length + s.trash.length + s.chars.length + (s.stage ? 1 : 0)
        if (cards !== 50 || s.chars.length > 5) console.error('ESTADO RUIM', decks[di].name, cards, s.chars.length)
      }
      n++
      turns += g.turn
      if (g.winner === 0) first++
      if (g.winner === sideA) {
        wins++
        pw++
      }
    }
    pairs++
    sq += (pw / 2 - 0.5) ** 2
  }
const rate = wins / n
console.log(JSON.stringify({ A, B, n, wins, taxa: +rate.toFixed(3), erro: +Math.sqrt(sq / pairs / pairs).toFixed(3), quemComeca: +(first / n).toFixed(3), turnos: +(turns / n).toFixed(1), msPorPartida: +((Date.now() - t0) / n).toFixed(1) }))
