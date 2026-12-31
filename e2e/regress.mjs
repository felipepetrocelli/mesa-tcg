// Testes de navegador dos bugs já reportados. Cada caso falha (exit 1) se o problema voltar.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { devices } from 'playwright-core'
import { spawn } from 'node:child_process'
import { APP, ROOT, active, camRoom, center, digitalRoom, drag, homeTab, keepHands, launch, page, pass, pickDeck, serveDist } from './lib.mjs'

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
  const { A, B } = await twoDigital(errs)
  // A mão é sorteada: se nenhuma carta jogável for Personagem, passa a vez e tenta no próximo turno (até 4 vezes).
  let ok = false
  for (let tries = 0; tries < 4 && !ok; tries++) {
    const [P, Q] = await active(A, B)
    const chars = () => P.locator('.vplay:not(.opp) .a-chars .vp-card').count()
    const before = await chars()
    const n = await P.locator('.vhand .vp-card.can-act').count()
    for (let i = 0; i < n && (await chars()) === before; i++) {
      const card = P.locator('.vhand .vp-card.can-act').nth(i)
      await drag(P, await center(card), await center(P.locator('.vplay:not(.opp) .a-chars').first()))
      await P.waitForTimeout(1200)
      for (const b of ['.effect-queue button:has-text("Não usar")', '.effect-queue button:has-text("Concluir")']) if (await P.locator(b).count()) await P.locator(b).first().click().catch(() => {})
    }
    ok = (await chars()) === before + 1
    if (!ok) {
      await pass(P)
      await Q.waitForTimeout(2500)
    }
  }
  assert.ok(ok, 'nenhuma carta da mão entrou como Personagem arrastando')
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

// A partida guiada tem que chegar à vitória só seguindo o destaque, ensinando cada assunto pelo caminho.
for (const mobile of [false, true])
  test(`primeira partida guiada até a vitória (22/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const P = await page(browser, { errs, mobile })
    await P.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
    await P.goto(APP)
    await P.click('.lp-guided')
    const titles = new Set()
    const end = Date.now() + 120000
    let won = false
    while (!won && Date.now() < end) {
      await P.waitForTimeout(220)
      won = (await P.locator('.gameover').count()) > 0
      const title = await P.locator('.gd-title').textContent({ timeout: 300 }).catch(() => null)
      if (title) titles.add(title)
      const next = P.locator('.gd-ok, [data-guided]').last()
      if (!won && title && (await next.count())) await ((await P.locator('.gd-ok').count()) ? P.locator('.gd-ok') : next).click({ timeout: 1000 }).catch(() => {})
    }
    const seen = [...titles].join(' | ')
    assert.ok(won, `não terminou; dicas: ${seen}`)
    assert.match(await P.textContent('.gameover'), /Vitória/)
    for (const t of ['DON!!', 'Jogue', 'Ataque com', 'Trigger', 'Efeito do Líder', 'Defesa: counter', 'Defesa: bloquear', 'Falta um ataque']) assert.ok(seen.includes(t), `faltou ensinar "${t}": ${seen}`)
    // Depois da guiada: partida comum contra o robô no Fácil.
    await P.click('.gameover >> text=Jogar sem dicas')
    await P.waitForSelector('.solo-first')
    assert.equal(await P.locator('.gd-coach').count(), 0)
  })

/** Clica num botão da lateral (no celular ela fica atrás do ☰). */
const dailySide = (P, mobile) => async (sel) => {
  if (mobile) await P.click('.mob-nav')
  await P.click(sel)
}
/** Resolve o desafio nº 55 com as próprias mãos, seguindo a dica a cada jogada. */
async function solveByHints(P, mobile) {
  const side = dailySide(P, mobile)
  const menu = '.vactions'
  for (let i = 0; i < 12 && !(await P.locator('.dy-end').count()); i++) {
    await side('.dy-panel >> text=Dica')
    await P.waitForFunction(() => /^\s*(Agora|Daqui|Não)/.test(document.querySelector('.dy-hint')?.textContent ?? ''), null, { timeout: 20000 })
    const h = await P.textContent('.dy-hint')
    if (mobile) await P.click('.mob-nav')
    const m = /Agora (?:dê (\d+) DON!! para (.+?) e )?ataque o Líder com (.+?)(?:, sem dar mais DON!!)?\.$/.exec(h)
    assert.ok(m, `dica que o teste não sabe seguir: ${h}`)
    const who = m[2] ?? m[3]
    const card = who === 'seu Líder' ? P.locator('.my-half .a-leader .vp-card').first() : P.locator('.my-half [data-uid^="m"]:not(.rested)').filter({ has: P.locator(`img[alt="${who}"], :text-is("${who}")`) }).first()
    await card.click()
    for (let k = 0; k < Number(m[1] ?? 0); k++) await P.locator(menu).locator('.don-btn').click()
    await P.locator(menu).locator('.attack-btn').click()
    await P.locator('.opp-half .a-leader .vp-card').click()
    // O robô defende sozinho.
    await P.waitForSelector('.battle')
    await P.waitForFunction(() => !document.querySelector('.battle, .effect-queue') || document.querySelector('.dy-end'), null, { timeout: 30000 })
  }
}

// Desafio do dia: perder o turno, jogar com as próprias mãos seguindo as dicas até vencer, e a solução jogada sozinha.
for (const mobile of [false, true])
  test(`desafio do dia: falhar, resolver com dicas e ver a solução (22/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    // file:// às vezes perde o localStorage entre recargas: usa http, como o site.
    const srv = await serveDist()
    try {
      const P = await page(browser, { errs, mobile })
      await P.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
      // Nº 55: só ataques e DON!!, que o teste sabe seguir pela dica.
      await P.clock.setFixedTime(new Date('2027-02-14T15:00:00Z'))
      await P.goto(srv.url)
      await homeTab(P, 'Treinar')
      await P.click('button:has-text("Desafio do dia")')
      await P.click('.dy-dialog .primary')
      await P.click('button:has-text("Encerrar turno")')
      await P.click('.dy-end.lost >> text=Tentar de novo')
      const side = dailySide(P, mobile)
      await solveByHints(P, mobile)
      assert.match(await P.textContent('.dy-end.won'), /em 2 tentativas, com dica/)
      await P.click('.dy-end >> text=Jogar de novo')
      await side('text=Ver a solução')
      if (mobile) await P.click('.mob-nav')
      await P.waitForSelector('.dy-end.won', { timeout: 60000 })
      assert.match(await P.textContent('.dy-end'), /Essa era a jogada/)
      await P.click('.dy-end >> text=Voltar ao início')
      assert.match(await P.textContent('button:has-text("Desafio do dia")'), /Resolvido hoje/)
    } finally {
      srv.close()
    }
  })

// Aulas por líder: ler a aula, responder as duas perguntas, vencer uma mesa seguindo as dicas e voltar com o progresso.
for (const mobile of [false, true])
  test(`aulas por líder: perguntas, mesa para vencer e progresso (23/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const srv = await serveDist()
    try {
      const P = await page(browser, { errs, mobile })
      await P.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
      await P.goto(srv.url)
      await homeTab(P, 'Treinar')
      await P.click('button:has-text("Aulas por líder")')
      await P.waitForSelector('.ls-grid li')
      assert.equal(await P.locator('.ls-grid li').count(), 20)
      await P.click('.ls-grid button:has-text("OP18-060")')
      assert.equal(await P.locator('.ls-keys li').count(), 4)
      await P.click('.ls-dialog >> text=Treinar as situações')
      await P.click('.ls-drills button:has-text("Mão inicial")')
      await P.click('.ls-opts >> text=Ficar com esta mão')
      assert.match(await P.textContent('.ls-answer'), /Isso mesmo!Fique\./)
      await P.click('.ls-answer >> text=Próxima situação')
      await P.click('.ls-opts button:has-text("Saint Killingham")')
      assert.match(await P.textContent('.ls-answer'), /Não é a melhor/)
      await P.click('.ls-answer >> text=Próxima situação')
      await P.click('.dy-dialog .primary')
      await solveByHints(P, mobile)
      assert.match(await P.textContent('.dy-end.won'), /Situação resolvida![\s\S]*9000/)
      await P.click('.dy-end >> text=Voltar à aula')
      await P.waitForSelector('.ls-drills')
      assert.equal(await P.locator('.ls-mark.ok').count(), 2)
      // Voltar à lista: o progresso aparece no Líder, e o treino abre com o deck dele.
      await P.click('.ls-dialog >> text=Todos os Líderes')
      assert.match(await P.textContent('.ls-grid button:has-text("OP18-060")'), /2 de 4 situações/)
    } finally {
      srv.close()
    }
  })

// Com a API de verdade: o progresso das aulas vai de um aparelho para o outro, e outra conta no mesmo navegador não o herda.
test('aulas na conta, em dois aparelhos (23/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const register = async (user) => (await fetch(`${url}api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, pass: 'segredo1' }) })).json()
    const [ana, beto] = [await register('ana'), await register('beto')]
    const login = (P, u) => P.evaluate((s) => localStorage.setItem('mesa.account.v1', JSON.stringify(s)), { user: u.user, token: u.token })
    const list = async (P, note) => {
      await P.goto(`${url}?aulas`)
      await P.waitForSelector(`.ls-dialog >> text=${note}`)
      return P.textContent('.ls-grid button:has-text("OP18-060")')
    }
    // Sem conta, no PC: fica no navegador. Ao entrar, sobe.
    const PC = await page(browser, { errs })
    assert.match(await list(PC, 'O progresso fica guardado só neste navegador'), /0 de 4/)
    await PC.click('.ls-grid button:has-text("OP18-060")')
    await PC.click('.ls-dialog >> text=Treinar as situações')
    await PC.click('.ls-drills button:has-text("Mão inicial")')
    await PC.click('.ls-opts >> text=Ficar com esta mão')
    await PC.waitForSelector('.ls-answer')
    await login(PC, ana)
    assert.match(await list(PC, 'O progresso fica guardado na sua conta'), /1 de 4/)
    // No celular ele chega, e o acerto feito lá volta para o PC.
    const M = await page(browser, { errs, mobile: true })
    await M.goto(url)
    await login(M, ana)
    assert.match(await list(M, 'O progresso fica guardado na sua conta'), /1 de 4/)
    if (process.env.SHOTS) await M.locator('.ls-dialog >> text=O progresso fica guardado na sua conta').scrollIntoViewIfNeeded()
    if (process.env.SHOTS) await M.waitForTimeout(1500).then(() => M.screenshot({ path: `${process.env.SHOTS}/aulas-celular.png` }))
    await M.click('.ls-grid button:has-text("OP18-060")')
    await M.click('.ls-dialog >> text=Treinar as situações')
    await M.click('.ls-drills button:has-text("A melhor jogada")')
    const saved = M.waitForResponse((r) => /api\/lessons/.test(r.url()))
    await M.click('.ls-opts >> text=Ativar o efeito de')
    assert.match(await M.textContent('.ls-answer'), /Isso mesmo!/)
    await saved
    assert.match(await list(PC, 'O progresso fica guardado na sua conta'), /2 de 4/)
    // Beto entra no mesmo PC: começa do zero, e a Ana recupera o dela depois.
    await login(PC, beto)
    assert.match(await list(PC, 'O progresso fica guardado na sua conta'), /0 de 4/)
    await login(PC, ana)
    assert.match(await list(PC, 'O progresso fica guardado na sua conta'), /2 de 4/)
  } finally {
    srv.kill()
  }
})

// Anotações: escritas sem conta no PC, sobem ao entrar, chegam no celular, avisam no começo da partida e dois aparelhos não apagam o texto um do outro.
test('anotações por confronto: escrever, rever antes de jogar e juntar dois aparelhos (30/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  const shot = (P, name) => process.env.SHOTS && P.waitForTimeout(1200).then(() => P.screenshot({ path: `${process.env.SHOTS}/notas-${name}.png` }))
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const ana = await (await fetch(`${url}api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'ana', pass: 'segredo1' }) })).json()
    const login = (P) => P.evaluate((s) => localStorage.setItem('mesa.account.v1', JSON.stringify(s)), { user: ana.user, token: ana.token })
    const open = async (P) => {
      await P.goto(url)
      await homeTab(P, 'Perfil')
      await P.click('.lp-tiles button:has-text("Anotações por confronto")')
      await P.waitForSelector('.dialog.notes')
    }
    const general = '.nt-box:has-text("Com qualquer deck meu") textarea'
    const PC = await page(browser, { errs })
    await open(PC)
    await PC.waitForSelector('.notes >> text=só neste navegador')
    await PC.fill('.notes input[type=search]', 'op18-060')
    await PC.click('.nt-list button:has-text("OP18-060")')
    await PC.fill(general, 'Guardar counter para o turno 5.')
    await shot(PC, 'pc-escrever')

    // Entrou na conta: a anotação sobe e chega no celular.
    await login(PC)
    await open(PC)
    await PC.waitForSelector('.notes >> text=guardadas na sua conta')
    assert.match(await PC.textContent('.nt-list'), /Guardar counter/)
    const M = await page(browser, { errs, mobile: true })
    await M.goto(url)
    await login(M)
    await open(M)
    await M.click('.nt-list button:has-text("Guardar counter")')
    assert.equal(await M.inputValue(general), 'Guardar counter para o turno 5.')
    await shot(M, 'celular-escrever')

    // Os dois mudam a mesma anotação, o celular sem internet: ficam os dois textos.
    await M.context().setOffline(true)
    await M.fill(general, 'Do celular.')
    await M.waitForSelector('.notes >> text=Não consegui falar')
    await PC.click('.nt-list button:has-text("Guardar counter")')
    const saved = PC.waitForResponse((r) => /api\/notes/.test(r.url()) && r.request().postData().includes('Do PC'))
    await PC.fill(general, 'Do PC.')
    await saved
    await M.context().setOffline(false)
    errs.length = 0
    await open(M)
    await M.waitForSelector('.notes >> text=guardadas na sua conta')
    await M.click('.nt-list button:has-text("Do PC.")')
    assert.equal(await M.inputValue(general), 'Do PC.\n\nDo celular.')

    // Antes de jogar: o treino mostra o texto e a partida começa com o aviso.
    for (const [P, name] of [[PC, 'pc'], [M, 'celular']]) {
      await P.goto(url)
      await homeTab(P, 'Treinar')
      await P.click('.lp-tiles button:has-text("Treinar um confronto")')
      await P.locator('.train-decks select').nth(1).selectOption({ label: 'Saint Gunko (50 cartas)' })
      await P.waitForSelector('.nt-peek p:has-text("Do celular.")')
      await shot(P, `${name}-treino`)
      await P.click('.train-go')
      await P.waitForSelector('.nt-bar')
      await shot(P, `${name}-aviso`)
      await P.click('.nt-bar >> text=Rever')
      assert.match(await P.inputValue(general), /Do celular/)
      await P.click('.notes .dialog-x')
      assert.equal(await P.locator('.nt-bar').count(), 0, 'o aviso voltou depois de rever')
    }

    // Apagar o texto apaga a anotação nos dois.
    await open(PC)
    await PC.click('.nt-list button:has-text("Do celular")')
    await PC.fill(general, '')
    await PC.click('.notes >> text=Todas as anotações')
    await PC.waitForSelector('.notes >> text=guardadas na sua conta')
    assert.equal(await PC.locator('.nt-list button:has-text("Do celular")').count(), 0)
    await PC.waitForTimeout(2500)
    await open(M)
    await M.waitForSelector('.notes >> text=guardadas na sua conta')
    assert.equal(await M.locator('.nt-list button:has-text("Do celular")').count(), 0)
  } finally {
    srv.kill()
  }
})

// Online: o aviso aparece quando o Líder do oponente aparece, sem cobrir a janela da mão inicial, e no fim dá para anotar.
test('anotações na partida online: aviso no começo e botão no fim (30/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs, mobile: true })
  // Contra qualquer Líder dos decks prontos.
  const ids = JSON.parse(fs.readFileSync(`${ROOT}/src/data/presetDecks.json`, 'utf8')).decks.map((d) => d.leader)
  for (const P of [A, B]) await P.addInitScript((l) => localStorage['mesa.notes.v1'] ??= JSON.stringify(l.map((foe) => ({ foe, mine: '', text: 'Atacar cedo.', rev: 0, at: 1, dirty: true }))), ids)
  await digitalRoom(A, B)
  for (const [P, name] of [[A, 'pc'], [B, 'celular']]) {
    await P.waitForSelector('.nt-bar')
    if (process.env.SHOTS) await P.waitForTimeout(800), await P.screenshot({ path: `${process.env.SHOTS}/notas-online-${name}.png` })
    await P.click('.nt-bar >> text=Rever')
    await P.waitForSelector('.notes textarea')
    await P.click('.notes .dialog-x')
    assert.equal(await P.locator('.nt-bar').count(), 0)
  }
  await A.click('button:has-text("Desistir")')
  await A.click('.end-confirm >> text=Sim, desistir')
  await B.waitForSelector('.gameover.won')
  await A.click('.gameover button:has-text("Ver anotações")')
  await A.locator('.nt-box textarea').first().fill('Ele guarda counter no fim.')
  await A.click('.notes .dialog-x')
  // A janela do fim continua embaixo, e o texto ficou guardado.
  assert.equal(await A.locator('.gameover.lost').count(), 1)
  assert.match(await A.evaluate(() => localStorage.getItem('mesa.notes.v1')), /Ele guarda counter no fim/)
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/notas-online-fim.png` })
})

