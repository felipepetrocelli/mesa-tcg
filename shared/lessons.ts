/** Progresso das aulas por líder, como o site e o servidor trocam. As situações ficam salvas: não mude os nomes. */
export const DRILLS = ['hand', 'turn', 'win0', 'win1'] as const
export type DrillId = (typeof DRILLS)[number]
/** Situações acertadas, por Líder. */
export type LessonLog = Record<string, DrillId[]>
