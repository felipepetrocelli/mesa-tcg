import { randomB64 } from '../core/crypto.ts'
import { fail, json } from '../core/http.ts'
import { blocked, readSeat, type Player, type Seat } from './matchmaker.ts'

/** Sala que o dono escolheu mostrar na lista. `pub` é o número que vai para a lista; o código da sala só sai para quem entra. */
type OpenRoom = Seat & { pub: string; since: number; taken?: { by: string; at: number; name: string } }

/** O app do dono renova a cada 20 s. A folga é para a aba em segundo plano, que o navegador só acorda uma vez por minuto. */
const ALIVE_MS = 75_000
/** Alguém tocou em "Entrar": a sala some da lista enquanto a conexão abre. Se ele desistir, volta. */
const HOLD_MS = 30_000
const MAX_ROOMS = 500
const MAX_LIST = 50

/** Lista de salas abertas (em memória, dentro do Matchmaker). O bloqueio vale para os dois lados, na lista e na entrada. */
export class OpenRooms {
  rooms = new Map<string, OpenRoom>()
  /** Guarda quem se encontrou em cada sala, para denunciar ou bloquear depois. */
  private met: (code: string, now: number, players: Player[]) => Promise<void>
  private barred: (seat: Seat, before?: Seat) => Promise<Response | null>
  /** Modo de jogo que o servidor não aceita: o texto da recusa, ou null. */
  private modeProblem: (mode: string) => string | null
  constructor(met: OpenRooms['met'], barred: OpenRooms['barred'], modeProblem: OpenRooms['modeProblem']) {
    this.met = met
    this.barred = barred
    this.modeProblem = modeProblem
  }

  async fetch(req: Request, path: string, now: number): Promise<Response> {
    for (const [k, r] of this.rooms) if (now - r.ts > ALIVE_MS) this.rooms.delete(k)
    if (req.method === 'DELETE') return this.close(new URL(req.url).searchParams.get('id') ?? '', now)
    if (req.method !== 'POST') return fail('Pedido inválido.')
    const { seat, room } = await readSeat(req, now)
    if (!seat.id) return fail('Pedido inválido.')
    if (path === '/api/rooms/list') return json({ rooms: this.visible(seat, now).filter((r) => r.game === seat.game).slice(0, MAX_LIST).map((r) => ({ id: r.pub, name: r.name, mode: r.mode, secs: Math.round((now - r.since) / 1000) })) })
    const gone = this.modeProblem(seat.mode)
    if (gone) return fail(gone)
    if (path === '/api/rooms/join') return this.join(seat, room, now)
    return this.publish(seat, now)
  }

  private async publish(seat: Seat, now: number) {
    if (seat.code.length < 4) return fail('Pedido inválido.')
    const no = await this.barred(seat, this.rooms.get(seat.id))
    if (no) {
      this.rooms.delete(seat.id)
      return no
    }
    const before = this.rooms.get(seat.id)
    const same = before?.code === seat.code ? before : undefined
    if (!before && this.rooms.size >= MAX_ROOMS) return fail('Há salas abertas demais agora. Tente de novo daqui a pouco.', 503)
    this.rooms.set(seat.id, { ...seat, pub: same?.pub ?? randomB64(9), since: same?.since ?? now, taken: same?.taken })
    return json({ ok: true })
  }
  /** Sai da lista. Se alguém da lista acabou de entrar, diz o nome: com ele o dono pode denunciar ou bloquear. */
  private close(id: string, now: number) {
    const r = this.rooms.get(id)
    this.rooms.delete(id)
    return json({ opp: r && held(r, now) ? r.taken!.name : null })
  }
  private visible(who: Seat, now: number) {
    return [...this.rooms.values()].filter((r) => r.id !== who.id && !this.modeProblem(r.mode) && !held(r, now) && !blocked(r, who) && !blocked(who, r)).sort((a, b) => a.since - b.since)
  }
  private async join(seat: Seat, pub: string, now: number) {
    const no = await this.barred(seat)
    if (no) return no
    const r = this.visible(seat, now).find((x) => x.pub === pub)
    // A mesma resposta para sala cheia, fechada ou bloqueada: ninguém descobre que foi bloqueado.
    if (!r) return fail('Essa sala não está mais aberta. Escolha outra.', 409)
    if (r.game !== seat.game) return fail('Essa sala é de outro jogo.')
    if (r.mode !== seat.mode) return fail('Essa sala é do outro modo de jogo.')
    // Cada jogador segura uma sala por vez.
    for (const x of this.rooms.values()) if (x.taken?.by === seat.id) x.taken = undefined
    r.taken = { by: seat.id, at: now, name: seat.name }
    await this.met(r.code, now, [r, seat])
    return json({ code: r.code, opp: r.name })
  }
}

const held = (r: OpenRoom, now: number) => !!r.taken && now - r.taken.at < HOLD_MS
