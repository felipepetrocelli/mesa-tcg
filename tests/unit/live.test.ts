import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isLiveUrl, liveUrl, parseLive, type LiveOptions } from '../../src/features/live/options'

test('link da transmissão: as escolhas voltam iguais', () => {
  const list: LiveOptions[] = [
    { code: 'ABC234', bottom: 'host', voice: [], names: true, sfx: false },
    { code: 'ABC234', bottom: 'guest', voice: ['host'], names: false, sfx: true },
    { code: 'ABC234', bottom: 'host', voice: ['guest'], names: true, sfx: false },
    { code: 'ABC234', bottom: 'host', voice: ['host', 'guest'], names: true, sfx: true },
  ]
  for (const o of list) {
    const u = new URL(liveUrl('https://x.test/', o, 'pt'))
    assert.ok(isLiveUrl(u.search))
    assert.equal(u.searchParams.get('lang'), 'pt')
    assert.deepEqual(parseLive(u.search), o)
  }
})

test('link da transmissão: endereço comum do app não abre a tela', () => {
  assert.equal(isLiveUrl('?sala=ABC234'), false)
  assert.equal(parseLive('?transmissao=abc-234').code, 'ABC234')
})
