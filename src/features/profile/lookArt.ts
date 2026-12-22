/** Nomes e imagens da personalização. A arte sai de scripts/look-art.ts; tapetes e versos são aplicados em look.css. */
import type { AvatarId, BackId, MatId } from '../../../shared/look'

export const MAT_NAMES: Record<MatId, string> = {
  '': 'Padrão',
  noite: 'Mar à noite',
  poente: 'Pôr do sol',
  mapa: 'Mapa do tesouro',
  tempestade: 'Tempestade',
  recife: 'Fundo do mar',
  conves: 'Convés do navio',
  cerejeira: 'Cerejeira',
  ouro: 'Preto e dourado',
}
export const BACK_NAMES: Record<BackId, string> = {
  '': 'Padrão',
  bussola: 'Bússola',
  ondas: 'Ondas',
  tesouro: 'Mapa do tesouro',
  leme: 'Leme',
  estrelas: 'Constelação',
  sol: 'Sol no mar',
  flores: 'Flores',
}
export const AVATAR_NAMES: Record<Exclude<AvatarId, 'foto' | ''>, string> = {
  ancora: 'Âncora',
  leme: 'Leme',
  bussola: 'Bússola',
  navio: 'Navio',
  farol: 'Farol',
  baleia: 'Baleia',
  polvo: 'Polvo',
  tubarao: 'Tubarão',
  gaivota: 'Gaivota',
  bau: 'Baú',
  ilha: 'Ilha',
  onda: 'Onda',
}
const files = import.meta.glob<string>('../../assets/look/avatar-*.svg', { eager: true, query: '?url', import: 'default' })
export const avatarArt = (id: string): string | undefined => files[`../../assets/look/avatar-${id}.svg`]
