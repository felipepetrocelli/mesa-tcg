// Pokémon no site publicado: escolha do jogo, janelas, montador e duas contas jogando pela câmera (vídeo de mentira do Chromium).
// Usa dist-e2e-site (npm run build:e2e:site). Uso: node e2e/run.mjs jogos   (SHOTS=pasta guarda as fotos das telas)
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
const browser = await launch()
const errs = []
const shots = process.env.SHOTS ?? path.join(os.tmpdir(), 'jogos')
fs.mkdirSync(shots, { recursive: true })
const shot = (P, n, full = false) => process.env.SHOTS && P.screenshot({ path: path.join(shots, `${n}.png`), fullPage: full })

const LIST = `Pokémon: 12
3 Charmander OBF 26
3 Charmeleon OBF 27
4 Charizard ex OBF 125
2 Pidgey OBF 162

Trainer: 34
4 Ultra Ball SVI 196
30 Fire Energy SVE 2`
/** Palavras de outro jogo que não podem aparecer na tela de Pokémon. */
const OTHER = /One Piece|DON!!|(?<!\p{L})Líder(es)?(?!\p{L})|Bandai|OP\d\d-|(?<!\p{L})vidas?(?!\p{L})/u
const left = []
async function clean(P, where, sel = 'body') {
  const all = await P.locator(sel).evaluateAll((l) => l.flatMap((e) => [e.innerText, ...[...e.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder')])]).filter(Boolean))
  // O botão que troca para One Piece pode dizer o nome dele.
  for (const t of new Set(all.flatMap((x) => x.split('\n')))) if (OTHER.test(t) && t !== 'One Piece') left.push(`${where}: ${t}`)
}
const home = async (P) => {
  await P.goto(web.url)
  await P.waitForSelector('.lobby')
}
async function eachTab(P, fn) {
  const n = await P.locator('.home-nav button').count()
  if (!n) return fn('PC')
  for (let i = 0; i < n; i++) {
    await P.locator('.home-nav button').nth(i).click()
    await fn((await P.locator('.home-nav button').nth(i).innerText()).trim())
  }
  await P.locator('.home-nav button').first().click()
}
const player = async (mobile = false) => {
  const P = await page(browser, { mobile, errs })
  // Nenhuma foto nem texto oficial: a página não pode nem pedir.
  P.on('request', (r) => /pokemontcg\.io|assets\.tcgdex|limitless.*\.(png|webp|jpg)|\/pokemon\/text\//.test(r.url()) && left.push(`pediu ${r.url()}`))
  await home(P)
  await P.click('.game-pick >> text=Pokémon')
  await P.waitForSelector('.game-pick button.on:has-text("Pokémon")')
  return P
}

const steps = []
const step = (name, fn, chain = false) => steps.push({ name, fn, chain })

for (const mobile of [false, true])
  step(`tela inicial e janelas no ${mobile ? 'celular' : 'PC'} falam só de Pokémon`, async () => {
    const n = mobile ? 'celular' : 'PC'
    const P = await player(mobile)
    const tiles = new Map()
    await eachTab(P, async (tab) => {
      await P.waitForTimeout(300)
      await shot(P, `${n}-inicio-${tab}`, true)
      await clean(P, `${n}, ${tab}`)
      assert.ok((await P.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${tab}: a tela passa para o lado`)
      for (const t of ['Meus decks', 'Minha coleção', 'Torneio entre amigos', 'Liga entre amigos', 'Grupos e lojas', 'Ranking e perfil', 'Meta do app', 'Histórico', 'Anotações por confronto', 'Regras']) if (await P.locator(`.lobby button:has-text("${t}"):visible`).count()) tiles.set(t, tab)
    })
    assert.equal(tiles.size, 10, `botões: ${[...tiles.keys()]}`)
    for (const [t, tab] of tiles) {
      await home(P)
      if (tab !== 'PC') await P.locator(`.home-nav button:has-text("${tab}")`).click()
      await P.locator(`.lobby button:has-text("${t}"):visible`).first().click()
      await P.locator('.overlay .dialog, .db').first().waitFor({ timeout: 10000 })
      await P.waitForTimeout(600)
      await shot(P, `${n}-janela-${t}`)
      await clean(P, `${n}, janela "${t}"`, '.overlay, .db')
      assert.ok((await P.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${t}: a tela passa para o lado`)
    }
    await P.context().close()
  })

let A, B
step('duas contas importam o deck no montador, e ele não aparece em One Piece', async () => {
  A = await player()
  B = await player()
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await P.click('.lobby button:has-text("Meus decks"):visible')
    await P.click('button:has-text("Importar")')
    await P.locator('textarea').fill(LIST)
    await P.waitForTimeout(300)
    await shot(P, 'importar')
    await P.click('button:has-text("Carregar deck")')
    await P.waitForSelector('text=Importado: 46 cartas')
    await P.locator('.dialog .win-x, .dialog button[aria-label="Fechar"]').last().click()
    await P.click('button:has-text("Salvar nos meus decks")')
    await P.waitForTimeout(500)
    await shot(P, 'montador')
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
    await sel.selectOption({ label: await sel.locator('option', { hasText: 'Charizard' }).first().textContent() })
  }
  const names = await A.locator('.lp-deck select option').allInnerTexts()
  await A.click('.game-pick >> text=One Piece')
  await A.waitForSelector('.game-pick button.on:has-text("One Piece")')
  const op = await A.locator('.lp-deck select option').allInnerTexts()
  assert.ok(!op.some((t) => names.includes(t) && t !== 'Nenhum'), `deck de Pokémon em One Piece: ${op}`)
  await A.click('.game-pick >> text=Pokémon')
  await A.waitForSelector('.game-pick button.on:has-text("Pokémon")')
}, true)

step('sala por link com quem estava em One Piece: o jogo troca sozinho, prêmios e fim com confirmação', async () => {
  await home(A)
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  const code = (await A.textContent('.wait-code')).trim()
  // beto volta para One Piece e entra pelo link
  await B.click('.game-pick >> text=One Piece')
  await B.waitForSelector('.game-pick button.on:has-text("One Piece")')
  await B.goto(`${web.url}?sala=${code}&jogo=pokemon`)
  await B.waitForSelector('.game-pick button.on:has-text("Pokémon"), .status.conectado', { state: 'attached' })
  if (await B.locator('.join button:text-is("Entrar")').count()) await B.click('.join button:text-is("Entrar")')
  await camStart(A, B)
  await A.waitForTimeout(800)
  await shot(A, 'partida')
  for (const P of [A, B]) await clean(P, 'na partida')
  for (let t = 0; t < 2; t++) {
    const [P, Q] = await active(A, B)
    await pass(P)
    await Q.waitForSelector('.turnbar button.primary:enabled')
  }
  // Seis prêmios: chegou a zero, o app pergunta e o oponente confirma.
  for (let i = 0; i < 6; i++) await A.locator('button:has-text("Peguei 1 prêmio")').first().click()
  await A.waitForSelector('text=Sim, venci')
  await shot(A, 'fim-pergunta')
  await A.click('text=Sim, venci')
  await B.waitForTimeout(500)
  await shot(B, 'fim-confirma')
  await B.locator('.dialog button.primary, .req button.primary, button:has-text("Aceitar"), button:has-text("Confirmar")').first().click()
  await A.waitForSelector('.gameover.won')
  await B.waitForSelector('.gameover.lost')
  await shot(A, 'fim')
  for (const P of [A, B]) await clean(P, 'no fim')
}, true)

let fail = 0, broken = false
for (const s of steps.filter((s) => !process.env.ONLY || new RegExp(process.env.ONLY).test(s.name))) {
  if (s.chain && broken) {
    console.log(`- jogos: ${s.name} (não rodou: depende do passo que falhou)`)
    continue
  }
  const t0 = Date.now()
  errs.length = left.length = 0
  try {
    await s.fn()
    assert.deepEqual([...new Set(left)], [], 'palavra de outro jogo ou foto pedida')
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ jogos: ${s.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    broken ||= s.chain
    console.log(`✗ jogos: ${s.name}\n   ${String(e.message).split('\n').slice(0, 40).join('\n   ')}`)
    if (left.length) console.log(`   ${[...new Set(left)].join('\n   ')}`)
    for (const [i, P] of browser.contexts().flatMap((c) => c.pages()).entries()) await P.screenshot({ path: path.join(shots, `falhou-${steps.indexOf(s) + 1}-${i}.png`) }).catch(() => {})
  }
}
await browser.close()
web.close()
await db.stop()
process.exit(fail ? 1 : 0)
