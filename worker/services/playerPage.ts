import { ACHIEVEMENTS } from '../../shared/goals.ts'
import { PAGE_DECKS, type PlayerPage } from '../../shared/player.ts'
import type { Env } from '../core/env.ts'
import { USER_RE } from '../core/validate.ts'
import { cleanDeck, getDecks } from '../db/decks.ts'
import { getGoals } from '../db/goals.ts'
import { getAvatars } from '../db/looks.ts'
import { openDb, type Db } from '../db/open.ts'
import { profileOf, seasonOf, type GameScore, type Profile } from '../db/profiles.ts'
import { getSuspension } from '../db/suspensions.ts'
import { userExists } from '../db/users.ts'

/** Junta o que aparece na página pública da conta; null se ela não existe. */
export async function playerPage(db: Db, user: string): Promise<PlayerPage | null> {
  if (!USER_RE.test(user) || !(await userExists(db, user))) return null
  const [p, goals, avatars, decks, suspended] = await Promise.all([
    profileOf(db, user),
    getGoals(db, user),
    db.sql ? getAvatars(db, [user]) : ({} as Record<string, string>),
    getDecks(db, user) as Promise<{ page?: boolean; public?: boolean }[]>,
    getSuspension(db, user),
  ])
  const id = seasonOf(Date.now())
  /** Pontos do mês, ou zero se a pessoa ainda não jogou nele. */
  const season = (s: GameScore | Profile) => {
    const live = s.season === id
    return { id, points: (live && s.sPoints) || 0, wins: (live && s.sWins) || 0, losses: (live && s.sLosses) || 0 }
  }
  const games = Object.entries(p.games ?? {}).map(([g, s]) => [g, { points: s.points, wins: s.wins, losses: s.losses, rankedWins: s.rankedWins, rankedLosses: s.rankedLosses, season: season(s) }] as const)
  return {
    user,
    avatar: avatars[user] ?? '',
    points: p.points,
    wins: p.wins,
    losses: p.losses,
    rankedWins: p.rankedWins,
    rankedLosses: p.rankedLosses,
    season: season(p),
    ...(games.length && { games: Object.fromEntries(games) }),
    leaders: p.leaders ?? {},
    medals: ACHIEVEMENTS.filter((a) => goals.got[a.id]).map((a) => a.id),
    // Nome de deck é texto livre: conta suspensa não mostra nenhum.
    decks: suspended ? [] : decks.filter((d) => d?.page === true).slice(0, PAGE_DECKS).map(cleanDeck),
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** O site com o título e a prévia do link (WhatsApp, Discord) deste jogador. */
export function withPreview(html: string, p: PlayerPage): string {
  const games = p.wins + p.losses
  const title = `${p.user} no Playmat Live`
  const text = [
    games ? `${count(p.wins, 'vitória', 'vitórias')} em ${count(games, 'partida online', 'partidas online')}` : '',
    p.medals.length ? count(p.medals.length, 'conquista', 'conquistas') : '',
    p.decks.length ? count(p.decks.length, 'deck para ver e copiar', 'decks para ver e copiar') : '',
  ].filter(Boolean).join(' · ') || 'Veja o perfil e jogue One Piece Card Game à distância.'
  const meta = (h: string, attr: string, v: string) => h.replace(new RegExp(`(<meta ${attr} content=")[^"]*`), (_, a: string) => a + esc(v))
  let out = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
  out = meta(out, 'name="description"', text)
  out = meta(out, 'property="og:title"', title)
  return meta(out, 'property="og:description"', text)
}

/** GET /j/nome: o mesmo site, com a prévia do jogador. Fica fora dos buscadores: quem divulga o link é o dono. */
export async function servePlayer(req: Request, bindings: Env, user: string): Promise<Response> {
  const site = await bindings.ASSETS.fetch(new Request(new URL('/', req.url)))
  let html = await site.text()
  let status = site.status
  // Prévia de PR (sem banco) ou banco fora do ar: a página abre e o próprio app avisa.
  if (site.ok && bindings.DB)
    try {
      const p = await playerPage(await openDb(bindings), user)
      if (p) html = withPreview(html, p)
      else status = 404
    } catch (e) {
      console.error(`Página do jogador: ${(e as Error).message}`)
    }
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex' } })
}