// Desafio entre amigos: montar no PC, conferir, testar, mandar; o amigo resolve no celular e o placar chega em quem criou.
test('desafio entre amigos: montar, mandar, resolver no celular e ver o placar (23/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  const shot = (P, name) => process.env.SHOTS && P.waitForTimeout(1500).then(() => P.screenshot({ path: `${process.env.SHOTS}/${name}.png` }))
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const post = async (path, body, token) => (await fetch(`${url}api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json()
    const users = {}
    for (const u of ['ana', 'beto']) users[u] = await post('register', { user: u, pass: 'segredo1' })
    await post('friends', { name: 'beto' }, users.ana.token)
    const device = async (u, mobile, path = '') => {
      const P = await page(browser, { errs, mobile })
      await P.addInitScript((s) => {
        localStorage.setItem('mesa.botFast', '1')
        if (s) localStorage.setItem('mesa.account.v1', JSON.stringify(s))
      }, u && { user: users[u].user, token: users[u].token })
      await P.goto(url + path)
      return P
    }
    const A = await device('ana', false)
    await A.click('button:has-text("Desafios entre amigos")')
    await A.click('.ch-dialog >> text=Montar um desafio')
    const put = async (side, zone, ...ids) => {
      await A.click(`.ch-side.s-${side} .z-${zone} .ch-add`)
      for (const id of ids) {
        await A.fill('.ch-picker input', id)
        await A.click(`.ch-picker .ch-grid [data-card-id="${id}"]`)
      }
      if (await A.locator('.ch-picker >> text=Pronto').count()) await A.click('.ch-picker >> text=Pronto')
    }
    const check = async (re) => {
      await A.click('text=Conferir se tem solução')
      await A.waitForFunction((r) => new RegExp(r).test(document.querySelector('.ch-verdict')?.textContent ?? ''), re, { timeout: 60000 })
    }
    await A.waitForSelector('text=Escolha o seu Líder.')
    await put('me', 'leader', 'OP01-001')
    await put('opp', 'leader', 'OP01-002')
    await put('opp', 'life', 'EB02-001')
    await put('opp', 'hand', 'OP01-006')
    await check('não dá para vencer neste turno')
    await put('me', 'chars', 'EB02-001', 'EB02-001')
    // Mudou a mesa: precisa conferir de novo.
    assert.equal(await A.locator('.ch-verdict').count(), 0)
    // Descansada não ataca; o rascunho sobrevive a recarregar a página.
    await A.click('.s-me .z-chars .ch-card >> nth=0')
    await A.click('.ch-acts >> text=Descansar')
    assert.equal(await A.locator('.s-me .ch-card.rested').count(), 1)
    await A.reload()
    await A.click('button:has-text("Desafios entre amigos")')
    await A.click('text=Continuar montando')
    await A.click('.s-me .ch-card.rested')
    await A.click('text=Deixar ativa')
    await A.fill('.ch-title input', 'Ache a letal')
    await check('Tem solução')
    await shot(A, 'montar-pc')
    // Testar não cria nada e volta para a montagem.
    await A.click('text=Jogar para testar')
    await A.click('.dy-dialog .primary')
    await A.click('button:has-text("Encerrar turno")')
    await A.click('.dy-end >> text=Voltar a montar')
    await check('Tem solução')
    await A.click('text=Criar desafio')
    await A.click('.ch-send >> text=Mandar (1)')
    await A.waitForSelector('text=Mandado para 1 amigo')
    assert.match(await A.textContent('.ch-dialog table'), /beto.*Ainda não jogou/)
    await shot(A, 'placar-antes')
    const code = (await (await fetch(`${url}api/challenges`, { headers: { authorization: `Bearer ${users.ana.token}` } })).json()).challenges[0].code

    const B = await device('beto', true)
    await homeTab(B, 'Competir')
    await B.click('button:has-text("Desafios entre amigos")')
    await B.waitForSelector('text=Para você resolver')
    await shot(B, 'lista-celular')
    await B.click('.ch-list button')
    await B.click('text=Resolver')
    await shot(B, 'comeco-celular')
    await B.click('.dy-dialog .primary')
    await B.click('button:has-text("Encerrar turno")')
    await B.click('.dy-end.lost >> text=Tentar de novo')
    await solveByHints(B, true)
    assert.match(await B.textContent('.dy-end.won'), /em 2 tentativas, com dica/)
    await shot(B, 'resolvido-celular')
    await B.click('.dy-end >> text=Ver o placar')
    await B.waitForSelector('text=Você resolveu em 2 tentativas, com dica')
    await shot(B, 'placar-celular')

    await A.goto(`${url}?desafio=${code}`)
    await A.waitForSelector('text=Resolveu em 2 tentativas, com dica')
    await shot(A, 'placar-pc')
    // Pelo link, sem conta: dá para jogar, sem ver o placar.
    const V = await device(null, false, `?desafio=${code.toLowerCase()}`)
    await V.waitForSelector('text=Sem entrar na conta você joga')
    assert.equal(await V.locator('.ch-dialog table').count(), 0)
    await V.click('text=Resolver')
    await V.waitForSelector('.dy-dialog >> text=Desafio criado por ana.')
  } finally {
    srv.kill()
  }
})

// Com a API de verdade: a conta leva o desafio e o treino de um aparelho para o outro, e o ranking conta todas as tentativas.
test('desafio e treino na conta, em dois aparelhos, e ranking (22/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`, '2027-02-14T15:00:00Z'], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const post = async (path, body, token) => (await fetch(`${url}api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json()
    const ana = await post('register', { user: 'ana', pass: 'segredo1' })
    const beto = await post('register', { user: 'beto', pass: 'segredo1' })
    await post('friends', { name: 'beto' }, ana.token)
    await post('daily/event', { n: 55, kind: 'start', tries: 1 }, beto.token)
    await post('daily/event', { n: 55, kind: 'solved', tries: 1 }, beto.token)
    const game = (id, result) => ({ id, at: Date.parse('2027-02-10'), kind: 'robo', deck: 'Nico Robin', leader: 'OP01-001', oppDeck: 'Zoro', oppLeader: 'OP01-002', result, turns: 9, train: true, level: 'normal', first: true })
    const device = async (mobile, stats = []) => {
      const P = await page(browser, { errs, mobile })
      await P.addInitScript(([s, st]) => {
        localStorage.setItem('mesa.botFast', '1')
        localStorage.setItem('mesa.account.v1', JSON.stringify(s))
        if (!localStorage.getItem('mesa.stats.v1')) localStorage.setItem('mesa.stats.v1', JSON.stringify(st))
      }, [{ user: ana.user, token: ana.token }, stats])
      await P.clock.setFixedTime(new Date('2027-02-14T15:00:00Z'))
      await P.goto(url)
      return P
    }
    const PC = await device(false, [game('solo-a', 'win'), game('solo-b', 'loss')])
    await PC.click('button:has-text("Desafio do dia")')
    await PC.click('.dy-dialog .primary')
    await PC.click('button:has-text("Encerrar turno")')
    await PC.waitForSelector('.dy-end.lost')
    // No celular a tentativa do PC já aparece, e a vitória sai na segunda.
    const M = await device(true)
    await homeTab(M, 'Treinar')
    await M.click('button:has-text("Desafio do dia")')
    await M.waitForFunction(() => /Tentativas: 1/.test(document.body.textContent))
    await M.click('.dy-dialog .primary')
    await solveByHints(M, true)
    assert.match(await M.textContent('.dy-end.won'), /em 2 tentativas, com dica/)
    await M.click('.dy-end >> text=Ver o ranking')
    await M.waitForSelector('.dy-rank tbody tr')
    const table = (P) => P.locator('.dy-rank tbody tr').evaluateAll((l) => l.map((r) => [...r.cells].map((c) => (c.querySelector('.rk-user')?.lastChild ?? c).textContent.trim()).join('|')))
    assert.deepEqual(await table(M), ['🥇|beto|1|Não', '🥈|ana|2|Sim'])
    assert.equal(await M.locator('.dy-end >> text=não entrou no ranking').count(), 0)
    if (process.env.SHOTS) await M.screenshot({ path: `${process.env.SHOTS}/celular.png` })
    // Treino: sobe do PC, aparece no celular, zera lá e some do PC.
    await PC.goto(url)
    await PC.waitForFunction(() => /Resolvido hoje/.test(document.body.textContent))
    const train = async (P) => {
      await P.goto(url)
      await homeTab(P, 'Treinar')
      await P.click('button:has-text("Treinar um confronto")')
      await P.waitForSelector('text=O placar fica guardado na sua conta.')
    }
    await train(PC)
    await train(M)
    assert.match(await M.textContent('.train-list button'), /Nico Robin.*Zoro.*50% de 2/)
    await M.evaluate(() => fetch('/api/training/remove', { method: 'POST', headers: { authorization: `Bearer ${JSON.parse(localStorage.getItem('mesa.account.v1')).token}` }, body: '{"all":true}' }))
    await train(PC)
    await PC.waitForFunction(() => !document.querySelector('.train-list'))
    assert.equal((await PC.evaluate(() => JSON.parse(localStorage.getItem('mesa.stats.v1')))).length, 2, 'as partidas continuam nas estatísticas')
    await PC.goto(url)
    await PC.click('button:has(strong:text-is("Ranking"))')
    await PC.click('.rank .seg >> text=Desafio')
    const general = PC.waitForResponse((r) => /api\/daily\/rank/.test(r.url()) && !/friends=1/.test(r.url()))
    await PC.click('.dy-rank >> text=Geral')
    // A lista de "Amigos" ainda aparece por um instante: espera a resposta da geral, não qualquer linha.
    await general
    await PC.waitForFunction(() => document.querySelectorAll('.dy-rank tbody tr').length === 2)
    if (process.env.SHOTS) await PC.screenshot({ path: `${process.env.SHOTS}/pc.png` })
  } finally {
    srv.kill()
  }
})

test('grupos e lojas: criar, entrar pelo link, marcar torneio e participar (22/12)', async (errs) => {
  const { makeEnv } = await import('../worker/test/fakes.ts')
  const { startSupabase, SUPABASE } = await import('../worker/test/supabase.ts')
  const db = await startSupabase()
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const web = await serveDist({ api: true, env: t.env })
  const enter = async (user, mobile, path = '') => {
    const { token } = (await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data
    const P = await page(browser, { errs, mobile })
    await P.addInitScript((s) => localStorage.setItem('mesa.account.v1', JSON.stringify(s)), { user, token })
    await P.goto(web.url + path)
    return { P, token }
  }
  try {
    const { P: A } = await enter('ana', false)
    await A.click('text=Grupos e lojas')
    await A.click('text=Criar grupo ou loja')
    // Trocar a aba dentro do formulário não pode enviar o formulário.
    await A.click('.gr-form .seg >> text=Loja')
    assert.equal(await A.locator('.group .tn-err').count(), 0)
    await A.fill('.gr-form input >> nth=0', 'Loja do Porto')
    await A.click('.gr-form button.primary')
    const code = await A.textContent('.lg-invite code')

    const { P: B, token } = await enter('beto', true, `?grupo=${code}`)
    await B.click('text=Entrar no grupo')
    await B.waitForSelector('.group .seg')
    await t.call('POST', '/api/result', { won: false, vs: 'ana', leader: 'OP01-001', oppLeader: 'OP02-001', turns: 7 }, { authorization: `Bearer ${token}` })
    await B.click('.group >> text=Atualizar')
    await B.waitForSelector('.group table')
    assert.match(await B.textContent('.group table'), /1ana310.*2beto101/)

    await A.click('.group .seg >> text=Torneios')
    await A.click('.group >> text=Criar torneio')
    await A.fill('.tourney input >> nth=1', 'Ana')
    await A.click('.tourney button.primary')
    await A.waitForSelector('.tn-lobby')
    await A.click('.tourney .dialog-x')
    await A.waitForSelector('.gr-list >> text=1 inscrito')
    await B.click('.group >> text=Atualizar')
    await B.click('.group .seg >> text=Torneios')
    assert.equal(await B.locator('.group >> text=Criar torneio').count(), 0, 'na loja só a equipe marca')
    await B.click('.group >> text=Participar')
    await B.waitForSelector('.tn-lobby')
    await B.click('.tourney .dialog-x')
    await B.waitForSelector('.gr-list >> text=2 inscritos')
    // Quem criou abre em outro aparelho, com a mesma conta e outro nome: é a mesma pessoa e pode começar (23/12).
    const A2 = await page(browser, { errs, mobile: true })
    await A2.addInitScript((s) => localStorage.setItem('mesa.account.v1', s), await A.evaluate(() => localStorage.getItem('mesa.account.v1')))
    await A2.goto(`${web.url}?grupo=${code}`)
    await A2.click('.group .seg >> text=Torneios')
    await A2.click('.gr-list li >> text=Participar')
    await A2.click('.tn-startbtn:has-text("Começar torneio com 2 jogadores")')
    await A2.waitForSelector('.tn-board')
    assert.equal(await A2.locator('.tn-me select').inputValue(), '0')
    // Quem ajuda na loja começa o torneio marcado por outra pessoa, sem virar jogador.
    const tokenA = JSON.parse(await A.evaluate(() => localStorage.getItem('mesa.account.v1'))).token
    const asA = (path, body) => t.call('POST', path, body, { authorization: `Bearer ${tokenA}` })
    await asA(`/api/groups/${code}/role`, { user: 'beto', role: 'ajudante' })
    const cup = { name: 'Copa da loja', format: 'swiss', players: ['Ana', 'Caio'], pids: ['u:ana', 'c1'], owner: 'u:ana', rounds: [], maxRounds: 0, created: Date.now(), status: 'lobby' }
    const cupCode = (await asA('/api/tourney', cup)).data.code
    assert.equal((await asA(`/api/groups/${code}/tourneys`, { code: cupCode, starts: null })).status, 200)
    await B.click('.group >> text=Atualizar')
    await B.click('.gr-list li:has-text("Copa da loja") >> text=Participar')
    await B.click('.tn-startbtn:has-text("Começar torneio com 2 jogadores")')
    await B.waitForSelector('.tn-board')
    assert.equal(await B.locator('.tn-me select').inputValue(), '-1')
    await B.click('.tourney .dialog-x')
    // Recados: contador de novos, resposta que chega sozinha, denunciar e bloquear.
    await A.click('.group .seg >> text=Recados')
    await A.fill('.gc-write textarea', 'Sexta às 19h na loja?')
    await A.press('.gc-write textarea', 'Enter')
    await A.waitForSelector('.gc-msg.me >> text=Sexta às 19h na loja?')
    assert.equal(await A.inputValue('.gc-write textarea'), '')
    await B.click('.group >> text=Meus grupos')
    await B.waitForSelector('.gr-unread >> text=1')
    await B.click('.group .dialog-x')
    await B.waitForSelector('.home-nav-dot.news')
    await homeTab(B, 'Competir')
    await B.waitForSelector('.lp-badge >> text=1')
    await B.click('text=Grupos e lojas')
    await B.click('.lg-list button')
    await B.click('.group .seg >> text=Recados (1)')
    await B.waitForSelector('.gc-msg >> text=Sexta às 19h na loja?')
    await B.waitForSelector('.group .seg button.on >> text=/^\\s*Recados$/')
    await B.fill('.gc-write textarea', 'Vou sim')
    await B.click('.gc-write button')
    await A.waitForSelector('.gc-msg:not(.me) >> text=Vou sim', { timeout: 20000 })
    await A.click('.gc-msg:not(.me) button[title="Denunciar ou bloquear"]')
    await A.click('.safety-reasons >> text=Propaganda')
    await A.click('text=Denunciar e bloquear')
    await A.waitForSelector('.group >> text=foi bloqueado')
    assert.equal(await A.locator('.gc-msg:not(.me)').count(), 0, 'recado de bloqueado some')
    assert.equal(await B.locator('.gc-msg').count(), 2)
    await A.click('.gc-msg.me button[title="Apagar recado"]')
    await A.click('.gc-msg >> text=Apagar para todos')
    await A.waitForSelector('.gc-none')
    // A pergunta aparece no alto mesmo com a janela rolada até o fim.
    await B.click('.group >> text=Sair do grupo')
    await B.click('.lg-ask button.primary')
    await B.waitForSelector('text=Criar grupo ou loja')
  } finally {
    web.close()
    await db.stop()
  }
})

// Rob Lucci (OP18-113) manda 1 vida do oponente para o lixo: na Prática solo o efeito não fazia nada.
test('vida do oponente vai para o lixo por efeito, contra o robô (22/12)', async (errs) => {
  const P = await page(browser, { errs })
  await P.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
  await P.clock.setFixedTime(new Date('2027-01-07T15:00:00Z'))
  await P.goto(`${APP}?desafio`)
  await P.click('.dy-dialog .primary')
  await P.click('button:has-text("Encerrar turno")')
  await P.click('.dy-end >> text=Ver a solução')
  await P.waitForSelector('.dy-end', { timeout: 60000 })
  assert.match(await P.textContent('.log-list'), /mandou 1 vida sua .* para o lixo/)
  assert.equal(await P.locator('.dy-end.won').count(), 1)
})

/** Deck próprio para o jogador de cartas físicas. */
const camDeck = () => {
  const pre = JSON.parse(fs.readFileSync(`${ROOT}/src/data/presetDecks.json`, 'utf8')).decks[0]
  const cards = Object.fromEntries(pre.cards.split(' ').map((x) => { const [id, n] = x.split('x'); return [id, +n] }))
  return { name: 'Meu deck', leader: pre.leader, cards, updated: Date.now() }
}

test('vídeo lento: avisa os dois lados, baixa a resolução na internet fraca e volta ao Full HD (30/12)', async (errs) => {
  const A = await page(browser, { errs, decks: [camDeck()] }), B = await page(browser, { errs, decks: [camDeck()] })
  // Números da conexão trocados na página: o resultado não depende da máquina do teste. O vídeo é de verdade.
  for (const P of [A, B])
    await P.addInitScript(() => {
      window.__link = { src: 30, fps: 30, limit: 'none', kbps: 8000 }
      const count = { src: 0, fps: 0, at: performance.now() }
      const real = RTCPeerConnection.prototype.getStats
      RTCPeerConnection.prototype.getStats = async function (...a) {
        const now = performance.now(), l = window.__link, secs = (now - count.at) / 1000
        count.at = now
        count.src += l.src * secs
        count.fps += l.fps * secs
        const out = new Map()
        ;(await real.apply(this, a)).forEach((s, k) => {
          const c = { ...s }
          if (s.kind === 'video' && s.type === 'outbound-rtp') Object.assign(c, { framesSent: count.fps, qualityLimitationReason: l.limit })
          if (s.kind === 'video' && s.type === 'media-source') c.frames = count.src
          if (s.kind === 'video' && s.type === 'remote-inbound-rtp') c.fractionLost = 0
          if (s.type === 'candidate-pair') c.availableOutgoingBitrate = l.kbps * 1000
          out.set(k, c)
        })
        return out
      }
    })
  const link = (P, l) => P.evaluate((x) => void (window.__link = x), l)
  for (const [P, name] of [[A, 'Felipe'], [B, 'Will']]) {
    await P.goto(APP)
    await P.click('.mode-pick >> text=Cartas físicas')
    const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
    await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
  }
  await A.click('text=Criar sala')
  await A.waitForSelector('.status.aguardando', { state: 'attached', timeout: 20000 })
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
  await B.click('.join button:text-is("Entrar")')
  const height = () => A.evaluate(() => document.querySelector('.opp-cam video')?.videoHeight ?? 0)
  await A.waitForFunction(() => document.querySelector('.opp-cam video')?.videoHeight === 1080, null, { timeout: 40000 })
  // Só o envio do Will fica ruim.
  await link(B, { src: 30, fps: 12, limit: 'bandwidth', kbps: 1000 })
  await B.waitForSelector('.my-cam .video-notice:has-text("Sua internet está fraca")', { timeout: 40000 })
  await A.waitForSelector('.opp-cam .video-notice:has-text("internet fraca do outro lado")', { timeout: 10000 })
  await A.waitForFunction(() => document.querySelector('.opp-cam video').videoHeight < 1080, null, { timeout: 15000 })
  if (process.env.SHOT) for (const [P, n] of [[A, 'oponente'], [B, 'meu']]) await P.screenshot({ path: process.env.SHOT.replace('.png', `-${n}.png`) })
  // O aviso fecha com um clique.
  await B.click('.my-cam .video-notice button', { timeout: 5000 })
  assert.equal(await B.locator('.my-cam .video-notice').count(), 0, 'o aviso não fechou')
  await link(B, { src: 30, fps: 30, limit: 'none', kbps: 8000 })
  await A.waitForFunction(() => document.querySelector('.opp-cam video').videoHeight === 1080, null, { timeout: 150000 }).catch(async () => assert.fail(`continuou em ${await height()} linhas`))
  assert.equal(await A.locator('.my-cam .video-notice').count(), 0, 'a conexão boa também foi avisada')
  await A.waitForFunction(() => !/internet fraca/.test(document.querySelector('.opp-cam .video-notice')?.textContent ?? ''), null, { timeout: 40000 })
  await link(B, { src: 17, fps: 17, limit: 'none', kbps: 8000 })
  await B.waitForSelector('.my-cam .video-notice:has-text("Sua câmera está lenta")', { timeout: 30000 })
  await A.waitForSelector('.opp-cam .video-notice:has-text("câmera lenta")', { timeout: 10000 })
})

test('ataque arrastado até o vídeo da câmera; Concluído apaga a marca (17/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs, decks: [camDeck()] })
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
  await B.click('.join button:text-is("Entrar")')
  await A.waitForSelector('.status.conectado', { timeout: 30000 })
  // 1º os dados (o jogador da câmera rola), o digital escolhe começar; 2º a mão inicial do digital.
  await B.click('button:has-text("Jogar dados")')
  // Espera os dados pararem (o botão de escolher aparece para quem ganhou).
  let chose = false
  for (let i = 0; i < 40 && !chose; i++) {
    await A.waitForTimeout(500)
    for (const P of [A, B]) {
      const eu = P.locator('.dice-btns button:enabled', { hasText: /Eu começo/ })
      if (await eu.count()) { if (P === A) await eu.click(); else await P.locator('.dice-btns button').nth(1).click(); chose = true; break }
    }
  }
  assert.ok(chose, 'ninguém pôde escolher quem começa')
  await A.waitForTimeout(1000)
  await A.click('text=Embaralhar e comprar 5')
  await A.click('text=/Manter mão e colocar \\d+ vidas/')
  await A.waitForTimeout(1500)
  for (let i = 0; i < 10; i++) {
    await A.waitForTimeout(800)
    const t = (await A.locator('.turnbar').first().textContent().catch(() => '')) ?? ''
    const m = t.match(/Turno (\d+): (\w+)/)
    if (m && +m[1] >= 3 && m[2] === 'seu') break
    const P = (await A.locator('.turnbar button.primary:enabled').count()) ? A : B
    await pass(P)
    await P.waitForTimeout(1500)
  }
  assert.match((await A.locator('.turnbar').first().textContent()) ?? '', /Turno \d+: seu/, 'não chegou o turno do jogador digital')
  await A.locator('.video-frame').first().waitFor({ state: 'visible', timeout: 10000 })
  await drag(A, await center(A.locator('.vplay:not(.opp) .a-leader .vp-card').first()), await center(A.locator('.video-frame').first()))
  await A.waitForTimeout(1500)
  if (process.env.SHOT) { await A.screenshot({ path: process.env.SHOT }); await B.screenshot({ path: process.env.SHOT.replace('.png', '-b.png') }) }
  assert.equal(await A.locator('[data-tok^="atk"]').count(), 1, 'marca do ataque não apareceu')
  assert.equal(await B.locator('[data-tok^="atk"]').count(), 1, 'marca não chegou no jogador da câmera')
  await B.locator('button', { hasText: 'Concluído' }).first().click()
  await B.waitForTimeout(1500)
  assert.equal(await A.locator('[data-tok^="atk"]').count() + (await B.locator('[data-tok^="atk"]').count()), 0, 'marca ficou depois do Concluído')
})

test('cartas físicas: a Vida começa com a do Líder e o próximo jogo zera os contadores para todos (29/12)', async (errs) => {
  const deck = { ...camDeck(), leader: 'EB05-010' } // Nico Robin: Vida 4
  const A = await page(browser, { errs, decks: [deck] }), B = await page(browser, { errs, decks: [deck] }), C = await page(browser, { errs })
  let code = ''
  for (const [P, name] of [[A, 'Ana'], [B, 'Beto']]) {
    await P.goto(APP)
    await P.click('.mode-pick >> text=Cartas físicas')
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
    const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
    await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
    if (P === A) {
      await A.click('text=Criar sala')
      await A.waitForSelector('.status.aguardando', { timeout: 20000 })
      await A.check('.wait-open:has-text("Jogar melhor de 3") input')
      code = (await A.textContent('.room code')).trim()
    } else {
      await B.fill('input[placeholder="Código da sala"]', code)
      await B.click('.join button:text-is("Entrar")')
      await A.waitForSelector('.status.conectado', { timeout: 30000 })
    }
  }
  await C.goto(APP)
  await C.fill('input[placeholder="Código da sala"]', code)
  await C.click('.join button:has-text("Assistir")')
  // O que quem assiste vê: Vida e DON!! dos dois.
  const seen = (host, guest) =>
    C.waitForFunction((w) => ['.my-half', '.opp-half'].every((s, i) => document.querySelector(`.spec-half${s} .spec-head`)?.textContent.includes(w[i])), [host, guest], { timeout: 15000 })
  await seen('Vida 4 · DON!! 0/0', 'Vida 4 · DON!! 0/0')
  await A.click('button:has-text("Jogar dados")')
  const pick = '.dice-btns button:enabled'
  await Promise.any([A, B].map((P) => P.waitForSelector(pick, { timeout: 20000 })))
  const W = (await A.locator(pick).count()) ? A : B
  await W.locator(pick, { hasText: W === A ? /Eu começo/ : /começa/ }).first().click()
  await seen('Vida 4 · DON!! 1/1', 'Vida 4 · DON!! 0/0')
  await lose(A)
  // O histórico guarda os dois Líderes, mesmo sem tabuleiro virtual.
  for (const P of [A, B])
    await P.waitForFunction(() => Object.values(localStorage).some((v) => /"opp":\{[^}]*"leader":"EB05-010"/.test(v) && /"me":\{[^}]*"leader":"EB05-010"/.test(v)), null, { timeout: 8000 })
  await A.click('.gameover button:has-text("Jogar o jogo 2")')
  await B.click('.gameover button:has-text("Jogar o jogo 2")')
  await A.waitForSelector('.first-pick')
  await seen('Vida 4 · DON!! 0/0', 'Vida 4 · DON!! 0/0')
  await A.click('.first-pick .ec-btns button >> nth=1')
  await C.waitForSelector('.log-item:has-text("escolheu que Beto começa.")')
  assert.equal((await C.locator('.log-item:has-text("escolheu que Beto começa.")').last().textContent()).trim(), 'Ana escolheu que Beto começa.')
  await seen('Vida 4 · DON!! 0/0', 'Vida 4 · DON!! 1/1')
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

test('celular: assistente de câmera cabe deitado e avisa se a imagem está em pé; tela não apaga na partida (22/12)', async (errs) => {
  const P = await page(browser, { errs, mobile: true })
  await P.addInitScript(() => {
    localStorage.removeItem('mesa.camwiz')
    // Câmera de mentira em pé, como a de um celular na vertical.
    navigator.mediaDevices.getUserMedia = async () => {
      const cv = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 })
      setInterval(() => cv.getContext('2d').fillRect(0, 0, 1080, 1920), 100)
      return cv.captureStream(10)
    }
    window.__locks = 0
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => (window.__locks++, { released: false, release: async () => void window.__locks-- }) } })
  })
  await P.setViewportSize({ width: 863, height: 360 })
  await P.goto(APP)
  await P.waitForSelector('.camwiz >> text=A imagem está em pé', { timeout: 10000 })
  const body = await P.locator('.camwiz-body').boundingBox(), text = await P.locator('.camwiz-text').boundingBox(), nav = await P.locator('.camwiz-nav').boundingBox()
  assert.ok(nav.y >= Math.max(body.y + body.height, text.y + text.height) - 1, 'botões do assistente em cima do texto')
  await P.click('.camwiz .dialog-x')
  assert.equal(await P.evaluate(() => window.__locks), 0, 'travou a tela fora da partida')
  await P.click('button:has-text("Contra o robô")')
  await P.waitForFunction(() => window.__locks === 1, null, { timeout: 5000 })
})

test('iPhone: segurar a carta abre a carta grande; câmera que cai volta sozinha (22/12)', async (errs) => {
  const c = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1, locale: 'pt-BR' })
  const P = await c.newPage()
  P.on('pageerror', (e) => errs.push(e.message))
  await P.route(/dotgg|optcgapi|digitaloceanspaces|limitless/, (r) => r.abort())
  await P.addInitScript(() => {
    for (const k of ['mesa.tut.lobby', 'mesa.tut.game', 'mesa.camwiz', 'mesa.guided']) localStorage.setItem(k, '1')
    localStorage.setItem('mesa.news.v1', '{"seen":[],"at":9e15}')
    localStorage.setItem('mesa.sfx', '0')
    delete window.Notification // como no Safari do iPhone fora do app instalado
    window.__cams = []
    navigator.mediaDevices.getUserMedia = async () => {
      const s = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }).captureStream(5)
      window.__cams.push(s)
      return s
    }
  })
  await P.goto(APP)
  await P.waitForFunction(() => window.__cams.length > 0)
  await P.waitForTimeout(500)
  // O aparelho desligou a câmera: o app abre outra.
  await P.evaluate(() => {
    const t = window.__cams.at(-1).getVideoTracks()[0]
    window.__n = window.__cams.length
    t.stop()
    t.dispatchEvent(new Event('ended'))
  })
  await P.waitForFunction(() => window.__cams.length > window.__n, null, { timeout: 5000 })
  await homeTab(P, 'Treinar')
  await P.click('button:has-text("Contra o robô")')
  await P.locator('button:text-is("Você")').first().click()
  await P.locator('button:has-text("Embaralhar e comprar 5"):enabled').last().click()
  const card = P.locator('.vhand .vp-card').first()
  await card.waitFor()
  // Toques feitos na página: aqui o navegador não dispara o "contextmenu" sozinho, igual ao iPhone.
  const press = (ms) =>
    card.evaluate(async (el, ms) => {
      const r = el.getBoundingClientRect()
      const t = new Touch({ identifier: 1, target: el, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })
      const ev = (type, on) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: on ? [t] : [], changedTouches: [t] }))
      ev('touchstart', true)
      await new Promise((ok) => setTimeout(ok, ms))
      return !ev('touchend', false)
    }, ms)
  assert.equal(await press(150), false, 'toque rápido foi engolido')
  assert.equal(await P.locator('.hover-preview').count(), 0, 'toque rápido abriu a carta grande')
  assert.equal(await press(700), true, 'soltar depois de segurar virou toque na carta')
  assert.equal(await P.locator('.hover-preview.touch').count(), 1, 'segurar não abriu a carta grande')
  await c.close()
})

test('sem câmera: explica, tem "Tentar de novo" e a imagem abre sozinha quando a webcam é conectada (29/12)', async (errs) => {
  const P = await page(browser, { errs })
  await P.addInitScript(() => {
    window.__cam = false
    window.__asks = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.__asks++
      if (!window.__cam) throw new DOMException('Requested device not found', 'NotFoundError')
      const cv = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
      setInterval(() => cv.getContext('2d').fillRect(0, 0, 1280, 720), 100)
      return cv.captureStream(10)
    }
  })
  await P.goto(APP)
  await P.waitForSelector('text=não encontrou nenhuma câmera')
  if (process.env.SHOTS) await P.locator('.lp-cam-body').screenshot({ path: `${process.env.SHOTS}/sem-camera.png` })
  const before = await P.evaluate(() => window.__asks)
  await P.click('.lp-cam-body button:has-text("Tentar de novo")')
  await P.waitForFunction((n) => window.__asks > n, before)
  await P.waitForSelector('text=não encontrou nenhuma câmera')
  await P.evaluate(() => {
    window.__cam = true
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
  await P.waitForFunction(() => document.querySelector('.lp-cam-body video')?.videoWidth === 1280, null, { timeout: 5000 })
  assert.equal(await P.locator('.lp-cam-body .error').count(), 0)
})

test('celular como câmera: QR code, imagem no PC e no oponente, girar, quedas e troca de câmera (30/12)', async (errs) => {
  const srv = await serveDist()
  const [P, B] = [await page(browser, { errs, decks: [camDeck()] }), await page(browser, { errs })]
  for (const X of [P, B]) X.setDefaultTimeout(12000)
  const c = await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-BR', permissions: ['camera'] })
  const newPhone = async () => {
    const F = await c.newPage()
    F.on('pageerror', (e) => errs.push('celular: ' + e.message))
    return F
  }
  const shot = async (X, name) => process.env.SHOTS && X.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  try {
    // PC sem webcam, só com microfone. A câmera de mentira do celular tem outro tamanho, para saber de quem é a imagem.
    await P.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (k) => {
        if (k.video && !window.__webcam) throw new DOMException('Requested device not found', 'NotFoundError')
        return real(k)
      }
    })
    await c.addInitScript(() => {
      window.__mics = 0
      navigator.mediaDevices.getUserMedia = async (k) => {
        if (k.audio) window.__mics++
        const cv = Object.assign(document.createElement('canvas'), { width: 960, height: 540 })
        const g = cv.getContext('2d')
        // Metade esquerda vermelha, direita azul: mostra se girou.
        setInterval(() => {
          g.fillStyle = '#e00000'
          g.fillRect(0, 0, 480, 540)
          g.fillStyle = '#0000e0'
          g.fillRect(480, 0, 480, 540)
          g.fillStyle = '#fff'
          g.fillRect(470 + (Date.now() % 20), 260, 20, 20)
        }, 50)
        return cv.captureStream(20)
      }
    })
    const size = (X, sel, w, h, ms = 25000) => X.waitForFunction(([q, W, H]) => [...document.querySelectorAll(q)].some((v) => v.videoWidth === W && v.videoHeight === H), [sel, w, h], { timeout: ms })
    /** Cor no canto de cima à esquerda do vídeo. */
    const corner = (X, sel) =>
      X.evaluate((q) => {
        const v = [...document.querySelectorAll(q)].find((x) => x.videoWidth)
        const cv = Object.assign(document.createElement('canvas'), { width: 20, height: 20 })
        const g = cv.getContext('2d')
        g.drawImage(v, 0, 0, 20, 20)
        const [r, , b] = g.getImageData(2, 2, 1, 1).data
        return r > b ? 'vermelho' : 'azul'
      }, sel)

    await P.goto(srv.url)
    await P.waitForSelector('text=não encontrou nenhuma câmera')
    await P.click('button:has-text("Usar o celular como câmera")')
    await P.waitForSelector('.phc-qr path', { state: 'attached' })
    await P.waitForTimeout(300)
    await shot(P, 'celular-qr')
    // O QR code da tela, lido de verdade.
    const { default: jsQR } = await import('jsqr')
    const { default: sharp } = await import('sharp')
    const { data, info } = await sharp(await P.locator('.phc-qr').screenshot()).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const link = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data
    assert.match(link ?? '', /\?camera=[A-Z0-9]{16}&lang=pt$/, `QR code: ${link}`)

    // PC sem esperar: o celular diz o que fazer. Fechar a janela do QR code ou recarregar não cancela a espera (30/12: o celular ficava procurando).
    let F = await newPhone()
    await F.goto(link.replace(/camera=[A-Z0-9]+/, 'camera=ZZZZZZZZZZZZZZZZ'))
    await F.waitForSelector('text=O computador não está esperando este celular', { timeout: 20000 })
    await P.click('.phc-dialog .dialog-x')
    await P.waitForSelector('button:has-text("Esperando o celular (ver QR code)")')
    await P.reload()
    await P.waitForSelector('button:has-text("Esperando o celular (ver QR code)")')
    await F.goto(link)
    await F.waitForSelector('.phc-state.ligado', { timeout: 25000 })
    await size(P, '.lp-cam-body video', 960, 540)
    assert.equal(await P.locator('.phc-dialog').count(), 0, 'o QR code não fechou sozinho')
    assert.equal(await P.locator('.lp-cam-body .error').count(), 0)
    assert.equal(await F.evaluate(() => window.__mics), 0, 'o celular pediu o microfone')
    await shot(P, 'celular-inicio')
    await shot(F, 'celular-tela')

    // Girar: 90 graus fica em pé (com aviso) e 180 fica de ponta-cabeça.
    assert.equal(await corner(P, '.lp-cam-body video'), 'vermelho')
    await F.click('text=Girar')
    await size(P, '.lp-cam-body video', 540, 960)
    await F.waitForSelector('text=A imagem está em pé')
    await F.click('.phc-tools button')
    await size(P, '.lp-cam-body video', 960, 540)
    await P.waitForTimeout(500)
    assert.equal(await corner(P, '.lp-cam-body video'), 'azul')

    // Partida: o oponente recebe a imagem do celular, com o microfone do PC.
    const mine = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
    if (await mine.count()) await mine.selectOption({ label: (await mine.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
    await P.fill('input[placeholder="Ex.: Felipe"]', 'Felipe')
    await P.click('text=Criar sala')
    await P.waitForSelector('.status.aguardando', { timeout: 20000 })
    const code = (await P.textContent('.room code')).trim()
    await B.goto(APP)
    await pickDeck(B)
    await B.fill('input[placeholder="Ex.: Felipe"]', 'Rival')
    await B.fill('input[placeholder="Código da sala"]', code)
    await B.click('.join button:text-is("Entrar")')
    await B.waitForSelector('.status.conectado', { state: 'attached', timeout: 30000 })
    await size(B, 'video', 960, 540)
    const audio = await P.evaluate(() => window.__mesaRoom.localStream.getAudioTracks().map((t) => t.readyState))
    assert.deepEqual(audio, ['live'], 'sem o microfone do PC')

    // O celular fecha a página no meio da partida: aviso no PC; aberta de novo, a imagem volta para os dois.
    await F.close()
    await P.waitForSelector('.my-cam .phc-note', { timeout: 25000 })
    await shot(P, 'celular-caiu')
    F = await newPhone()
    await F.goto(link)
    await F.waitForSelector('.phc-state.ligado', { timeout: 25000 })
    await P.waitForSelector('.phc-note', { state: 'detached' })
    const moving = async (X, sel) => {
      const t = () => X.evaluate((q) => Math.max(0, ...[...document.querySelectorAll(q)].filter((v) => v.videoWidth === 960).map((v) => v.getVideoPlaybackQuality().totalVideoFrames)), sel)
      const a = await t()
      await X.waitForTimeout(2500)
      return (await t()) - a
    }
    assert.ok((await moving(P, '.my-cam video')) > 5, 'a imagem não voltou no PC')
    assert.ok((await moving(B, 'video')) > 5, 'a imagem não voltou para o oponente')

    // Recarregar o PC: o celular volta sozinho, sem ler o código de novo.
    await P.reload()
    await size(P, '.lp-cam-body video', 960, 540, 40000)

    // Segundo celular com o mesmo código: vale o último, e o primeiro é avisado.
    const G = await newPhone()
    await G.goto(link)
    await G.waitForSelector('.phc-state.ligado', { timeout: 25000 })
    await F.waitForSelector('text=O computador parou de usar esta câmera', { timeout: 10000 })
    await shot(F, 'celular-encerrado')

    // Escolher a webcam solta o celular.
    await P.evaluate(() => {
      window.__webcam = true
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    })
    await P.waitForTimeout(1000)
    const sel = P.locator('.lp-cam-body select')
    const cam = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value).find((v) => v !== 'celular'))
    await sel.selectOption(cam)
    await P.waitForFunction(() => { const v = document.querySelector('.lp-cam-body video'); return v?.videoWidth && v.videoWidth !== 960 }, null, { timeout: 10000 })
    await G.waitForSelector('text=O computador parou de usar esta câmera', { timeout: 10000 })
    assert.equal(await P.locator('button:has-text("Usar o celular como câmera")').count(), 1)
  } finally {
    await c.close()
    srv.close()
  }
})

test('partida online só digital não liga o reconhecimento da câmera, que baixa vários MB (23/12)', async (errs) => {
  const A = await page(browser, { errs, mobile: true }), B = await page(browser, { errs, mobile: true })
  const workers = []
  for (const P of [A, B]) P.on('worker', (w) => workers.push(w.url().slice(0, 40)))
  await digitalRoom(A, B)
  await A.waitForTimeout(1500)
  assert.deepEqual(workers, [])
})

test('celular: segurar e arrastar carta da mão para o campo; mexer cedo só rola (21/12)', async (errs) => {
  const A = await page(browser, { errs, mobile: true }), B = await page(browser, { errs, mobile: true })
  await digitalRoom(A, B)
  for (let i = 0; i < 2; i++) { const [P, Q] = await active(A, B); await pass(P); await Q.waitForTimeout(2500) }
  // A mão é sorteada: sem carta jogável, ou se nenhuma for Personagem, passa a vez e tenta no próximo turno (até 4 vezes).
  let ok = false
  for (let tries = 0; tries < 4 && !ok; tries++) {
    const [P, Q] = await active(A, B)
    const playable = P.locator('.vhand .vp-card.can-act')
    if (await playable.count()) {
      const cdp = await P.context().newCDPSession(P)
      const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
      const chars = () => P.locator('.vplay:not(.opp) .a-chars .vp-card').count()
      const before = await chars()
      const swipe = async (s, t, holdMs) => {
        await touch('touchStart', s.x, s.y)
        await P.waitForTimeout(holdMs)
        for (let k = 1; k <= 12; k++) { await touch('touchMove', s.x + ((t.x - s.x) * k) / 12, s.y + ((t.y - s.y) * k) / 12); await P.waitForTimeout(30) }
        await touch('touchEnd', t.x, t.y)
        await P.waitForTimeout(1500)
      }
      const zone = await center(P.locator('.vplay:not(.opp) .a-chars').first())
      // O botão de reações não pode cobrir as cartas da mão.
      const eb = await P.locator('.emote-toggle').boundingBox(), hb = await P.locator('.vhand').boundingBox()
      if (eb && hb) assert.ok(eb.y + eb.height <= hb.y + 2, `botão de reações em cima da mão (${eb.y + eb.height} > ${hb.y})`)
      // Mexer o dedo logo de cara: não arrasta.
      await swipe(await center(playable.first()), zone, 20)
      assert.equal(await chars(), before, 'arrastou sem segurar')
      const n = await playable.count()
      for (let i = 0; i < n && (await chars()) === before; i++) {
        await swipe(await center(playable.nth(i)), zone, 400)
        for (const b of ['.effect-queue button:has-text("Não usar")', '.effect-queue button:has-text("Concluir")']) if (await P.locator(b).count()) await P.locator(b).first().click().catch(() => {})
      }
      ok = (await chars()) === before + 1
    }
    if (!ok) {
      await pass(P)
      await Q.waitForTimeout(2500)
    }
  }
  assert.ok(ok, 'nenhuma carta da mão entrou como Personagem com o dedo')
})

test('mesa cabe na tela sem rolar: PC, notebook e celular deitado (22/12)', async (errs) => {
  const { A, B } = await twoDigital(errs)
  for (const [P, w, h] of [[A, 1910, 909], [A, 1366, 650], [A, 1280, 720], [B, 863, 360]]) {
    await P.setViewportSize({ width: w, height: h })
    await P.waitForTimeout(400)
    const r = await P.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect()
      return { opp: box('.mat.theirs'), mine: box('.mat.mine'), hand: box('.vhand'), doc: document.documentElement.scrollHeight }
    })
    const at = `${w}x${h}`
    assert.ok(r.opp.top >= 0 && r.mine.top >= r.opp.bottom, `${at}: tabuleiros se cobrem`)
    assert.ok(r.mine.bottom <= h && r.hand.bottom <= h && r.doc <= h + 1, `${at}: a mesa passa da tela`)
    assert.ok(r.hand.top >= r.mine.bottom - 1 || r.hand.left >= r.mine.right - 1, `${at}: a mão cobre o tabuleiro`)
  }
})

test('personalizar: tapete, verso e figura aparecem para o oponente e ficam salvos (22/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  const web = await serveDist()
  try {
    await A.goto(web.url)
    await A.click('button:has-text("Personalizar")')
    await A.click('.lk-opt:has-text("Mar à noite")')
    await A.click('.lk-opt:has-text("Ondas")')
    await A.click('.lk-opt[title="Polvo"]')
    assert.equal(await A.locator('.lk-opt[aria-checked="true"]').count(), 3)
    await digitalRoom(A, B, web.url)
    const bg = (P, q) => P.locator(q).first().evaluate((e) => getComputedStyle(e).backgroundImage)
    const mine = await bg(A, '.my-half .mat'), back = await bg(A, '.my-half .vback')
    assert.match(mine, /svg/)
    assert.equal(await bg(B, '.opp-half .mat'), mine, 'o oponente não vê o tapete')
    assert.equal(await bg(B, '.opp-half .vback'), back, 'o oponente não vê o verso')
    assert.equal(await B.locator('.opp-half .half-head .ava img').count(), 1, 'o oponente não vê a figura')
    // Quem não escolheu nada fica com a mesa de sempre.
    assert.doesNotMatch(await bg(A, '.opp-half .mat'), /svg/)
    assert.equal(await A.locator('.opp-half .half-head .ava').textContent(), 'R')
  } finally {
    web.close()
  }
})

test('perfil público: marcar um deck, mandar o link, e quem recebe vê e copia sem login (23/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const post = async (path, body, token) => (await fetch(`${url}api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json()
    const ana = await post('register', { user: 'ana', pass: 'segredo1' })
    for (let i = 0; i < 3; i++) await post('result', { won: i < 2, opp: 'Rival Secreto', leader: 'OP01-001', oppLeader: 'OP01-002', turns: 9 }, ana.token)
    await post('goals', { matches: [0, 1, 2].map((i) => ({ id: `sala-${i}`, at: Date.now(), kind: 'online', won: i < 2, leader: 'OP01-001', turns: 9 })) }, ana.token)
    const decks = [
      { name: 'Zoro agressivo', leader: 'OP01-001', cards: { 'OP01-016': 4, 'OP01-025': 4 }, updated: 2 },
      { name: 'Segredo do torneio', leader: 'OP01-060', cards: { 'OP01-016': 4 }, updated: 1 },
    ]
    const A = await page(browser, { errs, decks })
    await A.addInitScript((s) => localStorage.setItem('mesa.account.v1', JSON.stringify(s)), { user: ana.user, token: ana.token })
    await A.goto(url)
    await A.click('.account-open')
    await A.click('text=Compartilhar meu perfil')
    await A.waitForSelector('text=Nenhum deck aparece no perfil por enquanto.')
    const sent = A.waitForResponse((r) => r.url().endsWith('/api/decks') && r.request().method() === 'PUT' && r.request().postData().includes('"page":true'))
    await A.click('.pp-pick label:has-text("Zoro agressivo")')
    await sent
    await A.waitForSelector('text=Escolha salva.')
    assert.match(await A.textContent('.pp-link code'), /\/j\/ana$/)
    if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/janela.png` })

    // Quem recebe o link não tem conta e abre no celular.
    const B = await page(browser, { errs, mobile: true })
    await B.goto(`${url}j/ana`)
    await B.waitForSelector('.pp-hero h1:text-is("ana")')
    assert.equal(await B.title(), 'ana no Playmat Live')
    const text = await B.textContent('.pp')
    assert.match(text, /3 partidas online, 67% de vitórias/)
    assert.doesNotMatch(text, /Segredo do torneio|Rival Secreto/)
    assert.ok(await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a página passou da largura do celular')
    if (process.env.SHOTS) await B.screenshot({ path: `${process.env.SHOTS}/celular.png`, fullPage: true })
    await B.click('.pp-deck')
    await B.waitForSelector('.pp-card')
    assert.equal(await B.locator('.pp-card').count(), 3)
    await B.click('text=Copiar para os meus decks')
    await B.click('.pp-dialog a:text-is("Abrir o Playmat Live")')
    await homeTab(B, 'Jogar')
    assert.match(await B.locator('select[aria-label="Deck"] option:checked').textContent(), /Zoro agressivo \(de ana\)/)
    assert.equal(await B.evaluate(() => JSON.parse(localStorage.getItem('mesa.decks.v1'))[0].page), undefined, 'a cópia não pode nascer pública')

    await B.goto(`${url}j/ninguem`)
    await B.waitForSelector('text=Não achamos esse jogador')
  } finally {
    srv.kill()
  }
})

test('câmera no celular: os dois vídeos aparecem inteiros, um embaixo do outro (22/12)', async (errs) => {
  const P = await page(browser, { errs, mobile: true, decks: [camDeck()] })
  await P.context().grantPermissions(['camera', 'microphone'])
  await P.goto(APP)
  await P.click('.mode-pick >> text=Cartas físicas')
  await P.fill('input[placeholder="Ex.: Felipe"]', 'Camera')
  const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
  await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
  await P.click('button:has-text("Criar sala")')
  await P.waitForSelector('.wait-card', { timeout: 20000 })
  const code = (await P.textContent('.wait-code')).trim()
  assert.equal(code, (await P.textContent('.room code')).trim())
  const wait = await P.locator('.opp-half').boundingBox(), mine = await P.locator('.my-cam .video-frame').boundingBox()
  assert.ok(mine.height > 180, `minha câmera ficou com ${mine.height}px`)
  assert.ok(wait.height > 180 && wait.y + wait.height <= mine.y, 'a espera cobre a minha câmera')
  assert.ok((await P.evaluate(() => document.documentElement.scrollWidth)) <= 413, 'a tela passa para o lado')
})

for (const [nome, size] of [['PC largo', [1920, 940]], ['PC menor', [1600, 800]], ['PC quadrado', [1366, 768]], ['celular', null]])
  test(`controles da câmera do oponente abrem e fecham: ${nome} (29/12)`, async (errs) => {
    const A = await page(browser, { errs, mobile: !size }), B = await page(browser, { errs, decks: [camDeck()] })
    if (size) await A.setViewportSize({ width: size[0], height: size[1] })
    await B.context().grantPermissions(['camera', 'microphone'])
    for (const [P, mode, name, deck] of [[A, 'Deck virtual', 'Felipe', 'Nico Robin'], [B, 'Cartas físicas', 'williamsrodrz', 'Meu deck']]) {
      await P.goto(APP)
      await P.click(`.mode-pick >> text=${mode}`)
      const sel = P.locator('select').filter({ has: P.locator('option', { hasText: deck }) }).first()
      await sel.selectOption({ label: (await sel.locator('option', { hasText: deck }).first().textContent()) ?? '' })
      await P.fill('input[placeholder="Ex.: Felipe"]', name)
    }
    await A.click('text=Criar sala')
    await A.waitForSelector('.status.aguardando', { state: 'attached', timeout: 20000 })
    await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
    await B.click('.join button:text-is("Entrar")')
    await A.waitForFunction(() => document.querySelector('.opp-cam video')?.videoWidth > 0, null, { timeout: 30000 })
    for (let i = 0; i < 2; i++) {
      await A.click('.opp-cam .video-bar-show', { timeout: 5000 })
      await A.waitForSelector('.opp-cam .video-tools')
      if (process.env.SHOT) await A.screenshot({ path: process.env.SHOT.replace('.png', `-${size?.[0] ?? 'cel'}.png`) })
      const bar = await A.locator('.opp-cam .video-bar').boundingBox(), video = await A.locator('.opp-cam .video-frame').boundingBox()
      assert.ok(bar.x >= video.x && bar.x + bar.width <= video.x + video.width + 1, 'a barra passa para fora do vídeo')
      // Tela larga: sobra faixa preta ao lado da imagem (16:9), e a barra cabe nela.
      if (size?.[0] === 1920) assert.ok(bar.x >= video.x + video.width / 2 + (video.height * 16) / 9 / 2, 'a barra cobre a imagem')
      // Clique de verdade: falha se outra coisa estiver por cima do X.
      await A.click('.opp-cam .video-bar-hide', { timeout: 5000 })
      assert.equal(await A.locator('.opp-cam .video-bar').count(), 0, 'a barra não fechou')
    }
  })

test('resumo da partida por câmera: fotos do dano, fim e histórico; mesa de quem não quer fica de fora (29/12)', async (errs) => {
  const web = await serveDist()
  try {
    const A = await page(browser, { errs, decks: [camDeck()] }), B = await page(browser, { errs, mobile: true, decks: [camDeck()] })
    await camRoom(A, B, web.url)
    const life = (P, sign) => P.locator('.counters.mine .counter').first().locator(`button:text-is("${sign}")`).click()
    // Dois cliques seguidos são um golpe só.
    await life(B, '−')
    await life(B, '−')
    await A.waitForTimeout(1500)
    // O celular tira a própria mesa das próximas fotos, nos dois aparelhos.
    await B.evaluate(() => [...document.querySelectorAll('.spec-allow')].find((l) => /Fotos da minha mesa/.test(l.textContent)).querySelector('input').click())
    await A.waitForTimeout(7000)
    await life(A, '−')
    await A.waitForTimeout(1500)
    await B.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^\s*Desistir/.test(b.textContent)).click())
    await B.click('.end-confirm >> text=Sim, desistir')
    for (const P of [A, B]) {
      await P.waitForSelector('.gameover .sum-thumb >> nth=3', { timeout: 10000 })
      assert.equal(await P.locator('.sum-thumb').count(), 4, 'começo, dois danos e fim')
      assert.ok((await P.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'a tela passa para o lado')
    }
    const life4 = await A.textContent('.sum-life')
    assert.match(life4, /^\d+ × \d+$/)
    // Aberto no último dano, já sem a mesa do celular.
    assert.equal(await A.locator('.sum-pair figure').count(), 1)
    assert.equal(await B.locator('.sum-pair figure').count(), 1)
    await A.locator('.sum-thumb').nth(1).click()
    await A.waitForSelector('.sum-pair figure >> nth=1')
    assert.match(await A.textContent('.sum-cap'), /Vida de Celular: (\d) → (\d)/)
    assert.ok(await A.locator('.sum-pair img').first().evaluate((i) => i.naturalWidth > 300), 'a foto não abriu')
    // Imagem para os stories: abre com o golpe no oponente e deixa trocar ou tirar a foto. Só com a minha mesa.
    const story = async (P) => {
      const i = P.locator('.share-prev img')
      await i.waitFor({ timeout: 15000 })
      return i.evaluate(async (x) => (await x.decode(), { src: x.src, size: [x.naturalWidth, x.naturalHeight] }))
    }
    await A.click('.gameover button:has-text("Compartilhar vitória")')
    const auto = await story(A)
    assert.deepEqual(auto.size, [1080, 1920])
    if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/stories-pc.png` })
    assert.equal(await A.locator('.share-shots .sum-thumb').count(), 5, 'quatro fotos e "Sem foto"')
    assert.equal(await A.locator('.share-shots .sum-thumb').nth(2).getAttribute('aria-pressed'), 'true', 'não sugeriu o golpe no oponente')
    await A.click('.share-shots >> text=Sem foto')
    await A.waitForFunction((old) => { const i = document.querySelector('.share-prev img'); return i && i.src !== old }, auto.src)
    assert.equal(await A.locator('.share-shots [aria-pressed=true]').count(), 1)
    await A.click('.share-story .dialog-x')
    // No histórico, depois de sair da sala; apagar a partida leva as fotos.
    await A.click('.gameover .dialog-x')
    await A.click('button:has-text("Sair")')
    await A.locator('button:has-text("Histórico")').first().click()
    await A.click('.hist-open')
    await A.waitForSelector('.sum-saved .sum-thumb >> nth=3')
    await A.click('button:has-text("Lista")')
    await A.click('[aria-label="Compartilhar vitória nos stories"]')
    await story(A)
    assert.equal(await A.locator('.share-shots .sum-thumb').count(), 5, 'as fotos guardadas não vieram do histórico')
    await A.click('.share-story .dialog-x')
    await A.click('[aria-label="Apagar do histórico"]')
    await A.click('.dialog.history .dialog-x')
    const left = () => A.evaluate(() => new Promise((ok) => { const r = indexedDB.open('mesa.shots', 1); r.onsuccess = () => { const q = r.result.transaction('shots').objectStore('shots').count(); q.onsuccess = () => ok(q.result) } }))
    for (let i = 0; i < 20 && (await left()); i++) await A.waitForTimeout(200)
    assert.equal(await left(), 0, 'as fotos ficaram depois de apagar a partida')
  } finally {
    web.close()
  }
})

