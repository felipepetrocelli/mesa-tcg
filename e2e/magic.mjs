// Magic no site publicado: telas, montador (Commander, importar em português) e duas contas com a câmera mostrando cartas de Magic.
// Usa dist-e2e-site (npm run build:e2e:site). Uso: node e2e/run.mjs magic   (SHOTS=pasta guarda as fotos das telas; CAM=arquivo .mjpeg com a mesa filmada)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { active, camStart, launch, page, pass, serveDist } from './lib.mjs'
import { makeEnv } from '../worker/test/fakes.ts'
import { startSupabase, SUPABASE } from '../worker/test/supabase.ts'

const db = await startSupabase()
const { env, DB } = makeEnv(SUPABASE)
DB.data.set('db:mode', 'supabase2')
delete env.DIGITAL
const web = await serveDist({ api: true, env, dist: 'dist-e2e-site' })
const browser = await launch(process.env.CAM ? [`--use-file-for-fake-video-capture=${process.env.CAM}`] : [])
const errs = []
const shots = process.env.SHOTS ?? path.join(os.tmpdir(), 'magic')
fs.mkdirSync(shots, { recursive: true })
const shot = (P, n, full = false) => process.env.SHOTS && P.screenshot({ path: path.join(shots, `${n}.png`), fullPage: full })

