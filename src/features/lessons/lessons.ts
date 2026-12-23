/** Aulas por líder: o que já foi feito neste navegador. As aulas ficam em src/data/lessons. */
export const DRILLS = ['hand', 'turn', 'win0', 'win1'] as const
export type DrillId = (typeof DRILLS)[number]
export const DRILL_NAME: Record<DrillId, string> = { hand: 'Mão inicial', turn: 'A melhor jogada', win0: 'Vença neste turno', win1: 'Vença neste turno (2)' }

/** Onde a janela está: na lista, ou na aula de um Líder (com ou sem uma situação aberta). */
export type LessonAt = { leader?: string; tab?: 'aula' | 'treino'; drill?: 'hand' | 'turn' }

const KEY = 'mesa.lessons.v1'
/** Situações acertadas, por Líder. */
export type LessonLog = Record<string, DrillId[]>
export function readLessons(): LessonLog {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as LessonLog | null) ?? {}
  } catch {
    return {}
  }
}
export const withDone = (l: LessonLog, leader: string, d: DrillId): LessonLog => (l[leader]?.includes(d) ? l : { ...l, [leader]: [...(l[leader] ?? []), d] })
export function markLesson(leader: string, d: DrillId) {
  try {
    localStorage.setItem(KEY, JSON.stringify(withDone(readLessons(), leader, d)))
  } catch {
    /* sem espaço */
  }
}
/** A próxima situação que falta, começando depois de `from`; null = todas feitas. */
export function nextDrill(done: DrillId[], from?: DrillId): DrillId | null {
  const i = from ? DRILLS.indexOf(from) + 1 : 0
  return [...DRILLS.slice(i), ...DRILLS.slice(0, i)].find((d) => d !== from && !done.includes(d)) ?? null
}
