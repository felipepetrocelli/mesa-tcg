// Atualiza os decks prontos (src/data/presetDecks.json) com o meta do momento.
// Fonte: API pública do Limitless (play.limitlesstcg.com), torneios de One Piece dos últimos 30 dias. Para cada um
// dos 20 líderes mais jogados, pega a lista de 50 cartas do jogador mais bem colocado com ele. Roda todo mês pela GitHub Action
// "Decks prontos do meta" (.github/workflows/presets.yml); também dá para rodar à mão: node scripts/update-presets.mjs
// META_FILE=arquivo.json usa torneios salvos num arquivo no lugar da internet (testes).
import { readFileSync, writeFileSync } from 'node:fs'

const OUT = new URL('../src/data/presetDecks.json', import.meta.url)
const API = 'https://play.limitlesstcg.com/api'
const META_FILE = process.env.META_FILE
const DAYS = 30
const CARDS_URL = 'https://raw.githubusercontent.com/buhbbl/punk-records/main/english/index/cards_by_id.json'
const TOP = 20
const COLOR_PT = { Red: 'Vermelho', Green: 'Verde', Blue: 'Azul', Purple: 'Roxo', Black: 'Preto', Yellow: 'Amarelo' }

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'PlaymatLive-presets/1.0 (+github action)', accept: 'application/json' } })
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  return r.json()
}

const old = JSON.parse(readFileSync(OUT, 'utf8'))
const oldName = new Map(old.decks.map((d) => [d.leader, d.name]))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Torneios de One Piece dos últimos 30 dias no Limitless (API pública). Popularidade = quantas vezes o líder
// aparece nas classificações; lista = a do jogador mais bem colocado com aquele líder (quando o torneio publica listas).
const since = Date.now() - DAYS * 864e5
const tours = META_FILE
  ? JSON.parse(readFileSync(META_FILE, 'utf8'))
  : await (async () => {
      const all = await getJson(`${API}/tournaments?game=OP&limit=500`)
      const recent = all.filter((t) => Date.parse(t.date) >= since && (t.players ?? 0) >= 16)
      const out = []
      for (const t of recent) {
        try {
          out.push({ ...t, standings: await getJson(`${API}/tournaments/${t.id}/standings`) })
        } catch (e) {
          console.log('pulei', t.name, e.message)
        }
        await sleep(400)
      }
      return out
    })()

const toId = (c) => `${c.set}-${c.number}`
const stats = new Map() // líder → { n, name, best }
for (const t of tours) {
  for (const s of t.standings ?? []) {
    const leader = s.deck?.id
    if (!leader || !/^[A-Z]+\d*-\d{3}$/.test(leader)) continue
    const st = stats.get(leader) ?? { n: 0, name: s.deck.name, best: null }
    st.n++
    const dl = s.decklist
    if (dl?.leader) {
      const count = new Map()
      for (const [k, v] of Object.entries(dl)) {
        if (k === 'leader' || !Array.isArray(v)) continue
        for (const c of v) count.set(toId(c), (count.get(toId(c)) ?? 0) + c.count)
      }
      const total = [...count.values()].reduce((a, b) => a + b, 0)
      // Nota: colocação relativa (1º de 100 = 0,01); empate: torneio mais recente.
      const score = (s.placing ?? 999) / Math.max(1, t.players ?? 1) - Date.parse(t.date) / 1e15
      if (total === 50 && toId(dl.leader) === leader && (!st.best || score < st.best.score)) st.best = { score, count }
    }
    stats.set(leader, st)
  }
}
const leaders = [...stats]
  .filter(([, st]) => st.best)
  .sort((a, b) => b[1].n - a[1].n)
  .slice(0, TOP)
  .map(([leader, st]) => ({ leader, name: st.name, count: st.best.count }))

if (leaders.length < 10) throw new Error(`Só ${leaders.length} líderes com lista nos últimos ${DAYS} dias; nada foi alterado.`)

let names = null
const nameOf = async (id, fallback) => {
  if (oldName.has(id)) return oldName.get(id)
  names ??= await getJson(CARDS_URL).catch(() => ({}))
  return names[id]?.name ?? fallback ?? id
}

const decks = []
for (const { leader, name, count } of leaders) {
  const cards = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id, n]) => `${id}x${n}`).join(' ')
  decks.push({ name: await nameOf(leader, name), leader, cards })
}
// Dois líderes com o mesmo nome: acrescenta as cores.
for (const d of decks) {
  const baseName = (n) => n.replace(/ \(.*\)$/, '')
  if (/\(/.test(d.name) || decks.filter((x) => baseName(x.name) === d.name).length < 2) continue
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
  writeFileSync(OUT, JSON.stringify({ source: 'Limitless (play.limitlesstcg.com), torneios dos últimos 30 dias', updated, decks }, null, 1) + '\n')
  const before = new Set(old.decks.map((d) => d.leader))
  console.log(`Atualizado (${updated}): ${decks.length} decks. Novos líderes: ${decks.filter((d) => !before.has(d.leader)).map((d) => d.name).join(', ') || 'nenhum'}`)
}
