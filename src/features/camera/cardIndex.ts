import pathsData from '../../data/cardPaths.json'

/** Espelho das imagens no GitHub (raw.githubusercontent.com libera CORS e costuma funcionar em qualquer rede). */
const MIRROR = 'https://raw.githubusercontent.com/CharmCompanion/OharaTCG/HEAD/assets/cards/'

export const indexIds: string[] = pathsData.ids.split(',')
const paths: string[] = pathsData.paths.split(',')
const byId = new Map(indexIds.map((id, i) => [id, paths[i]]))

export function mirrorImg(id: string): string | null {
  const p = byId.get(id)
  return p ? (p.startsWith('http') ? p : MIRROR + p) : null
}
