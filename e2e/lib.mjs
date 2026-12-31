// Ajudantes dos testes de navegador (Playwright). APP = página do jogo (build de teste, PeerJS local).
import { chromium, devices } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const APP = process.env.APP ?? `file://${ROOT}/dist-e2e/index.html`

export function launch(extra = []) {
  return chromium.launch({
    executablePath: process.env.CHROME || undefined,
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...extra],
  })
}

/** Página nova sem tutorial, sem assistente da câmera e sem imagens de cartas (mais rápido). */
export async function page(browser, { mobile = false, decks = null, errs = [] } = {}) {
  const c = await browser.newContext(mobile ? { ...devices['Pixel 7'], deviceScaleFactor: 1, locale: 'pt-BR' } : { locale: 'pt-BR', viewport: { width: 1520, height: 820 }, deviceScaleFactor: Number(process.env.SCALE ?? 1), permissions: ['camera', 'microphone'] })
  await c.addInitScript((d) => {
    localStorage.setItem('mesa.tut.lobby', '1')
    localStorage.setItem('mesa.tut.game', '1')
    localStorage.setItem('mesa.camwiz', '1')
    localStorage.setItem('mesa.sfx', '0')
    // Data no futuro: a janela de novidades não abre sozinha no meio dos testes.
    if (!localStorage.getItem('mesa.news.v1')) localStorage.setItem('mesa.news.v1', '{"seen":[],"at":9e15}')
    if (d) localStorage.setItem('mesa.decks.v1', JSON.stringify(d))
  }, decks)
  // SHOTS=pasta: fotos das telas, com as imagens das cartas.
  if (!process.env.SHOTS) await c.route(/dotgg|optcgapi|digitaloceanspaces|limitless|\/api\/yugioh\/img\//, (r) => r.abort())
  const p = await c.newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text()) && errs.push('console: ' + m.text()))
  return p
}

/** Tela inicial no celular: abre a parte pela barra de baixo (Jogar, Treinar, Competir, Decks). No PC não faz nada. */
export async function homeTab(P, name) {
  await P.waitForSelector('.lobby')
  const b = P.locator(`.home-nav button:has-text("${name}")`)
  if (await b.count()) await b.click()
}

