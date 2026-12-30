import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanChat, cleanLink, groupTable } from '../../shared/group.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

/** Site ligado no Supabase, com as contas pedidas; `as.ana('GET', '')` chama /api/groups logado. */
async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase')
  const raw: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    raw[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  const as = Object.fromEntries(users.map((u) => [u, (m: string, p: string, b?: unknown) => raw[u](m, `/api/groups${p}`, b)]))
  /** ana cria e os outros entram. */
  const make = async (info = NEW, ...others: string[]) => {
    const { code } = (await as.ana('POST', '', info)).data.group
    for (const u of others) assert.equal((await as[u]('POST', `/${code}/join`)).status, 200)
    return code as string
  }
  return { ...t, raw, as, make }
}
const NEW = { kind: 'grupo', name: 'Bando do Chapéu', about: 'Jogamos às sextas', place: 'Campinas', link: 'instagram.com/bando' }
const SHOP = { ...NEW, kind: 'loja', name: 'Loja do Porto' }
/** Finge que as partidas já registradas aconteceram há uma hora. */
const age = () => db.pg.exec(`update group_games set played_at = played_at - interval '1 hour'`)
const roles = (r: { data: any }) => Object.fromEntries(r.data.group.inside.people.map((p: any) => [p.user, p.role]))

test('grupo: criar, apresentar para quem está fora e só mostrar o resto para membros', async () => {
  const { call, as } = await setup('ana', 'beto')
  assert.equal((await call('POST', '/api/groups', NEW)).status, 401)
  for (const bad of [{ ...NEW, name: ' ' }, { ...NEW, kind: 'x' }, { ...NEW, link: 'javascript:alert(1)' }, {}]) assert.equal((await as.ana('POST', '', bad)).status, 400)
  const g = (await as.ana('POST', '', NEW)).data.group
  assert.match(g.code, /^[A-Z2-9]{6}$/)
  assert.deepEqual([g.me, g.members, g.link], ['dono', 1, 'https://instagram.com/bando'])
  assert.deepEqual(g.inside.people, [{ user: 'ana', role: 'dono' }])

  // Com o link e sem conta: só a apresentação.
  const pub = (await call('GET', `/api/groups/${g.code}`)).data
  assert.deepEqual([pub.group.name, pub.group.about, pub.group.me, pub.group.inside, pub.admin], [NEW.name, NEW.about, null, null, false])
  assert.equal((await as.beto('GET', `/${g.code}`)).data.group.inside, null)
  assert.equal((await as.beto('GET', '/ZZZZZZ')).status, 404)
  assert.match((await as.beto('POST', '/ZZZZZZ/join')).data.error, /Não achei/)
  for (let i = 0; i < 2; i++) assert.equal((await as.beto('POST', `/${g.code}/join`)).data.group.members, 2)
  assert.deepEqual((await as.beto('GET', '')).data.groups, [{ code: g.code, kind: 'grupo', name: NEW.name, members: 2, unread: 0 }])

  assert.equal((await as.beto('PUT', `/${g.code}`, SHOP)).status, 403)
  assert.equal((await as.ana('PUT', `/${g.code}`, SHOP)).data.group.name, 'Loja do Porto')
})

