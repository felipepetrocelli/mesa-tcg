// O site como é publicado: só cartas físicas, sem o jogo digital (DIGITAL_ON desligado no site e no servidor).
// Tela inicial, links e dados antigos do navegador, o que saiu do build e duas contas jogando pela câmera (vídeo de mentira do Chromium).
// Usa dist-e2e-site (npm run build:e2e:site). Uso: node e2e/run.mjs fisico   (SHOTS=pasta guarda as fotos das telas)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { active, camStart, launch, page, pass, ROOT, serveDist, homeButton } from './lib.mjs'
import { makeEnv } from '../worker/test/fakes.ts'
import { startSupabase, SUPABASE } from '../worker/test/supabase.ts'
import lessonsPt from '../src/data/lessons/pt.ts'
import lessonsEn from '../src/data/lessons/en.ts'

const DIST = 'dist-e2e-site'
const db = await startSupabase()
const { env, DB } = makeEnv(SUPABASE)
DB.data.set('db:mode', 'supabase2')
// Os testes da API ligam o jogo digital; o servidor publicado não.
delete env.DIGITAL
const web = await serveDist({ api: true, env, dist: DIST })
const browser = await launch()
const errs = []
const shots = process.env.SHOTS ?? path.join(os.tmpdir(), 'fisico')
const shot = (P, n) => process.env.SHOTS && P.screenshot({ path: path.join(shots, `${n}.png`), fullPage: true })

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'))
const preset = read('src/data/presetDecks.json').decks[0]
const deck = (name) => ({ name, leader: preset.leader, cards: Object.fromEntries(preset.cards.split(' ').map((x) => { const [id, n] = x.split('x'); return [id, +n] })), updated: 1 })