/** Reconhecimento de fala de mentira: `__say('frase')` é o que o navegador teria entendido. */
const fakeSpeech = (local) => {
  window.__voice = { live: null, starts: [], installs: 0 }
  window.SpeechRecognition = class {
    static available = async () => local
    static install = async () => (window.__voice.installs++, true)
    start(track) {
      window.__voice.live = this
      window.__voice.starts.push({ local: !!this.processLocally, lang: this.lang, heard: track?.enabled })
      setTimeout(() => this.onstart?.(), 0)
    }
    abort() {
      if (window.__voice.live === this) window.__voice.live = null
      setTimeout(() => this.onend?.(), 0)
    }
  }
  window.__say = (...alts) => window.__voice.live.onresult({ resultIndex: 0, results: [Object.assign(alts.map((transcript) => ({ transcript })), { isFinal: true })] })
}

for (const [nome, size] of [['PC largo', [1920, 940]], ['PC quadrado', [1366, 768]]])
  test(`Vida e DON!! por voz: aviso do áudio, comandos, conversa e desfazer: ${nome} (30/12)`, async (errs) => {
    const A = await page(browser, { errs }), B = await page(browser, { errs, decks: [camDeck()] })
    await B.setViewportSize({ width: size[0], height: size[1] })
    await B.addInitScript(fakeSpeech, nome === 'PC largo' ? 'unavailable' : 'downloadable')
    await B.context().grantPermissions(['camera', 'microphone'])
    for (const [P, mode, name, deck] of [[A, 'Deck virtual', 'Felipe', 'Nico Robin'], [B, 'Cartas físicas', 'Will', 'Meu deck']]) {
      await P.goto(APP)
      await P.click(`.mode-pick >> text=${mode}`)
      const sel = P.locator('select').filter({ has: P.locator('option', { hasText: deck }) }).first()
      await sel.selectOption({ label: (await sel.locator('option', { hasText: deck }).first().textContent()) ?? '' })
      await P.fill('input[placeholder="Ex.: Felipe"]', name)
    }
    await A.click('text=Criar sala')
    await A.waitForSelector('.status.aguardando', { state: 'attached', timeout: 20000 })
    await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
    await B.click('.join button:text-is("Entrar")')
    await B.waitForSelector('.voice-btn', { timeout: 30000 })
    const count = (P, who, i) => P.locator(`.counters.${who} .c-value`).nth(i).textContent()
    const life = Number(await count(B, 'mine', 0))
    // Nada escuta antes de o jogador ler o aviso e ligar.
    await B.click('.voice-btn')
    await B.waitForSelector('.voice-dialog .voice-privacy.warn')
    if (process.env.SHOT) await B.screenshot({ path: process.env.SHOT.replace('.png', `-aviso-${size[0]}.png`) })
    assert.equal(await B.evaluate(() => window.__voice.starts.length), 0, 'ouviu antes de ligar')
    await B.click(nome === 'PC largo' ? '.voice-dialog button:has-text("Entendi, ligar")' : '.voice-dialog button:has-text("Baixar e ligar")')
    await B.waitForSelector('.voice-btn.on:has-text("Ouvindo")')
    // No "Mudo" (como a partida começa), o comando ouve, e a voz continua sem ir para o oponente.
    assert.deepEqual(await B.evaluate(() => window.__voice.starts), [{ local: nome !== 'PC largo', lang: 'pt-BR', heard: true }])
    assert.equal(await B.locator('.mp-tools button:has-text("Mudo")').count(), 1)
    await B.evaluate(() => window.__say('acho que perdi uma vida'))
    await B.waitForTimeout(200)
    assert.equal(Number(await count(B, 'mine', 0)), life, 'a conversa mudou a Vida')
    await B.evaluate(() => window.__say('Mesa, menos uma vida.'))
    await B.waitForFunction((n) => document.querySelector('.counters.mine .c-value').textContent === String(n), life - 1)
    await A.waitForFunction((n) => document.querySelector('.counters.theirs .c-value').textContent === String(n), life - 1)
    if (process.env.SHOT) await B.screenshot({ path: process.env.SHOT.replace('.png', `-mesa-${size[0]}.png`) })
    const note = await B.locator('.voice-note').boundingBox(), half = await B.locator('.my-cam').boundingBox()
    assert.ok(note.y + note.height <= half.y + half.height && note.x + note.width <= half.x + half.width, 'o aviso ficou cortado')
    await B.click('.voice-note button:has-text("Desfazer")')
    assert.equal(Number(await count(B, 'mine', 0)), life, 'não desfez')
    await B.evaluate(() => (window.__say('mesa don seis'), 0))
    await B.waitForFunction(() => document.querySelectorAll('.counters.mine .c-value')[1].textContent === '6/10')
    await B.evaluate(() => window.__say('mesa usar 2 dons'))
    await B.waitForFunction(() => document.querySelectorAll('.counters.mine .c-value')[2].textContent === '4')
    await B.evaluate(() => window.__say('mesa menos vida que você'))
    await B.waitForSelector('.voice-note.bad:has-text("Não entendi")')
    // O navegador encerra sozinho: volta a ouvir. Desligado: para de vez.
    await B.evaluate(() => window.__voice.live.onend())
    await B.waitForFunction(() => window.__voice.starts.length === 2)
    await B.click('.voice-btn')
    await B.waitForTimeout(700)
    assert.deepEqual(await B.evaluate(() => [window.__voice.live, window.__voice.starts.length]), [null, 2])
  })

