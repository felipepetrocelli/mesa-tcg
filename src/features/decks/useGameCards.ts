import { useEffect, useState } from 'react'
import { gameData } from '../../games'
import type { GameData } from '../../games/types'
import { loadCatalog, type Card } from './cards'

export type GameSet = { code: string; name: string; date: string }
export type GameCards = {
  data: GameData
  /** Todas as impressões, da coleção mais nova para a mais antiga (dentro da coleção, pelo número). */
  all: Card[]
  byId: Map<string, Card>
  /** Coleções, da mais nova para a mais antiga. */
  sets: GameSet[]
}

let cache: Promise<GameCards> | null = null
async function load(): Promise<GameCards> {
  const [data, all] = await Promise.all([gameData(), loadCatalog()])
  // Coleção anunciada que ainda não saiu fica no fim.
  const today = new Date().toISOString().slice(0, 10)
  const when = (s: GameSet) => (s.date > today ? '' : s.date)
  const sets = [...(await data.sets())].reverse().sort((a, b) => when(b).localeCompare(when(a)))
  const bySet = new Map<string, Card[]>(sets.map((s) => [s.code, []]))
  for (const c of all) {
    const l = bySet.get(data.setOf(c))
    if (l) l.push(c)
    else bySet.set(data.setOf(c), [c])
  }
  return { data, all: [...bySet.values()].flat(), byId: new Map(all.map((c) => [c.id, c])), sets: data.inSet ? sets : sets.filter((s) => bySet.get(s.code)!.length) }
}

export const inSet = (data: GameData, c: Card, set: string) => (data.inSet ? data.inSet(c, set) : data.setOf(c) === set)
/** "SVI 181", para a dica da busca. */
export const codeHint = (data?: GameData) => data?.codeHint ?? data?.importHint.match(/\S+ \S+$/)?.[0] ?? '…'

/** Uma cópia só para todas as telas; se a rede falhar, a próxima tentativa baixa de novo. */
export const loadGameCards = () => (cache ??= load().catch((e: unknown) => ((cache = null), Promise.reject(e as Error))))

/** Cartas e regras do jogo escolhido (fora do One Piece), para as telas de deck e coleção. */
export function useGameCards(): { g: GameCards | null; err: string | null } {
  const [g, setG] = useState<GameCards | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    loadGameCards().then(
      (x) => !off && setG(x),
      (e: Error) => !off && setErr(`Não consegui baixar a lista de cartas (${e.message}).`),
    )
    return () => {
      off = true
    }
  }, [])
  return { g, err }
}