/** Clica num botão da tela inicial pelo nome exato (atalho ou botão do topo), em qualquer parte dela. Devolve a parte onde ele está. */
export async function homeButton(P, name) {
  await P.waitForSelector('.lobby')
  const b = P.locator(`.lobby button:text-is("${name}"):visible, .lobby button:has(strong:text-is("${name}")):visible`).first()
  const tabs = P.locator('.home-nav button')
  for (let i = 0; i < (await tabs.count()) && !(await b.count()); i++) await tabs.nth(i).click()
  await b.click()
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Passa o turno (confirma se o jogo perguntar). */
export async function pass(P) {
  await P.click('.turnbar button.primary')
  await P.waitForTimeout(250)
  if (await P.locator('.end-confirm').count()) await P.click('.end-confirm >> text=Sim')
}

/** Arrasta com o mouse de um ponto a outro, em passos (como uma pessoa). */
export async function drag(P, from, to, mid) {
  await P.mouse.move(from.x, from.y)
  await P.mouse.down()
  await P.mouse.move(from.x + 30, from.y - 30, { steps: 5 })
  if (mid) await mid()
  await P.mouse.move(to.x, to.y, { steps: 15 })
  await P.waitForTimeout(150)
  await P.mouse.up()
}
export const center = async (loc) => {
  const b = await loc.boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** Na tela inicial: deck virtual pronto da Nico Robin. */
export async function pickDeck(P) {
  await P.click('.mode-pick >> text=Deck virtual')
  await P.locator('select').filter({ has: P.locator('option', { hasText: 'Nico Robin' }) }).first().selectOption({ label: 'Nico Robin (50 cartas)' })
}

/** Sala online entre duas páginas com deck virtual (Nico Robin), as duas mantêm a mão; A começa. `onWait`: na tela de espera, antes de B entrar. */
export async function digitalRoom(A, B, app = APP, onWait = null) {
  for (const [P, name] of [[A, 'Felipe'], [B, 'Rival']]) {
    await P.goto(app)
    await pickDeck(P)
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
    if (P === A) {
      await A.click('text=Criar sala')
      await A.waitForSelector('.status.aguardando', { timeout: 20000 })
    }
  }
  await onWait?.()
  const code = (await A.textContent('.room code')).trim()
  await B.fill('input[placeholder="Código da sala"]', code)
  await B.click('.join button:text-is("Entrar")')
  await startGame(A, B)
}

/** Começo da partida na sala: 1º os dados (rolam sozinhos entre dois decks digitais), A começa se puder escolher; 2º a mão inicial. */
export async function startGame(A, B) {
  for (const P of [A, B]) await P.waitForSelector('.status.conectado', { state: 'attached', timeout: 30000 })
  for (let i = 0; i < 60 && !(await A.locator('.dice-btns').count()) && !(await B.locator('.dice-btns').count()); i++) await A.waitForTimeout(250)
  await A.waitForTimeout(1500)
  if (await A.locator('.dice-btns button:text-is("Eu começo")').count()) await A.click('.dice-btns button:text-is("Eu começo")')
  else await B.click('.dice-btns button >> nth=1')
  await A.waitForTimeout(800)
  await keepHands(A, B)
  await A.waitForTimeout(1500)
}

/** Sala com cartas físicas dos dois lados, com a partida já no turno 1. */
export async function camRoom(A, B, app = APP) {
  for (const [P, name] of [[A, 'Felipe'], [B, 'Celular']]) {
    await P.context().grantPermissions(['camera', 'microphone'])
    await P.goto(app)
    await P.click('.mode-pick >> text=Cartas físicas')
    const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
    await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
  }
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
  await B.click('.join button:text-is("Entrar")')
  await camStart(A, B)
}

/** Começo da partida entre duas câmeras: espera os vídeos, joga os dados e quem ganha faz A começar. */
export async function camStart(A, B) {
  for (const P of [A, B]) await P.waitForFunction(() => document.querySelector('.opp-cam video')?.videoWidth > 0, null, { timeout: 30000 })
  await A.click('button:has-text("Jogar dados")')
  for (let i = 0; i < 40; i++) {
    await A.waitForTimeout(500)
    for (const P of [A, B]) {
      const pick = P.locator('.dice-btns button:enabled', { hasText: /Eu começo/ })
      if (!(await pick.count())) continue
      await (P === A ? pick : P.locator('.dice-btns button').nth(1)).click()
      await A.waitForTimeout(2000)
      return
    }
  }
  throw new Error('ninguém pôde escolher quem começa')
}

/** Mão inicial dos dois lados. */
export async function keepHands(A, B) {
  for (const P of [A, B]) {
    await P.click('text=Embaralhar e comprar 5')
    await P.click('text=/Manter mão e colocar \\d+ vidas/')
  }
}

/** Quem está com o turno agora. */
export async function active(A, B) {
  return (await A.locator('.turnbar button.primary:enabled').count()) ? [A, B] : [B, A]
}

/** Serve dist-e2e por http (localhost), como o site de verdade. Alguns testes precisam: no file:// o Chromium de teste às vezes perde o localStorage. Com `api`, responde /api/* e /j/* com o servidor de verdade, em memória (`env`: outro ambiente, como o do api-server.mjs, com banco). `dist`: outra pasta de build, como a dist-e2e-site (o site como é publicado). */
export async function serveDist({ api = false, env = null, dist = 'dist-e2e' } = {}) {
  const worker = api ? (await import('../worker/index.ts')).default : null
  if (api) env ??= (await import('../worker/test/fakes.ts')).makeEnv().env
  const http = await import('node:http')
  const dir = path.join(ROOT, dist)
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
  // Página pública do jogador: o servidor devolve o site com a prévia do link.
  if (api) env.ASSETS = { fetch: async () => new Response(fs.readFileSync(path.join(dir, 'index.html'))) }
  const srv = http.createServer(async (req, res) => {
    if (worker && /^\/(api|j)\//.test(req.url)) {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const r = await worker.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env)
      return res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()))
    }
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const f = path.join(dir, u === '/' ? 'index.html' : u)
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() }
}
