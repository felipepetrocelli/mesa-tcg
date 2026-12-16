// Atualização manual dos decks prontos (Felipe escolheu OPlayTCG, à mão, em 16/12/2026).
// Rode no console de uma aba aberta em https://oplaytcg.com (o site bloqueia acesso automático de servidores).
// Saída: o conteúdo de src/data/presetDecks.json. Mantém os nomes em português dos líderes que já existem
// (cole o JSON atual em OLD antes de rodar) e junta as cores quando dois líderes têm o mesmo nome.
const OLD = { decks: [] } // cole aqui o conteúdo atual de src/data/presetDecks.json
const j = await (await fetch('/api/meta/decks/en')).json()
const W = 'd30|ranked|'
const oldName = new Map(OLD.decks.map((d) => [d.leader, d.name]))
const top = Object.entries(j.decks)
  .filter(([k, v]) => k.startsWith(W) && v.d?.some((d) => d.k?.length === 50))
  .map(([k, v]) => ({ leader: k.slice(W.length), games: Math.max(0, ...v.c.map((x) => x.g)), list: v.d.filter((d) => d.k.length === 50).sort((a, b) => b.g - a.g)[0] }))
  .sort((a, b) => b.games - a.games)
  .slice(0, 20)
const decks = top.map(({ leader, list }) => {
  const m = new Map()
  for (const id of list.k) m.set(id, (m.get(id) ?? 0) + 1)
  const cards = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id, n]) => `${id}x${n}`).join(' ')
  return { name: oldName.get(leader) ?? leader, leader, cards }
})
JSON.stringify({ source: 'OPlayTCG, ranqueadas dos últimos 30 dias (lista mais jogada de cada líder)', updated: new Date().toISOString().slice(0, 10), decks }, null, 1)
