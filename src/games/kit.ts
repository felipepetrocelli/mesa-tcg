/** Peças que os jogos usam para montar o `GameData` deles. */
import { SITE_URL } from '../shared/brand'

/** Arquivo de `public/`. Aberto como arquivo no PC, o app busca no site publicado (public/_headers libera). */
export const assetUrl = (path: string) => (globalThis.location?.protocol === 'file:' ? SITE_URL + path : path)

/** Nome sem acento, espaço nem pontuação, para comparar. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const PT = new Map<string, string>()
/** Texto oficial em português de uma carta, achado pelo texto em inglês (as bandeiras da janela da carta trocam entre os dois). */
export const setCardPt = (en: string, pt: string) => void PT.set(en, pt)
export const cardPt = (en: string) => PT.get(en)