test('grupo: a partida do app entra no ranking do mês, só pelo registro de quem perdeu, até 10 por dupla', async () => {
  const { raw, as, make } = await setup('ana', 'beto', 'caio')
  const code = await make(NEW, 'beto')
  const lost = { won: false, vs: 'ana', leader: 'OP01-001', oppLeader: 'OP02-001', turns: 9 }
  await raw.ana('POST', '/api/result', { ...lost, won: true, vs: 'beto' })
  assert.deepEqual((await raw.caio('POST', '/api/result', lost)).data.groups, [])
  // Riftbound não pode ter ranking (regra da Riot): a partida não entra no do grupo.
  assert.deepEqual((await raw.beto('POST', '/api/result', { ...lost, game: 'riftbound', leader: '', oppLeader: '' })).data.groups, [])
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.groups, [NEW.name])
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.groups, [])
  const g = (await as.ana('GET', `/${code}`)).data.group.inside
  assert.deepEqual(g.pairs, [['beto', 'ana', 1]])
  assert.deepEqual(groupTable(g).map((r) => [r.user, r.pos, r.points]), [['ana', 1, 3], ['beto', 2, 1]])
  assert.deepEqual([g.games[0].oppLeader, g.games[0].manual, g.seasons], ['OP02-001', false, [g.season]])

  for (let i = 1; i < 10; i++) {
    await age()
    assert.equal((await raw.beto('POST', '/api/result', lost)).data.groups.length, 1)
  }
  await age()
  assert.deepEqual((await raw.ana('POST', '/api/result', { ...lost, vs: 'beto' })).data.groups, [])
  // Outro mês: conta de novo, e cada mês tem a sua tabela.
  await db.pg.exec(`update group_games set season = '2020-01'`)
  assert.equal((await raw.beto('POST', '/api/result', lost)).data.groups.length, 1)
  const pairs = async (q: string) => (await as.ana('GET', `/${code}${q}`)).data.group.inside.pairs
  assert.deepEqual([await pairs(''), await pairs('?season=2020-01'), await pairs('?season=all')], [[['beto', 'ana', 1]], [['beto', 'ana', 10]], [['beto', 'ana', 11]]])
})

test('grupo: o mês vira à meia-noite de Brasília e partida com mais de 1 ano sai', async () => {
  const { make } = await setup('ana', 'beto')
  await make(NEW, 'beto')
  const lose = (iso: string) => db.pg.query(`select group_loss('beto', 'ana', '{"at":${Date.parse(iso)}}')`)
  await lose('2026-12-01T02:59:00Z')
  await lose('2026-12-01T03:01:00Z')
  const seasons = async () => (await db.pg.query<{ season: string }>('select season from group_games order by played_at')).rows.map((r) => r.season)
  assert.deepEqual(await seasons(), ['2026-11', '2026-12'])
  await db.pg.exec(`update group_games set played_at = now() - interval '2 years' where season = '2026-11'`)
  await lose(new Date().toISOString())
  assert.equal((await seasons()).includes('2026-11'), false)
})

test('grupo: derrota marcada à mão e quem pode tirar partida', async () => {
  const { as, make } = await setup('ana', 'beto', 'caio', 'davi')
  const code = await make(NEW, 'beto', 'caio')
  const r = await as.beto('POST', `/${code}/loss`, { to: 'caio' })
  assert.equal(r.data.group.inside.games[0].manual, true)
  assert.equal((await as.beto('POST', `/${code}/loss`, { to: 'caio' })).status, 409)
  assert.equal((await as.beto('POST', `/${code}/loss`, { to: 'davi' })).status, 400)
  assert.equal((await as.beto('POST', `/${code}/loss`, { to: 'beto' })).status, 400)
  assert.equal((await as.davi('POST', `/${code}/loss`, { to: 'ana' })).status, 404)
  const id = r.data.group.inside.games[0].id
  assert.equal((await as.beto('DELETE', `/${code}/games/${id}`)).status, 403)
  assert.deepEqual((await as.caio('DELETE', `/${code}/games/${id}`)).data.group.inside.games, [])
})

