import type { DOState, Env } from '../core/env.ts'
import { fail, json } from '../core/http.ts'

type DayStats = { users: number; ev: Record<string, number>; leaders: Record<string, number>; modes: Record<string, number> }
const STAT_EVENTS = new Set(['visit', 'room', 'join', 'quick', 'solo', 'bot', 'tourney'])
/**
 * Contadores de uso por dia (Durable Object único). Chaves:
 * `d:<dia>` contadores; `u:<dia>:<navegador>` quem apareceu no dia; `cu:<navegador>` a última conta que entrou nele
 * (a mesma pessoa em dois aparelhos conta uma vez); `on:<navegador>` e `ou:<conta>` último sinal.
 */
export class Stats {
  state: DOState
  constructor(state: DOState) {
    this.state = state
  }
  async fetch(req: Request): Promise<Response> {
    const now = Date.now()
    const day = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10) // dia em Brasília
    if (new URL(req.url).pathname === '/seen') {
      const out: Record<string, number> = {}
      for (const u of (new URL(req.url).searchParams.get('users') ?? '').split(',').filter(Boolean).slice(0, 100)) {
        const t = await this.state.storage.get<number>(`ou:${u}`)
        if (t) out[u] = t
      }
      return json(out)
    }
    if (new URL(req.url).pathname === '/forget') {
      const user = new URL(req.url).searchParams.get('user') ?? ''
      await this.state.storage.delete(`ou:${user}`)
      for (const [k, u] of await this.state.storage.list<string>({ prefix: 'cu:' })) if (u === user) await this.state.storage.delete(k)
      return json({ ok: true })
    }
    if (req.method === 'GET') {
      const days: { day: string; s: DayStats }[] = []
      // Jogador único = a conta ou, sem login, o navegador. Vale também para os dias de antes de a pessoa entrar na conta.
      const owner = await this.state.storage.list<string>({ prefix: 'cu:' })
      const week = new Set<string>()
      const month = new Set<string>()
      for (let i = 0; i < 30; i++) {
        const d = day(now - i * 86400_000)
        const s = await this.state.storage.get<DayStats>(`d:${d}`)
        if (!s) continue
        const prefix = `u:${d}:`
        const people = new Set<string>()
        for (const k of (await this.state.storage.list<number>({ prefix })).keys()) {
          const cid = k.slice(prefix.length)
          const user = owner.get(`cu:${cid}`)
          people.add(user ? `conta:${user}` : `nav:${cid}`)
        }
        for (const p of people) {
          month.add(p)
          if (i < 7) week.add(p)
        }
        days.push({ day: d, s: { ...s, users: people.size } })
      }
      // Online agora: navegadores que deram sinal nos últimos 6 minutos (os antigos são apagados).
      let online = 0
      for (const [k, t] of await this.state.storage.list<number>({ prefix: 'on:' })) {
        if (now - t > 6 * 60_000) await this.state.storage.delete(k)
        else online++
      }
      return json({ online, days, unique: { week: week.size, month: month.size } })
    }
    const b = (await req.json().catch(() => ({}))) as { cid?: string; ev?: string; leader?: string; mode?: string }
    const cid = String(b.cid ?? '').slice(0, 40)
    if (!cid) return fail('Pedido inválido.')
    await this.state.storage.put(`on:${cid}`, now)
    const xu = req.headers.get('x-user')
    if (xu) {
      await this.state.storage.put(`ou:${xu}`, now)
      await this.state.storage.put(`cu:${cid}`, xu)
    }
    const ev = String(b.ev ?? '')
    if (ev === 'online' || !STAT_EVENTS.has(ev)) return json({ ok: true })
    const d = day(now)
    const key = `d:${d}`
    const s = (await this.state.storage.get<DayStats>(key)) ?? { users: 0, ev: {}, leaders: {}, modes: {} }
    const uk = `u:${d}:${cid}`
    if (!(await this.state.storage.get<number>(uk))) {
      s.users++
      await this.state.storage.put(uk, 1)
    }
    s.ev[ev] = (s.ev[ev] ?? 0) + 1
    const leader = String(b.leader ?? '')
    if (ev !== 'visit' && /^[A-Z0-9]{1,6}-\d{3}$/.test(leader)) s.leaders[leader] = (s.leaders[leader] ?? 0) + 1
    if (ev !== 'visit' && (b.mode === 'fisico' || b.mode === 'virtual')) s.modes[b.mode] = (s.modes[b.mode] ?? 0) + 1
    await this.state.storage.put(key, s)
    return json({ ok: true })
  }
}

/** Quando cada conta foi vista online por último (para a lista de amigos). */
export async function lastSeen(env: Env, users: string[]) {
  const r = await statsStub(env).fetch(new Request(`https://s/seen?users=${encodeURIComponent(users.join(','))}`))
  return (await r.json().catch(() => ({}))) as Record<string, number>
}
/** Conta apagada: esquece quando ela foi vista online. */
export const forgetSeen = (env: Env, user: string) => statsStub(env).fetch(new Request(`https://s/forget?user=${encodeURIComponent(user)}`, { method: 'POST' }))
export const statsStub = (env: Env) => env.STATS.get(env.STATS.idFromName('uso'))
