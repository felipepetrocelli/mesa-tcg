// Atualiza os decks prontos (src/data/presetDecks.json) com o meta do momento.
// Fonte: estatísticas públicas do OPlayTCG (ranqueadas dos últimos 30 dias). Para cada um dos 20 líderes
// mais jogados, pega a lista exata de 50 cartas mais usada com ele. Roda todo mês pela GitHub Action
// "Decks prontos do meta" (.github/workflows/presets.yml); também dá para rodar à mão: node scripts/update-presets.mjs
// META_FILE=arquivo.json usa um arquivo local no lugar da internet (testes).
import { readFileSync, writeFileSync } from 'node:fs'

const OUT = new URL('../src/data/presetDecks.json', import.meta.url)
const META_URL = 'https://oplaytcg.com/api/meta/decks/en'
const CARDS_URL = 'https://raw.githubusercontent.com/buhbbl/punk-records/main/english/index/cards_by_id.json'
const TOP = 20
const WINDOW = 'd30|ranked|'
const COLOR_PT = { Red: 'Vermelho', Green: 'Verde', Blue: 'Azul', Purple: 'Roxo', Black: 'Preto', Yellow: 'Amarelo' }

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'PlaymatLive-presets/1.0 (+github action)', accept: 'application/json' } })
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  return r.json()
}

const meta = process.env.META_FILE ? JSON.parse(readFileSync(process.env.META_FILE, 'utf8')) : await getJson(META_URL)
const old = JSON.parse(readFileSync(OUT, 'utf8'))
const oldName = new Map(old.decks.map((d) => [d.leader, d.name]))

// Líderes por número de partidas (a carta mais jogada com o líder ≈ partidas do líder).
const leaders = Object.entries(meta.decks ?? {})
  .filter(([k, v]) => k.startsWith(WINDOW) && Array.isArray(v?.d) && v.d.length)
  .map(([k, v]) => {
    const leader = k.slice(WINDOW.length)
    const games = Math.max(0, ...(v.c ?? []).map((x) => x.g ?? 0))
    const lists = v.d.filter((d) => Array.isArray(d.k) && d.k.length === 50).sort((a, b) => (b.g ?? 0) - (a.g ?? 0))
    return { leader, games, list: lists[0] }
  })
  .filter((x) => x.list && /^[A-Z]+\d*-\d{3}$/.test(x.leader))
  .sort((a, b) => b.games - a.games)
  .slice(0, TOP)

if (leaders.length < 10) throw new Error(`Só ${leaders.length} líderes no meta; formato mudou? Nada foi alterado.`)

let names = null
const nameOf = async (id) => {
  if (oldName.has(id)) return oldName.get(id)
  names ??= await getJson(CARDS_URL).catch(() => ({}))
  const c = names[id]
  return c?.name ?? meta.cards?.[id]?.n ?? id
}

const decks = []
for (const { leader, list } of leaders) {
  const count = new Map()
  for (const id of list.k) count.set(id, (count.get(id) ?? 0) + 1)
  const cards = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id, n]) => `${id}x${n}`).join(' ')
  decks.push({ name: await nameOf(leader), leader, cards })
}
// Dois líderes com o mesmo nome: acrescenta as cores.
for (const d of decks) {
  if (decks.filter((x) => x.name === d.name).length < 2) continue
  names ??= await getJson(CARDS_URL).catch(() => ({}))
  const colors = names[d.leader]?.colors ?? names[d.leader]?.color ?? []
  const pt = (Array.isArray(colors) ? colors : String(colors).split(/[/ ]+/)).map((c) => COLOR_PT[c] ?? c).join('/')
  if (pt) d.name = `${d.name} (${pt})`
}

const same = JSON.stringify(decks) === JSON.stringify(old.decks)
if (same) {
  console.log('Decks prontos já estão em dia.')
} else {
  const updated = new Date().toISOString().slice(0, 10)
  writeFileSync(OUT, JSON.stringify({ source: old.source, updated, decks }, null, 1) + '\n')
  const before = new Set(old.decks.map((d) => d.leader))
  console.log(`Atualizado (${updated}): ${decks.length} decks. Novos líderes: ${decks.filter((d) => !before.has(d.leader)).map((d) => d.name).join(', ') || 'nenhum'}`)
}