/** Nada disto pode ser oferecido na tela. */
const GONE = /deck virtual|deck digital|robô|prática solo|partida guiada|desafios?\b|\baulas?\b|selado|boosters?\b|em destaque|destaques\b|deck pronto|\btreinar\b/i
/** Textos esquecidos no passo atual: reprovam no fim dele, sem impedir o resto da partida. */
const left = []
/** Confere textos e dicas (title) da tela. */
async function clean(P, where, sel = 'body') {
  const all = await P.locator(sel).evaluateAll((l) => l.flatMap((e) => [e.innerText, ...[...e.querySelectorAll('[title],[aria-label],[placeholder],option')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder'), x.tagName === 'OPTION' ? x.textContent : ''])]).filter(Boolean))
  const bad = [...new Set(all.flatMap((t) => t.split('\n')).filter((t) => GONE.test(t)))]
  bad.push(...(await P.evaluate(() => [...document.querySelectorAll('img, image')].map((x) => x.getAttribute('src') ?? x.getAttribute('href') ?? '').filter((u) => /dotgg|optcgapi|limitless|onepiece-cardgame/.test(u)))))
  for (const t of bad) if (!left.includes(`${where}: ${t}`)) left.push(`${where}: ${t}`)
}
const home = async (P, query = '') => {
  await P.goto(web.url + query)
  await P.waitForSelector('.lobby')
}
/** Passa por todas as partes da tela inicial. */
async function eachTab(P, fn) {
  const tabs = await P.locator('.home-nav button').allInnerTexts()
  if (!tabs.length) return fn('PC')
  for (const [i, t] of tabs.entries()) {
    await P.locator('.home-nav button').nth(i).click()
    await fn(t.trim())
  }
  await P.locator('.home-nav button').first().click()
}

const steps = []
/** `chain`: passo das duas contas, que depende do anterior. */
const step = (name, fn, chain = false) => steps.push({ name, fn, chain })

// Pedaços dos dados e das telas que só existem com o jogo digital ligado.
const daily = read('src/data/dailyPuzzles.json')
const drills = Object.values(read('src/data/lessonDrills.json'))
const TILES = ['Contra o robô', 'Prática solo', 'Primeira partida guiada', 'Desafio do dia', 'Desafios entre amigos', 'Aulas por líder', 'Modo selado', 'Treinar um confronto', 'Partidas em destaque']
const lit = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const MARKERS = [
  ...[daily[0], daily.at(-1)].map((d, i) => [`desafio do dia ${i ? daily.length : 1}`, lit(d.me.deck)]),
  ['situações das aulas', lit(drills[0].turn.board.me.deck)],
  ...[['português', lessonsPt], ['inglês', lessonsEn]].map(([l, x]) => [`aulas em ${l}`, lit(Object.values(x)[0].idea.slice(0, 60))]),
  // Só a câmera usa as fotos (dotgg), sem mostrar; as outras fontes eram só para a tela.
  ['imagem oficial na tela', /optcgapi\.com\/media/],
  // Só o botão: o dicionário do inglês pode ter o texto como chave.
  ...TILES.map((t) => [`botão "${t}"`, new RegExp(`title:\\s*["'\`]${t}["'\`]`)]),
]
/** Quais marcas aparecem nos arquivos de um build. */
function found(dist) {
  const dir = path.join(ROOT, dist)
  const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(js|html|json|css)$/.test(f))
  return MARKERS.flatMap(([name, re]) => files.filter((f) => re.test(fs.readFileSync(path.join(dir, f), 'utf8'))).map((f) => `${name}: ${f}`))
}

step('o build publicado não leva o jogo digital', async () => {
  // As marcas têm de existir no build com o jogo digital; sem isso, a checagem passaria à toa.
  if (fs.existsSync(path.join(ROOT, 'dist-e2e/index.html'))) {
    const on = found('dist-e2e').join('\n')
    assert.deepEqual(MARKERS.map(([n]) => n).filter((n) => !on.includes(`${n}:`)), [], 'marcas que não existem mais nem no build de teste: atualize a lista')
  }
  assert.deepEqual(found(DIST), [])
})

step('carta desenhada pelo app: sem imagem nem texto oficial, com link para o site da Bandai', async () => {
  const P = await page(browser, { errs, decks: [deck('Meu deck')] })
  await P.addInitScript(() => localStorage.setItem('mesa.activeDeck', '0'))
  await home(P)
  const lead = P.locator('.lp-leader .text-card.drawn')
  await lead.waitFor({ timeout: 30000 })
  assert.ok((await lead.innerText()).includes(preset.leader), 'a carta desenhada mostra o código')
  await lead.click({ button: 'right' })
  await P.waitForSelector('.hover-preview.pinned .text-card.drawn')
  assert.equal(await P.getAttribute('.hover-preview.pinned a.official-link', 'href'), `https://en.onepiece-cardgame.com/cardlist/?freewords=${preset.leader}`)
  await P.waitForTimeout(1500)
  assert.equal(await P.locator('.hover-preview .hp-body > p').count(), 0, 'o texto oficial da carta aparece')
  await clean(P, 'janela da carta')
  await shot(P, 'carta')
  await P.context().close()
})

step('o servidor recusa a fila do deck virtual e aceita a de cartas físicas', async () => {
  const post = (id, mode) => fetch(`${web.url}api/queue`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, name: id, mode, code: `SALA${id}` }) })
  assert.equal((await post('V1', 'virtual')).status, 400)
  assert.deepEqual(await (await fetch(`${web.url}api/queue`)).json(), { waiting: 0 })
  const ok = await post('F1', 'fisico')
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).status, 'waiting')
  await fetch(`${web.url}api/queue?id=F1`, { method: 'DELETE' })
})

/** O que um navegador antigo pode ter guardado do jogo digital. */
const card = (id, uid) => ({ uid, id })
const oldGame = () => ({
  at: Date.now() - 60_000, isHost: true, turn: { activeIsHost: true, turn: 4 }, battle: null, log: [],
  me: { name: 'Ana', life: 4, don: 4, donRested: 0 },
  vs: { deckName: preset.name, leader: card(preset.leader, 'l'), chars: [], stage: null, life: [card('OP18-008', 'v')], hand: [card('OP18-010', 'm')], deck: [card('OP18-011', 'd')], trash: [], donDeck: 6, donActive: 4, donRested: 0, mulliganUsed: true, started: true, lastTurnDone: 3 },
})
const oldRun = { id: 's1', packId: '569118', label: 'OP-18', packs: Array(6).fill(['OP18-008', 'OP18-010']), opened: 6, leader: 'OP18-001', cards: { 'OP18-008': 4 }, foePacks: Array(6).fill(['OP18-011']) }

