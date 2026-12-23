// Duas contas jogando de verdade, do cadastro ao placar: partida rápida e ranking, liga, grupo, melhor de 3 e agenda.
// Site no navegador, servidor (worker/) com Postgres em memória e PeerJS local: nada daqui chega aos dados dos jogadores.
// Os passos dependem um do outro: o primeiro que falha encerra o teste, com fotos das duas telas.
// Uso: node e2e/run.mjs contas   (SHOTS=pasta guarda as fotos em outro lugar)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { active, center, drag, keepHands, launch, page, pass, pickDeck, serveDist, startGame } from './lib.mjs'
import { makeEnv } from '../worker/test/fakes.ts'
import { startSupabase, SUPABASE } from '../worker/test/supabase.ts'

const db = await startSupabase()
const { env, DB } = makeEnv(SUPABASE)
DB.data.set('db:mode', 'supabase2')
const web = await serveDist({ api: true, env })
const browser = await launch()
const errs = []
const A = await page(browser, { errs }), B = await page(browser, { errs })
const both = [A, B]

/** Espera `read` devolver o esperado e mostra a diferença se o prazo acabar. */
async function eventually(read, want, what, ms = 12000) {
  const end = Date.now() + ms
  let got
  do {
    got = await read()
    if (JSON.stringify(got) === JSON.stringify(want)) return
    await A.waitForTimeout(300)
  } while (Date.now() < end)
  assert.deepEqual(got, want, what)
}
/** Linhas de uma tabela na tela, só com as colunas pedidas. */
const rows = (P, sel, cols) => P.locator(`${sel} tbody tr`).evaluateAll((l, c) => l.map((r) => c.map((i) => (r.cells[i].querySelector('.rk-user')?.lastChild ?? r.cells[i].firstChild ?? r.cells[i]).textContent.trim()).join(' ')), cols)
const home = async (P) => {
  await P.goto(web.url)
  await P.waitForSelector('.lobby')
}

/** Espera a partida `n` chegar ao grupo e deixa as já registradas 1 minuto mais velhas: o servidor trata a mesma derrota em menos de 30 s como repetida, e o teste joga mais rápido que gente. */
async function settled(n) {
  await eventually(async () => (await db.pg.query('select count(*)::int as n from group_games')).rows[0].n, n, 'partidas registradas no grupo')
  await db.pg.exec(`update group_games set played_at = played_at - interval '1 minute'; update league_games set played_at = played_at - interval '1 minute';
    update versus set last = (select jsonb_agg(x || jsonb_build_object('at', (x ->> 'at')::bigint - 60000) order by n) from jsonb_array_elements(last) with ordinality as l (x, n))`)
}

/** Quem perde clica em Desistir; o outro vê a vitória. */
async function giveUp(loser, winner) {
  await loser.click('button:has-text("Desistir")')
  await loser.click('.end-confirm >> text=Sim, desistir')
  await loser.waitForSelector('.gameover.lost')
  await winner.waitForSelector('.gameover.won')
}

/** Os dois clicam em "Partida rápida" e a fila junta. */
async function quickMatch() {
  for (const P of both) await home(P)
  for (const P of both) await P.click('.quick-btn:has-text("Partida rápida")')
  await B.waitForSelector('.quick-box >> text=Vale pontos no ranking')
  await startGame(A, B)
}

/** Joga até o último golpe: `win` ataca com o Líder todo turno e `lose` não se defende. */
async function playOut(win, lose) {
  /** Não usa [Trigger] nem efeito que abriu. */
  const skip = async (P) => {
    const keep = P.locator('.card-choice.trigger button:has-text("Deixar na mão")')
    if (await keep.count()) await keep.click()
    for (let i = 0; i < 4 && (await P.locator('.effect-queue .eq-foot button.primary').count()); i++) {
      await P.locator('.effect-queue .eq-foot button.primary').first().click({ timeout: 2000 }).catch(() => {})
      await P.waitForTimeout(200)
    }
  }
  for (let turn = 1; turn <= 40; turn++) {
    const [P] = await active(A, B)
    // Ninguém ataca no primeiro turno de cada um.
    if (P === win && turn > 2) {
      await drag(P, await center(P.locator('.vplay:not(.opp) .a-leader .vp-card').first()), await center(P.locator('.vplay.opp .a-leader .vp-card').first()))
      await lose.waitForSelector('.battle')
      await skip(win)
      await lose.click('.battle button:has-text("Concluir defesa")')
      await lose.waitForSelector('.battle', { state: 'detached' })
      await lose.waitForTimeout(500)
      if (await lose.locator('.gameover').count()) return turn
      await skip(lose)
    }
    await skip(P)
    await pass(P)
    const Q = P === A ? B : A
    await Q.waitForSelector('.turnbar button.primary:enabled')
    await Q.waitForTimeout(300)
  }
  assert.fail('a partida não acabou em 40 turnos')
}

