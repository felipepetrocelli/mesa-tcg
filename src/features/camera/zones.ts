import { G } from '../../games'
import type { Zone } from '../../games/types'

/**
 * Zonas do playmat do jogo escolhido (GameDef.zones), em coordenadas normalizadas (0 a 1)
 * do quadro da câmera de cada jogador, vista de cima e com o jogador embaixo.
 */
export type { Zone }
export type ZoneId = string

export const ZONES: Zone[] = G.zones

export function zoneAt(nx: number, ny: number): ZoneId | null {
  for (const z of ZONES) if (nx >= z.x && nx <= z.x + z.w && ny >= z.y && ny <= z.y + z.h) return z.id
  // Fora das zonas: aproxima pela zona mais próxima do centro.
  let best: ZoneId | null = null
  let bd = 0.08
  for (const z of ZONES) {
    const dx = Math.max(z.x - nx, 0, nx - (z.x + z.w))
    const dy = Math.max(z.y - ny, 0, ny - (z.y + z.h))
    const d = Math.hypot(dx, dy)
    if (d < bd) { bd = d; best = z.id }
  }
  return best
}

/** Zonas onde não tentamos identificar a carta: verso, pilha e, em One Piece, DON!!. */
export const FACELESS: ReadonlySet<ZoneId> = new Set(G.faceless)
/** Pilhas: na minha mesa, a carta de cima aparece quando a leitura é segura. */
export const PILES: ReadonlySet<ZoneId> = new Set(['deck', 'trash', 'discard', 'graveyard'])