test('grupo: dono, ajudantes, tirar alguém e deixar voltar', async () => {
  const { as, make } = await setup('ana', 'beto', 'caio', 'davi')
  const code = await make(NEW, 'beto', 'caio', 'davi')
  const role = (by: string, user: string, r: string | null) => as[by]('POST', `/${code}/role`, { user, role: r })
  assert.equal((await role('beto', 'caio', 'fora')).status, 403)
  assert.equal((await role('ana', 'caio', 'chefe')).status, 400)
  assert.equal((await role('ana', 'ana', 'membro')).status, 403)
  assert.deepEqual(roles(await role('ana', 'caio', 'ajudante')), { ana: 'dono', caio: 'ajudante', beto: 'membro', davi: 'membro' })
  // Ajudante tira membro, mas não promove nem mexe no dono.
  assert.equal((await role('caio', 'beto', 'ajudante')).status, 403)
  assert.equal((await role('caio', 'ana', 'fora')).status, 403)
  await as.davi('POST', `/${code}/loss`, { to: 'beto' })
  const r = await role('caio', 'davi', 'fora')
  assert.deepEqual([r.data.group.inside.out, r.data.group.inside.games, r.data.group.members], [['davi'], [], 3])
  assert.deepEqual((await as.beto('GET', `/${code}`)).data.group.inside.out, [])
  assert.match((await as.davi('POST', `/${code}/join`)).data.error, /foi tirado/)
  assert.equal((await as.davi('GET', `/${code}`)).data.group.inside, null)
  assert.deepEqual((await as.davi('GET', '')).data.groups, [])
  assert.equal((await as.davi('POST', `/${code}/leave`)).status, 404)
  await role('caio', 'davi', null)
  assert.equal((await as.davi('POST', `/${code}/join`)).status, 200)

  // Dono sai: passa para o ajudante (caio), mesmo com beto há mais tempo no grupo. Promover beto não tira o lugar do caio.
  await as.ana('POST', `/${code}/leave`)
  assert.deepEqual(roles(await role('caio', 'beto', 'ajudante')), { caio: 'dono', beto: 'ajudante', davi: 'membro' })
  // Sem ajudantes: o mais antigo assume e continua dono depois de promover alguém.
  await role('caio', 'beto', 'membro')
  await as.caio('POST', `/${code}/leave`)
  assert.deepEqual(roles(await role('beto', 'davi', 'ajudante')), { beto: 'dono', davi: 'ajudante' })
  assert.equal((await as.davi('DELETE', `/${code}`)).status, 403)
  assert.equal((await as.beto('DELETE', `/${code}`)).status, 200)
})

test('grupo: torneios; na loja só a equipe marca', async () => {
  const { call, as, make } = await setup('ana', 'beto', 'caio')
  const code = await make(SHOP, 'beto')
  const T = (await call('POST', '/api/tourney', { name: 'Copa de sexta', players: [], rounds: [] })).data.code
  assert.equal((await as.beto('POST', `/${code}/tourneys`, { code: T })).status, 403)
  assert.equal((await as.caio('POST', `/${code}/tourneys`, { code: T })).status, 404)
  assert.equal((await as.ana('POST', `/${code}/tourneys`, { code: 'ZZZZZ' })).status, 404)
  const starts = Date.now() + 86400_000
  const { created: _, ...t } = (await as.ana('POST', `/${code}/tourneys`, { code: T, starts })).data.group.inside.tourneys[0]
  assert.deepEqual(t, { code: T, name: 'Copa de sexta', by: 'ana', starts })
  assert.equal((await as.ana('POST', `/${code}/tourneys`, { code: T })).status, 409)
  assert.deepEqual((await as.ana('POST', `/${code}/tourneys/${T}/notify`)).data, { sent: 0, more: false })
  assert.equal((await as.beto('POST', `/${code}/tourneys/${T}/notify`)).status, 404)
  assert.equal((await as.beto('DELETE', `/${code}/tourneys/${T}`)).status, 403)
  assert.deepEqual((await as.ana('DELETE', `/${code}/tourneys/${T}`)).data.group.inside.tourneys, [])
  // Virou grupo de amigos: qualquer membro marca e tira o seu.
  await as.ana('PUT', `/${code}`, NEW)
  assert.equal((await as.beto('POST', `/${code}/tourneys`, { code: T })).data.group.inside.tourneys[0].starts, null)
  assert.equal((await as.beto('DELETE', `/${code}/tourneys/${T}`)).status, 200)
})

