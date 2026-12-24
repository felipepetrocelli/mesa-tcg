/** Aulas por líder: as situações e o que já foi feito (guardado por lessonSync.ts). As aulas ficam em src/data/lessons. */
import { DRILLS, type DrillId, type LessonLog } from '../../../shared/lessons'

export { DRILLS, type DrillId }
export const DRILL_NAME: Record<DrillId, string> = { hand: 'Mão inicial', turn: 'A melhor jogada', win0: 'Vença neste turno', win1: 'Vença neste turno (2)' }

/** Onde a janela está: na lista, ou na aula de um Líder (com ou sem uma situação aberta). */
export type LessonAt = { leader?: string; tab?: 'aula' | 'treino'; drill?: 'hand' | 'turn' }

export const withDone = (l: LessonLog, leader: string, d: DrillId): LessonLog => (l[leader]?.includes(d) ? l : { ...l, [leader]: [...(l[leader] ?? []), d] })
/** Soma dois registros: situação feita em um deles está feita. */
export function mergeDone(a: LessonLog, b: LessonLog): LessonLog {
  let l = a
  for (const [leader, ds] of Object.entries(b)) for (const d of ds) l = withDone(l, leader, d)
  return l
}
/** A próxima situação que falta, começando depois de `from`; null = todas feitas. */
export function nextDrill(done: DrillId[], from?: DrillId): DrillId | null {
  const i = from ? DRILLS.indexOf(from) + 1 : 0
  return [...DRILLS.slice(i), ...DRILLS.slice(0, i)].find((d) => d !== from && !done.includes(d)) ?? null
}