test('ordem do começo: dados antes da mão inicial (21/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  for (const [P, name] of [[A, 'Felipe'], [B, 'Rival']]) {
    await P.goto(APP)
    await P.click('.mode-pick >> text=Deck virtual')
    await P.locator('select').filter({ has: P.locator('option', { hasText: 'Nico Robin' }) }).first().selectOption({ label: 'Nico Robin (50 cartas)' })
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
  }
  await A.click('text=Criar sala')
  await A.waitForSelector('.status.aguardando', { timeout: 20000 })
  assert.ok(await A.locator('button:has-text("Embaralhar e comprar 5")').isDisabled(), 'deu para embaralhar sem oponente')
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.room code')).trim())
  await B.click('.join button:text-is("Entrar")')
  await A.waitForSelector('.status.conectado', { timeout: 30000 })
  assert.ok(await A.locator('button:has-text("Embaralhar e comprar 5")').isDisabled(), 'deu para embaralhar antes dos dados')
  await A.waitForSelector('.dice-btns', { timeout: 15000 }).catch(() => B.waitForSelector('.dice-btns', { timeout: 5000 }))
  await A.waitForTimeout(1500)
  if (await A.locator('.dice-btns button:text-is("Eu começo")').count()) await A.click('.dice-btns button:text-is("Eu começo")')
  else await B.click('.dice-btns button >> nth=1')
  await A.waitForTimeout(800)
  assert.ok(await A.locator('button:has-text("Embaralhar e comprar 5")').isEnabled(), 'não liberou a mão inicial depois dos dados')
  assert.equal(await A.locator('.turnbar .primary:has-text("Passar turno")').count(), 0, 'turno começou antes da mão')
  for (const P of [A, B]) {
    await P.click('text=Embaralhar e comprar 5')
    await P.click('text=/Manter mão e colocar \\d+ vidas/')
  }
  await A.waitForTimeout(2000)
  assert.match((await A.locator('.turnbar').first().textContent()) ?? '', /Turno 1: seu/)
})

test('prática contra o robô: escolhe quem começa, depois a mão (21/12)', async (errs) => {
  const P = await page(browser, { errs })
  await P.goto(APP)
  await P.click('.mode-pick >> text=Deck virtual')
  await P.click('.lp-train >> text=Contra o robô')
  assert.ok(await P.locator('.my-half button:has-text("Embaralhar e comprar 5")').isDisabled())
  await P.locator('.solo-first button').first().click()
  await P.locator('.opp-half select').selectOption({ index: 1 }).catch(() => {})
  await P.click('.opp-half >> text=Embaralhar e comprar 5')
  await P.locator('.my-half select').first().selectOption({ index: 1 }).catch(() => {})
  await P.click('.my-half >> text=Embaralhar e comprar 5')
  await P.click('text=/Manter mão e colocar \\d+ vidas/')
  await P.waitForTimeout(2500)
  assert.ok(await P.evaluate(() => window.__solo?.turn >= 1), 'a partida não começou')
})

test('vida virada para cima aparece para o oponente (21/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  await digitalRoom(A, B)
  const top = A.locator('.vplay:not(.opp) .a-life .life-card').last()
  await top.dblclick()
  await A.waitForTimeout(1500)
  assert.equal(await A.locator('.vplay:not(.opp) .a-life .life-card.up').count(), 1, 'minha vida não virou')
  assert.equal(await B.locator('.vplay.opp .a-life .life-card.up').count(), 1, 'o oponente não vê a vida virada')
  if (process.env.SHOT) await B.screenshot({ path: process.env.SHOT })
  await B.locator('.vplay.opp .a-life .life-card.up').hover()
  await B.waitForTimeout(600)
  assert.equal(await B.locator('.hover-preview').count(), 1, 'a carta grande não abriu na vida virada')
  await A.locator('.vplay:not(.opp) .a-life .life-card.up').dblclick()
  await A.waitForTimeout(1500)
  assert.equal(await B.locator('.vplay.opp .a-life .life-card.up').count(), 0, 'não desvirou para o oponente')
})

test('voltar à partida depois de fechar a aba: online e contra o robô (21/12)', async (errs) => {
  // Por http, como o site (no file:// o Chromium de teste às vezes perde o localStorage ao recarregar).
  const web = await serveDist()
  try {
    const A = await page(browser, { errs }), B = await page(browser, { errs })
    await digitalRoom(A, B, web.url)
    const [P] = await active(A, B)
    const hand = await P.locator('.vhand .vp-card').count()
    // Fecha a aba e abre o app de novo sem o link da sala.
    await P.waitForTimeout(1000)
    await P.goto(web.url)
    await P.waitForSelector('.resume-bar button:has-text("Voltar à partida")', { timeout: 10000 })
    await P.click('.resume-bar button:has-text("Voltar à partida")')
    await P.waitForSelector('.status.conectado', { timeout: 40000 })
    await P.waitForTimeout(2000)
    assert.equal(await P.locator('.vhand .vp-card').count(), hand, 'a mão não voltou')
    assert.match((await P.locator('.turnbar').first().textContent()) ?? '', /Turno 1/)
    // Contra o robô
    const R = await page(browser, { errs })
    await R.goto(web.url)
    await R.click('.mode-pick >> text=Deck virtual')
    await R.click('.lp-train >> text=Contra o robô')
    await R.locator('.solo-first button').first().click()
    await R.locator('.opp-half select').selectOption({ index: 1 }).catch(() => {})
    await R.click('.opp-half >> text=Embaralhar e comprar 5')
    await R.locator('.my-half select').first().selectOption({ index: 1 }).catch(() => {})
    await R.click('.my-half >> text=Embaralhar e comprar 5')
    await R.click('text=/Manter mão e colocar \\d+ vidas/')
    await R.waitForTimeout(2500)
    const t = await R.evaluate(() => window.__solo?.turn)
    assert.ok(t >= 1)
    await R.waitForTimeout(1000)
    await R.goto(web.url)
    await R.click('.mode-pick >> text=Deck virtual')
    await R.click('.lp-train >> text=Contra o robô')
    await R.click('.resume-bar button:has-text("Continuar")')
    await R.waitForTimeout(1000)
    assert.ok((await R.evaluate(() => window.__solo?.turn)) >= t, 'a partida contra o robô não voltou')
    assert.ok((await R.locator('.my-half .vhand .vp-card').count()) > 0)
  } finally {
    web.close()
  }
})

test('aviso de partida em andamento pode ser fechado; conta no topo (21/12)', async (errs) => {
  const web = await serveDist()
  try {
    const P = await page(browser, { errs })
    await P.goto(web.url)
    // Uma partida salva neste navegador (como se a aba tivesse sido fechada no meio).
    await P.evaluate(() => localStorage.setItem('mesa.game.ABCD', JSON.stringify({ isHost: true, at: Date.now(), vs: null, turn: { turn: 3 } })))
    await P.reload()
    await P.waitForSelector('.resume-bar button:has-text("Voltar à partida")', { timeout: 10000 })
    // A conta fica logo abaixo do topo, antes de "Seu nome".
    const yAcc = (await P.locator('.lp-account').boundingBox())?.y ?? 1e9
    const yName = (await P.locator('input[placeholder="Ex.: Felipe"]').boundingBox())?.y ?? 0
    assert.ok(yAcc < yName, 'a conta não está no topo')
    await P.click('.resume-bar button[title^="Fechar o aviso"]')
    await P.waitForTimeout(300)
    assert.equal(await P.locator('.resume-bar button:has-text("Voltar à partida")').count(), 0, 'o aviso não fechou')
    await P.reload()
    await P.waitForTimeout(1000)
    assert.equal(await P.locator('.resume-bar button:has-text("Voltar à partida")').count(), 0, 'o aviso voltou depois de recarregar')
  } finally {
    web.close()
  }
})

test('[Trigger] abre janela flutuante com a imagem da carta (21/12)', async (errs) => {
  const { P: A, Q: B } = await twoDigital(errs)
  let seen = false
  for (let turn = 0; turn < 24 && !seen; turn++) {
    const [P, Q] = await active(A, B)
    const lead = P.locator('.vplay:not(.opp) .a-leader .vp-card:not(.rested)').first()
    if (turn >= 1 && (await lead.count())) {
      await drag(P, await center(lead), await center(P.locator('.vplay.opp .a-leader .vp-card').first()))
      await P.waitForTimeout(800)
      // [When Attacking] ou outros efeitos do atacante: não usa
      for (let i = 0; i < 3 && (await P.locator('.effect-queue .eq-foot button.primary').count()); i++) await P.click('.effect-queue .eq-foot button.primary').catch(() => {})
      for (let i = 0; i < 8 && (await Q.locator('.battle').count()); i++) {
        await Q.locator('.battle button.primary').last().click().catch(() => {})
        await Q.waitForTimeout(400)
      }
      await Q.waitForTimeout(800)
      if (await Q.locator('.card-choice.trigger').count()) {
        seen = true
        const win = Q.locator('.card-choice.trigger')
        assert.equal(await win.locator('.cc-card img, .cc-card .img-missing, .cc-card .text-card').count(), 1, 'sem imagem da carta')
        assert.match(await win.innerText(), /\[Trigger\]/)
        assert.equal(await Q.locator('.battle-bar.trigger').count(), 0, 'a faixa antiga ainda aparece')
        await Q.screenshot({ path: '/tmp/trigger-win.png' })
        await win.locator('button:has-text("Deixar na mão")').click()
        await Q.waitForTimeout(300)
        assert.equal(await Q.locator('.card-choice.trigger').count(), 0)
        break
      }
      for (const X of [A, B]) for (let i = 0; i < 3 && (await X.locator('.effect-queue .eq-foot button.primary').count()); i++) await X.click('.effect-queue .eq-foot button.primary').catch(() => {})
    }
    if (await P.locator('.game-over, .go-dialog').count()) break
    await pass(P)
    await P.waitForTimeout(600)
  }
  assert.ok(seen, 'nenhum [Trigger] apareceu em 24 turnos')
})

/** Prática solo (os dois lados humanos) já começada; devolve a partida salva para montar situações. */
async function soloSave(R, url) {
  await R.goto(url)
  await R.evaluate(() => { localStorage.setItem('mesa.soloBot', '0'); localStorage.removeItem('mesa.solo.save') })
  await R.click('.mode-pick >> text=Deck virtual')
  await R.click('text=Prática solo')
  await R.locator('.solo-first button').first().click()
  for (const h of ['.opp-half', '.my-half']) {
    await R.locator(h + ' select').first().selectOption({ index: 1 }).catch(() => {})
    await R.click(h + ' >> text=Embaralhar e comprar 5')
  }
  await R.click('text=/Manter mão e colocar \\d+ vidas/')
  await R.click('text=Jogar como Jogador 2')
  await R.click('text=/Manter mão e colocar \\d+ vidas/')
  await R.click('text=Começar partida')
  await R.waitForTimeout(1200)
  return JSON.parse(await R.evaluate(() => localStorage.getItem('mesa.solo.save')))
}
async function soloPass(R) {
  await R.click('.solo-turn button.primary:has-text("Passar")')
  await R.waitForTimeout(250)
  if (await R.locator('.end-confirm').count()) await R.click('.end-confirm >> text=Sim')
}
async function soloLoad(R, url, s) {
  s.at = Date.now()
  await R.goto(url)
  await R.evaluate((v) => localStorage.setItem('mesa.solo.save', v), JSON.stringify(s))
  await R.reload()
  await R.click('.mode-pick >> text=Deck virtual')
  await R.click('text=Prática solo')
  await R.click('.resume-bar button:has-text("Continuar")')
  await R.waitForTimeout(800)
}

test('bloqueio online: o efeito do atacante resolve antes do dano (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    // atk: Personagem que ataca o Líder; o defensor bloqueia com a Pearl (OP03-031, atributo Strike, 2000).
    const setup = async (atk) => {
      const A = await page(browser, { errs }), B = await page(browser, { errs })
      await digitalRoom(A, B, web.url)
      const [P, Q] = await active(A, B)
      await A.waitForTimeout(800)
      const edit = (chars) => {
        const k = Object.keys(localStorage).find((x) => x.startsWith('mesa.game.'))
        const g = JSON.parse(localStorage.getItem(k))
        g.turn.turn = 5
        g.vs.chars = chars
        localStorage.setItem(k, JSON.stringify(g))
      }
      await A.goto(web.url)
      await B.goto(web.url)
      await P.evaluate(edit, [{ uid: 'atk1', id: atk, rested: false }])
      await Q.evaluate(edit, [{ uid: 'blk1', id: 'OP03-031', rested: false }])
      for (const X of [A, B]) {
        await X.reload()
        await X.click('.resume-bar button:has-text("Voltar à partida")')
      }
      await A.waitForSelector('.status.conectado', { timeout: 40000 })
      await P.waitForSelector('.vplay.opp [data-uid="blk1"]')
      await Q.waitForSelector('.vplay.opp [data-uid="atk1"]')
      await drag(P, await center(P.locator('[data-uid="atk1"]').first()), await center(P.locator('.vplay.opp .a-leader .vp-card').first()))
      await Q.locator('.battle button.pick:has-text("Bloquear")').click()
      return { A, B, P, Q }
    }
    const done = (Q) => Q.locator('.battle button:has-text("Concluir defesa")')

    // ST05-010: "When this Character battles <Strike> attribute Characters, … +3000 power during this turn" (8000 → 11000).
    const z = await setup('ST05-010')
    await z.P.waitForSelector('.effect-queue')
    assert.ok(await done(z.Q).isDisabled(), 'o defensor concluiu sem esperar o atacante')
    assert.match(await z.Q.locator('.battle-foot').innerText(), /resolvendo os efeitos do bloqueio/)
    for (let i = 0; i < 3 && (await z.P.locator('.effect-queue .eq-foot button.primary').count()); i++) {
      const use = z.P.locator('.effect-queue button:has-text("3000")')
      if (await use.count()) await use.first().click().catch(() => {})
      if (await z.P.locator('.effect-queue .eq-foot button.primary').count()) await z.P.locator('.effect-queue .eq-foot button.primary').first().click()
      await z.P.waitForTimeout(400)
    }
    await z.Q.waitForTimeout(800)
    assert.match(await z.Q.locator('.battle-foot').innerText(), /Ataque: 11000/, 'o bônus não somou antes do dano')
    assert.ok(await done(z.Q).isEnabled(), 'a defesa ficou presa')
    assert.equal(await z.Q.locator('.battle .link-btn:has-text("trocar")').count(), 0, 'dá para desfazer um bloqueio declarado')
    // O defensor recarrega no meio da batalha: o bloqueio continua e o bônus não soma de novo.
    await z.Q.goto(web.url)
    await z.Q.click('.resume-bar button:has-text("Voltar à partida")')
    await z.Q.waitForSelector('.status.conectado', { timeout: 40000 })
    await z.Q.waitForSelector('.battle-foot')
    await z.Q.waitForTimeout(1500)
    assert.match(await z.Q.locator('.battle-foot').innerText(), /Ataque: 11000/)
    await done(z.Q).click()
    await z.P.waitForTimeout(1200)
    assert.equal(await z.P.locator('.vplay.opp .a-chars [data-uid="blk1"]').count(), 0, 'o bloqueador não foi nocauteado')
    assert.equal(await z.P.locator('.effect-queue').count(), 0, 'o efeito disparou de novo no fim da batalha')

    // ST10-006: "When your opponent activates a [Blocker], K.O. up to 1 …": o bloqueador sai e o ataque acaba sem dano.
    const l = await setup('ST10-006')
    await l.P.waitForSelector('.effect-queue')
    await l.P.click('.effect-queue button:has-text("KO")')
    await l.P.waitForTimeout(300)
    if (await l.P.locator('.effect-queue .eq-cand').count()) await l.P.locator('.effect-queue .eq-cand').first().click()
    if (await l.P.locator('.effect-queue button:has-text("Confirmar")').count()) await l.P.click('.effect-queue button:has-text("Confirmar")')
    await l.P.waitForTimeout(300)
    if (await l.P.locator('.effect-queue .eq-foot button.primary').count()) await l.P.locator('.effect-queue .eq-foot button.primary').first().click()
    await l.Q.waitForTimeout(1000)
    assert.match(await l.Q.locator('.battle-foot').innerText(), /o alvo saiu de campo/)
    const life = await l.Q.locator('.vplay:not(.opp) .a-life .life-card').count()
    await done(l.Q).click()
    await l.Q.waitForTimeout(800)
    assert.equal(await l.Q.locator('.vplay:not(.opp) .a-life .life-card').count(), life, 'o Líder levou dano')
  } finally {
    web.close()
  }
})

test('Nico Olvia: +3000 no Líder; sem carta escolhida não dá para confirmar por engano (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const s = await soloSave(R, web.url)
    Object.assign(s.g, { turn: 8, active: 0, side: 0 })
    Object.assign(s.g.p[0], { hand: [{ uid: 'ol', id: 'OP09-106' }], donActive: 6, donDeck: 4 })
    s.g.p[0].leader.id = 'EB05-010'
    await soloLoad(R, web.url, s)
    await R.locator('.vhand .vp-card').first().dblclick()
    await R.click('.effect-queue button:has-text("+3000")')
    const ok = R.locator('.eq-choose button:text-is("Confirmar")')
    assert.equal(await R.locator('.eq-choose .eq-cand.on').count(), 1, 'a única carta que serve não veio escolhida')
    await R.locator('.eq-choose .eq-cand').click()
    assert.ok(await ok.isDisabled(), 'dá para confirmar sem escolher')
    assert.equal(await R.locator('.eq-choose button:has-text("Não escolher nenhuma")').count(), 1)
    await R.locator('.eq-choose .eq-cand').click()
    await ok.click()
    await R.waitForTimeout(500)
    assert.equal(await R.evaluate(() => window.__solo.p[0].leader.boost), 3000)
    assert.match(await R.locator('.my-half .a-leader').innerText(), /8000/)
  } finally {
    web.close()
  }
})