for (const mobile of [false, true]) {
  const nome = mobile ? 'celular' : 'PC'
  step(`tela inicial no ${nome}: só cartas físicas, na primeira visita e com dados antigos do jogo digital`, async () => {
    for (const old of [false, true]) {
      const P = await page(browser, { mobile, errs, decks: old ? [deck('Meu deck')] : null })
      if (!mobile) await P.setViewportSize({ width: 1366, height: 768 })
      const quando = old ? 'dados antigos' : 'primeira visita'
      if (old)
        await P.addInitScript(([game, run]) => {
          if (sessionStorage.antigo) return
          sessionStorage.antigo = '1'
          localStorage.setItem('mesa.mode', 'virtual')
          // Depois do único deck da pessoa vêm os prontos.
          localStorage.setItem('mesa.activeDeck', '1')
          localStorage.setItem('mesa.game.VELHA', game)
          localStorage.setItem('mesa.sealed.v1', run)
          localStorage.setItem('mesa.solo.save', '{"at":1}')
          localStorage.setItem('mesa.name', 'Ana')
        }, [JSON.stringify(oldGame()), JSON.stringify(oldRun)])
      await home(P)
      await P.waitForTimeout(1500)
      let notes = 0
      await eachTab(P, async (tab) => {
        await shot(P, `${nome}-${quando}-${tab}`)
        await clean(P, `${nome}, ${quando}, ${tab}`)
        assert.notEqual(tab, 'Treinar', 'a aba "Treinar" continua na barra')
        assert.ok((await P.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${tab}: a tela passa para o lado`)
        const tile = P.locator('button:has-text("Anotações por confronto")')
        if (!(await tile.count())) return
        notes++
        await tile.click()
        await P.waitForSelector('.dialog.notes')
        await P.click('.dialog.notes .win-x, .dialog.notes button[aria-label="Fechar"]')
        await P.waitForSelector('.dialog.notes', { state: 'detached' })
      })
      assert.equal(notes, 1, '"Anotações por confronto" não está na tela inicial')
      assert.equal(await P.locator('.mode-pick').count(), 0, 'a escolha de modo continua na tela')
      if (!old) {
        await homeButton(P, 'Como jogar')
        for (let i = 0; i < 20 && (await P.locator('.tut').count()); i++) {
          await clean(P, `${nome}, "Como jogar", passo ${i + 1}`)
          // Cada passo destaca algo (menos as boas-vindas): a tela troca de parte sozinha.
          if (i) await P.locator('.tut-hi:visible').waitFor({ timeout: 3000 })
          await P.locator('.tut button.primary').click()
        }
      } else {
        assert.equal(await P.locator('button:has-text("Voltar à partida")').count(), 0, 'oferece voltar a uma partida digital')
        const create = P.locator('button.lp-cta:has-text("Criar sala")')
        // O deck pronto não vale para cartas físicas: ou a tela já usa o deck da pessoa, ou pede para escolher.
        const sel = P.locator('.lp-deck select')
        if (!/Meu deck/.test(await sel.locator('option:checked').textContent())) assert.ok(await create.isDisabled(), 'deixa criar sala com deck pronto')
        await sel.selectOption({ label: await sel.locator('option', { hasText: 'Meu deck' }).first().textContent() })
        await P.waitForFunction(() => [...document.querySelectorAll('button.lp-cta')].some((b) => /Criar sala/.test(b.textContent) && !b.disabled), null, { timeout: 10000 })
        assert.deepEqual(JSON.parse(await P.evaluate(() => localStorage.getItem('mesa.sealed.v1'))), oldRun, 'a rodada selada salva foi apagada ou mudada')
      }
      await P.context().close()
    }
  })
}

step('links antigos (?desafio, ?desafio=CÓDIGO, ?aulas, ?destaques) abrem a tela inicial', async () => {
  for (const mobile of [false, true]) {
    const P = await page(browser, { mobile, errs })
    for (const q of ['?desafio', '?desafio=ABC123', '?aulas', '?destaques']) {
      await home(P, q)
      await P.waitForTimeout(1200)
      assert.equal(await P.locator('.dialog').count(), 0, `${q} abriu uma janela`)
      assert.ok(await P.locator('.lp-online').isVisible(), `${q} não mostra "Jogar online"`)
      await clean(P, q)
    }
    await P.context().close()
  }
})

step('janelas da tela inicial não falam do jogo digital', async () => {
  const P = await page(browser, { errs, decks: [deck('Meu deck')] })
  await home(P)
  const names = ['Montar deck', 'Minha coleção', 'Torneio entre amigos', 'Liga entre amigos', 'Grupos e lojas', 'Ranking', 'Meu perfil', 'Meta do app', 'Histórico', 'Anotações por confronto', 'Regras']
  for (const n of names) {
    await homeButton(P, n)
    const win = P.locator('.overlay .dialog, .db').first()
    await win.waitFor({ timeout: 10000 })
    await P.waitForTimeout(700)
    await shot(P, `janela-${n}`)
    await clean(P, `janela "${n}"`, '.overlay, .db')
    await home(P)
  }
  await P.context().close()
})

// ---- Duas contas, com decks próprios e câmera ----
let A, B
const both = () => [A, B]
/** Quem perde clica em Desistir; o outro vê a vitória. */
async function giveUp(loser, winner) {
  await loser.click('button:has-text("Desistir")')
  await loser.click('.end-confirm >> text=Sim, desistir')
  await loser.waitForSelector('.gameover.lost')
  await winner.waitForSelector('.gameover.won')
}
const turnOf = async (P) => Number(/Turno (\d+)/.exec(await P.locator('.turnbar').innerText())?.[1])

step('duas contas criadas pela tela inicial, com amizade e deck próprio', async () => {
  A = await page(browser, { errs, decks: [deck('Deck da ana')] })
  B = await page(browser, { errs, decks: [deck('Deck do beto')] })
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await home(P)
    await P.click('text=Entrar / criar conta')
    await P.fill('.account-form input[placeholder="Usuário"]', user)
    await P.fill('.account-form input[type=password]', 'segredo1')
    await P.click('.account-form >> text=Criar conta')
    await P.waitForSelector('.dialog.account-menu')
    await P.reload()
    await P.waitForSelector(`.account-open:has-text("${user}")`)
    const sel = P.locator('.lp-deck select')
    await sel.selectOption({ label: await sel.locator('option', { hasText: 'Deck d' }).first().textContent() })
    await P.fill('input[placeholder="Ex.: Felipe"]', user)
  }
  for (const [P, friend] of [[A, 'beto'], [B, 'ana']]) {
    await home(P)
    await P.click('.friends summary')
    await P.fill('.fr-add input', friend)
    await P.click('.fr-add button')
    await P.waitForSelector(`.fr-name:text-is("${friend}")`)
  }
}, true)

step('partida rápida pela câmera: vídeos, dados, quatro turnos, desistência e pontos no ranking', async () => {
  for (const P of both()) await home(P)
  for (const P of both()) await P.click('.quick-btn:has-text("Partida rápida")')
  await B.waitForSelector('.quick-box >> text=Vale pontos no ranking')
  await camStart(A, B)
  for (let t = 1; t <= 4; t++) {
    const [P, Q] = await active(A, B)
    assert.equal(P, t % 2 ? A : B, `turno ${t}: a vez é da pessoa errada`)
    for (const X of both()) assert.equal(await turnOf(X), t)
    await pass(P)
    await Q.waitForSelector('.turnbar button.primary:enabled')
  }
  await A.waitForTimeout(500)
  await shot(A, 'partida')
  for (const P of both()) await clean(P, 'na partida')
  await giveUp(B, A)
  for (const P of both()) await clean(P, 'no fim da partida')
  for (const P of both()) {
    await home(P)
    await homeButton(P, 'Ranking')
    await P.waitForSelector('.rank-table tbody tr >> nth=1')
    const rows = await P.locator('.rank-table tbody tr').evaluateAll((l) => l.map((r) => [1, 2, 3, 4].map((i) => (r.cells[i].querySelector('.rk-user')?.lastChild ?? r.cells[i]).textContent.trim()).join(' ')))
    assert.deepEqual(rows, ['ana 3 1 0', 'beto 0 0 1'])
    await clean(P, 'no ranking')
  }
}, true)

step('sala por código com melhor de 3: beto vence por 2 × 0', async () => {
  for (const P of both()) await home(P)
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  await A.check('.wait-open:has-text("Jogar melhor de 3") input')
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
  await B.click('.join button:text-is("Entrar")')
  await camStart(A, B)
  await giveUp(A, B)
  for (const P of both()) await P.click('.gameover button:has-text("Jogar o jogo 2")')
  // Quem perdeu o jogo anterior escolhe quem começa.
  await A.click('.first-pick >> text=Eu começo')
  await A.waitForSelector('.turnbar button.primary:enabled')
  assert.equal(await turnOf(B), 1)
  await A.waitForTimeout(1500)
  await giveUp(A, B)
  await B.waitForSelector('.gameover:has-text("Você venceu a melhor de 3!")')
}, true)

step('agenda: a partida marcada é de cartas físicas e os dois entram na hora', async () => {
  await home(A)
  await A.click('.mt-panel >> text=Marcar')
  await A.waitForSelector('.meetup option:text-is("beto")', { state: 'attached' })
  await clean(A, 'na janela de marcar partida', '.meetup')
  const d = new Date(Date.now() + 12 * 60_000), two = (n) => String(n).padStart(2, '0')
  await A.fill('.meetup input[type=date]', `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)
  await A.fill('.meetup input[type=time]', `${two(d.getHours())}:${two(d.getMinutes())}`)
  const sent = A.waitForRequest((r) => r.method() === 'POST' && /\/api\/meetups/.test(r.url()))
  await A.click('.meetup button.primary')
  assert.equal((await sent).postDataJSON().mode, 'fisico')
  await A.click('.meetup >> text=Pronto')
  await home(B)
  await B.click('.mt-ask >> text=Aceitar')
  await B.waitForSelector('.mt-row >> text=Confirmada')
  await home(A)
  await A.click('.mt-open >> text=Entrar na sala')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  await B.click('.mt-open >> text=Entrar na sala')
  await camStart(A, B)
  await giveUp(B, A)
}, true)

let fail = 0, broken = false
fs.mkdirSync(shots, { recursive: true })
for (const s of steps) {
  if (s.chain && broken) {
    console.log(`- site publicado: ${s.name} (não rodou: depende do passo que falhou)`)
    continue
  }
  const t0 = Date.now()
  errs.length = left.length = 0
  let played = false
  try {
    await s.fn()
    played = true
    assert.deepEqual(left, [], 'ainda fala do jogo digital')
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ site publicado: ${s.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    broken ||= s.chain && !played
    console.log(`✗ site publicado: ${s.name}\n   ${String(e.message).split('\n').slice(0, 60).join('\n   ')}`)
    for (const [i, P] of browser.contexts().flatMap((c) => c.pages()).entries()) await P.screenshot({ path: path.join(shots, `falhou-${steps.indexOf(s) + 1}-${i}.png`) }).catch(() => {})
    if (!played && left.length) console.log(`   E ainda fala do jogo digital:\n   ${left.join('\n   ')}`)
    console.log(`   Fotos: ${shots}`)
    // As páginas do passo que falhou não atrapalham os próximos.
    if (!s.chain) for (const c of browser.contexts()) await c.close()
  }
}
await browser.close()
web.close()
await db.stop()
process.exit(fail ? 1 : 0)
