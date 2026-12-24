/** Quais partidas podem ir para os destaques e o que delas é enviado. Sem tela e sem servidor. */
import { MIN_TURNS } from '../../../shared/highlights'
import type { Card } from '../decks/cards'
import { analyze } from '../game/analysis'
import { withoutHidden } from '../game/frames'
import type { Match } from '../game/history'

/** Partida online terminada, longa o bastante, jogada nesta conta contra outra conta (só as gravadas de 22/12/2026 em diante sabem as contas). */
export const canNominate = (m: Match, user: string | undefined) =>
  !!user && m.kind === 'online' && !!m.result && m.turns >= MIN_TURNS && m.accs?.[0] === user && !!m.accs[1] && m.accs[1] !== user && m.frames.some((f) => f.a && f.b)

/** O quanto a partida foi disputada, pela chance de vitória da análise: a menor chance do vencedor e as trocas de vantagem. */
export function drama(m: Match, byId: Map<string, Card>): { low: number; swings: number } {
  const turns = analyze(m, byId)?.turns ?? []
  // Fora o fim: no último turno a chance vira 0 ou 100.
  const after = turns.filter((t) => !t.final).map((t) => t.after)
  // Quem vai jogar tem vantagem, então a chance sobe e desce a cada turno: a média de dois turnos seguidos tira esse vaivém.
  const mine = after.slice(1).map((p, i) => (p + after[i]) / 2)
  const winner = m.result === 'win' ? mine : mine.map((p) => 1 - p)
  let swings = 0
  let ahead = 0
  for (const p of mine) {
    // Entre 45% e 55% ninguém está na frente.
    const side = p > 0.55 ? 1 : p < 0.45 ? -1 : 0
    if (side && ahead && side !== ahead) swings++
    if (side) ahead = side
  }
  return { low: Math.round(Math.min(0.5, ...winner) * 100), swings }
}

/** A partida como fica pública: sem o chat (os quadros passam a apontar para as linhas que ficaram) e com o nome da conta no lugar do apelido de cada um. */
export function publicMatch({ accs, ...m }: Match): Match {
  const mine = { ...m.me, name: accs?.[0] ?? '' }
  const theirs = { ...m.opp, name: accs?.[1] ?? '' }
  const names = new Map(([[m.opp.name, theirs.name], [m.me.name, mine.name]] as [string, string][]).filter(([from]) => from))
  const found = new RegExp(`(?<![\\p{L}\\p{N}])(${[...names.keys()].sort((x, y) => y.length - x.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'gu')
  const swap = (t: string) => (names.size ? t.replace(found, (n) => names.get(n)!) : t)
  const kept = [0]
  for (const l of m.log) kept.push(kept[kept.length - 1] + (l.said ? 0 : 1))
  return { ...m, me: mine, opp: theirs, log: m.log.filter((l) => !l.said).map((l) => ({ ...l, text: swap(l.text) })), frames: withoutHidden(m).frames.map((f) => ({ ...f, n: kept[Math.min(f.n, m.log.length)] })) }
}