test('mudar o alvo do ataque: o robô usa na defesa; o jogador usa pelo ⚡ e o alvo muda mesmo (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const s = await soloSave(R, web.url)
    s.bot = true
    await R.evaluate(() => { localStorage.setItem('mesa.soloBot', '1'); localStorage.setItem('mesa.botFast', '1'); localStorage.setItem('mesa.botLevel', 'normal') })
    const doffy = (st, chars) => { st.leader.id = 'OP14-060'; Object.assign(st, { chars, donActive: 3, donRested: 0, donDeck: 7, hand: [], life: st.life.slice(0, 1) }) }
    const [p0, p1] = structuredClone(s.g.p)
    // Robô na defesa, com a última vida: o ataque vai para o Personagem de custo 1.
    Object.assign(s.g, { turn: 9, active: 0, side: 0 })
    doffy(s.g.p[1], [{ uid: 'dq1', id: 'OP05-027', rested: false }])
    s.g.p[1].life = []
    s.g.p[0].chars = [{ uid: 'atk1', id: 'OP01-121', rested: false }]
    await soloLoad(R, web.url, s)
    await R.locator('.my-half [data-uid="atk1"], .my-half .a-chars .vcard').first().click()
    await R.locator('button:has-text("Atacar")').first().click()
    await R.locator('.opp-half .a-leader .vcard, .opp-half .a-leader button').first().click()
    await R.waitForFunction(() => window.__solo.p[1].chars.length === 0, null, { timeout: 20000 })
    assert.equal(await R.evaluate(() => window.__solo.winner), null, 'o robô perdeu sem mudar o alvo')
    assert.ok(await R.evaluate(() => window.__solo.log.some((l) => /mudou o alvo do ataque/.test(l.text))))
    // Jogador na defesa.
    s.g.p = [p0, p1]
    Object.assign(s.g, { turn: 10, active: 1, side: 0 })
    doffy(s.g.p[0], [{ uid: 'dq1', id: 'OP05-027', rested: false }])
    Object.assign(s.g.p[1], { chars: [{ uid: 'atk1', id: 'OP01-121', rested: false }], hand: [], donActive: 0, donRested: 10, donDeck: 0 })
    s.g.p[1].leader.rested = true
    await soloLoad(R, web.url, s)
    await R.waitForSelector('.battle', { timeout: 20000 })
    await R.locator('.my-half .a-leader .vc-fx').click()
    await R.click('.effect-queue button:has-text("Devolver 1 DON!!")')
    await R.click('.effect-queue button:has-text("Mudar o alvo do ataque")')
    await R.locator('.eq-choose .eq-cand[data-card-id="OP05-027"]').click()
    await R.click('.eq-choose button:text-is("Confirmar")')
    await R.click('.effect-queue .eq-foot button.primary')
    const life = await R.evaluate(() => window.__solo.p[0].life.length)
    await R.click('.battle button:has-text("Concluir defesa")')
    await R.waitForFunction(() => window.__solo.p[0].chars.length === 0, null, { timeout: 5000 })
    assert.equal(await R.evaluate(() => window.__solo.p[0].life.length), life, 'o Líder levou o dano')
  } finally {
    web.close()
  }
})

test('pedido ao oponente na Prática: quem tem a mão escolhe a carta que vai para o fundo do deck (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const s = await soloSave(R, web.url)
    Object.assign(s.g, { turn: 8, active: 0, side: 0 })
    Object.assign(s.g.p[0], { hand: [{ uid: 'x1', id: 'EB03-026' }], donActive: 6, donDeck: 4 })
    await soloLoad(R, web.url, s)
    const before = await R.evaluate(() => window.__solo.p[1].hand.map((c) => c.uid))
    await R.locator('.vhand .vp-card').first().dblclick()
    await R.click('.effect-queue .eq-actions button')
    await R.waitForSelector('.card-choice:has-text("fundo do deck")')
    if (process.env.SHOT) await R.screenshot({ path: process.env.SHOT })
    await R.locator('.card-choice .eq-cand').nth(2).click()
    await R.click('.card-choice button:has-text("Confirmar")')
    await R.waitForTimeout(400)
    const p1 = await R.evaluate(() => window.__solo.p[1])
    assert.equal(p1.hand.length, before.length - 1)
    assert.equal(p1.deck.at(-1).uid, before[2])
  } finally {
    web.close()
  }
})

test('[End of Your Turn] abre ao passar o turno; Nico Robin descansada fica em campo (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const s = await soloSave(R, web.url)
    const g = s.g
    g.turn = 3; g.active = 1; g.side = 1
    g.p[0].chars = [{ uid: 'robin1', id: 'OP18-031', rested: false }]
    g.p[1].hand = [{ uid: 'ko1', id: 'OP18-115' }, ...g.p[1].hand]
    g.p[1].donActive = 6; g.p[1].donDeck = 4
    await soloLoad(R, web.url, s)
    // Jogador 2 usa "K.O. 1 Personagem custo ≤5" na Robin; Jogador 1 descansa a Robin para ela ficar.
    await R.locator('.vhand .vp-card').first().dblclick()
    await R.waitForTimeout(800)
    await R.click('.effect-queue button:has-text("KO do oponente")')
    await R.locator('.effect-queue .eq-cand').first().click()
    await R.click('.effect-queue button:has-text("Confirmar")')
    await R.waitForTimeout(600)
    await R.click('.card-choice button:has-text("Ficar em campo")')
    await R.waitForTimeout(600)
    const chars = await R.evaluate(() => window.__solo.p[0].chars)
    assert.equal(chars.length, 1, 'a Robin saiu do campo')
    assert.equal(chars[0].rested, true)
    if (await R.locator('.effect-queue .eq-foot button.primary').count()) await R.click('.effect-queue .eq-foot button.primary')
    // Passa para o Jogador 1; no fim do turno dele o [End of Your Turn] da Robin abre antes de passar.
    await soloPass(R)
    await R.waitForTimeout(800)
    assert.equal(await R.evaluate(() => window.__solo.active), 0)
    const t = await R.evaluate(() => window.__solo.turn)
    await soloPass(R)
    await R.waitForTimeout(800)
    assert.match(await R.locator('.effect-queue').innerText(), /Fim do seu turno/, 'o efeito de fim de turno não abriu')
    assert.equal(await R.evaluate(() => window.__solo.turn), t, 'passou o turno antes de resolver o efeito')
    await R.click('.effect-queue .eq-foot button.primary')
    await R.waitForTimeout(800)
    assert.equal(await R.evaluate(() => window.__solo.turn), t + 1, 'o turno não passou depois do efeito')
  } finally {
    web.close()
  }
})

test('análise no fim da partida: robôs, histórico no celular e online (22/12)', async (errs) => {
  // Robô contra robô até o fim; a análise abre por cima e as setas não mexem na partida.
  const R = await page(browser, { errs })
  await R.addInitScript(() => {
    localStorage.setItem('mesa.soloBot', '2')
    localStorage.setItem('mesa.botFast', '1')
  })
  await R.goto(APP)
  await R.click('.mode-pick >> text=Deck virtual')
  await R.click('.lp-train >> text=Contra o robô')
  await R.check('.solo-bot-both input')
  await R.click('.opp-half >> text=Embaralhar e comprar 5')
  await R.click('.my-half >> text=Embaralhar e comprar 5')
  await R.click('.gameover button:has-text("Analisar partida")', { timeout: 150000 })
  await R.waitForSelector('.an-chart')
  const end = await R.evaluate(() => window.__solo.turn)
  assert.ok((await R.locator('.an-key').count()) >= 1, 'nenhum turno decisivo')
  const t = /Turno (\d+):/.exec(await R.locator('.an-key').first().innerText())[1]
  await R.locator('.an-key').first().click()
  assert.match(await R.locator('.replay-n').last().innerText(), new RegExp(`Turno ${t} `))
  for (let i = 0; i < 3; i++) await R.keyboard.press('ArrowLeft')
  await R.click('.replay-win .dialog-x')
  assert.equal(await R.evaluate(() => window.__solo.turn), end)
  assert.equal(await R.locator('.gameover').count(), 1, 'as setas voltaram jogadas da partida')
  await R.waitForTimeout(1800)
  const saved = await R.evaluate(() => localStorage.getItem('mesa.history.v1'))
  // No celular, pelo histórico, sem escolher o modo digital antes (as cartas precisam carregar assim mesmo).
  const C = await page(browser, { errs, mobile: true })
  await C.addInitScript((h) => localStorage.setItem('mesa.history.v1', h), saved)
  await C.goto(APP)
  await homeTab(C, 'Perfil')
  await C.locator('button:has-text("Histórico")').first().click()
  await C.locator('.hist-open').first().click()
  await C.click('.replay-tabs >> text=Análise')
  await C.waitForSelector('.an-chart', { timeout: 20000 })
  const box = await C.locator('.replay-log').boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= C.viewportSize().width, 'a análise saiu da tela do celular')
  // Online: A compra o deck todo e perde; os dois veem a análise.
  const { P, Q } = await twoDigital(errs)
  const left = () => P.locator('.gameover').count()
  for (let i = 0; i < 60 && !(await left()); i++) await P.locator('button.mini:text-is("Comprar")').first().click({ timeout: 2000 }).catch(() => {})
  for (const X of [P, Q]) {
    await X.click('.gameover button:has-text("Analisar partida")', { timeout: 10000 })
    await X.waitForSelector('.an-chart')
  }
  assert.match(await P.locator('.an-body').innerText(), /→ 0%/)
  assert.match(await Q.locator('.an-body').innerText(), /→ 100%/)
})

test('jogar a partir de um turno do replay: mesa igual, fora das estatísticas, recomeça e completa partida antiga (23/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    await R.addInitScript(() => {
      localStorage.setItem('mesa.soloBot', '2')
      localStorage.setItem('mesa.botFast', '1')
    })
    await R.goto(web.url)
    await R.click('.mode-pick >> text=Deck virtual')
    await R.click('.lp-train >> text=Contra o robô')
    await R.check('.solo-bot-both input')
    await R.click('.opp-half >> text=Embaralhar e comprar 5')
    await R.click('.my-half >> text=Embaralhar e comprar 5')
    // Do fim da partida, pela análise.
    await R.click('.gameover button:has-text("Analisar partida")', { timeout: 150000 })
    await R.waitForSelector('.replay-play')
    const { m, stats } = await R.evaluate(() => ({ m: JSON.parse(localStorage.getItem('mesa.history.v1'))[0], stats: localStorage.getItem('mesa.stats.v1') }))
    const ids = (l) => l.map((c) => c.id)
    const check = async (P, t, exact) => {
      await P.waitForFunction((n) => window.__solo?.turn === n, t)
      const g = await P.evaluate(() => window.__solo)
      const f = m.frames.find((x) => x.t === t)
      assert.deepEqual(ids(g.p[0].hand), f.h)
      assert.deepEqual([ids(g.p[0].chars), ids(g.p[1].chars)], [ids(f.a.chars), ids(f.b.chars)])
      assert.deepEqual([g.p[0].life.length, g.p[1].life.length, g.p[1].hand.length], [f.a.lifeCount, f.b.lifeCount, f.b.handCount])
      if (exact) assert.deepEqual([ids(g.p[0].deck), ids(g.p[1].hand)], [f.x.a.d, f.x.b.h])
    }
    // Um turno meu, para a mesa ficar parada esperando a jogada.
    const t = m.frames.find((f) => f.w === 'a' && f.t >= 3).t
    const pick = async (P) => {
      await P.click('.replay-play')
      await P.selectOption('.pf-dialog select >> nth=0', { label: `Turno ${t} (seu)` })
      if (process.env.SHOTS) await P.waitForTimeout(1500), await P.screenshot({ path: `${process.env.SHOTS}/janela-${P === R ? 'pc' : 'celular'}.png` })
      await P.click('.pf-dialog button:has-text("Jogar daqui")')
    }
    await pick(R)
    await check(R, t, true)
    if (process.env.SHOTS) await R.waitForTimeout(3000), await R.screenshot({ path: `${process.env.SHOTS}/mesa-pc.png` })
    // O robô responde: passa o turno e ele joga até devolver a vez (ou vencer).
    await soloPass(R)
    await R.waitForFunction((n) => window.__solo.turn === n + 2 || window.__solo.winner != null, t, { timeout: 60000 }).catch(async () => {
      // Pode estar me pedindo defesa ou [Trigger]: basta o robô ter jogado.
      assert.ok(await R.evaluate((n) => window.__solo.turn === n + 1 && window.__solo.log.length > 3, t), 'o robô não jogou')
    })
    await R.evaluate(() => (window.confirm = () => true))
    for (let i = 0; i < 20 && !(await R.locator('.gameover').count()); i++) {
      await R.locator('.solo-side button:has-text("Desistir")').click({ timeout: 1500 }).catch(() => {})
      await R.waitForTimeout(300)
    }
    await R.click(`.gameover button:has-text("Tentar de novo do turno ${t}")`)
    await check(R, t, true)
    await R.waitForTimeout(1800)
    const after = await R.evaluate(() => ({ h: JSON.parse(localStorage.getItem('mesa.history.v1')).length, stats: localStorage.getItem('mesa.stats.v1'), save: localStorage.getItem('mesa.solo.save') }))
    assert.deepEqual(after, { h: 1, stats, save: null }, 'o treino entrou no histórico, nas estatísticas ou na partida salva')
    // Partida gravada antes desta função, no celular: o app diz o que completou.
    const C = await page(browser, { errs, mobile: true })
    const old = JSON.stringify([{ ...m, watched: undefined, frames: m.frames.map((f) => ({ ...f, x: undefined })) }])
    await C.addInitScript((h) => localStorage.setItem('mesa.history.v1', h), old)
    await C.goto(web.url)
    await homeTab(C, 'Perfil')
    await C.locator('button:has-text("Histórico")').first().click()
    await C.locator('.hist-open').first().click()
    await C.click('.replay-play')
    assert.match(await C.locator('.pf-known').innerText(), /O app completou/)
    const box = await C.locator('.pf-dialog').boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= C.viewportSize().width && box.y + box.height <= C.viewportSize().height, 'a janela não cabe no celular')
    await C.click('.pf-dialog .dialog-x')
    await pick(C)
    await check(C, t, false)
    if (process.env.SHOTS) await C.waitForTimeout(3000), await C.screenshot({ path: `${process.env.SHOTS}/mesa-celular.png` })
  } finally {
    web.close()
  }
})

test('aba aberta avisa quando sai versão nova (21/12)', async (errs) => {
  const f = `${ROOT}/dist-e2e/version.json`
  fs.writeFileSync(f, JSON.stringify({ build: '1' }))
  const web = await serveDist()
  try {
    const P = await page(browser, { errs })
    await P.goto(web.url)
    await P.waitForTimeout(1500)
    assert.equal(await P.locator('.ver-warn').count(), 0)
    fs.writeFileSync(f, JSON.stringify({ build: String(Date.now() + 1e9) }))
    await P.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await P.waitForTimeout(1500)
    assert.match((await P.locator('.ver-warn').innerText().catch(() => '')) ?? '', /versão nova/)
  } finally {
    web.close()
    fs.rmSync(f, { force: true })
  }
})

test('botão "Desistir" encerra a partida e manda a conta do oponente para o placar entre amigos (22/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  const sent = {}
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await P.addInitScript((u) => localStorage.setItem('mesa.account.v1', JSON.stringify({ user: u, token: u })), user)
    await P.route('**/api/**', (r) => {
      const url = new URL(r.request().url())
      if (url.pathname === '/api/result') sent[user] = r.request().postDataJSON()
      return r.fulfill({ json: url.pathname === '/api/decks' ? { decks: [] } : {}, headers: { 'access-control-allow-origin': '*' } })
    })
  }
  const web = await serveDist()
  try {
    await digitalRoom(A, B, web.url)
    await A.click('button:has-text("Desistir")')
    await A.click('.end-confirm >> text=Sim, desistir')
    await B.waitForSelector('.gameover.won', { timeout: 5000 })
    assert.equal(await A.locator('.gameover.lost').count(), 1)
    // Só quem venceu tem a imagem para os stories.
    assert.equal(await A.locator('.gameover button:has-text("Compartilhar vitória")').count(), 0)
    await B.click('.gameover button:has-text("Compartilhar vitória")')
    await B.waitForSelector('.share-prev img')
    await A.waitForTimeout(500)
    assert.deepEqual([sent.ana?.won, sent.ana?.vs, sent.beto?.won, sent.beto?.vs], [false, 'beto', true, 'ana'])
  } finally {
    web.close()
  }
})

test('desistir contra o robô: o botão ao lado da mão dá a vitória ao robô (23/12)', async (errs) => {
  const P = await page(browser, { errs })
  P.on('dialog', (d) => d.accept())
  await P.goto(APP)
  await P.click('.mode-pick >> text=Deck virtual')
  await P.click('.lp-train >> text=Contra o robô')
  await P.locator('.solo-first button').first().click()
  await P.click('.opp-half >> text=Embaralhar e comprar 5')
  await P.click('.my-half >> text=Embaralhar e comprar 5')
  await P.click('text=/Manter mão e colocar \\d+ vidas/')
  await P.click('.hand-concede')
  await P.waitForSelector('.gameover.lost')
  assert.match(await P.textContent('.log-list'), /desistiu da partida/)
  assert.equal(await P.locator('.hand-concede').count(), 0, 'o botão continuou depois do fim')
  await shot(P, 'desistir-robo')
})

test('defesa ao lado: a janela não cobre os tabuleiros, e o DON!! do atacante aparece no poder (23/12)', async (errs) => {
  const { P, Q } = await twoDigital(errs)
  await P.click('.vplay:not(.opp) .a-leader .vp-card')
  await P.click('.vactions .don-btn')
  await P.keyboard.press('Escape')
  await drag(P, await center(P.locator('.vplay:not(.opp) .a-leader .vp-card').first()), await center(P.locator('.vplay.opp .a-leader .vp-card').first()))
  await Q.waitForSelector('.battle')
  assert.match(await Q.locator('.vplay.opp .a-leader .vc-pow').textContent(), /^6000\+1000$/)
  for (const [w, h] of [[1910, 909], [1366, 650], [1280, 720]]) {
    await Q.setViewportSize({ width: w, height: h })
    await Q.waitForTimeout(300)
    const r = await Q.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect()
      return { win: box('.battle'), mats: [box('.mat.theirs'), box('.mat.mine')] }
    })
    assert.ok(r.mats.every((m) => m.right <= r.win.left) && r.win.right <= w && r.win.bottom <= h, `${w}x${h}: a defesa cobre a mesa ou passa da tela`)
  }
  await shot(Q, 'defesa-ao-lado')
})

test('nome e relógio ao lado de cada mesa: corre só o da vez, volta ao recarregar e para no fim (23/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  const web = await serveDist()
  try {
    await digitalRoom(A, B, web.url)
    const mine = (P) => P.locator('.vhand .cf'), theirs = (P) => P.locator('.opp-half .half-head .cf')
    const secs = async (l) => (await l.innerText()).trim().split(':').reduce((m, s) => m * 60 + Number(s), 0)
    assert.match(await A.locator('.vhand .hand-name').innerText(), /Felipe/)
    assert.match(await A.locator('.opp-half .half-head h2').innerText(), /Rival/)
    assert.equal(await A.locator('.cf').count(), 0, 'relógio desligado não aparece')

    await A.click('.mp-more > summary')
    await A.locator('.mp-more label:has-text("Relógio") select').selectOption('10')
    await mine(B).waitFor()
    const [P, Q] = await active(A, B)
    await P.waitForTimeout(2500)
    assert.ok((await secs(mine(P))) < 600 && (await secs(theirs(Q))) < 600, 'o tempo de quem joga não correu')
    assert.equal(await secs(mine(Q)), 600)
    assert.equal(await secs(theirs(P)), 600)

    // Quem recarrega volta com o tempo já usado. O painel escondido não esconde o relógio.
    await Q.reload()
    await Q.locator('button:has-text("Voltar à partida")').first().click({ timeout: 3000 }).catch(() => {})
    await theirs(Q).waitFor({ timeout: 20000 })
    assert.ok((await secs(theirs(Q))) <= 598, 'o tempo usado se perdeu')
    await P.click('.mp-panel')
    assert.ok(await mine(P).isVisible())
    await shot(P, 'nome-e-relogio')

    await lose(P)
    await Q.waitForSelector('.gameover.won')
    for (const l of [mine(P), theirs(Q)]) {
      const end = await secs(l)
      await P.waitForTimeout(1600)
      assert.equal(await secs(l), end, 'o relógio continuou depois do fim')
    }
  } finally {
    web.close()
  }
})

/** `P` encerra o jogo como derrota. */
const lose = async (P) => {
  await P.click('button:has-text("Desistir")')
  await P.click('.end-confirm >> text=Sim, desistir')
}
const shot = (P, name) => process.env.SHOTS && P.screenshot({ path: `${process.env.SHOTS}/${name}.png` })

test('melhor de 3: placar, perdedor escolhe quem começa, recarregar no meio e fim em 2 × 1 (23/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  const sent = { ana: [], beto: [] }
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await P.addInitScript((u) => localStorage.setItem('mesa.account.v1', JSON.stringify({ user: u, token: u })), user)
    await P.route('**/api/**', (r) => {
      const url = new URL(r.request().url())
      if (url.pathname === '/api/result') sent[user].push(r.request().postDataJSON())
      return r.fulfill({ json: url.pathname === '/api/decks' ? { decks: [] } : {}, headers: { 'access-control-allow-origin': '*' } })
    })
  }
  const web = await serveDist()
  const score = (P, want) => P.waitForFunction((w) => [...document.querySelectorAll('.series-score b')].some((b) => b.textContent.replace(/\s+/g, ' ').trim() === w), want, { timeout: 8000 })
  try {
    await digitalRoom(A, B, web.url, async () => {
      await A.check('.wait-open:has-text("Jogar melhor de 3") input')
      await shot(A, 'bo3-espera')
    })
    await score(A, '0 × 0')
    await score(B, '0 × 0')
    // Jogo 1: A perde e recarrega a página antes do próximo jogo. O placar continua.
    await lose(A)
    await score(B, '1 × 0')
    await shot(B, 'bo3-fim-jogo1')
    await A.waitForTimeout(800)
    await A.goto(web.url)
    await A.click('.resume-bar button:has-text("Voltar à partida")')
    await A.waitForSelector('.status.conectado', { timeout: 40000 })
    await score(A, '0 × 1')
    // B clica primeiro; o jogo 2 só abre quando A também clica.
    await B.click('.gameover button:has-text("Jogar o jogo 2")')
    await B.waitForSelector('.gameover button:has-text("Esperando")')
    await A.click('button:has-text("Jogar o jogo 2")')
    // Quem perdeu escolhe; os dados não aparecem.
    await A.waitForSelector('.first-pick')
    await A.waitForTimeout(1500)
    await shot(A, 'bo3-escolha')
    assert.equal(await B.locator('.first-pick, .dice-btns, .gameover').count(), 0)
    assert.equal(await A.locator('.dice-btns').count(), 0)
    await A.click('.first-pick .ec-btns button >> nth=1')
    await keepHands(A, B)
    await B.waitForSelector('.turnbar .my-turn', { timeout: 8000 })
    await shot(B, 'bo3-mesa')
    await lose(B)
    await score(A, '1 × 1')
    await A.click('.gameover button:has-text("Jogar o jogo 3")')
    await B.click('.gameover button:has-text("Jogar o jogo 3")')
    await B.click('.first-pick >> text=Eu começo')
    await keepHands(A, B)
    await A.waitForTimeout(1500)
    await lose(B)
    await A.waitForSelector('.gameover:has-text("Você venceu a melhor de 3!")')
    await score(A, '2 × 1')
    await score(B, '1 × 2')
    await shot(A, 'bo3-fim')
    await A.waitForTimeout(500)
    // Só o último jogo leva o fim da série, com os jogos que o perdedor venceu.
    const got = (u) => sent[u].map((r) => [r.won, r.bo3 ?? null])
    assert.deepEqual([got('ana'), got('beto')], [[[false, null], [true, null], [true, 1]], [[true, null], [false, null], [false, 1]]])
    // Outra série começa do zero.
    await A.click('.gameover button:has-text("Outra melhor de 3")')
    await B.click('.req-bar >> text=Aceitar')
    await score(A, '0 × 0')
    await score(B, '0 × 0')
  } finally {
    web.close()
  }
})

test('partida única que acabou continua como melhor de 3 (23/12)', async (errs) => {
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  await digitalRoom(A, B)
  assert.equal(await A.locator('.series-score').count(), 0)
  await lose(A)
  await A.click('.gameover button:has-text("Continuar em melhor de 3")')
  await B.click('.req-bar >> text=Aceitar')
  await A.waitForSelector('.first-pick')
  assert.match(await B.textContent('.series-score'), /jogo 2.*1 × 0/)
})

