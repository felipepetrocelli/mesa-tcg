/** Aparência do jogador: tapete, verso das cartas e figura do perfil. Os ids ficam salvos: não mude nem reaproveite. '' = padrão. */
export const MATS = ['noite', 'poente', 'mapa', 'tempestade', 'recife', 'conves', 'cerejeira', 'ouro'] as const
export const BACKS = ['bussola', 'ondas', 'tesouro', 'leme', 'estrelas', 'sol', 'flores'] as const
export const AVATARS = ['ancora', 'leme', 'bussola', 'navio', 'farol', 'baleia', 'polvo', 'tubarao', 'gaivota', 'bau', 'ilha', 'onda'] as const
export type MatId = (typeof MATS)[number] | ''
export type BackId = (typeof BACKS)[number] | ''
/** 'foto' = a foto enviada pela conta (só aparece para os outros depois de aprovada). */
export type AvatarId = (typeof AVATARS)[number] | 'foto' | ''
export type Look = { mat: MatId; back: BackId; avatar: AvatarId }

export const DEFAULT_LOOK: Look = { mat: '', back: '', avatar: '' }

/** Só deixa passar ids conhecidos: vem do outro jogador, do navegador e do pedido à API. */
export function cleanLook(x: unknown): Look {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  const pick = <T extends string>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : '')
  return { mat: pick(MATS, o.mat), back: pick(BACKS, o.back), avatar: pick([...AVATARS, 'foto'] as const, o.avatar) }
}

/** pending = esperando quem cuida do site conferir (só o dono vê); ok = aparece para todos; refused = não aceita, foto já apagada. */
export type PhotoStatus = 'pending' | 'ok' | 'refused'
/** Foto do perfil: JPEG quadrado, já reduzido pelo app. */
export const PHOTO_SIZE = 192
export const PHOTO_MAX_BYTES = 40_000

/** Figura que os outros veem: um id de AVATARS, 'foto:<id>' ou nada (aparece a inicial do nome). */
export type PublicAvatar = string
/** A conta logada recebe isto de GET /api/look. `photo` = imagem em data URL, também enquanto espera a aprovação. */
export type MyLook = { look: Look | null; status: PhotoStatus | null; photo: string | null }