async function openLeague(P, name) {
  await home(P)
  await P.click('button:has-text("Liga entre amigos")')
  await P.click(`.league .lg-list button:has-text("${name}")`)
  await P.waitForSelector('.league table')
}
/** Tabela da liga: posição, jogador, pontos, vitórias e derrotas. */
async function checkLeague(P, name, want) {
  await openLeague(P, name)
  assert.deepEqual(await rows(P, '.league table', [0, 1, 2, 3, 4]), want, `tabela da liga "${name}"`)
}
async function openRank(P) {
  await home(P)
  await P.click('button:has-text("Ranking e perfil"):not(.quick-btn)')
  await P.waitForSelector('.rank .seg')
}
async function checkRanking(P, want) {
  await openRank(P)
  await P.waitForSelector('.rank-table')
  assert.deepEqual(await rows(P, '.rank-table', [1, 2, 3, 4]), want, 'ranking da partida rápida')
}
async function checkGroup(P, want) {
  await home(P)
  await P.click('button:has-text("Grupos e lojas")')
  await P.click('.group .lg-list button')
  await P.waitForSelector('.group table')
  assert.deepEqual(await rows(P, '.group table', [0, 1, 2, 3, 4]), want, 'ranking do grupo')
}
/** Placar da dupla na lista de amigos: "vitórias × derrotas" de quem olha. */
async function checkFriends(P, want) {
  await home(P)
  await P.click('.friends summary')
  await P.waitForSelector('.fr-score')
  await eventually(async () => (await P.locator('.fr-score').innerText()).replace(/\s+/g, ' ').trim(), want, 'placar entre amigos')
}

const steps = []
const step = (name, fn) => steps.push({ name, fn })
const LIGA = 'Liga de sexta', LIGA3 = 'Liga melhor de 3'

step('criar as duas contas pela tela inicial', async () => {
  for (const [P, user] of [[A, 'ana'], [B, 'beto']]) {
    await home(P)
    await P.click('text=Entrar / criar conta')
    await P.fill('.account-form input[placeholder="Usuário"]', user)
    await P.fill('.account-form input[type=password]', 'segredo1')
    await P.click('.account-form >> text=Criar conta')
    // O código de recuperação aparece uma vez; sem guardar, a janela pergunta de novo depois.
    await P.waitForSelector('.dialog.account-menu')
    await P.reload()
    await P.waitForSelector(`.account-open:has-text("${user}")`)
    await pickDeck(P)
    await P.fill('input[placeholder="Ex.: Felipe"]', user)
  }
})

step('virar amigos', async () => {
  await A.click('.friends summary')
  await A.fill('.fr-add input', 'beto')
  await A.click('.fr-add button')
  await A.waitForSelector('.fr-name:text-is("beto")')
  await B.reload()
  await B.click('.friends summary')
  await B.fill('.fr-add input', 'ana')
  await B.click('.fr-add button')
  await B.waitForSelector('.fr-name:text-is("ana")')
})

step('liga: ana cria duas (partida única e melhor de 3) e beto entra pelo código e pelo link', async () => {
  const codes = []
  for (const [name, best] of [[LIGA, '1'], [LIGA3, '3']]) {
    await home(A)
    await A.click('button:has-text("Liga entre amigos")')
    await A.fill('.league input >> nth=0', name)
    await A.selectOption('.league select:has(option:text-is("Melhor de 3"))', best)
    await A.selectOption('.league select:has(option:text-is("10"))', '10')
    await A.click('.league button:has-text("Criar liga")')
    codes.push((await A.textContent('.lg-invite code')).trim())
  }
  await home(B)
  await B.click('button:has-text("Liga entre amigos")')
  await B.fill('.league input[placeholder="6 letras ou números"]', codes[0])
  await B.click('.league button:has-text("Entrar na liga")')
  await B.waitForSelector('.league table >> text=beto')
  await B.goto(`${web.url}?liga=${codes[1]}`)
  await B.click('.league button:has-text("Entrar na liga")')
  await B.waitForSelector('.league table >> text=beto')
})

step('grupo: ana cria e beto entra pelo link', async () => {
  await home(A)
  await A.click('button:has-text("Grupos e lojas")')
  await A.click('text=Criar grupo ou loja')
  await A.fill('.gr-form input >> nth=0', 'Bando de sexta')
  await A.click('.gr-form button.primary')
  const code = (await A.textContent('.lg-invite code')).trim()
  await B.goto(`${web.url}?grupo=${code}`)
  await B.click('text=Entrar no grupo')
  await B.waitForSelector('.group .seg')
})

step('partida rápida jogada até o último golpe: ana vence', async () => {
  await quickMatch()
  await playOut(A, B)
  await A.waitForSelector('.gameover.won')
  await B.waitForSelector('.gameover.lost')
  await settled(1)
})