test('grupo: avisa todos os membros, 25 por vez e uma vez só', async () => {
  const { call, DB, as, make } = await setup('ana')
  const code = await make(SHOP)
  await db.pg.exec(`insert into accounts (name, salt, hash) select 'robo' || n, '', '' from generate_series(1, 30) n; insert into group_members (grp, account) select '${code}', 'robo' || n from generate_series(1, 30) n`)
  for (let n = 1; n <= 30; n++) DB.data.set(`push:user:robo${n}`, JSON.stringify([`https://fcm.googleapis.com/${n}`]))
  const T = (await call('POST', '/api/tourney', { name: 'Copa' })).data.code
  await as.ana('POST', `/${code}/tourneys`, { code: T })
  const real = globalThis.fetch
  globalThis.fetch = async (u, i) => (String(u).startsWith('https://fcm') ? new Response('', { status: 201 }) : real(u, i))
  const page = async (n: number) => (await as.ana('POST', `/${code}/tourneys/${T}/notify?page=${n}`)).data
  try {
    assert.deepEqual([await page(0), await page(1), await page(0)], [{ sent: 25, more: true }, { sent: 5, more: false }, { sent: 0, more: true }])
  } finally {
    globalThis.fetch = real
  }
})

test('grupo: limites, convite só para amigo, conta suspensa e grupo apagado por quem cuida do app', async () => {
  const { raw, as, make } = await setup('ana', 'beto', 'admin1')
  const code = await make()
  await db.pg.exec(`insert into accounts (name, salt, hash) select 'robo' || n, '', '' from generate_series(1, 199) n; insert into group_members (grp, account) select '${code}', 'robo' || n from generate_series(1, 199) n`)
  assert.match((await as.beto('POST', `/${code}/join`)).data.error, /Grupo cheio/)
  await db.pg.exec(`insert into groups (code, kind, name) select 'AAAAA' || n, 'grupo', 'x' from generate_series(0, 9) n; insert into group_members (grp, account) select 'AAAAA' || n, 'beto' from generate_series(0, 9) n`)
  assert.match((await as.beto('POST', '', NEW)).data.error, /já está em 10 grupos/)
  assert.equal((await db.pg.query(`select 1 from groups where name = '${NEW.name}'`)).rows.length, 1)
  assert.equal((await as.ana('POST', `/${code}/invite`, { to: 'beto' })).status, 403)
  await raw.ana('POST', '/api/friends', { name: 'beto' })
  assert.equal((await as.ana('POST', `/${code}/invite`, { to: 'beto' })).status, 200)
  await raw.admin1('POST', '/api/admin/suspensions', { user: 'ana', days: 7, reason: 'teste' })
  assert.equal((await as.ana('POST', '', NEW)).status, 403)
  assert.equal((await as.admin1('GET', `/${code}`)).data.admin, true)
  assert.equal((await as.admin1('DELETE', `/${code}`)).status, 200)
  assert.equal((await as.ana('GET', `/${code}`)).status, 404)
})

test('recados: só membros leem e escrevem, com contador de novos', async () => {
  const { as, call, make, raw } = await setup('ana', 'beto', 'caio', 'admin1')
  const code = await make(NEW, 'beto')
  const texts = (r: { data: any }) => r.data.messages.map((m: any) => `${m.user}: ${m.text}`)
  const unread = async (u: string) => (await as[u]('GET', '')).data.groups[0].unread
  assert.deepEqual((await as.ana('GET', `/${code}/chat`)).data, { messages: [], more: false })
  assert.deepEqual(texts(await as.ana('POST', `/${code}/chat`, { text: '  Sexta às 19h?\u202e ' })), ['ana: Sexta às 19h?'])
  for (const text of ['', ' \n ', '\u200b', 'x'.repeat(501)]) assert.equal((await as.ana('POST', `/${code}/chat`, { text })).status, 400)
  assert.equal((await as.ana('POST', `/${code}/chat`, { text: 'x'.repeat(500) })).status, 200)

  // De fora não lê, não escreve, não apaga e não denuncia.
  const id = (await as.ana('GET', `/${code}/chat`)).data.messages[0].id
  assert.equal((await call('GET', `/api/groups/${code}/chat`)).status, 401)
  assert.equal((await as.caio('GET', `/${code}/chat`)).status, 404)
  assert.equal((await as.caio('POST', `/${code}/chat`, { text: 'oi' })).status, 404)
  assert.equal((await as.caio('DELETE', `/${code}/chat/${id}`)).status, 404)
  assert.equal((await raw.caio('POST', '/api/report', { group: code, msg: id, reason: 'ofensa' })).status, 404)
  assert.equal((await call('POST', '/api/report', { group: code, msg: id, reason: 'ofensa' })).status, 404)

  assert.deepEqual([await unread('ana'), await unread('beto')], [0, 2])
  await as.beto('GET', `/${code}/chat?before=${id}`)
  assert.equal(await unread('beto'), 2)
  await as.beto('GET', `/${code}/chat`)
  assert.equal(await unread('beto'), 0)
  // Quem entra depois lê os antigos, mas eles não contam como novos.
  await as.caio('POST', `/${code}/join`)
  assert.equal(await unread('caio'), 0)
  assert.equal((await as.caio('GET', `/${code}/chat`)).data.messages.length, 2)

  await raw.admin1('POST', '/api/admin/suspensions', { user: 'beto', days: 7, reason: 'teste' })
  assert.equal((await as.beto('POST', `/${code}/chat`, { text: 'oi' })).status, 403)
})

