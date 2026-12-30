/** Fotos do resumo, guardadas só neste aparelho (IndexedDB). Nunca vão para o servidor. */
import { loadHistory } from '../game/history'
import type { Moment } from './moments'

type Row = { id: string; moments: Moment[] }
const STORE = 'shots'

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('mesa.shots', 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction(STORE, mode)
      const r = f(t.objectStore(STORE))
      t.oncomplete = () => ok(r.result)
      t.onerror = t.onabort = () => no(t.error)
    })
  } finally {
    db.close()
  }
}

// Navegador sem espaço ou em janela anônima: o resumo segue, só não fica guardado.
export const loadShots = (id: string): Promise<Moment[]> => run<Row | undefined>('readonly', (s) => s.get(id)).then((r) => r?.moments ?? [], () => [])
/** Uma gravação por vez: a mais nova é sempre a última. */
let queue: Promise<unknown> = Promise.resolve()
export const saveShots = (id: string, moments: Moment[]) => (queue = queue.then(() => run('readwrite', (s) => s.put({ id, moments } satisfies Row))).catch(() => {}))

/** Apaga as fotos das partidas que saíram do histórico (`keep`: a que está na mesa). */
export async function pruneShots(keep?: string) {
  try {
    const live = new Set([keep, ...loadHistory().map((m) => m.id)])
    for (const id of await run('readonly', (s) => s.getAllKeys())) if (!live.has(String(id))) await run('readwrite', (s) => s.delete(id))
  } catch {
    /* nada guardado */
  }
}
