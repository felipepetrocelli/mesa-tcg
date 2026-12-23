/** Progresso das aulas: guardado neste navegador e, com login, junto com o da conta. */
import type { LessonLog } from '../../../shared/lessons'
import { accountAvailable, call, loadSession } from '../account/account'
import { mergeDone, withDone, type DrillId } from './lessons'

const KEY = 'mesa.lessons.v1'
/** Conta com que o progresso deste navegador já foi juntado (ausente: feito sem conta). */
const ACC = 'mesa.lessons.acc'
const session = () => (accountAvailable ? loadSession() : null)

/** O progresso de quem está usando o app: o de outra conta não se mistura. */
export function readLessons(): LessonLog {
  try {
    const [user, acc] = [session()?.user, localStorage.getItem(ACC)]
    if (user && acc && acc !== user) return {}
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as LessonLog | null) ?? {}
  } catch {
    return {}
  }
}
function save(l: LessonLog) {
  try {
    const user = session()?.user
    localStorage.setItem(KEY, JSON.stringify(l))
    if (user) localStorage.setItem(ACC, user)
  } catch {
    /* sem espaço */
  }
}

/** Manda o que este navegador tem e traz o dos outros aparelhos. Sem conta, não faz nada. */
export async function syncLessons() {
  const s = session()
  if (!s) return
  const { done } = await call<{ done: LessonLog }>('/api/lessons', { method: 'POST', keepalive: true, token: s.token, body: JSON.stringify({ done: readLessons() }) })
  // Lê de novo: pode ter acertado outra situação, ou trocado de conta, enquanto a resposta vinha.
  if (done && session()?.user === s.user) save(mergeDone(readLessons(), done))
}
/** Acertou uma situação. Se a conta não responder, ela sobe na próxima vez que as aulas abrirem. */
export function markLesson(leader: string, d: DrillId) {
  save(withDone(readLessons(), leader, d))
  void syncLessons().catch(() => {})
}