test('recados: páginas, limite de envio e prazo de 90 dias', async () => {
  const { as, make } = await setup('ana', 'beto')
  const code = await make(NEW, 'beto')
  await db.pg.exec(`insert into group_messages (grp, account, text, sent_at) select '${code}', 'ana', 'r' || n, now() - interval '2 hours' from generate_series(1, 120) n`)
  const page = async (q = '') => (await as.beto('GET', `/${code}/chat${q}`)).data
  const a = await page()
  const b = await page(`?before=${a.messages[0].id}`)
  const c = await page(`?before=${b.messages[0].id}`)
  assert.deepEqual([a, b, c].map((p) => [p.messages.length, p.messages[0].text, p.messages.at(-1).text, p.more]), [[50, 'r71', 'r120', true], [50, 'r21', 'r70', true], [20, 'r1', 'r20', false]])
  for (let i = 0; i < 10; i++) assert.equal((await as.beto('POST', `/${code}/chat`, { text: `oi ${i}` })).status, 200)
  assert.equal((await as.beto('POST', `/${code}/chat`, { text: 'oi' })).status, 429)
  await db.pg.exec(`update group_messages set sent_at = now() - interval '91 days' where account = 'ana'`)
  assert.equal((await page()).messages.length, 10)
  await db.pg.exec('select daily_cleanup()')
  assert.equal((await db.pg.query('select 1 from group_messages')).rows.length, 10)
})

