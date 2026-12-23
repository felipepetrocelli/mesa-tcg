/** Denunciar e bloquear jogador: com conta a lista fica no servidor; sem conta, neste navegador. */
import { playerKeys, type Block, type Reason } from '../../../shared/reports'
import { AuthError, call, loadSession } from '../account/account'

const LOCAL = 'mesa.blocks' // Block[] de quem joga sem conta
const CACHE = 'mesa.blocks.acc' // cópia da lista da conta, para a fila funcionar se o servidor falhar
const LAST = 'mesa.lastQuick'
const LAST_MS = 24 * 3600_000

/** Última partida com alguém da Partida rápida ou das salas abertas: dá para denunciar ou bloquear o oponente mesmo depois de sair. `qid` prova ao servidor que eu estava nela. */
export type LastQuick = { code: string; qid: string; name: string; at: number }
/** De quem se fala: alguém achado pelo app (`code` + `qid`) ou conta (`acc`). */
export type Target = { name: string; code?: string; qid?: string; acc?: string; /** Recado de um grupo (`msg` = id dele): o texto vai junto na denúncia. */ group?: string; msg?: number }

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* sem espaço */
  }
}

export const saveLastQuick = (m: Omit<LastQuick, 'at'>) => write(LAST, { ...m, at: Date.now() })
export function lastQuick(): LastQuick | null {
  const m = read<LastQuick | null>(LAST, null)
  return m && Date.now() - m.at < LAST_MS ? m : null
}

const localBlocks = () => read<Block[]>(LOCAL, [])

/** Bloqueados da conta e deste navegador. */
export async function getBlocks(): Promise<Block[]> {
  const s = loadSession()
  if (!s) return localBlocks()
  const cached = read<{ user: string; blocks: Block[] } | null>(CACHE, null)
  let mine = cached?.user === s.user ? cached.blocks : []
  try {
    mine = (await call<{ blocks: Block[] }>('/api/blocks', { token: s.token })).blocks ?? []
    write(CACHE, { user: s.user, blocks: mine })
  } catch (e) {
    if (e instanceof AuthError) mine = []
  }
  return [...mine, ...localBlocks()]
}
/** Quem a Partida rápida e as salas abertas devem evitar. */
export const avoidKeys = async () => (await getBlocks()).flatMap(playerKeys)

export async function block(t: Target) {
  const r = await call<{ block: Block; saved: boolean }>('/api/blocks', { method: 'POST', token: loadSession()?.token, body: JSON.stringify(t) })
  if (!r.saved) {
    const same = (b: Block) => (r.block.user ? b.user === r.block.user : !b.user && b.browser === r.block.browser)
    write(LOCAL, [r.block, ...localBlocks().filter((b) => !same(b))])
  }
  return r.block
}
export async function unblock(b: Block) {
  if (localBlocks().some((x) => x.id === b.id)) return write(LOCAL, localBlocks().filter((x) => x.id !== b.id))
  await call(`/api/blocks?id=${encodeURIComponent(b.id)}`, { method: 'DELETE', token: loadSession()?.token })
}
export const report = (t: Target, reason: Reason, text: string) =>
  call('/api/report', { method: 'POST', token: loadSession()?.token, body: JSON.stringify({ ...t, reason, text }) })
