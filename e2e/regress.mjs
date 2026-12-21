// Testes de navegador dos bugs já reportados. Cada caso falha (exit 1) se o problema voltar.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { APP, ROOT, active, center, digitalRoom, drag, launch, page, pass } from './lib.mjs'

const only = process.argv[2]
const browser = await launch()
const cases = []
const test = (name, fn) => cases.push({ name, fn })

/** Dois jogadores digitais até o turno 3 de quem começou (já pode atacar). */
async function twoDigital(errs) {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  await digitalRoom(A, B)
  for (let i = 0; i < 2; i++) {
    const [P, Q] = await active(A, B)
    await pass(P)
    await Q.waitForTimeout(2500)
  }
  const [P, Q] = await active(A, B)
  return { A, B, P, Q }
}

test('arrastar carta da mão para o campo (17/12)', async (errs) => {
  const { P } = await twoDigital(errs)
  const before = await P.locator('.vplay:not(.opp) .a-chars .vp-card').count()
  const card = P.locator('.vhand .vp-card.can-act').first()
  assert.ok(await card.count(), 'nenhuma carta jogável na mão')
  await drag(P, await center(card), await center(P.locator('.vplay:not(.opp) .a-chars').first()))
  await P.waitForTimeout(1200)
  assert.equal(await P.locator('.vplay:not(.opp) .a-chars .vp-card').count(), before + 1)
})

test('seta de ataque: arrastar o Líder até o Líder do oponente (17/12)', async (errs) => {
  const { P, Q } = await twoDigital(errs)
  const lead = P.locator('.vplay:not(.opp) .a-leader .vp-card').first()
  const tgt = P.locator('.vplay.opp .a-leader .vp-card').first()
  let arrow = 0
  await drag(P, await center(lead), await center(tgt), async () => {
    await P.mouse.move((await center(tgt)).x, (await center(tgt)).y + 80, { steps: 8 })
    arrow = await P.locator('.drag-arrow').count()
  })
  assert.equal(arrow, 1, 'a seta não apareceu durante o arraste')
  await P.waitForTimeout(2000)
  assert.match(await P.textContent('body'), /atacou o Líder/)
  assert.equal(await Q.locator('.battle').count(), 1, 'o oponente não recebeu a defesa')
})

test('seta funciona depois da mensagem "Escolha o alvo" (17/12)', async (errs) => {
  const { P, Q } = await twoDigital(errs)
  const lead = P.locator('.vplay:not(.opp) .a-leader .vp-card').first()
  // arraste solto no vazio, depois o botão Atacar (deixa a mensagem aberta), e então arrasta de verdade
  const c = await center(lead)
  await drag(P, c, { x: c.x + 60, y: c.y - 140 })
  await lead.click()
  await P.click('.vactions >> text=Atacar')
  assert.match(await P.textContent('body'), /Escolha o alvo/)
  await drag(P, await center(lead), await center(P.locator('.vplay.opp .a-leader .vp-card').first()))
  await P.waitForTimeout(2000)
  assert.match(await P.textContent('body'), /atacou o Líder/)
  assert.equal(await Q.locator('.battle').count(), 1)
})

test('confirmação de passar o turno aparece inteira (17/12)', async (errs) => {
  const { P } = await twoDigital(errs)
  await P.click('.turnbar button.primary')
  await P.waitForTimeout(300)
  const box = P.locator('.end-confirm')
  assert.equal(await box.count(), 1, 'sem confirmação (sobrou DON!!?)')
  const b = await box.boundingBox()
  const vp = P.viewportSize()
  assert.ok(b.y >= 0 && b.y + b.height <= vp.height && b.x >= 0 && b.x + b.width <= vp.width, 'janela fora da tela')
  const hit = await P.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.end-confirm'), { x: b.x + b.width / 2, y: b.y + b.height / 2 })
  assert.ok(hit, 'janela coberta ou cortada')
  await P.click('.end-confirm >> text=Não')
})

