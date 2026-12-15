/**
 * Zonas do playmat de One Piece Card Game, em coordenadas normalizadas (0 a 1)
 * do quadro da câmera de cada jogador, vista de cima e com o jogador embaixo.
 */
export type ZoneId = 'characters' | 'life' | 'leader' | 'stage' | 'deck' | 'trash' | 'donDeck' | 'cost'
export type Zone = { id: ZoneId; label: string; x: number; y: number; w: number; h: number }

export const ZONES: Zone[] = [
  { id: 'characters', label: 'Personagens (até 5)', x: 0.17, y: 0.04, w: 0.66, h: 0.4 },
  { id: 'life', label: 'Vida', x: 0.02, y: 0.04, w: 0.13, h: 0.58 },
  { id: 'leader', label: 'Líder', x: 0.3, y: 0.48, w: 0.18, h: 0.3 },
  { id: 'stage', label: 'Estágio', x: 0.51, y: 0.48, w: 0.16, h: 0.3 },
  { id: 'deck', label: 'Deck', x: 0.85, y: 0.3, w: 0.13, h: 0.32 },
  { id: 'trash', label: 'Lixo', x: 0.85, y: 0.66, w: 0.13, h: 0.3 },
  { id: 'donDeck', label: 'DON!! deck', x: 0.02, y: 0.66, w: 0.13, h: 0.3 },
  { id: 'cost', label: 'Área de custo (DON!!)', x: 0.17, y: 0.81, w: 0.66, h: 0.16 },
]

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

/** Zonas onde não tentamos identificar a carta: DON!! padrão na área de custo e no deck de DON!!, verso no deck e no lixo. */
export const FACELESS = new Set<ZoneId>(['cost', 'donDeck', 'deck', 'trash'])
