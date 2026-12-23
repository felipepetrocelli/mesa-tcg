/** Grupos e lojas: página com membros, ranking e torneios. Usado pelo site, pelo servidor e pelos testes; sem tela e sem banco. */
import { leagueTable, type LeagueGame, type LeagueRow } from './league.ts'

export type GroupKind = 'grupo' | 'loja'
/** 'dono' é calculado (quem é ajudante há mais tempo; sem ajudante, o membro mais antigo). 'fora' = tirado, não volta pelo código. */
export type GroupRole = 'dono' | 'ajudante' | 'membro' | 'fora'
export type GroupInfo = { kind: GroupKind; name: string; about: string; place: string; link: string }
/** `unread`: recados novos desde a última visita. */
export type GroupSummary = { code: string; kind: GroupKind; name: string; members: number; unread: number }
export type ChatMessage = { id: number; user: string; text: string; at: number }
/** Uma página de recados, do mais antigo para o mais novo. `more`: há anteriores. */
export type ChatPage = { messages: ChatMessage[]; more: boolean }
export type GroupTourney = { code: string; name: string; by: string | null; created: number; starts: number | null }
/** O que qualquer pessoa com o código vê. */
export type GroupCard = GroupInfo & { code: string; members: number; me: GroupRole | null }
/** O que só os membros veem. */
export type GroupInside = {
  people: { user: string; role: Exclude<GroupRole, 'fora'> }[]
  /** Quem foi tirado; só para quem cuida. */
  out: string[]
  /** Mês mostrado (AAAA-MM) ou 'all' (últimos 12 meses). */
  season: string
  seasons: string[]
  /** [perdedor, vencedor, partidas] do período. */
  pairs: [string, string, number][]
  games: LeagueGame[]
  tourneys: GroupTourney[]
}
export type Group = GroupCard & { inside: GroupInside | null }

/** Partidas de cada dupla que contam por mês (o mesmo número está em group_loss, no banco). */
export const GROUP_PER_PAIR = 10
export const GROUP_MAX = 200
/** Tamanho de um recado (o mesmo número está na tabela group_messages). */
export const CHAT_MAX = 500

/** Texto de um recado: sem caracteres de controle nem os que invertem a escrita, e sem linhas vazias demais. Vazio se não sobrar nada visível. */
export function cleanChat(s: unknown): string {
  const t = String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/(?![\n\u200d\u{E0020}-\u{E007F}])[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim()
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(t) ? t : ''
}

export const isStaff = (r: GroupRole | null) => r === 'dono' || r === 'ajudante'
/** Em loja só a equipe marca torneio; em grupo de amigos, qualquer membro. */
export const canAddTourney = (g: Pick<GroupCard, 'kind' | 'me'>) => isStaff(g.me) || (g.kind === 'grupo' && g.me === 'membro')

/** Mesma conta da liga, só com quem já jogou no período. */
export const groupTable = (g: Pick<GroupInside, 'people' | 'pairs'>): LeagueRow[] =>
  leagueTable({ members: g.people.map((p) => p.user), pairs: g.pairs }).filter((r) => r.wins + r.losses > 0)

/** Endereço da loja ou do grupo: só https, para nunca virar um link que roda código. Vazio se não servir. */
export function cleanLink(s: unknown): string {
  const raw = String(s ?? '').trim()
  if (!raw) return ''
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && u.href.length <= 200 ? u.href : ''
  } catch {
    return ''
  }
}
