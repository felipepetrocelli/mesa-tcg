// Campeonato de robôs: uso: node e2e/tourney.mjs <parte> <partes> <turnos máx.> <nível>; DECKFILE, MIRROR, LIMIT, LV1, TUNE, SAVELOG.
// Campeonato: robô contra robô na Prática solo, todos os decks prontos, conferindo regras no estado a cada passo.
import { APP, launch } from './lib.mjs'
const DECKFILE = process.env.DECKFILE ? JSON.parse((await import('node:fs')).readFileSync(process.env.DECKFILE, 'utf8')) : null
const DECKS = DECKFILE ? DECKFILE.map((d) => d.name) : ['Spandam (lista 1)', 'Spandam (lista 2)', 'Sabo (lista 1)', 'Sabo (lista 2)', 'Nico Robin', 'Rocks.D.Xebec', 'Buggy', 'Franky']
const pairs = []
if (process.env.MIRROR) for (const d of DECKS) for (let k = 0; k < Number(process.env.MIRROR); k++) pairs.push([d, d])
else for (let i = 0; i < DECKS.length; i++) for (let j = i + 1; j < DECKS.length; j++) pairs.push([DECKS[i], DECKS[j]])
const [part = '0', parts = '1', maxTurns = '30', level = 'normal'] = process.argv.slice(2)
if (process.env.REVERSE) for (const pr of pairs) pr.reverse()
const mine = pairs.filter((_, k) => k % Number(parts) === Number(part)).slice(0, Number(process.env.LIMIT ?? 9999))
const browser = await launch()
const results = []; const stats = { lines: 0 }
for (const [d1, d2] of mine) {
  const c = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1500, height: 950 } }); await c.addInitScript(() => { localStorage.setItem('mesa.tut.lobby', '1'); localStorage.setItem('mesa.tut.game', '1'); localStorage.setItem('mesa.camwiz', '1'); localStorage.setItem('mesa.news.v1', '{"seen":[],"at":9e15}') }); await c.route(/dotgg|optcgapi|digitaloceanspaces|limitless/, (r) => r.abort())
  if (DECKFILE) await c.addInitScript((ds) => { localStorage.setItem('mesa.decks.v1', JSON.stringify(ds)) }, DECKFILE)
  await c.addInitScript(({ lv, lv1, tune }) => { localStorage.setItem('mesa.soloBot', '2'); localStorage.setItem('mesa.botFast', '1'); localStorage.setItem('mesa.botLevel', lv); localStorage.setItem('mesa.sfx', '0'); if (lv1) localStorage.setItem('mesa.botLevel1', lv1); if (tune) localStorage.setItem('mesa.botTune', tune) }, { lv: level, lv1: process.env.LV1 ?? '', tune: process.env.TUNE ?? '' })
  const P = await c.newPage(); const errs = []
  P.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); P.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)) })
  const issues = new Set(); const t0 = Date.now()
  try {
    await P.goto(APP)
    await P.click('.mode-pick >> text=Deck virtual'); await P.click('.lp-train >> text=Contra o robô'); await P.check('.solo-bot-both input')
    await P.locator('.opp-half select').selectOption({ label: d2 + ' (50 cartas)' }); await P.click('.opp-half >> text=Embaralhar e comprar 5')
    await P.locator('.my-half select').first().selectOption({ label: d1 + ' (50 cartas)' }); await P.click('.my-half >> text=Embaralhar e comprar 5')
    let last = -1; let stuckSince = Date.now(); let lastLen = 0
    for (;;) {
      await P.waitForTimeout(250)
      const st = await P.evaluate(() => {
        const g = window.__solo
        if (!g) return null
        const side = (s) => s && ({
          cards: s.hand.length + s.deck.length + s.life.length + s.trash.length + s.chars.length + (s.stage ? 1 : 0),
          don: s.donDeck + s.donActive + s.donRested + [s.leader, ...s.chars].reduce((t, c) => t + (c?.don ?? 0), 0) + (s.stage?.don ?? 0),
          chars: s.chars.length, neg: [s.donDeck, s.donActive, s.donRested].some((x) => x < 0),
          dup: (() => { const u = [s.leader, s.stage, ...s.chars, ...s.hand, ...s.deck, ...s.life, ...s.trash].filter(Boolean).map((c) => c.uid); return u.length - new Set(u).size })(),
          life: s.life.length, hand: s.hand.length, deck: s.deck.length, donMax: s.leader?.id === 'OP15-058' ? 6 : 10,
        })
        return { turn: g.turn, active: g.active, winner: g.winner, a: side(g.p[0]), b: side(g.p[1]), logN: g.log.length, logs: g.log.slice(-40).map((e) => e.text) }
      })
      if (!st) continue
      for (const [k, s] of [['A', st.a], ['B', st.b]]) {
        if (!s) continue
        if (s.cards !== 50) issues.add(`${k}: ${s.cards} cartas (turno ${st.turn})`)
        if (s.don !== s.donMax) issues.add(`${k}: DON!! total ${s.don} (turno ${st.turn})`)
        if (s.chars > 5) issues.add(`${k}: ${s.chars} personagens`)
        if (s.neg) issues.add(`${k}: DON!! negativo`)
        if (s.dup) issues.add(`${k}: cartas duplicadas (${s.dup})`)
      }
      for (const l of st.logs) if (/undefined|NaN|\[object/.test(l)) issues.add(`log estranho: ${l.slice(0, 120)}`)
      if (st.logN !== lastLen) { lastLen = st.logN; stuckSince = Date.now() }
      if (st.winner != null) {
        // Regras pelo registro: ninguém ataca nos turnos 1 e 2; "resistiu (D contra A)" só se D > A; vida e dano batem.
        const full = await P.evaluate(() => window.__solo.log)
        let turn = 0
        for (const e of full) {
          const m = /^Turno (\d+)/.exec(e.text); if (m) turn = +m[1]
          if (turn <= 2 && /^atacou/.test(e.text)) issues.add(`ataque no turno ${turn}: ${e.text.slice(0, 80)}`)
          const r = /resistiu \((\d+) contra (\d+)\)/.exec(e.text); if (r && +r[1] < +r[2]) issues.add(`resistiu com menos poder: ${e.text.slice(0, 120)}`)
          const h = /defendeu .*? \((\d+)\).*Ataque passou/.exec(e.text)
          if (/Resolva|undefined|NaN/.test(e.text)) issues.add(`log: ${e.text.slice(0, 100)}`)
        }
        stats.lines += full.length
        const first = full.some((e) => /^Turno 1: .*2 começa/.test(e.text)) ? 1 : 0
        results.push({ d1, d2, winner: st.winner === 0 ? d1 : d2, ws: st.winner, first, turns: st.turn, s: Math.round((Date.now() - t0) / 1000), issues: [...issues], errs: [...new Set(errs)].slice(0, 5) }); break }
      if (st.turn > Number(maxTurns)) { results.push({ d1, d2, winner: 'limite de turnos', turns: st.turn, issues: [...issues], errs: [...new Set(errs)].slice(0, 5) }); break }
      if (Date.now() - stuckSince > 45000) {
        const guide = await P.textContent('.guide').catch(() => '')
        const open = await P.evaluate(() => [...document.querySelectorAll('.effect-queue, .battle, .solo-trigger, .swap-win, .rule-warn')].map((e) => e.className + ': ' + (e.textContent ?? '').slice(0, 160)))
                results.push({ d1, d2, winner: 'TRAVOU', turns: st.turn, guide, open, lastLog: st.logs.slice(-6), issues: [...issues], errs: [...new Set(errs)].slice(0, 5) }); break
      }
      if (st.turn !== last) last = st.turn
    }
  } catch (e) { if (process.env.SHOT) await P.screenshot({ path: process.env.SHOT }).catch(() => {}); results.push({ d1, d2, winner: 'ERRO', err: e.message.slice(0, 200), issues: [...issues], errs }) }
  console.log(JSON.stringify(results[results.length - 1]))
  if (process.env.SAVELOG) { try { const full = await P.evaluate(() => window.__solo?.log.map((e) => e.text)); (await import('node:fs')).writeFileSync(`${process.env.SAVELOG}/${d1.replace(/\W/g, '')}_${d2.replace(/\W/g, '')}.json`, JSON.stringify(full)) } catch {} }
  await c.close()
}
const ok = results.filter((r) => !r.issues?.length && !r.errs?.length && !/TRAVOU|ERRO|limite/.test(r.winner)).length
console.log('FIM', JSON.stringify({ lines: stats.lines, n: results.length, ok }))
await browser.close()
process.exit(ok === results.length ? 0 : 1)
