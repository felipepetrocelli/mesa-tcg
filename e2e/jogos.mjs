// Os outros jogos no site publicado (JOGO=pokemon ou yugioh): escolha do jogo, janelas, montador e duas contas jogando pela câmera (vídeo de mentira do Chromium).
// Usa dist-e2e-site (npm run build:e2e:site). Uso: node e2e/run.mjs jogos   (SHOTS=pasta guarda as fotos das telas)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { active, camStart, homeButton, homeTab, launch, page, pass, serveDist } from './lib.mjs'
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

const GAMES = {
  pokemon: {
    name: 'Pokémon',
    list: `Pokémon: 12
3 Charmander OBF 26
3 Charmeleon OBF 27
4 Charizard ex OBF 125
2 Pidgey OBF 162

Trainer: 34
4 Ultra Ball SVI 196
30 Fire Energy SVE 2`,
    total: 46,
    deck: 'Charizard',
    /** De onde vem a foto das cartas (com a marca SAMPLE). */
    photo: /static\.dotgg\.gg\/pokemon\/card\//,
    /** O que a página não pode nem pedir: textos oficiais e outras fontes de foto. */
    banned: /pokemontcg\.io|assets\.tcgdex|limitless.*\.(png|webp|jpg)|\/pokemon\/text\//,
    /** Palavras de outro jogo que não podem aparecer na tela. */
    other: /One Piece|DON!!|(?<!\p{L})Líder(es)?(?!\p{L})|Bandai|OP\d\d-|(?<!\p{L})vidas?(?!\p{L})|Yu-Gi-Oh|Konami/u,
    // Seis prêmios: chegou a zero, o app pergunta e o oponente confirma.
    win: async (A) => {
      for (let i = 0; i < 6; i++) await A.locator('button:has-text("Peguei 1 prêmio")').first().click()
      return 'win'
    },
  },
  yugioh: {
    name: 'Yu-Gi-Oh!',
    list: `#main\n${['46986414', '89631139', '38033121', '14558127', '97268402', '73642296', '10045474', '44095762', '2511', '73915051', '53129443', '59438930', '34267821', '71564252'].flatMap((id) => [id, id, id]).join('\n')}\n#extra\n44508094\n1861629\n!side\n5318639`,
    total: 45,
    deck: 'Dragão Branco de Olhos Azuis',
    photo: /\/api\/yugioh\/img\/\d+$/,
    // A fonte das fotos não aceita o link dela no site: só o servidor fala com ela.
    banned: /ygoprodeck|yugipedia|yugioh-card\.com/,
    other: /One Piece|DON!!|(?<!\p{L})Líder(es)?(?!\p{L})|Bandai|OP\d\d-|(?<!\p{L})vidas?(?!\p{L})|Pokémon|prêmio/u,
    // Pontos de Vida: 8000 a 0, de 1000 em 1000.
    win: async (A) => {
      for (let i = 0; i < 8; i++) await A.locator('button:has-text("−1000"):not(.token):visible').first().click()
      return 'loss'
    },
  },
}
const G = GAMES[process.env.JOGO ?? 'pokemon']
const left = []
const photos = new Set()
const NAMES = ['One Piece', ...Object.values(GAMES).map((g) => g.name)]
async function clean(P, where, sel = 'body') {
  const all = await P.locator(sel).evaluateAll((l) => l.flatMap((e) => [e.innerText, ...[...e.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder')])]).filter(Boolean))
  // O botão que troca para One Piece pode dizer o nome dele.
  for (const t of new Set(all.flatMap((x) => x.split('\n')))) if (G.other.test(t) && !NAMES.includes(t)) left.push(`${where}: ${t}`)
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
  P.on('request', (r) => {
    if (G.banned.test(r.url())) left.push(`pediu ${r.url()}`)
    if (G.photo.test(r.url())) photos.add(r.url())
  })
  await home(P)
  await P.click(`.game-pick >> text=${G.name}`)
  await P.waitForSelector(`.game-pick button.on:has-text("${G.name}")`)
  return P
}

const steps = []
const step = (name, fn, chain = false) => steps.push({ name, fn, chain })

for (const mobile of [false, true])
  step(`tela inicial e janelas no ${mobile ? 'celular' : 'PC'} falam só de ${G.name}`, async () => {
    const n = mobile ? 'celular' : 'PC'
    const P = await player(mobile)
    const tiles = new Map()
    await eachTab(P, async (tab) => {
      await P.waitForTimeout(300)
      await shot(P, `${n}-inicio-${tab}`, true)
      await clean(P, `${n}, ${tab}`)
      assert.ok((await P.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${tab}: a tela passa para o lado`)
      for (const t of ['Montar deck', 'Minha coleção', 'Torneio entre amigos', 'Liga entre amigos', 'Grupos e lojas', 'Ranking', 'Meu perfil', 'Meta do app', 'Histórico', 'Anotações por confronto', 'Regras']) if (await P.locator(`.lobby button:text-is("${t}"):visible, .lobby button:has(strong:text-is("${t}")):visible`).count()) tiles.set(t, tab)
    })
    assert.equal(tiles.size, 11, `botões: ${[...tiles.keys()]}`)
    for (const t of tiles.keys()) {
      await home(P)
      await homeButton(P, t)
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
    await homeTab(P, 'Decks')
    await P.click('.lp-new')
    await P.click('button:has-text("Importar")')
    await P.locator('textarea').fill(G.list)
    await P.waitForTimeout(300)
    await shot(P, 'importar')
    await P.click('button:has-text("Carregar deck")')
    await P.waitForSelector(`text=Importado: ${G.total} cartas`)
    await P.locator('.dialog .win-x, .dialog button[aria-label="Fechar"]').last().click()
    await P.click('button:has-text("Salvar nos meus decks")')
    await P.waitForTimeout(500)
    assert.ok(photos.size > 3, 'o montador não pediu as fotos das cartas')
    // Sem SHOTS as fotos não baixam: aí aparece a carta desenhada pelo app.
    if (process.env.SHOTS) {
      await P.waitForFunction(() => document.querySelectorAll('.db img[src*="sample"], .db img[src^="data:image/svg"]').length > 3)
      await P.waitForTimeout(3000)
    }
    assert.deepEqual(await P.evaluate((re) => [...document.querySelectorAll('img')].filter((i) => new RegExp(re).test(i.src) && getComputedStyle(i).opacity !== '0').map((i) => i.src), G.photo.source), [], 'foto sem a marca SAMPLE')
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
    await homeTab(P, 'Jogar')
    const sel = P.locator('.lp-deck select')
    await sel.selectOption({ label: await sel.locator('option', { hasText: G.deck }).first().textContent() })
  }
  const names = await A.locator('.lp-deck select option').allInnerTexts()
  await A.click('.game-pick >> text=One Piece')
  await A.waitForSelector('.game-pick button.on:has-text("One Piece")')
  const op = await A.locator('.lp-deck select option').allInnerTexts()
  assert.ok(!op.some((t) => names.includes(t) && t !== 'Nenhum'), `deck de ${G.name} em One Piece: ${op}`)
  await A.click(`.game-pick >> text=${G.name}`)
  await A.waitForSelector(`.game-pick button.on:has-text("${G.name}")`)
}, true)

step('sala por link com quem estava em One Piece: o jogo troca sozinho, contadores e fim com confirmação', async () => {
  await home(A)
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  const code = (await A.textContent('.wait-code')).trim()
  // beto volta para One Piece e entra pelo link
  await B.click('.game-pick >> text=One Piece')
  await B.waitForSelector('.game-pick button.on:has-text("One Piece")')
  await B.goto(`${web.url}?sala=${code}&jogo=${process.env.JOGO ?? 'pokemon'}`)
  await B.waitForSelector(`.game-pick button.on:has-text("${G.name}"), .status.conectado`, { state: 'attached' })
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
  const won = (await G.win(A)) === 'win', yes = `text=Sim, ${won ? 'venci' : 'perdi'}`
  await A.waitForSelector(yes)
  await shot(A, 'fim-pergunta')
  await A.click(yes)
  await B.waitForTimeout(500)
  await shot(B, 'fim-confirma')
  if (won) await B.locator('.dialog button.primary, .req button.primary, button:has-text("Aceitar"), button:has-text("Confirmar")').first().click()
  await A.waitForSelector(`.gameover.${won ? 'won' : 'lost'}`)
  await B.waitForSelector(`.gameover.${won ? 'lost' : 'won'}`)
  await shot(A, 'fim')
  for (const P of [A, B]) await clean(P, 'no fim')
}, true)

let fail = 0, broken = false
for (const s of steps.filter((s) => !process.env.ONLY || new RegExp(process.env.ONLY).test(s.name))) {
  if (s.chain && broken) {
    console.log(`- ${G.name}: ${s.name} (não rodou: depende do passo que falhou)`)
    continue
  }
  const t0 = Date.now()
  errs.length = left.length = 0
  try {
    await s.fn()
    assert.deepEqual([...new Set(left)], [], 'palavra de outro jogo ou endereço proibido')
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ ${G.name}: ${s.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    broken ||= s.chain
    console.log(`✗ ${G.name}: ${s.name}\n   ${String(e.message).split('\n').slice(0, 40).join('\n   ')}`)
    if (left.length) console.log(`   ${[...new Set(left)].join('\n   ')}`)
    for (const [i, P] of browser.contexts().flatMap((c) => c.pages()).entries()) await P.screenshot({ path: path.join(shots, `falhou-${steps.indexOf(s) + 1}-${i}.png`) }).catch(() => {})
  }
}
await browser.close()
web.close()
await db.stop()
process.exit(fail ? 1 : 0)