test('torneio melhor de 3: o placar entra jogo a jogo e a sala segue o formato (23/12)', async (errs) => {
  const web = await serveDist({ api: true })
  const A = await page(browser, { errs }), B = await page(browser, { errs })
  try {
    for (const [P, name] of [[A, 'Ana'], [B, 'Beto']]) {
      await P.goto(web.url)
      await P.click('.mode-pick >> text=Deck virtual')
      await P.fill('input[placeholder="Ex.: Felipe"]', name)
      await P.locator('button:has-text("orneio")').first().click()
    }
    await A.locator('.tn-start label:has-text("Cada confronto") select').selectOption('3')
    await A.click('.tn-start button.primary:has-text("Criar torneio")')
    const code = (await A.locator('.tn-lobby .tn-chip b').textContent()).trim()
    await B.fill('input[placeholder="Código do torneio"]', code)
    await B.click('.tn-start button:text-is("Entrar")')
    await A.waitForSelector('.tn-players li:has-text("Beto")', { timeout: 15000 })
    await A.click('.tn-startbtn')
    await B.waitForSelector('.tn-match.mine', { timeout: 15000 })
    await A.waitForSelector('.tn-match.mine')
    const [H, G] = (await A.locator('.tn-match button:has-text("Criar sala")').count()) ? [A, B] : [B, A]
    await H.click('.tn-match button:has-text("Criar sala")')
    await H.waitForSelector('.status.aguardando', { timeout: 20000 })
    assert.equal(await H.locator('.wait-open:has-text("Jogar melhor de 3")').count(), 0)
    await G.click('.tn-match button:has-text("Entrar na sala")')
    await H.waitForSelector('.status.conectado', { timeout: 30000 })
    for (let game = 1; game <= 2; game++) {
      if (game === 1) {
        for (let i = 0; i < 60 && !(await H.locator('.dice-btns').count()) && !(await G.locator('.dice-btns').count()); i++) await H.waitForTimeout(250)
        await H.waitForTimeout(1500)
        await ((await H.locator('.dice-btns').count()) ? H : G).click('.dice-btns button >> nth=0')
      } else {
        await H.click('.gameover button:has-text("Jogar o jogo 2")')
        await G.click('.gameover button:has-text("Jogar o jogo 2")')
        await G.click('.first-pick >> text=Eu começo')
      }
      await keepHands(H, G)
      await H.waitForTimeout(1500)
      await lose(G)
      await H.waitForTimeout(1200)
      const t = await (await fetch(new URL(`/api/tourney/${code}`, web.url))).json()
      const m = t.data.rounds[0][0]
      assert.deepEqual([m.g, m.w], [[game, 0], game === 2 ? m.a : null])
    }
    await H.waitForSelector('.gameover:has-text("Você venceu a melhor de 3!")')
    const V = await page(browser, { errs })
    await V.goto(`${web.url}?torneio=${code}`)
    await V.waitForSelector('.tn-champ')
    assert.match(await V.textContent('.tn-match .tn-vs'), /2 × 0/)
    await shot(V, 'bo3-torneio')
  } finally {
    web.close()
  }
})

test('torneio melhor de 3 contra robô: o próximo jogo abre com os mesmos decks (23/12)', async (errs) => {
  const web = await serveDist({ api: true })
  const P = await page(browser, { errs })
  try {
    await P.goto(web.url)
    await P.click('.mode-pick >> text=Deck virtual')
    await P.fill('input[placeholder="Ex.: Felipe"]', 'Ana')
    await P.locator('button:has-text("orneio")').first().click()
    await P.locator('.tn-start label:has-text("Cada confronto") select').selectOption('3')
    await P.click('.tn-start button.primary:has-text("Criar torneio")')
    const code = (await P.locator('.tn-lobby .tn-chip b').textContent()).trim()
    await P.click('text=Adicionar robô')
    await P.waitForSelector('.tn-players li:has-text("Robô")')
    await P.click('.tn-startbtn')
    await P.click('text=Jogar contra o robô')
    await P.locator('button:has-text("Sortear")').first().click()
    await P.click('text=Embaralhar e comprar 5')
    await P.waitForFunction(() => window.__solo?.p[1])
    const decks = () => P.evaluate(() => window.__solo.p.map((x) => x.deckName))
    const first = await decks()
    await P.click('text=/Manter mão e colocar \\d+ vidas/')
    await P.waitForFunction(() => window.__solo.turn > 0, null, { timeout: 15000 })
    P.on('dialog', (d) => d.accept())
    await P.click('button:has-text("Desistir")')
    await P.click('.gameover button:has-text("Jogar o jogo 2")')
    // Perdi: eu escolho quem começa.
    await P.locator('.solo-first button:text-is("Ana")').click()
    await P.click('text=Embaralhar e comprar 5')
    await P.waitForFunction(() => window.__solo?.p[0] && window.__solo.p[1])
    assert.deepEqual(await decks(), first)
    await P.click('text=/Manter mão e colocar \\d+ vidas/')
    await P.waitForFunction(() => window.__solo.turn > 0, null, { timeout: 15000 })
    await P.click('button:has-text("Desistir")')
    await P.waitForSelector('.gameover:has-text("O resultado foi para o torneio")')
    await shot(P, 'bo3-robo')
    await P.waitForTimeout(800)
    const m = (await (await fetch(new URL(`/api/tourney/${code}`, web.url))).json()).data.rounds[0][0]
    assert.deepEqual([[...m.g].sort(), m.w === null], [[0, 2], false])
  } finally {
    web.close()
  }
})

test('coleção: marcar cartas, ver o que falta e guardar ao recarregar (22/12)', async (errs) => {
  // http e não file://: no file:// o Chromium de teste às vezes perde o localStorage ao recarregar.
  const web = await serveDist()
  try {
    const P = await page(browser, { mobile: true, errs, decks: [{ name: 'Teste', leader: 'OP01-001', cards: { 'OP01-016': 4 }, updated: 1 }] })
    await P.goto(web.url)
    await homeTab(P, 'Decks')
    await P.click('text=Minha coleção')
    await P.fill('.col-q', 'OP01-016')
    const card = P.locator('.col-card[data-card-id="OP01-016"]')
    await card.locator('.col-img').click()
    await card.locator('.col-ctl button').nth(1).click()
    assert.equal(await card.locator('.col-ctl b').innerText(), '2')
    await P.reload()
    await homeTab(P, 'Decks')
    await P.click('text=Minha coleção')
    await P.click('text=O que falta nos decks')
    await P.locator('.col-dhead').first().click()
    assert.match(await P.locator('.col-missing p >> nth=0').innerText(), /Você tem 2 de 5 .*Faltam 3/s)
    await P.click('text=Tenho este deck inteiro')
    assert.match(await P.locator('.col-done').innerText(), /todas as 5 cartas/)
  } finally {
    web.close()
  }
})

test('coleção: exportar a lista em texto, copiar e baixar (29/12)', async (errs) => {
  const web = await serveDist()
  try {
    for (const mobile of [false, true]) {
      const P = await page(browser, { mobile, errs })
      await P.addInitScript(() => localStorage.setItem('mesa.collection.v1', JSON.stringify({ user: null, updated: 0, cards: { 'OP01-016': 3, 'OP01-003': 1, 'OP05-060': 2 }, pending: {} })))
      await P.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await P.goto(web.url)
      if (mobile) await homeTab(P, 'Decks')
      await P.click('text=Minha coleção')
      await P.click('.col-export')
      const text = P.locator('.export-list textarea')
      const liga = '1 Monkey.D.Luffy\n3 Nami\n2 Monkey.D.Luffy (060)'
      assert.equal(await text.inputValue(), liga)
      await P.click('.export-list >> text=Copiar lista')
      await P.waitForSelector('.export-list >> text=Copiado')
      assert.equal(await P.evaluate(() => navigator.clipboard.readText()), liga)
      await P.click('.export-list >> text=Nome e código')
      const both = '1 Monkey.D.Luffy (OP01-003)\n3 Nami (OP01-016)\n2 Monkey.D.Luffy (OP05-060)'
      assert.equal(await text.inputValue(), both)
      await P.waitForSelector('.export-list >> text=Copiar lista')
      const [file] = await Promise.all([P.waitForEvent('download'), P.click('.export-list >> text=Baixar arquivo .txt')])
      assert.equal(fs.readFileSync(await file.path(), 'utf8').replaceAll('\r\n', '\n'), both)
      // A Liga aceita 110 linhas por vez: coleção grande sai em partes; o arquivo leva tudo.
      const B = await page(browser, { mobile, errs })
      await B.addInitScript(() => {
        const cards = Object.fromEntries(['OP01', 'OP02', 'OP03'].flatMap((s) => Array.from({ length: 118 }, (_, i) => [`${s}-${String(i + 2).padStart(3, '0')}`, 2])))
        localStorage.setItem('mesa.collection.v1', JSON.stringify({ user: null, updated: 0, cards, pending: {} }))
      })
      await B.goto(web.url)
      if (mobile) await homeTab(B, 'Decks')
      await B.click('text=Minha coleção')
      await B.click('.col-export')
      const list = B.locator('.export-list textarea')
      assert.equal((await list.inputValue()).split('\n').length, 110)
      await shot(B, `exportar-${mobile ? 'celular' : 'pc'}`)
      const first = await list.inputValue()
      await B.click('.export-list >> text=Parte 2')
      assert.notEqual(await list.inputValue(), first)
      await B.waitForSelector('.export-list >> text=Copiar parte 2')
      const wide = await B.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.ok(wide <= 0, 'a tela rola para o lado')
    }
  } finally {
    web.close()
  }
})

test('versões do deck: salvar guarda a lista anterior, a vitória conta na versão jogada e dá para voltar (23/12)', async (errs) => {
  const web = await serveDist()
  try {
    const cards = { 'OP01-006': 4, 'OP01-013': 4, 'OP01-016': 4, 'OP01-017': 4, 'OP01-024': 4, 'OP01-025': 4, 'OP01-005': 4, 'OP01-007': 4, 'OP01-008': 4, 'OP01-009': 4, 'OP01-010': 4, 'OP01-011': 4, 'OP01-012': 2 }
    // Sem o initScript de `decks`: ele desfaria o que foi salvo a cada recarga.
    const P = await page(browser, { errs })
    await P.goto(web.url)
    await P.evaluate((c) => localStorage.setItem('mesa.decks.v1', JSON.stringify([{ name: 'Teste', leader: 'OP01-001', cards: c, updated: 1 }])), cards)
    const saved = () => P.evaluate(() => JSON.parse(localStorage.getItem('mesa.decks.v1'))[0])
    const openDecks = async () => {
      await P.goto(web.url)
      await P.click('text=Meus decks')
      await P.waitForSelector('.db-dcard[data-card-id="OP01-016"]')
    }
    await openDecks()
    // Os botões da carta aparecem ao passar o mouse.
    for (let i = 0; i < 2; i++) {
      const card = P.locator('.db-dcard[data-card-id="OP01-012"]')
      await card.hover()
      await card.locator('.db-ctl button').first().click()
    }
    await P.fill('.db-q', 'OP01-014')
    await P.click('.db-card[data-card-id="OP01-014"]')
    await P.click('.db-card[data-card-id="OP01-014"]')
    await P.click('.db-head button.primary')
    const d = await saved()
    assert.equal(d.versions.length, 2)
    assert.deepEqual(d.versions[0].cards, cards)
    // Vitória contra o robô com a versão 2: ele compra a última carta e perde.
    const s = await soloSave(P, web.url)
    s.bot = true
    Object.assign(s.g, { turn: 9, active: 0, side: 0 })
    s.g.p[0].list = d.versions[1].id
    s.g.p[1].deck = s.g.p[1].deck.slice(0, 1)
    await P.evaluate(() => { localStorage.setItem('mesa.soloBot', '1'); localStorage.setItem('mesa.botFast', '1') })
    await soloLoad(P, web.url, s)
    await soloPass(P)
    await P.waitForSelector('.gameover', { timeout: 30000 })
    await P.waitForTimeout(500)
    const v = (await saved()).versions
    assert.equal(v[0].res, undefined)
    assert.deepEqual(Object.values(v[1].res), [[0, 0, 1, 0]])
    await openDecks()
    await P.click('.db-head button:has-text("Versões")')
    assert.match(await P.locator('.dv-row').first().innerText(), /Versão 2.*Em uso.*100%.*Venceu 1 de 1/s)
    await P.locator('.dv-head').first().click()
    assert.equal(await P.locator('.dv-side.in [data-card-id="OP01-014"] .db-n').innerText(), '+2')
    assert.equal(await P.locator('.dv-side.out [data-card-id="OP01-012"] .db-n').innerText(), '−2')
    await P.locator('.dv-head').nth(1).click()
    await P.click('text=Voltar para esta versão')
    await P.click('.db-head button.primary')
    const back = await saved()
    assert.deepEqual(back.cards, cards)
    assert.equal(back.versions.length, 2, 'voltar para uma versão criou outra igual')
  } finally {
    web.close()
  }
})

test('testar mão inicial: compra 5, mulligan uma vez, chance das cartas marcadas (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    // 50 cartas: 4 cópias da OP01-016 e o resto de outras.
    const cards = { 'OP01-016': 4, ...Object.fromEntries(['006', '013', '014', '015', '017', '021', '022', '024', '025', '026', '029'].map((n) => [`OP01-${n}`, 4])), 'OP01-030': 2 }
    const P = await page(browser, { mobile: true, errs, decks: [{ name: 'Teste', leader: 'OP01-001', cards, updated: 1 }] })
    const open = async () => {
      await P.goto(web.url)
      await homeTab(P, 'Decks')
      await P.click('.ds-acts >> text=Editar')
      await P.click('.db-morebtn')
      await P.click('text=Testar mão')
    }
    await open()
    const hand = P.locator('.ht-hand .ht-card')
    assert.equal(await hand.count(), 5)
    await P.click('text=Fazer mulligan')
    assert.ok(await P.locator('button:has-text("Mulligan usado")').isDisabled())
    await P.click('text=Comprar +1')
    assert.equal(await hand.count(), 6)
    await P.locator('.ht-pick[data-card-id="OP01-016"]').click()
    assert.deepEqual(await P.locator('.ht-big b').allInnerTexts(), ['35%', '58%'])
    await P.locator('.ht-pick[data-card-id="OP01-017"]').click()
    const any = await P.locator('.ht-big b').first().innerText()
    await P.click('text=Todas juntas')
    assert.notEqual(await P.locator('.ht-big b').first().innerText(), any)
    // As marcadas continuam lá depois de recarregar.
    await open()
    assert.equal(await P.locator('.ht-pick.on').count(), 2)
    await P.click('text=Nova mão')
    assert.equal(await hand.count(), 5)
  } finally {
    web.close()
  }
})

test('conquistas e missões: vitória contra o robô conta uma vez, assistir robô × robô não conta (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const goals = () => R.evaluate(() => JSON.parse(localStorage.getItem('mesa.goals.v1')).queue)
    const s = await soloSave(R, web.url)
    // Jogador 1 na vez e robô com 1 carta no deck: quando o Jogador 1 passa, o robô compra a última e perde na hora (regra oficial).
    s.bot = true
    Object.assign(s.g, { turn: 9, active: 0, side: 0 })
    s.g.p[1].deck = s.g.p[1].deck.slice(0, 1)
    await R.evaluate(() => { localStorage.setItem('mesa.soloBot', '1'); localStorage.setItem('mesa.botFast', '1') })
    await soloLoad(R, web.url, s)
    // Com a partida em andamento, as opções do treino ficam recolhidas.
    if (!(await R.locator('label:has-text("Assistir robô contra robô")').isVisible())) await R.click('text=Opções do treino')
    await R.locator('label:has-text("Assistir robô contra robô") input').check()
    await R.waitForSelector('.gameover', { timeout: 30000 })
    await R.waitForTimeout(2500)
    assert.equal((await goals()).length, 0, 'robô × robô contou')
    await R.goto(web.url)
    await R.evaluate(() => localStorage.setItem('mesa.soloBot', '1'))
    await soloLoad(R, web.url, s)
    await soloPass(R)
    await R.waitForSelector('.goals-toast', { timeout: 5000 })
    assert.match(await R.locator('.goals-toast').innerText(), /Içar velas/)
    assert.equal((await goals()).length, 1)
    // Imagem para os stories: 1080 × 1920, da vitória e da conquista (sem rede para as cartas, vai com o nome do líder).
    const storySize = () => R.locator('.share-prev img').evaluate(async (i) => (await i.decode(), [i.naturalWidth, i.naturalHeight]))
    await R.click('.gameover button:has-text("Compartilhar vitória")')
    assert.deepEqual(await storySize(), [1080, 1920])
    await R.click('.share-story .dialog-x')
    assert.equal(await R.locator('.gameover').count(), 1, 'fechar a imagem fechou o fim de partida')
    await R.goto(web.url)
    await R.waitForSelector('.missions li')
    assert.equal(await R.locator('.missions li').count(), 3)
    // No PC as missões ficam lado a lado, sem marcador de lista (um "}" faltando no guided.css tirava o estilo só em tela grande).
    const tops = await R.locator('.missions li').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)))
    assert.equal(new Set(tops).size, 1, 'missões empilhadas no PC')
    await R.click('.lp-goals button')
    await R.waitForSelector('.medals li.got')
    assert.equal(await R.locator('.medals li.got').count(), 3, 'primeira partida, primeira vitória e vitória rápida')
    await R.locator('.medals li.got button').first().click()
    assert.deepEqual(await storySize(), [1080, 1920])
    assert.match(await R.locator('.share-dl').getAttribute('download'), /conquista/)
  } finally {
    web.close()
  }
})

test('app em inglês para navegador em inglês, com botão para voltar ao português (22/12)', async (errs) => {
  // Servido por HTTP: em file:// o inglês (baixado à parte) não carrega.
  const web = await serveDist()
  try {
    const c = await browser.newContext({ locale: 'en-US' })
    await c.addInitScript(() => ['mesa.tut.lobby', 'mesa.camwiz'].forEach((k) => localStorage.setItem(k, '1')))
    await c.addInitScript(() => localStorage.setItem('mesa.news.v1', '{"seen":[],"at":9e15}'))
    const P = await c.newPage()
    P.on('pageerror', (e) => errs.push(String(e)))
    await P.goto(web.url)
    await P.waitForSelector('text=Play online')
    assert.equal(await P.evaluate(() => document.documentElement.lang), 'en')
    await P.click('button:has-text("Português")')
    await P.waitForSelector('text=Jogar online')
    await P.reload()
    await P.waitForSelector('text=Jogar online', { timeout: 5000 })
    assert.equal(await P.locator('text=Play online').count(), 0, 'a escolha não ficou guardada')
  } finally {
    web.close()
  }
})

for (const mobile of [false, true])
  test(`treinar um confronto: vitória, derrota, quem começa alterna e taxa certa (22/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const web = await serveDist()
    try {
      const R = await page(browser, { errs, mobile })
      R.on('dialog', (d) => void d.accept())
      await R.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
      const snap = () => R.evaluate(() => window.__solo)
      const started = () => R.waitForFunction(() => window.__solo?.turn >= 1, null, { timeout: 20000 })
      const keep = async () => {
        await R.click('text=/Manter mão e colocar \\d+ vidas/')
        await started()
      }
      // No celular, os botões da partida ficam no painel lateral.
      const side = async () => { if (mobile) await R.click('.mob-nav') }
      await R.goto(web.url)
      await homeTab(R, 'Treinar')
      await R.click('text=Treinar um confronto')
      await R.waitForSelector('.train-decks')
      const opts = await R.locator('.train-decks select').first().locator('option').allInnerTexts()
      await R.locator('.train-decks select').nth(0).selectOption({ index: 0 })
      await R.locator('.train-decks select').nth(1).selectOption({ index: 1 })
      const box = await R.locator('.dialog.train').boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= R.viewportSize().width, 'a janela saiu da tela')
      await R.click('text=Começar o treino')
      await keep()
      let g = await snap()
      assert.equal(g.first, 0, 'a primeira partida começa com você')
      assert.ok(opts[0].startsWith(g.p[0].deckName) && opts[1].startsWith(g.p[1].deckName), 'decks trocados')
      // Fecha a aba no meio, com o robô a uma carta de perder; volta pelo treino e vence.
      await R.waitForTimeout(500)
      await R.goto(web.url)
      await R.evaluate(() => {
        const v = JSON.parse(localStorage.getItem('mesa.train.save'))
        Object.assign(v.g, { turn: 9, active: 0, side: 0 })
        v.g.p[1].deck = v.g.p[1].deck.slice(0, 1)
        localStorage.setItem('mesa.train.save', JSON.stringify(v))
      })
      await homeTab(R, 'Treinar')
      await R.click('text=Treinar um confronto')
      await R.click('.dialog.train >> text=Continuar')
      await soloPass(R)
      await R.waitForSelector('.gameover.won .train-score', { timeout: 15000 })
      assert.match(await R.locator('.gameover .train-rate').innerText(), /100%\s+1 vitória e 0 derrotas/)
      // Clique imediato em "Próxima partida": o robô começa, os decks são os mesmos.
      await R.click('.gameover >> text=Próxima partida')
      await keep()
      g = await snap()
      assert.equal(g.first, 1, 'quem começa não alternou')
      assert.ok(opts[0].startsWith(g.p[0].deckName) && opts[1].startsWith(g.p[1].deckName))
      await side()
      await R.click('.solo-side >> text=Desistir')
      await R.waitForSelector('.gameover.lost .train-score')
      assert.match(await R.locator('.gameover .train-rate').innerText(), /50%\s+1 vitória e 1 derrota/)
      await R.click('.gameover >> text=Trocar confronto')
      assert.match(await R.locator('.train-list button').innerText(), /50% de 2/)
      assert.equal(await R.locator('.dialog.train >> text=Continuar').count(), 0, 'partida terminada ainda aparece para continuar')
      // Zerar o confronto não apaga as estatísticas gerais.
      await R.click('text=Zerar este confronto')
      assert.equal(await R.locator('.train-list').count(), 0)
      assert.equal(await R.evaluate(() => JSON.parse(localStorage.getItem('mesa.stats.v1')).length), 2)
    } finally {
      web.close()
    }
  })

test('janela da carta: travar aberta, rolar, arrastar e trocar o idioma pelas bandeiras (22/12)', async (errs) => {
  const P = await page(browser, { errs })
  await P.goto(APP)
  await P.evaluate(() => {
    // Uma carta qualquer na tela já basta: a janela funciona com todo elemento que tem data-card-id.
    for (const [id, left] of [['OP14-118', 40], ['OP01-025', 1100]]) {
      const el = Object.assign(document.createElement('div'), { id, textContent: id })
      el.dataset.cardId = id
      el.style.cssText = `position:fixed;left:${left}px;top:300px;width:90px;height:120px;background:#345;z-index:5`
      document.body.append(el)
    }
  })
  const win = P.locator('.hover-preview.pinned')
  // Só passar o mouse: abre em português e fecha ao sair.
  await P.hover('#OP14-118')
  await P.waitForSelector('.hover-preview:has-text("Se você tiver 2 ou menos cartas de Vida")')
  await P.mouse.move(700, 60)
  assert.equal(await P.locator('.hover-preview').count(), 0, 'a janela solta não fechou')
  // Botão direito trava: continua aberta com o mouse longe e aceita clique.
  await P.click('#OP14-118', { button: 'right' })
  await P.mouse.move(1400, 700)
  await P.waitForTimeout(300)
  assert.equal(await win.count(), 1, 'a janela não ficou travada')
  assert.match(await win.innerText(), /Evento · Amarelo/)
  await win.locator('button[aria-label="Inglês"]').click()
  assert.match(await win.innerText(), /If you have 2 or less Life cards/)
  assert.equal(await win.locator('.hp-body').evaluate((e) => ((e.scrollTop = 40), e.scrollTop > 0 || e.scrollHeight <= e.clientHeight)), true)
  await P.waitForTimeout(100)
  assert.equal(await win.count(), 1, 'rolar o texto fechou a janela')
  // A escolha vale para outra carta, solta, com a primeira ainda travada.
  await P.hover('#OP01-025')
  await P.waitForSelector('.hover-preview:not(.pinned):has-text("[Rush]")')
  assert.match(await P.locator('.hover-preview:not(.pinned)').innerText(), /This card can attack|Character · Red/)
  // Arrasta pela imagem.
  const b = await win.boundingBox()
  await P.mouse.move(b.x + 60, b.y + 60)
  await P.mouse.down()
  await P.mouse.move(b.x + 260, b.y + 100, { steps: 5 })
  await P.mouse.up()
  assert.ok(Math.abs((await win.boundingBox()).x - b.x - 200) < 3, 'a janela não andou')
  await P.keyboard.press('Escape')
  assert.equal(await win.count(), 0, 'Esc não fechou')
  // Tecla T trava; o idioma fica lembrado ao recarregar.
  await P.hover('#OP01-025')
  await P.keyboard.press('t')
  await P.mouse.move(1400, 700)
  assert.equal(await win.count(), 1, 'T não travou')
  await win.locator('.hp-close').click()
  assert.equal(await win.count(), 0)
  assert.equal(await P.evaluate(() => localStorage.getItem('mesa.cardLang')), 'en')
})