test('ataque arrastado até o vídeo da câmera; Concluído apaga a marca (17/12)', async (errs) => {
  const pre = JSON.parse(fs.readFileSync(`${ROOT}/src/data/presetDecks.json`, 'utf8')).decks[0]
  const cards = Object.fromEntries(pre.cards.split(' ').map((x) => { const [id, n] = x.split('x'); return [id, +n] }))
  const A = await page(browser, { errs }), B = await page(browser, { errs, decks: [{ name: 'Meu deck', leader: pre.leader, cards, updated: Date.now() }] })
  await A.goto(APP)
  await A.click('.mode-pick >> text=Deck virtual')
  await A.locator('select').filter({ has: A.locator('option', { hasText: 'Nico Robin' }) }).first().selectOption({ label: 'Nico Robin (50 cartas)' })
  await A.fill('input[placeholder="Ex.: Felipe"]', 'Digital')
  await A.click('text=Criar sala')
  await A.waitForSelector('.status.aguardando', { timeout: 20000 })
  const code = (await A.textContent('.room code')).trim()
  await B.goto(APP)
  await B.click('.mode-pick >> text=Cartas físicas')
  await B.fill('input[placeholder="Ex.: Felipe"]', 'Camera')
  const sel = B.locator('select').filter({ has: B.locator('option', { hasText: 'Meu deck' }) }).first()
  if (await sel.count()) await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
  await B.fill('input[placeholder="Código da sala"]', code)
  await B.click('text=Entrar')
  await A.waitForSelector('.status.conectado', { timeout: 30000 })
  await A.click('text=Embaralhar e comprar 5')
  await A.click('text=/Manter mão e colocar \\d+ vidas/')
  await A.waitForTimeout(1000)
  for (const P of [A, B]) { const d = P.locator('button', { hasText: /Jogar dados/ }).first(); if (await d.count()) { await d.click(); break } }
  await A.waitForTimeout(4000)
  for (const P of [A, B]) { const d = P.locator('.dice-btns button').first(); if (await d.count()) { const eu = P.locator('.dice-btns button', { hasText: /Eu começo/ }); if (P === A && (await eu.count())) await eu.click(); else await d.click() } }
  await A.waitForTimeout(1500)
  for (let i = 0; i < 4; i++) {
    const t = (await A.locator('.turnbar').textContent().catch(() => '')) ?? ''
    const m = t.match(/Turno (\d+): (\w+)/)
    if (m && +m[1] >= 3 && m[2] === 'seu') break
    const P = (await A.locator('.turnbar button.primary:enabled').count()) ? A : B
    await pass(P)
    await P.waitForTimeout(1500)
  }
  await drag(A, await center(A.locator('.vplay:not(.opp) .a-leader .vp-card').first()), await center(A.locator('.video-frame').first()))
  await A.waitForTimeout(1500)
  if (process.env.SHOT) { await A.screenshot({ path: process.env.SHOT }); await B.screenshot({ path: process.env.SHOT.replace('.png', '-b.png') }) }
  assert.equal(await A.locator('[data-tok^="atk"]').count(), 1, 'marca do ataque não apareceu')
  assert.equal(await B.locator('[data-tok^="atk"]').count(), 1, 'marca não chegou no jogador da câmera')
  await B.locator('button', { hasText: 'Concluído' }).first().click()
  await B.waitForTimeout(1500)
  assert.equal(await A.locator('[data-tok^="atk"]').count() + (await B.locator('[data-tok^="atk"]').count()), 0, 'marca ficou depois do Concluído')
})

test('celular: segurar e arrastar com o dedo ataca (17/12)', async (errs) => {
  const A = await page(browser, { errs, mobile: true }), B = await page(browser, { errs, mobile: true })
  await digitalRoom(A, B)
  for (let i = 0; i < 2; i++) { const [P, Q] = await active(A, B); await pass(P); await Q.waitForTimeout(2500) }
  const [P, Q] = await active(A, B)
  const s = await center(P.locator('.vplay:not(.opp) .a-leader .vp-card').first())
  const t = await center(P.locator('.vplay.opp .a-leader .vp-card').first())
  const cdp = await P.context().newCDPSession(P)
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', s.x, s.y)
  await P.waitForTimeout(450)
  for (let k = 1; k <= 15; k++) { await touch('touchMove', s.x + ((t.x - s.x) * k) / 15, s.y + ((t.y - s.y) * k) / 15); await P.waitForTimeout(30) }
  await touch('touchEnd', t.x, t.y)
  await P.waitForTimeout(2000)
  assert.match(await P.textContent('body'), /atacou o Líder/)
  assert.equal(await Q.locator('.battle').count(), 1)
})

let fail = 0
for (const c of cases) {
  if (only && !c.name.includes(only)) continue
  const errs = []
  const t0 = Date.now()
  try {
    await c.fn(errs)
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ ${c.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    console.log(`✗ ${c.name}\n   ${String(e.message).split('\n').slice(0, 4).join('\n   ')}`)
  }
  for (const ctx of browser.contexts()) await ctx.close()
}
await browser.close()
process.exit(fail ? 1 : 0)