step('revanche na mesma sala: beto vence, sem valer ranking', async () => {
  await A.click('button:has-text("Revanche")')
  await B.click('.req-bar >> text=Aceitar')
  await startGame(A, B)
  await giveUp(A, B)
  await settled(2)
  await checkRanking(A, ['ana 3 1 0', 'beto 0 0 1'])
  await checkLeague(A, LIGA, ['1 ana 4 1 1', '1 beto 4 1 1'])
})

step('beto perde e a internet dele cai: a tela inicial pergunta, ele confirma e os pontos entram', async () => {
  await quickMatch()
  await B.route('**/api/result', (r) => r.abort())
  await giveUp(B, A)
  await A.waitForTimeout(1500)
  await B.unroute('**/api/result')
  await checkRanking(A, ['ana 3 1 0', 'beto 0 0 1'])
  await home(B)
  await B.click('.pending-result >> text=Sim, perdi')
  await B.waitForSelector('text=Resultado confirmado')
  await settled(3)
  await checkRanking(A, ['ana 6 2 0', 'beto 0 0 2'])
})

step('melhor de 3 por código: ana vence por 2 × 1', async () => {
  for (const P of both) await home(P)
  await A.click('text=Criar sala')
  await A.waitForSelector('.status.aguardando')
  await A.check('.wait-open:has-text("Jogar melhor de 3") input')
  await B.fill('input[placeholder="Código da sala"]', (await A.textContent('.room code')).trim())
  await B.click('.join button:text-is("Entrar")')
  await startGame(A, B)
  for (const [i, [loser, winner]] of [[B, A], [A, B], [B, A]].entries()) {
    if (i) {
      for (const P of both) await P.click(`.gameover button:has-text("Jogar o jogo ${i + 1}")`)
      // Quem perdeu o jogo anterior escolhe quem começa.
      await (i === 1 ? B : A).click('.first-pick >> text=Eu começo')
      await keepHands(A, B)
      await A.waitForSelector('.turnbar')
      await A.waitForTimeout(1500)
    }
    await giveUp(loser, winner)
    await settled(4 + i)
  }
  await A.waitForSelector('.gameover:has-text("Você venceu a melhor de 3!")')
  await checkLeague(A, LIGA3, ['1 ana 3 1 0', '2 beto 1 0 1'])
  assert.match(await A.locator('.lg-games li').innerText(), /ana venceu beto 2 × 1/)
})

step('agenda: ana marca, beto aceita, os dois entram na hora e beto vence', async () => {
  await home(A)
  await A.click('.mt-panel >> text=Marcar')
  await A.waitForSelector('.meetup option:text-is("beto")', { state: 'attached' })
  const d = new Date(Date.now() + 12 * 60_000), two = (n) => String(n).padStart(2, '0')
  await A.fill('.meetup input[type=date]', `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)
  await A.fill('.meetup input[type=time]', `${two(d.getHours())}:${two(d.getMinutes())}`)
  await A.click('.meetup button.primary')
  await A.click('.meetup >> text=Pronto')
  await home(B)
  await B.click('.mt-ask >> text=Aceitar')
  await B.waitForSelector('.mt-row >> text=Confirmada')
  await home(A)
  await A.click('.mt-open >> text=Entrar na sala')
  await A.waitForSelector('.status.aguardando')
  await B.click('.mt-open >> text=Entrar na sala')
  await startGame(A, B)
  await giveUp(A, B)
  await settled(7)
})

step('os placares batem nas telas dos dois', async () => {
  for (const P of both) {
    await checkRanking(P, ['ana 6 2 0', 'beto 0 0 2'])
    await checkLeague(P, LIGA, ['1 ana 15 4 3', '2 beto 13 3 4'])
    await checkLeague(P, LIGA3, ['1 ana 3 1 0', '2 beto 1 0 1'])
    await checkGroup(P, ['1 ana 15 4 3', '2 beto 13 3 4'])
  }
  await checkFriends(A, '4 × 3')
  await checkFriends(B, '3 × 4')
})

const shots = process.env.SHOTS ?? path.join(os.tmpdir(), 'contas')
let fail = 0
for (const [i, s] of steps.entries()) {
  const t0 = Date.now()
  try {
    await s.fn()
    assert.deepEqual(errs, [], 'erros no console')
    console.log(`✓ duas contas: ${s.name} (${Math.round((Date.now() - t0) / 1000)}s)`)
  } catch (e) {
    fail++
    console.log(`✗ duas contas: ${s.name}\n   ${String(e.message).split('\n').slice(0, 14).join('\n   ')}`)
    fs.mkdirSync(shots, { recursive: true })
    for (const [P, user] of [[A, 'ana'], [B, 'beto']]) await P.screenshot({ path: path.join(shots, `falhou-${user}.png`) }).catch(() => {})
    console.log(`   Fotos: ${shots}. Passos que não rodaram: ${steps.length - i - 1}.`)
    break
  }
}
await browser.close()
web.close()
await db.stop()
process.exit(fail ? 1 : 0)
