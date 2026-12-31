// Riftbound, que está desligado no site (docs/riftbound.md): não aparece na escolha, sem a chave não mostra carta e, com uma Riot de mentira, monta deck e joga até 8 pontos.
// Usa dist-e2e-site. Uso: node e2e/run.mjs riftbound   (SHOTS=pasta guarda as fotos das telas)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { active, camStart, launch, page, pass, serveDist } from './lib.mjs'
import { makeEnv } from '../worker/test/fakes.ts'

const real = globalThis.fetch
const photo = await sharp({ create: { width: 300, height: 419, channels: 3, background: '#355c7d' } }).png().toBuffer()
let n = 0
const card = (name, type, faction, tags = [], over = {}) => ({ id: `tst-${String(++n).padStart(3, '0')}-100`, collectorNumber: n, name, type, faction, tags, rarity: 'Common', stats: { energy: 2, might: 3, power: 1 }, description: 'When you play me, draw 1.', art: { fullURL: `https://cdn.rgpub.io/${n}.png` }, ...over })
const TROOPS = 'ABCDEFGHIJKLM'.split('')
const content = {
  sets: [
    {
      id: 'TST',
      name: 'Teste',
      cards: [
        card('Loose Cannon', 'Legend', 'fury,chaos', ['Zuzu']), card('Zuzu, Brava', 'Champion Unit', 'fury', ['Zuzu']), ...TROOPS.map((x) => card(`Tropa ${x}`, 'Unit', 'fury')),
        ...['Ponte', 'Vila', 'Torre'].map((x) => card(x, 'Battlefield', 'colorless')), card('Fury Rune', 'Rune', 'fury'), card('Chaos Rune', 'Rune', 'chaos'),
      ],
    },
  ],
}
globalThis.fetch = async (u, init) => {
  if (String(u).includes('api.riotgames.com')) return Response.json(content)
  if (String(u).includes('rgpub.io')) return new Response(photo, { headers: { 'content-type': 'image/png' } })
  return real(u, init)
}
const LIST = `Legend:\n1 Loose Cannon\nMainDeck:\n1 Zuzu, Brava\n${TROOPS.map((x) => `3 Tropa ${x}`).join('\n')}\nBattlefields:\n1 Ponte\n1 Vila\n1 Torre\nRunes:\n7 Fury Rune\n5 Chaos Rune`