test('celular: segurar a carta, travar e trocar o idioma (22/12)', async (errs) => {
  const P = await page(browser, { errs, mobile: true })
  await P.goto(APP)
  await P.evaluate(() => {
    const el = Object.assign(document.createElement('div'), { id: 'cc', textContent: 'carta' })
    el.dataset.cardId = 'OP14-118'
    el.style.cssText = 'position:fixed;left:20px;top:560px;width:90px;height:120px;background:#345;z-index:5'
    document.body.append(el)
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 600 }))
  })
  const w = P.locator('.hover-preview.touch')
  await w.locator('button[aria-label="Inglês"]').tap()
  // O texto da carta vem da internet: pode chegar depois do toque.
  await w.getByText(/If you have 2 or less Life cards/).first().waitFor({ timeout: 15000 }).catch(() => assert.fail('a bandeira não trocou o texto'))
  await w.locator('button[aria-label="Português"]').tap()
  await w.getByText(/Se você tiver 2 ou menos/).first().waitFor({ timeout: 5000 })
  await w.locator('text=Travar').tap()
  await P.touchscreen.tap(200, 750)
  await P.waitForTimeout(200)
  assert.equal(await P.locator('.hover-preview.pinned').count(), 1, 'tocar fora fechou a janela travada')
  const b = await P.locator('.hover-preview.pinned').boundingBox()
  assert.ok(b.x >= 0 && b.x + b.width <= P.viewportSize().width + 1, 'a janela passou da tela')
  await P.locator('.hp-close').tap()
  assert.equal(await P.locator('.hover-preview').count(), 0)
})

for (const mobile of [false, true])
  test(`modo selado: abrir boosters, montar, jogar contra o robô e voltar com o placar (23/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const web = await serveDist()
    const shot = async (P, n) => process.env.SHOTS && (await P.waitForTimeout(2500), await P.screenshot({ path: `${process.env.SHOTS}/selado-${mobile ? 'celular' : 'pc'}-${n}.png` }))
    try {
      const R = await page(browser, { errs, mobile })
      R.on('dialog', (d) => void d.accept())
      await R.addInitScript(() => localStorage.setItem('mesa.botFast', '1'))
      const run = () => R.evaluate(() => JSON.parse(localStorage.getItem('mesa.sealed.v1')))
      const inside = async () => {
        const b = await R.locator('.dialog.sealed').boundingBox(), v = R.viewportSize()
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1, 'janela fora da tela')
        assert.ok(await R.evaluate(() => { const d = document.querySelector('.dialog.sealed .dialog-body'); return d.scrollWidth <= d.clientWidth + 1 }), 'rola para o lado')
      }
      const open = async () => {
        await homeTab(R, 'Treinar')
        await R.click('.lp-tiles >> text=Modo selado')
        await R.waitForSelector('.dialog.sealed')
      }
      await R.goto(web.url)
      await open()
      await R.waitForSelector('.sl-start select')
      await inside()
      await shot(R, '1-comeco')
      await R.click('text=Pegar meus 6 boosters')
      await R.waitForSelector('.sl-pack')
      await shot(R, '2-booster')
      await R.click('.sl-pack')
      await R.waitForSelector('.sl-grid.open')
      assert.equal(await R.locator('.sl-grid.open .sl-card').count(), 12)
      await inside()
      await shot(R, '3-aberto')
      // Recarregar no meio não troca as cartas nem fecha os boosters já abertos.
      const before = await run()
      await R.goto(web.url)
      await open()
      await R.waitForSelector('text=Boosters abertos: 1 de 6')
      assert.deepEqual((await run()).packs, before.packs)
      await R.click('text=Abrir todos de uma vez')
      await R.waitForSelector('.sl-scroll .sl-card')
      await inside()
      await shot(R, '4-lider')
      assert.ok(await R.locator('.sl-foot button.primary').isDisabled(), 'dá para jogar sem deck')
      await R.locator('.sl-scroll .sl-card .sl-img').first().click()
      await R.click('text=Montar para mim')
      await R.waitForSelector('text=Deck (40/40)')
      await shot(R, '5-cartas')
      // Tirar uma carta trava o jogo; pôr de volta libera.
      const out = R.locator(`.sl-card[data-card-id="${await R.locator('.sl-card.in').first().getAttribute('data-card-id')}"] .col-ctl button`)
      await out.first().click()
      await R.waitForSelector('text=Deck (39/40)')
      assert.ok(await R.locator('.sl-foot button.primary').isDisabled(), 'jogou com 39 cartas')
      await out.last().click()
      await R.waitForSelector('text=Deck (40/40)')
      await R.click('text=Deck (40/40)')
      await inside()
      await shot(R, '6-deck')
      await R.click('text=Jogar contra o robô')
      await R.click('text=/Manter mão e colocar \\d+ vidas/')
      await R.waitForFunction(() => window.__solo?.turn >= 1, null, { timeout: 20000 })
      const g = await R.evaluate(() => window.__solo)
      for (const s of g.p) assert.equal(s.deck.length + s.hand.length + s.life.length + s.trash.length + s.chars.length + (s.stage ? 1 : 0), 40)
      const r = await run()
      const got = {}
      for (const id of r.foePacks.flat()) got[id] = (got[id] ?? 0) + 1
      for (const [id, n] of Object.entries(r.foe.cards)) assert.ok(n <= got[id], `o robô usou ${id} sem ter aberto`)
      await shot(R, '7-partida')
      if (mobile) await R.click('.mob-nav')
      await R.click('.solo-side >> text=Desistir')
      await R.waitForSelector('.gameover.lost .train-score')
      await R.click('.gameover >> text=Voltar ao selado')
      await R.waitForSelector('.sl-foot .train-score')
      const row = await R.evaluate(() => JSON.parse(localStorage.getItem('mesa.stats.v1'))[0])
      assert.equal(row.sealed, r.id)
      assert.equal(row.train, undefined, 'entrou no treino de confronto')
      // Com um amigo: o deck fica escolhido, a sala por código vale e a partida rápida não.
      await R.click('text=Jogar com um amigo')
      await R.waitForSelector('.lp-online')
      await R.fill('#lp-name', 'Felipe')
      assert.match(await R.locator('.lp-deck select').evaluate((x) => x.selectedOptions[0].textContent), /^Selado .*40 cartas/)
      await R.waitForSelector('text=Você está com o deck selado')
      assert.ok(await R.locator('.lp-cta:has-text("Criar sala")').isEnabled())
      for (const b of await R.locator('.quick-btn, .lp-rooms > button').all()) if (/rápida|Abrir a minha/.test(await b.innerText())) assert.ok(await b.isDisabled(), 'selado contra desconhecido')
      assert.equal(await R.evaluate(() => JSON.parse(localStorage.getItem('mesa.decks.v1') ?? '[]').length), 0, 'o selado entrou em Meus decks')
      await shot(R, '8-amigo')
    } finally {
      web.close()
    }
  })

test('modo selado em sala: os dois com deck de 40 cartas, e a partida sai marcada (23/12)', async (errs) => {
  const web = await serveDist()
  try {
    const [A, B] = [await page(browser, { errs }), await page(browser, { errs })]
    for (const [P, name] of [[A, 'Felipe'], [B, 'Rival']]) {
      await P.goto(web.url)
      await P.click('.lp-tiles >> text=Modo selado')
      await P.click('text=Pegar meus 6 boosters')
      await P.click('text=Abrir todos de uma vez')
      await P.locator('.sl-scroll .sl-card .sl-img').first().click()
      await P.click('text=Montar para mim')
      await P.waitForSelector('text=Deck (40/40)')
      await P.click('text=Jogar com um amigo')
      await P.fill('#lp-name', name)
    }
    await A.click('text=Criar sala')
    await A.waitForSelector('.status.aguardando', { timeout: 20000 })
    await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.room code')).trim())
    await B.click('.join button:text-is("Entrar")')
    await A.waitForSelector('.status.conectado', { timeout: 30000 })
    for (let i = 0; i < 60 && !(await A.locator('.dice-btns').count()) && !(await B.locator('.dice-btns').count()); i++) await A.waitForTimeout(250)
    await A.waitForTimeout(1500)
    const C = (await A.locator('.dice-btns button:text-is("Eu começo")').count()) ? A : B
    await C.click('.dice-btns button:text-is("Eu começo")')
    await A.waitForTimeout(800)
    assert.equal(await A.locator('.rule-errs').count(), 0, 'o deck selado foi recusado na mesa')
    await keepHands(A, B)
    await A.waitForTimeout(1500)
    await A.click('button:has-text("Desistir")')
    await A.click('.end-confirm >> text=Sim, desistir')
    await B.waitForSelector('.gameover.won', { timeout: 5000 })
    await A.waitForFunction(() => JSON.parse(localStorage.getItem('mesa.stats.v1') ?? '[]')[0]?.sealed === 'online', null, { timeout: 15000 })
  } finally {
    web.close()
  }
})

/** Vídeo de câmera com cartas desenhadas (as cores médias que o app guarda de cada uma) num playmat liso. */
function tableVideo(cardIds) {
  const data = (n) => JSON.parse(fs.readFileSync(`${ROOT}/src/data/${n}.json`, 'utf8'))
  const ids = data('cardPaths').ids.split(','), F = data('cardFeats'), feats = new Int8Array(Uint8Array.from(Buffer.from(F.feats, 'base64')).buffer)
  const W = 1280, H = 720, CW = 128, CH = 179, rgb = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) rgb.set([42, 48, 54], i * 3)
  cardIds.forEach((id, n) => {
    const o = ids.indexOf(id) * F.featLen
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const c = (Math.floor((y / CH) * 11) * 8 + Math.floor((x / CW) * 8)) * 3, edge = x < 4 || y < 4 || x >= CW - 4 || y >= CH - 4
      for (let k = 0; k < 3; k++) rgb[((90 + y) * W + 260 + n * 240 + x) * 3 + k] = edge ? 230 : 150 + feats[o + c + k] * 1.6
    }
  })
  const Y = Buffer.alloc(W * H), U = Buffer.alloc((W * H) / 4), V = Buffer.alloc((W * H) / 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, b] = rgb.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)
    Y[y * W + x] = 16 + 0.257 * r + 0.504 * g + 0.098 * b
    if (y % 2 || x % 2) continue
    U[(y / 2) * (W / 2) + x / 2] = 128 - 0.148 * r - 0.291 * g + 0.439 * b
    V[(y / 2) * (W / 2) + x / 2] = 128 + 0.439 * r - 0.368 * g - 0.071 * b
  }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-')), 'mesa.y4m')
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420mpeg2\nFRAME\n`), Y, U, V]))
  return file
}

