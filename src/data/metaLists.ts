import metaLists from './metaLists.json'

/** Lista mais usada no meta (OPlayTCG) para cada líder: 20 decks prontos + líderes 21 a 60. */
export const META = metaLists as { source: string; updated: string; lists: Record<string, { name: string; cards: string }> }
export const metaOf = (leaderId: string | null | undefined) => {
  const l = leaderId ? META.lists[leaderId.split('_')[0]] : undefined
  return l ? [...l.cards.matchAll(/([A-Z0-9]+-\d{3}[A-Za-z0-9_]*)x(\d+)/g)].map((m) => ({ id: m[1], n: Number(m[2]) })) : []
}
