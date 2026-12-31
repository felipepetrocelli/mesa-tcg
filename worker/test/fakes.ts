/** Imitações em memória do KV e dos Durable Objects da Cloudflare, para testar a API sem deploy. */
import worker, { CardPhotos, Matchmaker, Ranked, Stats, Tournament } from '../index.ts'

export class MemoryKV {
  data = new Map<string, string>()
  async get(key: string) {
    return this.data.get(key) ?? null
  }
  async put(key: string, value: string) {
    this.data.set(key, value)
  }
  async delete(key: string) {
    this.data.delete(key)
  }
  async list(opts: { prefix: string; limit?: number; cursor?: string }) {
    const all = [...this.data.keys()].filter((k) => k.startsWith(opts.prefix) && k > (opts.cursor ?? '')).sort()
    const keys = all.slice(0, opts.limit ?? 1000).map((name) => ({ name }))
    return keys.length < all.length ? { keys, list_complete: false, cursor: keys[keys.length - 1].name } : { keys, list_complete: true }
  }
}

class MemoryStorage {
  m = new Map<string, unknown>()
  alarmAt: number | null = null
  async getAlarm() {
    return this.alarmAt
  }
  async setAlarm(at: number) {
    this.alarmAt = at
  }
  async get<T>(k: string) {
    return structuredClone(this.m.get(k)) as T | undefined
  }
  async put(k: string, v: unknown) {
    this.m.set(k, structuredClone(v))
  }
  async delete(k: string) {
    return this.m.delete(k)
  }
  async list<T>(o: { prefix: string }) {
    return new Map([...this.m].filter(([k]) => k.startsWith(o.prefix)).map(([k, v]) => [k, structuredClone(v)])) as Map<string, T>
  }
}

type DO = { fetch(req: Request): Promise<Response> }
function namespace(make: (state: { storage: MemoryStorage }) => DO) {
  const objs = new Map<string, DO>()
  return {
    idFromName: (name: string) => name,
    get: (id: unknown) => {
      const k = String(id)
      if (!objs.has(k)) objs.set(k, make({ storage: new MemoryStorage() }))
      return objs.get(k)!
    },
  }
}

export function makeEnv(vars: Record<string, string> = {}) {
  const DB = new MemoryKV()
  const rankedStorage = new MemoryStorage()
  let ranked: Ranked
  const env = {
    ADMINS: 'admin1',
    // Os testes antigos jogam com deck digital; o servidor de verdade não aceita (test/physical.test.ts).
    DIGITAL: '1',
    ...vars,
    DB,
    ASSETS: { fetch: async () => new Response('site', { status: 200 }) },
    MATCH: namespace((s) => new Matchmaker(s, self as never)),
    TOURNEY: namespace((s) => new Tournament(s)),
    STATS: namespace((s) => new Stats(s)),
    RANKED: namespace(() => ranked),
    PHOTOS: namespace((s) => new CardPhotos(s)),
  }
  const self: unknown = env
  ranked = new Ranked({ storage: rankedStorage }, env as never)
  /** Adianta o relógio do ranking: tudo o que está guardado fica `ms` mais velho e o alarme toca, se venceu. */
  const passRanked = async (ms: number) => {
    for (const m of rankedStorage.m.values()) (m as { due: number }).due -= ms
    if (rankedStorage.alarmAt !== null) rankedStorage.alarmAt -= ms
    if (rankedStorage.alarmAt !== null && rankedStorage.alarmAt <= Date.now()) {
      rankedStorage.alarmAt = null
      await ranked.alarm()
    }
  }
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const init: RequestInit = { method, headers: { 'content-type': 'application/json', ...headers } }
    if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body)
    const r = await worker.fetch(new Request(`https://app.test${path}`, init), env as never)
    const text = await r.text()
    let data: any = text
    try {
      data = JSON.parse(text)
    } catch {
      /* texto puro */
    }
    return { status: r.status, data }
  }
  /** Duas contas (tokens) que se acham pela partida rápida, numa sala com esse código. */
  const quick = async (host: string, guest: string, code: string) => {
    const post = (id: string, token: string, c: string) => call('POST', '/api/queue', { id: `${id}${code}`, name: id, mode: 'virtual', code: c }, { authorization: `Bearer ${token}` })
    await post('host', host, code)
    const g = (await post('guest', guest, 'OUTRA')).data
    const h = (await post('host', host, code)).data
    return { g, h }
  }
  return { env, DB, call, quick, passRanked, rankedStorage }
}
