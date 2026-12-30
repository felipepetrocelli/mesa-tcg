import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { gameOfCard } from '../../../shared/games'
import { GAME } from '../../games/current'
import { call, type Session } from '../account/account'
import { adopt, emptyCollection, markSent, mergeCloud, setOwned, type Cards, type CloudCollection, type CollectionState } from './collection'

/** Coleção guardada no navegador e, com login, na conta. Uma cópia só para todas as telas. */
const KEY = 'mesa.collection.v1'
const WAIT = 2000

function load(): CollectionState {
  try {
    return { ...emptyCollection(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CollectionState>) }
  } catch {
    return emptyCollection()
  }
}

export type CollectionSync = 'local' | 'saving' | 'saved' | 'error'
type Snap = { state: CollectionState; sync: CollectionSync }
let snap: Snap = { state: load(), sync: 'local' }
const listeners = new Set<() => void>()
let session: Session | null = null
/** Já juntou com a nuvem nesta sessão? Antes disso nada é enviado. */
let ready = false
let timer: ReturnType<typeof setTimeout> | undefined
let sending = false

function emit(p: Partial<Snap>) {
  snap = { ...snap, ...p }
  if (p.state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(p.state))
    } catch {
      /* sem espaço: segue só na memória */
    }
  }
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
// Outra aba mudou a coleção.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  snap = { ...snap, state: load() }
  listeners.forEach((f) => f())
})

const schedule = () => {
  clearTimeout(timer)
  timer = setTimeout(() => void push(), WAIT)
}
const isPending = () => Object.keys(snap.state.pending).length > 0

async function pull(s: Session) {
  try {
    const cloud = await call<CloudCollection>('/api/collection', { token: s.token })
    if (session !== s) return
    ready = true
    emit({ state: mergeCloud(snap.state, s.user, cloud), sync: 'saved' })
    if (isPending()) void push()
  } catch {
    if (session === s) emit({ sync: 'error' })
  }
}

async function push() {
  const s = session
  if (!s || sending || !isPending()) return
  if (!ready) return void pull(s)
  sending = true
  emit({ sync: 'saving' })
  const sent = snap.state.pending
  try {
    const r = await call<CloudCollection & { conflict?: boolean }>('/api/collection', {
      method: 'PUT',
      token: s.token,
      body: JSON.stringify({ base: snap.state.updated, cards: snap.state.cards }),
    })
    if (session !== s) return
    // Outro aparelho salvou antes: junta com a versão dele e envia de novo.
    emit({ state: r.conflict ? mergeCloud(snap.state, s.user, r) : markSent(snap.state, sent, r.updated), sync: 'saved' })
    if (isPending()) schedule()
  } catch {
    if (session === s) emit({ sync: 'error' })
  } finally {
    sending = false
    // Trocou de conta no meio do envio: a nova conta segue com a fila dela.
    if (session !== s && isPending()) schedule()
  }
}

function change(cards: Cards) {
  const state = setOwned(snap.state, cards)
  if (state === snap.state) return
  emit({ state })
  if (session) schedule()
}

/** Cartas do jogo escolhido: a coleção de todos os jogos fica no mesmo registro, separada pelo código da carta. */
const ofGame = (cards: Cards): Cards => Object.fromEntries(Object.entries(cards).filter(([id]) => (gameOfCard(id) ?? 'onepiece') === GAME))

export function useCollection(current: Session | null) {
  const { state, sync } = useSyncExternalStore(subscribe, () => snap)
  useEffect(() => {
    if (session?.token !== current?.token) {
      session = current
      ready = false
      clearTimeout(timer)
    }
    if (!session) return emit({ sync: 'local' })
    const mine = adopt(snap.state, session.user)
    if (mine !== snap.state) emit({ state: mine })
    void pull(session)
  }, [current])
  const owned = useMemo(() => ofGame(state.cards), [state.cards])
  return { owned, sync, change }
}
