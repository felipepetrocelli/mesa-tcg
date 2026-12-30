/** Anotações por confronto: guardadas neste navegador e, com login, junto com as da conta. */
import { useSyncExternalStore } from 'react'
import { baseId, cleanNote, mergeNotes, noteKey, NOTES_BATCH, type LocalNote, type Note } from '../../../shared/notes'
import { accountAvailable, call, loadSession } from '../account/account'

const KEY = 'mesa.notes.v1'
const session = () => (accountAvailable ? loadSession() : null)
/** Cada conta tem as suas neste navegador; as escritas sem login passam para a primeira conta que entrar. */
const keyOf = (user?: string) => (user ? `${KEY}:${user}` : KEY)

function read(key: string): LocalNote[] {
  try {
    const l = JSON.parse(localStorage.getItem(key) ?? '[]') as LocalNote[] | null
    return Array.isArray(l) ? l : []
  } catch {
    return []
  }
}

/** 'none': sem conta. */
export type NoteCloud = 'none' | 'wait' | 'ok' | 'fail'
type State = { key: string; notes: LocalNote[]; cloud: NoteCloud }
let state: State | null = null
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
/** As anotações de quem está usando o app agora. */
function get(): State {
  const user = session()?.user
  const key = keyOf(user)
  if (state?.key !== key) state = { key, notes: read(key), cloud: user ? 'wait' : 'none' }
  return state
}
function set(p: Partial<State>) {
  state = { ...get(), ...p }
  if (p.notes)
    try {
      localStorage.setItem(state.key, JSON.stringify(p.notes))
    } catch {
      /* sem espaço */
    }
  for (const f of listeners) f()
}
// Outra aba aberta escreveu: as duas ficam iguais.
window.addEventListener('storage', (e) => {
  if (!state || e.key !== state.key) return
  state = { ...state, notes: read(state.key) }
  for (const f of listeners) f()
})
export const useNotes = () => useSyncExternalStore(subscribe, get)

let timer: ReturnType<typeof setTimeout> | undefined
/** Escreveu: fica guardado aqui na hora e sobe quando a pessoa para de digitar. */
export function writeNote(foe: string, mine: string, text: string) {
  const at = { foe: baseId(foe), mine: baseId(mine) }
  const { notes } = get()
  const old = notes.find((n) => noteKey(n) === noteKey(at))
  if ((old?.text ?? '') === text) return
  // Outra aba pode ter escrito em outra anotação: parte do que está guardado.
  const saved = read(get().key).filter((n) => noteKey(n) !== noteKey(at))
  set({ notes: [{ ...at, text, rev: old?.rev ?? 0, at: Date.now(), dirty: true }, ...saved] })
  clearTimeout(timer)
  timer = setTimeout(() => void syncNotes(), 1500)
}

let line: Promise<unknown> = Promise.resolve()
/** Manda o que mudou e traz o dos outros aparelhos, um pedido por vez. Sem conta, não faz nada. Falhou: sobe na próxima. */
export function syncNotes(): Promise<void> {
  clearTimeout(timer)
  const p = line.then(async () => {
    const s = session()
    if (!s) return
    const loose = read(KEY)
    if (loose.length) {
      set({ notes: mergeNotes(loose.map((n) => ({ ...n, rev: 0, dirty: true })), get().notes) })
      localStorage.removeItem(KEY)
    }
    // Mais de uma volta só se havia muitas para mandar, ou se outro aparelho mudou a mesma anotação.
    for (let i = 0; i < 12; i++) {
      const sent: Note[] = get().notes.filter((n) => n.dirty).slice(0, NOTES_BATCH).map((n) => ({ foe: n.foe, mine: n.mine, text: cleanNote(n.text), rev: n.rev }))
      const { notes } = await call<{ notes: Note[] }>('/api/notes', { method: 'POST', keepalive: true, token: s.token, body: JSON.stringify({ notes: sent }) })
      if (session()?.user !== s.user) return
      set({ notes: mergeNotes(get().notes, notes, sent) })
      if (!get().notes.some((n) => n.dirty)) return set({ cloud: 'ok' })
    }
    set({ cloud: 'fail' })
  })
  line = p.catch(() => session() && set({ cloud: 'fail' }))
  return line as Promise<void>
}

/** Conta apagada: as anotações dela saem deste navegador também. */
export function dropNotes(user: string) {
  localStorage.removeItem(keyOf(user))
  state = null
}
