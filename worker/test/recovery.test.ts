import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
const CODE = /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/

test('esqueci a senha: código de recuperação troca a senha uma vez e derruba as sessões', async () => {
  const { call, DB } = makeEnv()
  const reg = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data
  assert.match(reg.recovery, CODE)
  assert.ok(![...DB.data.values()].some((v) => v.includes(reg.recovery)), 'o código não fica salvo em texto')
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code: 'AAAA-AAAA-AAAA-AAAA', pass: 'novasenha' })).status, 401)
  assert.equal((await call('POST', '/api/reset', { user: 'ana', pass: 'novasenha' })).status, 401)
  assert.equal((await call('POST', '/api/reset', { user: 'ninguem', code: reg.recovery, pass: 'novasenha' })).status, 401)
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code: reg.recovery, pass: '123' })).status, 400)

  // Conta travada por erros de senha também se recupera.
  DB.data.set('fails:ana', '10')
  const typed = reg.recovery.toLowerCase().replaceAll('-', ' ')
  const r = await call('POST', '/api/reset', { user: 'Ana', code: typed, pass: 'novasenha' })
  assert.equal(r.status, 200)
  assert.match(r.data.recovery, CODE)
  assert.notEqual(r.data.recovery, reg.recovery)
  assert.equal((await call('GET', '/api/me', undefined, auth(reg.token))).status, 401)
  assert.equal((await call('GET', '/api/me', undefined, auth(r.data.token))).status, 200)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })).status, 401)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'novasenha' })).status, 200)
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code: reg.recovery, pass: 'outrasenha' })).status, 401)
})

test('conta e sessão antigas: continuam valendo e ganham código', async () => {
  const { call, DB } = makeEnv()
  await call('POST', '/api/register', { user: 'bia', pass: 'segredo1' })
  const { recovery: _, ...old } = JSON.parse(DB.data.get('user:bia')!)
  DB.data.set('user:bia', JSON.stringify(old))
  DB.data.set('session:token-antigo', 'bia')
  assert.equal((await call('GET', '/api/me', undefined, auth('token-antigo'))).data.recovery, false)
  assert.equal((await call('POST', '/api/reset', { user: 'bia', code: '', pass: 'novasenha' })).status, 401)
  const { recovery } = (await call('POST', '/api/recovery', undefined, auth('token-antigo'))).data
  assert.match(recovery, CODE)
  assert.equal((await call('POST', '/api/login', { user: 'bia', pass: 'segredo1' })).status, 200)
  assert.equal((await call('POST', '/api/reset', { user: 'bia', code: recovery, pass: 'novasenha' })).status, 200)
  assert.equal((await call('GET', '/api/me', undefined, auth('token-antigo'))).status, 401)
  assert.equal((await call('POST', '/api/recovery')).status, 401)
})

test('código temporário: só o admin gera e vale uma vez', async () => {
  const { call } = makeEnv()
  const adm = (await call('POST', '/api/register', { user: 'admin1', pass: 'segredo1' })).data.token
  const u = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token
  assert.equal((await call('POST', '/api/admin/reset', { user: 'admin1' }, auth(u))).status, 403)
  assert.equal((await call('POST', '/api/admin/reset', { user: 'admin1' })).status, 401)
  assert.equal((await call('POST', '/api/admin/reset', { user: 'ninguem' }, auth(adm))).status, 404)
  const { code } = (await call('POST', '/api/admin/reset', { user: 'Ana' }, auth(adm))).data
  assert.match(code, CODE)
  assert.equal((await call('POST', '/api/reset', { user: 'admin1', code, pass: 'novasenha' })).status, 401)
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code, pass: 'novasenha' })).status, 200)
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code, pass: 'novasenha' })).status, 401)
})

test('esqueci a senha: limite de tentativas por hora', async () => {
  const { call } = makeEnv()
  await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })
  for (let i = 0; i < 20; i++) await call('POST', '/api/reset', { user: 'ana', code: 'errado', pass: 'novasenha' })
  assert.equal((await call('POST', '/api/reset', { user: 'ana', code: 'errado', pass: 'novasenha' })).status, 429)
})