const COMMANDER = `Commander
1 Atraxa, Praetors' Voice

Deck
1 Anel Solar
1 Counterspell
1 Swords to Plowshares
1 Birds of Paradise
1 Command Tower
24 Forest
24 Island
24 Plains
22 Swamp`
/** Palavras de outro jogo que não podem aparecer na tela de Magic. */
const OTHER = /DON!!|(?<!\p{L})Líder(es)?(?!\p{L})|Bandai|OP\d\d-|Pokémon TCG|(?<!\p{L})prêmios?(?!\p{L})|Undefined|undefined|NaN/u
const left = []
async function clean(P, where, sel = 'body') {
  const all = await P.locator(sel).evaluateAll((l) => l.flatMap((e) => [e.innerText, ...[...e.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder')])]).filter(Boolean))
  for (const t of new Set(all.flatMap((x) => x.split('\n')))) if (OTHER.test(t)) left.push(`${where}: ${t}`)
}
const wide = (P) => P.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const home = async (P) => {
  await P.goto(web.url)
  await P.waitForSelector('.lobby')
}
const player = async (mobile = false) => {
  const P = await page(browser, { mobile, errs })
  if (!process.env.SHOTS) await P.context().route(/scryfall\.io/, (r) => r.abort())
  await home(P)
  await P.click('.game-pick >> text=Magic')
  await P.waitForSelector('.game-pick button.on:has-text("Magic")')
  return P
}

const steps = []
const step = (name, fn, chain = false) => steps.push({ name, fn, chain })

for (const mobile of [false, true])
  step(`telas de Magic no ${mobile ? 'celular' : 'PC'}`, async () => {
    const n = mobile ? 'celular' : 'PC'
    const P = await player(mobile)
    await shot(P, `${n}-inicio`, true)
    const tabs = await P.locator('.home-nav button').allInnerTexts()
    const tiles = new Map()
    for (const tab of tabs.length ? tabs.map((t) => t.trim()) : ['']) {
      if (tab) await P.locator(`.home-nav button:has-text("${tab}")`).click()
      await clean(P, `${n}, início ${tab}`)
      assert.ok((await wide(P)) <= 1, `${tab}: a tela passa para o lado`)
      for (const t of ['Meus decks', 'Minha coleção', 'Torneio entre amigos', 'Ranking e perfil', 'Meta do app', 'Histórico', 'Anotações por confronto', 'Regras']) if (await P.locator(`.lobby button:has-text("${t}"):visible`).count()) tiles.set(t, tab)
    }
    assert.equal(tiles.size, 8, `botões: ${[...tiles.keys()]}`)
    for (const [t, tab] of tiles) {
      await home(P)
      if (tab) await P.locator(`.home-nav button:has-text("${tab}")`).click()
      await P.locator(`.lobby button:has-text("${t}"):visible`).first().click()
      await P.locator('.overlay .dialog, .db').first().waitFor({ timeout: 10000 })
      await P.waitForTimeout(process.env.SHOTS ? 2500 : 500)
      await shot(P, `${n}-janela-${t}`)
      await clean(P, `${n}, janela "${t}"`, '.overlay, .db')
      assert.ok((await wide(P)) <= 1, `${t}: a tela passa para o lado`)
    }
    await P.context().close()
  })

let A, B
step('duas contas importam um deck de Commander, com carta pelo nome em português', async () => {
  A = await player()
  B = await player()
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await P.click('.lobby button:has-text("Meus decks"):visible')
    await P.click('button:has-text("Importar")')
    await P.locator('textarea').fill(COMMANDER)
    await P.waitForTimeout(500)
    await shot(P, 'importar')
    await P.click('button:has-text("Carregar deck")')
    await P.waitForSelector('text=Importado: 100 cartas')
    await P.locator('.dialog .win-x, .dialog button[aria-label="Fechar"]').last().click()
    await P.waitForTimeout(process.env.SHOTS ? 3000 : 300)
    await shot(P, 'montador')
    await P.click('button:has-text("Salvar nos meus decks")')
    await P.waitForTimeout(500)
    await clean(P, 'montador', '.overlay, .db')
    await home(P)
    await P.fill('input[placeholder="Ex.: Felipe"]', user)
    await P.click('text=Entrar / criar conta')
    await P.fill('.account-form input[placeholder="Usuário"]', user)
    await P.fill('.account-form input[type=password]', 'segredo1')
    await P.click('.account-form >> text=Criar conta')
    await P.waitForSelector('.dialog.account-menu')
    await P.reload()
    await P.waitForSelector(`.account-open:has-text("${user}")`)
    const sel = P.locator('.lp-deck select')
    await sel.selectOption({ label: await sel.locator('option', { hasText: 'Atraxa' }).first().textContent() })
  }
}, true)

step('partida pela câmera: vida em 40, veneno, marcador na carta e fim', async () => {
  await home(A)
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  const code = (await A.textContent('.wait-code')).trim()
  await B.goto(`${web.url}?sala=${code}&jogo=magic`)
  await B.waitForSelector('.status.conectado, .join button', { state: 'attached' })
  if (await B.locator('.join button:text-is("Entrar")').count()) await B.click('.join button:text-is("Entrar")')
  await camStart(A, B)
  await A.waitForTimeout(process.env.CAM ? 15000 : 800)
  await shot(A, 'partida')
  for (const P of [A, B]) await clean(P, 'na partida')
  // Comandante no deck: começa com 40.
  const life = (P) => P.locator('.counter .c-value.main').allInnerTexts()
  for (const P of [A, B]) assert.deepEqual((await life(P)).map(Number), [40, 40])
  await A.locator('button[aria-label="Vida menos 5"]').click()
  await A.locator('button:has-text("Outros contadores")').click()
  await A.waitForTimeout(300)
  await shot(A, 'contadores')
  await A.locator('button[aria-label="Veneno mais 1"]').first().click()
  await A.keyboard.press('Escape')
  await B.waitForFunction(() => [...document.querySelectorAll('.counter .c-value.main')].some((e) => e.innerText === '35'))
  // Marcador +1/+1 na carta: o segundo clique soma mais um.
  await A.locator('.tok-box button:has-text("+1/+1"), button:has-text("+1/+1")').first().click()
  const box = await A.locator('.opp-cam video, .opp-cam').first().boundingBox()
  await A.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await A.waitForTimeout(400)
  await A.locator('.opp-cam .tok, .tok').first().click()
  await A.waitForSelector('text=+2/+2')
  await A.waitForTimeout(400)
  await shot(A, 'marcador')
  const [P, Q] = await active(A, B)
  await pass(P)
  await Q.waitForSelector('.turnbar button.primary:enabled')
}, true)

step('em inglês', async () => {
  const P = await player()
  await P.click('button:has-text("English")')
  await P.waitForSelector('text=Play online')
  await shot(P, 'ingles', true)
  await P.context().close()
})

let fail = 0, broken = false
for (const s of steps.filter((s) => !process.env.ONLY || new RegExp(process.env.ONLY).test(s.name))) {
  if (s.chain && broken) {
    console.log(`- magic: ${s.name} (não rodou: depende do passo que falhou)`)
    continue
  }
  const t0 = Date.now()
  errs.length = left.length = 0
  try {
    await s.fn()
    assert.deepEqual([...new Set(left)], [], 'palavra de outro jogo')
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ magic: ${s.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    broken ||= s.chain
    console.log(`✗ magic: ${s.name}\n   ${String(e.message).split('\n').slice(0, 40).join('\n   ')}`)
    if (left.length) console.log(`   ${[...new Set(left)].join('\n   ')}`)
    for (const [i, P] of browser.contexts().flatMap((c) => c.pages()).entries()) await P.screenshot({ path: path.join(shots, `falhou-${steps.indexOf(s) + 1}-${i}.png`) }).catch(() => {})
  }
}
await browser.close()
web.close()
await db.stop()
process.exit(fail ? 1 : 0)
