/** Minha aparência (tapete, verso, figura ou foto): fica no navegador e, com login, na conta. E as figuras das outras contas. */
import { useEffect, useSyncExternalStore } from 'react'
import { cleanLook, DEFAULT_LOOK, PHOTO_SIZE, type Look, type MyLook, type PhotoStatus, type PublicAvatar } from '../../../shared/look'
import { AuthError, BASE, call, type Session } from '../account/account'

const KEY = 'mesa.look.v1'
/** Conta com mudança feita aqui que o servidor ainda não recebeu. */
const DIRTY = 'mesa.look.dirty'

export type LookState = { look: Look; status: PhotoStatus | null; /** Minha foto (data URL), mesmo antes de aprovada. */ photo: string | null }

function load(): Look {
  try {
    return cleanLook(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return DEFAULT_LOOK
  }
}
let state: LookState = { look: load(), status: null, photo: null }
const subs = new Set<() => void>()
function set(next: Partial<LookState>) {
  state = { ...state, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(state.look))
  } catch {
    /* sem espaço: vale só até fechar */
  }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
export const useMyLook = () => useSyncExternalStore(subscribe, () => state)

/** A figura que eu mesmo vejo: a minha foto aparece para mim já antes da aprovação. */
export const myAvatar = (s: LookState): PublicAvatar => (s.look.avatar === 'foto' ? (s.photo ?? '') : s.look.avatar)

/** Um envio de cada vez, sempre com a escolha mais nova: toques seguidos não chegam fora de ordem. */
let sending: Promise<unknown> = Promise.resolve()
function push(session: Session) {
  localStorage.setItem(DIRTY, session.user)
  const next = sending.catch(() => {}).then(async () => {
    const look = state.look
    await call('/api/look', { method: 'PUT', token: session.token, body: JSON.stringify(look) })
    if (look === state.look) localStorage.removeItem(DIRTY)
  })
  sending = next
  return next
}
/** Muda na hora neste aparelho e guarda na conta. Se o envio falhar, vai de novo na próxima vez que o app abrir. */
export async function changeLook(part: Partial<Look>, session: Session | null) {
  set({ look: { ...state.look, ...part } })
  forget(session?.user)
  if (session && BASE !== null) await push(session)
}
/** Ao entrar na conta: vale o que está nela; conta que nunca escolheu nada fica com o deste aparelho. */
export async function syncLook(session: Session | null) {
  if (!session || BASE === null) return set({ status: null, photo: null, look: state.look.avatar === 'foto' ? { ...state.look, avatar: '' } : state.look })
  try {
    const r = await call<MyLook>('/api/look', { token: session.token })
    const dirty = localStorage.getItem(DIRTY) === session.user
    const look = r.look && !dirty ? cleanLook(r.look) : state.look
    // "Foto" que era de outra conta deste navegador não vale para esta.
    set({ status: r.status, photo: r.photo, look: look.avatar === 'foto' && !r.photo ? { ...look, avatar: '' } : look })
    if (dirty || !r.look) await push(session)
  } catch (e) {
    // Sem servidor: segue com o deste aparelho.
    if (!(e instanceof AuthError)) console.warn('aparência não sincronizou', e)
  }
}

/** `photo` = JPEG em data URL. */
export async function sendPhoto(photo: string, session: Session) {
  const { status } = await call<{ status: PhotoStatus }>('/api/photo', { method: 'POST', token: session.token, body: JSON.stringify({ data: photo }) })
  forget(session.user)
  set({ status, photo, look: { ...state.look, avatar: 'foto' } })
}
export async function removePhoto(session: Session) {
  await call('/api/photo', { method: 'DELETE', token: session.token })
  forget(session.user)
  set({ status: null, photo: null, look: state.look.avatar === 'foto' ? { ...state.look, avatar: '' } : state.look })
}

/** Recorta o quadrado escolhido e reduz. Redesenhar também tira o local e os outros dados que a câmera grava na foto. */
export function cropPhoto(img: HTMLImageElement, x: number, y: number, side: number): string {
  const c = document.createElement('canvas')
  c.width = c.height = PHOTO_SIZE
  const g = c.getContext('2d')!
  // Foto com fundo transparente ficaria preta em JPEG.
  g.fillStyle = '#1b2540'
  g.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, x, y, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  return c.toDataURL('image/jpeg', 0.82)
}

// ——— Figuras das outras contas: pedidas juntas e lembradas por alguns minutos.
const TTL = 5 * 60_000
const known = new Map<string, { avatar: PublicAvatar; at: number }>()
const wanted = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
let version = 0
const forget = (user?: string) => void (user && known.delete(user))

async function flush() {
  timer = null
  const names = [...wanted].slice(0, 100)
  names.forEach((n) => wanted.delete(n))
  if (wanted.size) timer = setTimeout(flush, 30)
  const got = await call<{ avatars: Record<string, PublicAvatar> }>(`/api/avatars?u=${names.map(encodeURIComponent).join(',')}`).then((r) => r.avatars ?? {}, () => ({}) as Record<string, PublicAvatar>)
  for (const n of names) known.set(n, { avatar: got[n] ?? '', at: Date.now() })
  version++
  subs.forEach((f) => f())
}
/** Figura pública de uma conta ('' enquanto carrega ou se ela não escolheu). */
export function useAvatar(user: string | null | undefined): PublicAvatar {
  useSyncExternalStore(subscribe, () => version)
  const u = user?.toLowerCase() ?? ''
  useEffect(() => {
    if (!u || BASE === null) return
    const k = known.get(u)
    if (k && Date.now() - k.at < TTL) return
    wanted.add(u)
    timer ??= setTimeout(flush, 30)
  }, [u])
  return known.get(u)?.avatar ?? ''
}