test('recados: apagar, bloquear, denunciar e o que some junto com a pessoa', async () => {
  const { as, make, raw } = await setup('ana', 'beto', 'caio', 'davi', 'admin1')
  const code = await make(NEW, 'beto', 'caio', 'davi')
  const say = async (u: string, text: string) => (await as[u]('POST', `/${code}/chat`, { text })).data.messages.at(-1).id as number
  const seen = async (u: string) => (await as[u]('GET', `/${code}/chat`)).data.messages.map((m: any) => m.text)
  const del = async (u: string, id: number) => (await as[u]('DELETE', `/${code}/chat/${id}`)).status
  const [a1, b1, b2, c1] = [await say('ana', 'a1'), await say('beto', 'b1'), await say('beto', 'b2'), await say('caio', 'c1')]
  assert.deepEqual([await del('caio', a1), await del('caio', c1), await del('ana', b1), await del('ana', b1)], [404, 200, 200, 404])
  // Recado de outro grupo não sai por este código, nem com a equipe deste.
  const other = (await as.caio('POST', '', NEW)).data.group.code
  assert.equal((await as.caio('DELETE', `/${other}/chat/${b2}`)).status, 404)

  // Denúncia: o texto e o autor vêm do servidor, mesmo que o app diga outra coisa.
  assert.equal((await raw.beto('POST', '/api/report', { group: code, msg: b2, reason: 'ofensa' })).status, 400)
  assert.equal((await raw.ana('POST', '/api/report', { group: code, msg: b2, reason: 'ofensa', acc: 'davi', name: 'davi' })).status, 200)

  // Bloquear esconde só para quem bloqueou.
  await raw.ana('POST', '/api/blocks', { acc: 'beto' })
  await say('beto', 'b3')
  assert.deepEqual([await seen('ana'), await seen('beto'), await seen('caio')], [['a1'], ['a1', 'b2', 'b3'], ['a1', 'b2', 'b3']])
  await say('beto', 'b4')
  assert.equal((await as.ana('GET', '')).data.groups[0].unread, 0)

  assert.equal(await del('beto', b2), 200)
  const [f] = (await raw.admin1('GET', '/api/feedback')).data.list
  const { at, ...m } = f.report.message
  assert.ok(Math.abs(at - Date.now()) < 60_000)
  assert.deepEqual([f.reported, f.report.name, f.report.verified, m], ['beto', 'beto', true, { id: b2, text: 'b2', group: code, groupName: NEW.name }])
  // Quem cuida do app apaga sem ser membro.
  assert.equal(await del('admin1', a1), 200)

  // Tirado do grupo, saiu ou apagou a conta: os recados vão junto.
  await say('caio', 'c2')
  await say('davi', 'd1')
  await say('ana', 'a2')
  await as.ana('POST', `/${code}/role`, { user: 'beto', role: 'fora' })
  assert.equal((await as.beto('GET', `/${code}/chat`)).status, 404)
  assert.equal((await as.beto('POST', `/${code}/chat`, { text: 'volta' })).status, 404)
  await as.caio('POST', `/${code}/leave`)
  await raw.davi('POST', '/api/me/delete', { confirm: 'davi', pass: 'segredo1' })
  assert.deepEqual(await seen('ana'), ['a2'])
  assert.equal((await db.pg.query('select 1 from group_messages')).rows.length, 1)
})

test('recado: limpa o texto sem estragar emoji', () => {
  assert.deepEqual(['a\r\nb', 'a\n\n \n\nb', '\u200b\u202e', '👨‍👩‍👧 🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'a\ud800b\0', 'a\tb', null].map(cleanChat), ['a\nb', 'a\n\nb', '', '👨‍👩‍👧 🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'ab', 'a b', ''])
})

test('grupo: apagar a conta tira a pessoa; sem membros, o grupo some', async () => {
  const { raw, call, as, make } = await setup('ana', 'beto', 'caio')
  const code = await make(NEW, 'beto', 'caio')
  const T = (await call('POST', '/api/tourney', { name: 'Copa' })).data.code
  await as.ana('POST', `/${code}/tourneys`, { code: T })
  await as.ana('POST', `/${code}/loss`, { to: 'beto' })
  assert.equal((await raw.ana('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' })).status, 200)
  const r = await as.beto('GET', `/${code}`)
  assert.deepEqual([roles(r), r.data.group.inside.games, r.data.group.inside.tourneys[0].by], [{ beto: 'dono', caio: 'membro' }, [], null])
  // Quem foi tirado não segura o grupo vivo.
  await as.beto('POST', `/${code}/role`, { user: 'caio', role: 'fora' })
  await as.beto('POST', `/${code}/leave`)
  assert.equal((await db.pg.query('select 1 from groups')).rows.length, 0)
})

test('grupo: falha no banco não derruba o perfil de quem perdeu', async () => {
  const { raw } = await setup('ana', 'beto')
  await db.pg.exec('alter function group_loss rename to group_loss_off')
  const r = await raw.beto('POST', '/api/result', { won: false, vs: 'ana' })
  await db.pg.exec('alter function group_loss_off rename to group_loss')
  assert.deepEqual([r.status, r.data.losses, r.data.groups], [200, 1, []])
})

test('link do grupo: só https', () => {
  assert.deepEqual(
    ['loja.com.br', 'https://wa.me/55?text=a b', 'http://loja.com', 'javascript:alert(1)', 'data:text/html,x', 'https://a:b@loja.com', 'loja', ''].map(cleanLink),
    ['https://loja.com.br/', 'https://wa.me/55?text=a%20b', '', '', '', '', '', ''],
  )
})