test('cartas físicas: aviso de sombra na mesa antes da partida, com o lugar marcado; some quando a luz melhora ou a partida começa (29/12)', async (errs) => {
  const A = await page(browser, { errs, mobile: process.env.PHONE === '1', decks: [camDeck()] }), B = await page(browser, { errs, decks: [camDeck()] })
  // Mesa de mentira: playmat com desenho e, com __shade, uma sombra no lado direito. CAMPHOTO=foto usa uma foto de verdade.
  const photo = process.env.CAMPHOTO ? `data:image/jpeg;base64,${fs.readFileSync(process.env.CAMPHOTO, 'base64')}` : null
  for (const P of [A, B])
    await P.addInitScript((photo) => {
      window.__shade = true
      const cv = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
      const g = cv.getContext('2d')
      const img = photo ? Object.assign(new Image(), { src: photo }) : null
      const draw = () => {
        if (img) return img.complete && g.drawImage(img, 0, 0, 1280, 720)
        g.fillStyle = 'rgb(180,160,175)'
        g.fillRect(0, 0, 1280, 720)
        g.fillStyle = 'rgb(130,115,126)'
        for (let y = 0; y < 720; y += 40) for (let x = (y / 40) % 2 ? 20 : 0; x < 1280; x += 40) g.fillRect(x, y, 20, 22)
        if (!window.__shade) return
        const dark = g.createLinearGradient(660, 0, 700, 0)
        dark.addColorStop(0, 'rgba(0,0,0,0)')
        dark.addColorStop(1, 'rgba(0,0,0,.5)')
        g.fillStyle = dark
        g.fillRect(660, 0, 620, 720)
      }
      setInterval(draw, 100)
      navigator.mediaDevices.getUserMedia = async () => cv.captureStream(10)
    }, photo)
  for (const [P, name] of [[A, 'Felipe'], [B, 'Will']]) {
    await P.goto(APP)
    await homeTab(P, 'Jogar')
    await P.click('.mode-pick >> text=Cartas físicas')
    const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
    await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
    await P.fill('input[placeholder="Ex.: Felipe"]', name)
  }
  const note = (P) => P.locator('.light-note')
  await note(A).waitFor({ timeout: 15000 })
  if (process.env.SHOTS) {
    await A.locator('.lp-cam-body .video').scrollIntoViewIfNeeded()
    await A.locator('.lp-cam-body').screenshot({ path: `${process.env.SHOTS}/inicio.png` })
  }
  if (!photo) {
    assert.match(await note(A).textContent(), /sombra/)
    // O contorno cai no lado escuro da imagem.
    const xs = (await A.locator('.light-svg polygon').getAttribute('points')).split(' ').map((q) => Number(q.split(',')[0]))
    assert.ok(Math.min(...xs) > 560 && Math.max(...xs) > 800, `contorno fora do lugar: ${xs}`)
    await A.evaluate(() => { window.__shade = false })
    await note(A).waitFor({ state: 'detached', timeout: 15000 })
    await A.evaluate(() => { window.__shade = true })
  }
  // Na sala o aviso aparece na minha mesa, só para mim, até a partida começar.
  await A.click('text=Criar sala')
  await A.waitForSelector('.wait-code', { timeout: 20000 })
  await A.waitForSelector('.my-cam .light-note', { timeout: 15000 })
  if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/sala.png` })
  if (photo) return
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
  await B.click('.join button:text-is("Entrar")')
  await B.waitForSelector('.my-cam .light-note', { timeout: 20000 })
  assert.equal(await B.locator('.opp-cam .light-note').count(), 0, 'avisou da mesa do oponente')
  await B.click('.light-note button:has-text("Ignorar")')
  await B.waitForTimeout(6000)
  assert.equal(await note(B).count(), 0, 'avisou de novo depois de ignorar')
  assert.equal(await note(A).count(), 1)
  await A.click('button:has-text("Jogar dados")')
  const pick = '.dice-btns button:enabled'
  const W = await Promise.any([A, B].map((P) => P.waitForSelector(pick, { timeout: 20000 }).then(() => P)))
  await W.locator(pick).first().click()
  await note(A).waitFor({ state: 'detached', timeout: 5000 })
})

test('coleção pela câmera: anota a mesa, não conta duas vezes, confere, soma e desfaz (29/12)', async (errs) => {
  const onTable = Object.keys(camDeck().cards).slice(0, 3)
  const cam = await launch([`--use-file-for-fake-video-capture=${process.env.CAMVIDEO ?? tableVideo(onTable)}`])
  const web = await serveDist()
  try {
    const P = await page(cam, { errs })
    await P.goto(web.url)
    await P.click('text=Minha coleção')
    await P.click('text=Somar pela câmera')
    await P.click('button:has-text("Anotar 3 cartas da mesa")', { timeout: 60000 })
    const rows = P.locator('.ca-list li')
    assert.deepEqual((await rows.evaluateAll((l) => l.map((x) => x.dataset.cardId.split('_')[0]))).sort(), [...onTable].sort())
    // As mesmas cartas na mesa: nada novo para anotar, a não ser que o jogador diga que são outras cópias.
    assert.ok(await P.locator('.ca-take:has-text("já anotadas")').isDisabled())
    await P.waitForTimeout(6000)
    assert.ok(await P.locator('.ca-take').isDisabled(), 'a mesma mesa contou de novo')
    await P.click('text=São outras cópias?')
    assert.deepEqual(await rows.locator('.col-ctl b').allInnerTexts(), ['2', '2', '2'])
    const first = rows.filter({ hasText: onTable[0] })
    await first.locator('button').nth(0).click()
    // Fechar com cartas na lista pergunta antes.
    await P.click('.cam-add .dialog-x')
    await P.waitForSelector('text=Você ainda não somou')
    await P.click('.ca-leave >> text=Continuar')
    // Corrigir uma carta no vídeo troca na lista.
    const box = await center(P.locator(`.cam-add .card-box[data-card-id^="${onTable[0]}"]`))
    await P.mouse.click(box.x, box.y)
    await P.fill('.identify input', 'OP01-120')
    await P.click('.identify .result >> nth=0')
    assert.equal(await first.count(), 0)
    assert.equal(await rows.filter({ hasText: 'OP01-120' }).locator('.col-ctl b').innerText(), '1')
    const owned = () => P.evaluate(() => JSON.parse(localStorage.getItem('mesa.collection.v1') ?? '{}').cards ?? {})
    assert.deepEqual(await owned(), {}, 'somou antes de o jogador confirmar')
    await P.click('text=Somar 5 cartas à coleção')
    await P.waitForSelector('text=5 cartas somadas')
    assert.deepEqual(await owned(), { [onTable[1]]: 2, [onTable[2]]: 2, 'OP01-120': 1 })
    await P.click('.cam-add >> text=Desfazer')
    assert.deepEqual(await owned(), {})
    // Fechou: a câmera desliga e a coleção continua aberta.
    await P.click('.cam-add .dialog-x')
    assert.equal(await P.locator('.cam-add').count(), 0)
    await P.waitForSelector('.col-grid')
  } finally {
    web.close()
    await cam.close()
  }
})

test('ler minhas cartas: opção no meu vídeo, com o texto no idioma escolhido e sem atrapalhar os marcadores (29/12)', async (errs) => {
  const deck = camDeck(), onTable = Object.keys(deck.cards).slice(0, 3)
  const cam = await launch([`--use-file-for-fake-video-capture=${process.env.CAMVIDEO ?? tableVideo(onTable)}`])
  try {
    const A = await page(cam, { errs, decks: [deck] }), B = await page(cam, { errs, decks: [deck] })
    for (const [P, name] of [[A, 'Felipe'], [B, 'Will']]) {
      await P.goto(APP)
      await P.click('.mode-pick >> text=Cartas físicas')
      const sel = P.locator('select').filter({ has: P.locator('option', { hasText: 'Meu deck' }) }).first()
      await sel.selectOption({ label: (await sel.locator('option', { hasText: 'Meu deck' }).first().textContent()) ?? '' })
      await P.fill('input[placeholder="Ex.: Felipe"]', name)
    }
    await A.click('text=Criar sala')
    await A.waitForSelector('.wait-code', { timeout: 20000 })
    await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.wait-code')).trim())
    await B.click('.join button:text-is("Entrar")')
    // Desligada de começo: só a mesa do oponente é lida.
    const boxes = (where) => A.waitForFunction((w) => document.querySelectorAll(`${w} .card-box`).length === 3, where, { timeout: 40000 })
    await boxes('.opp-cam')
    assert.equal(await A.locator('.my-cam .card-box').count(), 0, 'leu a minha mesa sem eu pedir')
    const btn = A.locator('.my-cam button:has-text("Ler minhas cartas")')
    await btn.click()
    await boxes('.my-cam')
    await boxes('.opp-cam')
    // Tela larga: os botões cabem na faixa preta, sem cobrir a imagem.
    await A.setViewportSize({ width: 1920, height: 940 })
    const bar = await A.locator('.my-cam .video-bar').boundingBox(), video = await A.locator('.my-cam .video-frame').boundingBox()
    assert.ok(bar.x >= video.x + video.width / 2 + (video.height * 16) / 9 / 2, 'os botões cobrem a minha mesa')
    if (process.env.SHOT) await A.screenshot({ path: process.env.SHOT.replace('.png', '-largo.png') })
    await A.setViewportSize({ width: 1520, height: 820 })
    await A.waitForTimeout(500)
    const seen = (w) => A.locator(`${w} .card-box`).evaluateAll((l) => l.map((x) => x.dataset.cardId.split('_')[0]).sort())
    assert.deepEqual(await seen('.my-cam'), [...onTable].sort())
    // Passar o mouse abre a carta; as bandeiras do botão trocam o idioma do texto.
    const at = await center(A.locator('.my-cam .card-box').first())
    const text = async () => {
      await A.mouse.move(at.x + 3, at.y + 3)
      await A.mouse.move(at.x, at.y)
      await A.waitForFunction(() => /\S/.test(document.querySelector('.hover-preview .hp-body p')?.textContent ?? '') && !/Carregando/.test(document.querySelector('.hover-preview .hp-body p').textContent), null, { timeout: 20000 })
      const t = await A.textContent('.hover-preview .hp-body')
      await A.mouse.move(2, 2)
      return t
    }
    const pt = await text()
    if (process.env.SHOT) { await A.mouse.move(at.x, at.y); await A.waitForTimeout(3000); await A.screenshot({ path: process.env.SHOT }) }
    await A.click('.my-cam .lang-flags button[aria-label="Inglês"]')
    assert.notEqual(await text(), pt, 'o idioma do texto não mudou')
    // Marcador em cima de uma carta reconhecida: entra no lugar, em vez de abrir a carta.
    if (!(await A.locator('.token-box').count())) await A.click('text=Marcadores')
    await A.click('button:has-text("Não ataca")')
    await A.mouse.click(at.x, at.y)
    await A.waitForSelector('.my-cam [data-tok]')
    await A.mouse.click(at.x + 1, at.y + 28)
    // Corrigir uma carta minha não avisa o oponente.
    await A.click('text=Não é essa carta? Corrigir')
    await A.fill('.identify input', onTable[1])
    await A.click('.identify .result >> nth=0')
    await A.waitForSelector('text=Anotado: essa carta é', { state: 'attached' })
    await B.waitForTimeout(1000)
    assert.equal(await B.locator('text=identificou sua carta').count(), 0, 'avisou o oponente')
    // A escolha fica guardada; desligar tira os contornos.
    assert.equal(await A.evaluate(() => localStorage.getItem('mesa.readMine')), '1')
    // Nada por cima do botão, nem nas pontas (o quadro "Quem começa?" flutua no pé da mesa).
    const covered = await btn.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return [0.04, 0.5, 0.96].map((k) => document.elementFromPoint(r.x + r.width * k, r.y + r.height / 2)).filter((t) => !el.contains(t)).map((t) => t?.className)
    })
    assert.deepEqual(covered, [], 'o botão está coberto')
    await btn.click()
    assert.equal(await A.locator('.my-cam .card-box').count(), 0)
    assert.equal(await A.evaluate(() => localStorage.getItem('mesa.readMine')), '0')
  } finally {
    await cam.close()
  }
})

/** Finge que saiu a OP-19: as cartas da OP-18 com outro código, num pacote novo. */
async function fakeNewSet(P) {
  const re = (id) => id.replace('OP18-', 'OP19-')
  const json = async (r, edit) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: edit(await res.json()) })
  }
  await P.route('**/index/cards_by_id.json', (r) => json(r, (d) => {
    for (const c of Object.values(d)) if (/^OP18-\d{3}$/.test(c.card_id)) d[re(c.card_id)] = { ...c, card_id: re(c.card_id), pack_id: '569119' }
    return d
  }))
  await P.route('**/english/packs.json', (r) => json(r, (d) => ({ ...d, 569119: { id: '569119', title_parts: { title: 'COLEÇÃO DE TESTE' } } })))
  await P.route('**/english/data/569119.json', async (r) => {
    const res = await r.fetch({ url: r.request().url().replace('569119', '569118') })
    await r.fulfill({ response: res, json: Object.values(await res.json()).map((c) => ({ ...c, id: re(c.id) })) })
  })
}

test('cartas novas: avisa uma vez, sugere trocas, troca e desfaz (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    // Karoo (Alabasta) com cartas de outros tipos: as da coleção nova têm de entrar.
    const cards = { 'OP01-016': 4, 'OP01-024': 4, 'OP01-025': 4, 'OP02-005': 2 }
    const P = await page(browser, { mobile: true, errs, decks: [{ name: 'Karoo', leader: 'OP18-001', cards, updated: 1 }] })
    await fakeNewSet(P)
    await P.goto(web.url)
    const bar = P.locator('.new-bar')
    await bar.waitFor({ timeout: 20000 })
    assert.match(await bar.innerText(), /OP-19 COLEÇÃO DE TESTE.*Veja as \d+ cartas/s)
    await bar.locator('text=Ver cartas novas').click()
    await P.waitForSelector('.new-card[data-card-id="OP19-001"]')
    await P.click('text=Trocas nos meus decks')
    await P.waitForSelector('.new-swap', { timeout: 20000 })
    const saved = () => P.evaluate(() => JSON.parse(localStorage.getItem('mesa.decks.v1')))
    const total = (d) => Object.values(d.cards).reduce((a, b) => a + b, 0)
    await P.click('text=Trocar neste deck')
    await P.waitForSelector('text=Desfazer')
    let [d] = await saved()
    assert.ok(Object.keys(d.cards).some((id) => id.startsWith('OP19-')), 'nenhuma carta nova entrou')
    assert.equal(total(d), 14)
    await P.click('text=Desfazer')
    ;[d] = await saved()
    assert.deepEqual(d.cards, cards)
    await P.click('text=Salvar como deck novo')
    await P.waitForSelector('text=Desfazer')
    assert.deepEqual((await saved()).map((x) => x.name), ['Karoo (OP-19)', 'Karoo'])
    assert.ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'a tela passou da largura')
    await P.reload()
    await homeTab(P, 'Decks')
    await P.waitForSelector('text=Minha coleção')
    await P.waitForTimeout(2500)
    assert.equal(await P.locator('.new-bar').count(), 0, 'o aviso voltou depois de visto')
  } finally {
    web.close()
  }
})

test('salas abertas: abrir, entrar com um toque, bloquear e não ver mais (22/12)', async (errs) => {
  const web = await serveDist({ api: true })
  try {
    const A = await page(browser, { errs }), B = await page(browser, { errs, mobile: true }), C = await page(browser, { errs })
    for (const [P, name] of [[A, 'Ana'], [B, 'Beto'], [C, 'Caio']]) {
      await P.goto(web.url)
      await P.click('.mode-pick >> text=Deck virtual')
      await P.fill('#lp-name', name)
      await P.waitForSelector('text=Ninguém esperando agora')
    }
    const reload = async (P) => {
      const r = P.waitForResponse('**/api/rooms/list')
      await P.reload()
      await r
      await P.waitForTimeout(300)
    }
    // Sala comum é privada; o dono pode mostrar e esconder enquanto espera.
    await A.click('text=Criar sala')
    await A.waitForSelector('.status.aguardando', { timeout: 20000 })
    assert.equal(await A.locator('.wait-open:has-text("salas abertas") input').isChecked(), false)
    await reload(B)
    assert.equal(await B.locator('.lp-rooms li').count(), 0, 'sala privada apareceu na lista')
    await A.check('.wait-open:has-text("salas abertas") input')
    await A.waitForSelector('text=Aparece para todos com o seu nome')
    await reload(B)
    assert.match(await B.locator('.lp-rooms li').innerText(), /Ana/)
    assert.ok((await B.locator('.lp-room-who').boundingBox()).width > 60, 'o nome do dono ficou espremido')
    if (process.env.SHOTS) for (const [P, f] of [[A, 'espera-pc'], [B, 'lista-celular'], [C, 'lista-pc']]) {
      if (P !== A) { await reload(P); await P.locator('.lp-rooms').scrollIntoViewIfNeeded() }
      await P.screenshot({ path: `${process.env.SHOTS}/${f}.png` })
    }
    const off = A.waitForResponse((r) => r.request().method() === 'DELETE')
    await A.uncheck('.wait-open:has-text("salas abertas") input')
    await off
    await reload(B)
    assert.equal(await B.locator('.lp-rooms li').count(), 0)
    await A.check('.wait-open:has-text("salas abertas") input')
    await A.waitForSelector('text=Aparece para todos com o seu nome')
    await reload(B)
    await reload(C)
    await B.locator('.lp-rooms li button').tap()
    await A.waitForSelector('.status.conectado', { timeout: 30000 })
    // C ainda via a sala: entrar avisa que ela já foi e tira da lista.
    await C.click('.lp-rooms li button')
    await C.waitForSelector('text=Essa sala não está mais aberta')
    await C.waitForSelector('text=Ninguém esperando agora')

    // Os dois têm como bloquear, mesmo sem conta. Depois, ninguém vê a sala do outro.
    await A.waitForFunction(() => localStorage.getItem('mesa.lastQuick'))
    assert.deepEqual(await A.evaluate(() => JSON.parse(localStorage.getItem('mesa.lastQuick')).name), 'Beto')
    assert.deepEqual(await B.evaluate(() => JSON.parse(localStorage.getItem('mesa.lastQuick')).name), 'Ana')
    await A.goto(web.url)
    await A.click('.blocked summary')
    await A.click('text=Denunciar ou bloquear')
    await A.click('text=Só bloquear')
    await A.waitForSelector('text=Beto foi bloqueado')
    await A.click('text=Abrir a minha')
    await A.waitForSelector('text=Aparece para todos com o seu nome', { timeout: 20000 })
    await B.goto(web.url)
    await reload(B)
    assert.equal(await B.locator('.lp-rooms li').count(), 0, 'o bloqueado viu a sala')
    await reload(C)
    assert.match(await C.locator('.lp-rooms li').innerText(), /Ana/)
    // Quem está no outro modo vê que há gente esperando.
    await C.click('.mode-pick >> text=Cartas físicas')
    await C.click('text=/Ver quem espera com deck virtual/')
    assert.equal(await C.locator('.lp-rooms li').count(), 1)
    // Fechar a página tira a sala da lista.
    await A.close({ runBeforeUnload: false })
    await C.waitForTimeout(500)
    await reload(C)
    assert.equal(await C.locator('.lp-rooms li').count(), 0, 'sala de quem fechou continua na lista')
  } finally {
    web.close()
  }
})

// Revisão de layout: toda janela cabe no celular, com o fechar à vista, e fecha com Voltar e com Esc.
test('celular de 360px: "Abrir" das Novidades leva até a parte certa e fica lá; carta grande e perfil inteiros (30/12)', async (errs) => {
  const web = await serveDist({ api: true })
  try {
    const P = await page(browser, { errs, mobile: true })
    await P.setViewportSize({ width: 360, height: 670 })
    await P.goto(web.url)
    await homeTab(P, 'Perfil')
    await P.click('.news-open')
    await P.click('text=/Ver todas/')
    await P.click('[aria-label="Abrir: Melhor de 3"]')
    // A entrada extra do histórico sai 1 s depois de a janela fechar: a rolagem não pode voltar ao topo.
    await P.waitForTimeout(2500)
    const top = await P.evaluate(() => document.querySelector('.lp-online').getBoundingClientRect().top)
    assert.ok(Math.abs(top) < 200, `a parte online ficou a ${Math.round(top)}px do topo`)
    assert.equal(await P.evaluate(() => history.scrollRestoration), 'auto')

    await homeTab(P, 'Treinar')
    await P.click('.lp-tiles >> text=Modo selado')
    await P.click('text=Pegar meus 6 boosters')
    await P.click('text=Abrir todos de uma vez')
    await P.locator('.sl-card .sl-img').first().click()
    // Sobra altura para pelo menos uma carta inteira com os botões dela.
    const room = await P.evaluate(() => document.querySelector('.sl-foot').getBoundingClientRect().top - document.querySelector('.sl-scroll .col-ctl').getBoundingClientRect().bottom)
    assert.ok(room >= 0, 'os botões de jogar cobrem a primeira fileira de cartas')
    await P.locator('.sl-card .sl-img').first().evaluate((el) => el.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 300, pointerType: 'touch' })))
    const win = await P.locator('.hover-preview.touch').boundingBox(), x = await P.locator('.hp-close').boundingBox()
    assert.ok(x.x + x.width <= win.x + win.width && x.x + x.width <= 360, 'o X da carta grande passou da janela')
  } finally {
    web.close()
  }
})

test('janelas: cabem no celular, o Voltar e o Esc fecham sem sair do app, o Tab não escapa (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    for (const mobile of [true, false]) {
      const P = await page(browser, { errs, mobile })
      await P.goto(web.url)
      const closed = () => P.waitForFunction(() => !document.querySelector('.overlay'), null, { timeout: 3000 })
      for (const [tab, sel] of [['Perfil', 'button:has-text("Regras")'], ['Perfil', 'button:has-text("Bugs e sugestões")'], ['Competir', '.lp-tiles button:has(strong:text-is("Ranking"))'], ['Competir', '.lp-tiles button:has-text("Torneio")'], ['Perfil', '.lp-tiles button:has-text("Histórico")'], ['Treinar', 'button:has-text("Treinar um confronto")']]) {
        await homeTab(P, tab)
        await P.locator(sel).first().click()
        await P.waitForSelector('.overlay .dialog-x')
        const fit = await P.evaluate(() => {
          const r = (q) => document.querySelector(q).getBoundingClientRect()
          const d = r('.overlay .dialog'), x = r('.overlay .dialog-x')
          return { d: d.left >= 0 && d.top >= 0 && d.right <= innerWidth && d.bottom <= innerHeight, x: x.top >= 0 && x.right <= innerWidth && Math.min(x.width, x.height) }
        })
        assert.ok(fit.d && fit.x, `${sel}: a janela passou da tela`)
        if (mobile) assert.ok(fit.x >= 40, `${sel}: botão de fechar com ${fit.x}px`)
        for (let i = 0; i < 12; i++) await P.keyboard.press('Tab')
        assert.ok(await P.evaluate(() => !!document.activeElement.closest('.overlay')), `${sel}: o Tab saiu da janela`)
        await P.goBack()
        await closed()
        assert.equal(P.url(), web.url, `${sel}: o Voltar saiu do app`)
        await P.locator(sel).first().click()
        await P.waitForSelector('.overlay .dialog-x')
        await P.keyboard.press('Escape')
        await closed()
      }
      assert.equal(await P.locator('.lobby').count(), 1)
    }
  } finally {
    web.close()
  }
})

test('histórico: partida apagada volta com Desfazer (22/12)', async (errs) => {
  const web = await serveDist()
  try {
    const R = await page(browser, { errs })
    const s = await soloSave(R, web.url)
    s.bot = true
    Object.assign(s.g, { turn: 9, active: 0, side: 0 })
    s.g.p[1].deck = s.g.p[1].deck.slice(0, 1)
    await R.evaluate(() => { localStorage.setItem('mesa.soloBot', '1'); localStorage.setItem('mesa.botFast', '1') })
    await soloLoad(R, web.url, s)
    await soloPass(R)
    await R.waitForSelector('.gameover', { timeout: 20000 })
    await R.goto(web.url)
    await R.locator('.lp-tiles button:has-text("Histórico")').click()
    await R.waitForSelector('.hist-open')
    assert.equal(await R.locator('.hist-open').count(), 1)
    await R.click('.history [aria-label="Apagar do histórico"]')
    await R.waitForSelector('.undo-bar')
    assert.equal(await R.locator('.hist-open').count(), 0)
    await R.click('.undo-bar >> text=Desfazer')
    assert.equal(await R.locator('.hist-open').count(), 1)
    await R.reload()
    await R.locator('.lp-tiles button:has-text("Histórico")').click()
    await R.waitForSelector('.hist-open')
    assert.equal(await R.locator('.hist-open').count(), 1, 'a partida não voltou de verdade')
  } finally {
    web.close()
  }
})

// Agenda: marcar pelo PC, aceitar no celular; quem foi convidado chega antes e a sala abre quando o outro entra.
test('agenda: marcar partida com amigo, aceitar e os dois entrarem na sala (23/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    const post = async (path, body, token) => (await fetch(`${url}api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json()
    const [ana, beto] = [await post('register', { user: 'ana', pass: 'segredo1' }), await post('register', { user: 'beto', pass: 'segredo1' })]
    await post('friends', { name: 'beto' }, ana.token)
    const shot = async (P, name) => process.env.SHOTS && P.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
    const device = async (acc, mobile) => {
      const P = await page(browser, { errs, mobile })
      await P.addInitScript((s) => {
        localStorage.setItem('mesa.account.v1', JSON.stringify(s))
        localStorage.setItem('mesa.name', s.user)
      }, { user: acc.user, token: acc.token })
      await P.goto(url)
      await P.click('.mode-pick >> text=Deck virtual')
      return P
    }
    const A = await device(ana, false)
    await A.click('.mt-panel >> text=Marcar')
    await A.waitForSelector('.meetup option:text-is("beto")', { state: 'attached' })
    const two = (n) => String(n).padStart(2, '0')
    const fill = async (P, d) => {
      await P.fill('.meetup input[type=date]', `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)
      await P.fill('.meetup input[type=time]', `${two(d.getHours())}:${two(d.getMinutes())}`)
      await P.click('.meetup button.primary')
    }
    await fill(A, new Date(Date.now() - 3600_000 * 24))
    // O próprio campo de data recusa dia que já passou.
    assert.equal(await A.locator('.meetup >> text=Pedido enviado').count(), 0)
    await shot(A, 'marcar-pc')
    await fill(A, new Date(Date.now() + 3 * 3600_000))
    await A.waitForSelector('.meetup >> text=A pessoa não tem avisos ligados')
    await A.click('.meetup >> text=Pronto')
    await A.waitForSelector('.mt-row >> text=Esperando beto responder')

    // No celular o pedido aparece no alto; propõe outro horário, daqui a pouco.
    const B = await device(beto, true)
    await B.waitForSelector('.mt-ask >> text=quer jogar com você')
    await shot(B, 'pedido-celular')
    await B.click('.mt-ask >> text=Outro horário')
    await shot(B, 'outro-horario-celular')
    await fill(B, new Date(Date.now() + 12 * 60_000))
    await B.click('.meetup >> text=Pronto')
    await A.reload()
    await A.click('.mt-ask >> text=Aceitar')
    await A.waitForSelector('.mt-open')
    await A.waitForSelector('.mt-row >> text=Confirmada')
    await shot(A, 'agenda-pc')

    // beto (convidado) chega primeiro e espera, sem erro de "sala não encontrada".
    await B.reload()
    await B.waitForSelector('.mt-open')
    await B.locator('.mt-panel').scrollIntoViewIfNeeded()
    await shot(B, 'agenda-celular')
    await B.click('.mt-open >> text=Entrar na sala')
    await B.waitForFunction(() => /seu oponente ainda não chegou/.test(document.body.textContent))
    await shot(B, 'espera-celular')
    await A.click('.mt-open >> text=Entrar na sala')
    await A.waitForSelector('.status.conectado', { state: 'attached', timeout: 30000 })
    await B.waitForSelector('.status.conectado', { state: 'attached', timeout: 30000 })
  } finally {
    srv.kill()
  }
})

test('app trava: tela de aviso no lugar da página em branco, e o erro chega sozinho ao admin (22/12)', async (errs) => {
  const srv = spawn(process.execPath, [`${ROOT}/e2e/api-server.mjs`], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const url = await new Promise((ok, no) => (srv.stdout.once('data', (d) => ok(String(d).trim())), srv.once('exit', () => no(new Error('a API não subiu')))))
    // O travamento é de propósito: os erros desta página não contam como falha do teste.
    const P = await page(browser, { mobile: true })
    await P.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
      if (!sessionStorage.ok) localStorage.setItem('mesa.decks.v1', '[null]')
    })
    const sent = P.waitForRequest('**/api/errors')
    await P.goto(url)
    await P.waitForSelector('.crash >> text=O app travou')
    const body = (await sent).postDataJSON()
    assert.equal(body.crash, true)
    if (process.env.SHOTS) await P.screenshot({ path: `${process.env.SHOTS}/travou.png` })
    await P.evaluate(() => {
      sessionStorage.ok = '1'
      localStorage.removeItem('mesa.decks.v1')
    })
    await P.click('.crash button:has-text("Recarregar")')
    await P.waitForSelector('.lobby')

    const adm = await (await fetch(`${url}api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'admin1', pass: 'segredo1' }) })).json()
    const A = await page(browser, { errs })
    await A.addInitScript((s) => localStorage.setItem('mesa.account.v1', JSON.stringify(s)), { user: adm.user, token: adm.token })
    await A.goto(url)
    await A.waitForSelector('.fb-badge')
    await A.click('.fb-open')
    await A.waitForSelector('.fb-row >> text=Erro automático')
    assert.match(await A.locator('.fb-row').innerText(), /O app travou/)
    if (process.env.SHOTS) await A.locator('.fb-dialog').screenshot({ path: `${process.env.SHOTS}/recebidas.png` })
    await A.click('.fb-row button:has-text("Resolvido")')
    await A.waitForSelector('text=Nada por aqui')
  } finally {
    srv.kill()
  }
})

// Dica no treino: jogada do turno, defesa e efeito, sempre com o motivo; some quando a mesa muda.
for (const mobile of [false, true])
  test(`dica do treino: jogada, defesa e motivo (22/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const web = await serveDist()
    const shot = async (P, n) => process.env.SHOTS && (await P.waitForTimeout(400), await P.screenshot({ path: `${process.env.SHOTS}/${mobile ? 'celular' : 'pc'}-${n}.png` }))
    try {
      const A = await page(browser, { errs })
      const s = await soloSave(A, web.url)
      Object.assign(s.g, { turn: 7, active: 0, side: 0 })
      for (const p of s.g.p) {
        Object.assign(p, { donActive: 6, donRested: 0, donDeck: 4 })
        p.life = p.life.slice(0, 2)
      }
      const R = await page(browser, { errs, mobile })
      await R.addInitScript(() => { localStorage.setItem('mesa.soloBot', '0'); localStorage.setItem('mesa.botFast', '1') })
      await R.goto(web.url)
      await R.evaluate((v) => localStorage.setItem('mesa.solo.save', v), JSON.stringify({ ...s, bot: false, at: Date.now() }))
      await R.reload()
      await homeTab(R, 'Jogar')
      await R.click('.mode-pick >> text=Deck virtual')
      await homeTab(R, 'Treinar')
      await R.click('text=Prática solo')
      if (mobile) await R.click('.mob-nav')
      await R.click('.resume-bar button:has-text("Continuar")')
      if (mobile) await R.click('.mob-nav')
      await R.waitForTimeout(800)
      const hint = async (root) => {
        await R.click(`${root} .tip-btn`)
        await R.waitForSelector('.tip-box', { timeout: 20000 })
        await R.waitForTimeout(600) // a janela rola até a dica
        const b = await R.locator('.tip-box').boundingBox()
        const v = R.viewportSize()
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height, 'dica fora da tela')
        return (await R.locator('.tip-box').innerText()).trim()
      }
      const t = await hint('.solo-turn')
      assert.match(t, /^(Jogar|Atacar|Ativar|Dar DON!!|Passar o turno)/)
      assert.match(t, /Chance de vitória, em partidas simuladas/)
      assert.ok(await R.locator('.tip-box li').count(), 'dica sem motivo')
      if (!/^Passar/.test(t)) assert.ok(await R.locator('[data-uid][data-tip]').count(), 'carta da dica sem destaque')
      await shot(R, 'jogada')
      // Dentro de um efeito: usar ou não. (Buggy: descansa 5 DON!! e descarta 1 para jogar um Personagem.)
      await R.click('.my-half .a-leader .vc-fx')
      await R.waitForSelector('.effect-queue .tip-btn')
      assert.match(await hint('.effect-queue'), /^(Usar:|Não usar esta parte|Fazer:)/)
      await shot(R, 'efeito')
      await R.click('.effect-queue button:has-text("Não usar")')
      // Ataca com o Líder: a dica do turno some e quem defende pode pedir a dele.
      await R.locator('.my-half .a-leader .vp-card').first().click()
      await R.locator('.vactions .attack-btn').click()
      assert.equal(await R.locator('.tip-box').count(), 0, 'a dica velha ficou na tela')
      await R.locator('.opp-half .a-leader .vp-card').click()
      await R.waitForSelector('.battle .tip-btn')
      const d = await hint('.battle')
      assert.match(d, /^(Bloquear com|Usar|Deixar o ataque passar)/)
      assert.ok(await R.locator('.tip-box li').count(), 'defesa sem motivo')
      await shot(R, 'defesa')
    } finally {
      web.close()
    }
  })

test('transmissão: tela só com a partida, sem mão, chat nem código, e os dois são avisados (23/12)', async (errs) => {
  const web = await serveDist()
  try {
    const A = await page(browser, { errs }), B = await page(browser, { errs })
    await digitalRoom(A, B, web.url)
    const code = (await A.textContent('.room code')).trim()
    await A.click('.mp-more > summary')
    await A.click('.mp-more button:has-text("Transmitir")')
    const [L] = await Promise.all([A.context().waitForEvent('page'), A.click('text=Abrir em outra janela')])
    L.on('pageerror', (e) => errs.push('transmissão: ' + e.message))
    // Janela pequena: o palco encolhe inteiro, sem mudar de desenho.
    await L.setViewportSize({ width: 800, height: 450 })
    await L.waitForSelector('.lv-field.digital >> nth=1', { timeout: 30000 })
    const stage = await L.locator('.lv-stage').boundingBox()
    assert.ok(Math.abs(stage.width - 800) < 2 && Math.abs(stage.height - 450) < 2, 'o palco não coube na janela')
    for (const f of await L.locator('.lv-field .mat').all()) {
      const b = await f.boundingBox()
      assert.ok(b.y >= 0 && b.y + b.height <= 450, 'tabuleiro cortado')
    }
    assert.ok(!L.url().includes(code), 'código da sala na barra de endereço')
    for (const P of [A, B]) await P.waitForSelector('.on-air', { timeout: 10000 })
    await A.click('.dialog-x')
    await A.fill('.log input', 'segredo do chat')
    await A.click('.log button:has-text("Enviar")')
    await B.waitForSelector('text=segredo do chat')
    const [P, Q] = await active(A, B)
    await pass(P)
    await L.waitForSelector('.lv-turn:has-text("Turno 2")', { timeout: 10000 })
    assert.ok(await L.locator(`.lv-plate.${Q === A ? 'low' : 'top'}.active`).count(), 'a vez não passou na transmissão')
    const text = await L.evaluate(() => document.body.innerText)
    assert.ok(!text.includes('segredo') && !text.includes(code), 'chat ou código na transmissão')
    // Só o Líder de cada um está em campo: carta a mais seria da mão.
    assert.equal(await L.locator('.vp-card').count(), 2, 'carta que não está em campo')
    // Recarregar continua na mesma partida, mesmo sem o código no endereço.
    await L.reload()
    await L.waitForSelector('.lv-field.digital >> nth=1', { timeout: 30000 })
    // Quem criou a sala desliga: a tela para de receber e o aviso some.
    await A.click('.spec-allow input')
    for (const X of [A, B]) await X.waitForSelector('.on-air', { state: 'detached', timeout: 10000 })
  } finally {
    web.close()
  }
})

for (const mobile of [false, true])
  test(`novidades: abre sozinha uma vez para quem já conhece o app, não na primeira visita nem com link (23/12, ${mobile ? 'celular' : 'PC'})`, async (errs) => {
    const web = await serveDist()
    const shot = async (P, n) => process.env.SHOTS && (await P.waitForTimeout(400), await P.screenshot({ path: `${process.env.SHOTS}/${mobile ? 'celular' : 'pc'}-${n}.png` }))
    try {
      const R = await page(browser, { errs, mobile })
      await R.addInitScript(() => sessionStorage.ok || localStorage.removeItem('mesa.news.v1'))
      // Veio por um link de sala: a janela espera a próxima visita.
      await R.goto(`${web.url}?sala=ABCD`)
      await R.waitForSelector(mobile ? '.home-nav-dot.fresh' : '.news-dot')
      assert.equal(await R.locator('.dialog.news').count(), 0, 'abriu por cima do link da sala')
      await R.goto(web.url)
      await R.waitForSelector('.dialog.news')
      assert.equal(await R.locator('.news-list li').count(), 5)
      const b = await R.locator('.dialog.news').boundingBox(), v = R.viewportSize()
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height, 'janela fora da tela')
      await shot(R, 'janela')
      await R.click('.news-foot >> text=Ver todas')
      assert.ok((await R.locator('.news-list li').count()) > 5)
      assert.ok(await R.locator('.news-foot .primary').isVisible())
      await R.locator('.news-list li', { hasText: 'Missões e conquistas' }).locator('button').click()
      await R.waitForSelector('.lp-goals')
      assert.equal(await R.locator('.dialog.news').count(), 0)
      // Já viu: não abre de novo, a bolinha some e o botão continua lá.
      await R.evaluate(() => (sessionStorage.ok = '1'))
      await R.reload()
      await homeTab(R, 'Perfil')
      await R.waitForSelector('.news-open')
      assert.equal(await R.locator('.dialog.news, .news-dot').count(), 0, 'abriu de novo')
      await shot(R, 'inicio')
      await R.click('.news-open')
      await R.click('.news-foot >> text=Ver todas')
      await R.locator('.news-list li', { hasText: 'Meta do app' }).locator('button').click()
      await R.waitForSelector('.dialog.meta')

      // Primeira visita: só o passo a passo; nada conta como novidade depois.
      const N = await page(browser, { errs, mobile })
      await N.addInitScript(() => sessionStorage.ok || ['mesa.news.v1', 'mesa.tut.lobby'].forEach((k) => localStorage.removeItem(k)))
      await N.goto(web.url)
      await N.waitForSelector('.tut')
      assert.equal(await N.locator('.dialog.news, .news-dot').count(), 0, 'novidades na primeira visita')
    } finally {
      web.close()
    }
  })

let fail = 0
// SHARD=1/3: só a 1ª de 3 partes, para rodar as partes ao mesmo tempo.
const [part, parts] = (process.env.SHARD ?? '1/1').split('/').map(Number)
for (const [i, c] of cases.entries()) {
  if (i % parts !== part - 1) continue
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