const { env } = makeEnv()
delete env.DIGITAL
const web = await serveDist({ api: true, env, dist: 'dist-e2e-site' })
const browser = await launch()
const errs = []
const shots = process.env.SHOTS
if (shots) fs.mkdirSync(shots, { recursive: true })
const shot = (P, name) => shots && P.screenshot({ path: path.join(shots, `${name}.png`) })
const OTHER = /One Piece|DON!!|Pokémon|Bandai|Líder/
const open = async (mobile = false) => {
  const P = await page(browser, { mobile, errs })
  await P.goto(`${web.url}?jogo=riftbound`)
  await P.waitForSelector('.lobby')
  return P
}
let code = 0
const step = async (name, fn) => {
  errs.length = 0
  try {
    await fn()
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ riftbound: ${name}`)
  } catch (e) {
    code = 1
    console.log(`✗ riftbound: ${name}\n   ${String(e.message).split('\n').slice(0, 20).join('\n   ')}`)
    for (const [i, P] of browser.contexts().flatMap((c) => c.pages()).entries()) await P.screenshot({ path: path.join(shots ?? '/tmp', `riftbound-falhou-${i}.png`) }).catch(() => {})
  }
}

await step('desligado: fora da escolha do jogo e sem cartas antes da chave', async () => {
  const P = await page(browser, { errs })
  await P.goto(web.url)
  await P.waitForSelector('.game-pick')
  assert.ok(!(await P.locator('.game-pick').innerText()).includes('Riftbound'))
  assert.equal((await real(`${web.url.replace(/\/[^/]*$/, '')}/api/riftbound/cards`)).status, 503)
  await P.context().close()
})
env.RIOT_API_KEY = 'chave'

for (const mobile of [false, true])
  await step(`tela inicial no ${mobile ? 'celular' : 'PC'}: aviso da Riot, sem ranking, meta nem liga`, async () => {
    const P = await open(mobile)
    const tabs = Math.max(1, await P.locator('.home-nav button').count())
    let text = ''
    for (let i = 0; i < tabs; i++) {
      if (tabs > 1) await P.locator('.home-nav button').nth(i).click()
      await P.waitForTimeout(200)
      text += await P.locator('body').innerText()
      await shot(P, `inicio-${mobile ? 'celular' : 'pc'}-${i}`)
    }
    assert.match(text, /Riot Games does not endorse or sponsor this project\./)
    for (const t of ['Meta do app', 'Liga entre amigos', 'Ranking e perfil', 'pontos no ranking']) assert.ok(!text.includes(t), t)
    await P.context().close()
  })

let A, B
await step('importar o deck, conferir as regras e ver o guia', async () => {
  A = await open()
  B = await open()
  for (const P of [A, B]) {
    await P.locator('.lobby button:has-text("Meus decks"):visible').first().click()
    await P.click('button:has-text("Importar")')
    await P.locator('textarea').fill(LIST)
    await P.click('button:has-text("Carregar deck")')
    await P.waitForSelector('text=/Importado/')
    await P.locator('.dialog .win-x, .dialog button[aria-label="Fechar"]').last().click()
    await P.waitForTimeout(500)
    await shot(P, 'montador')
    const t = await P.locator('.db').innerText()
    for (const x of ['Runas', 'Campos de batalha', 'Loose Cannon']) assert.ok(t.includes(x), x)
    assert.ok(!/faltam|Falta |Banidas|Fora dos/.test(t), `deck certo com aviso: ${t.slice(0, 600)}`)
    assert.ok(!OTHER.test(t), OTHER.exec(t)?.[0])
    await P.click('button:has-text("Salvar nos meus decks")')
    await P.waitForTimeout(300)
    await P.goto(web.url)
    await P.waitForSelector('.lobby')
  }
  await A.locator('.lobby button:has-text("Regras"):visible').first().click()
  await A.waitForSelector('text=Conquistar (Conquer)')
  await shot(A, 'regras')
  await A.goto(web.url)
  await A.waitForSelector('.lobby')
})

await step('partida pela câmera: marcadores e 8 pontos, com confirmação do oponente', async () => {
  for (const [P, name] of [[A, 'ana'], [B, 'beto']]) {
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
    const sel = P.locator('.lp-deck select')
    await sel.selectOption({ index: (await sel.locator('option').count()) - 1 })
  }
  await A.click('button:has-text("Criar sala")')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  const room = (await A.textContent('.wait-code')).trim()
  await B.goto(`${web.url}?sala=${room}&jogo=riftbound`)
  if (await B.locator('.join button:text-is("Entrar")').count()) await B.click('.join button:text-is("Entrar")')
  await camStart(A, B)
  await A.waitForTimeout(800)
  await shot(A, 'partida')
  const t = await A.locator('body').innerText()
  assert.ok(t.includes('Pontos') && t.includes('XP'))
  assert.ok(!OTHER.test(t), OTHER.exec(t)?.[0])
  const [P, Q] = await active(A, B)
  await pass(P)
  await Q.waitForSelector('.turnbar button.primary:enabled')
  for (let i = 0; i < 7; i++) await A.locator('button:has-text("Marquei 1 ponto")').first().click()
  assert.equal(await A.locator('text=Sim, venci').count(), 0)
  await A.locator('button:has-text("Marquei 1 ponto")').first().click()
  await A.click('text=Sim, venci')
  await B.locator('.dialog button.primary, .req button.primary, button:has-text("Aceitar"), button:has-text("Confirmar")').first().click()
  await A.waitForSelector('.gameover.won')
  await B.waitForSelector('.gameover.lost')
  await shot(A, 'fim')
})
await browser.close()
web.close()
process.exit(code)
