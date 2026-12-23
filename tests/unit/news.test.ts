import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NEWS, newsDue, unseenNews } from '../../src/app/news.ts'

const DAY = 86400_000

test('novidades: abre sozinha só com algo não visto e no máximo a cada 3 dias', () => {
  const seen = NEWS.map((n) => n.id), now = 100 * DAY
  assert.equal(newsDue({ seen: [], at: 0 }, now), true)
  assert.equal(newsDue({ seen, at: 0 }, now), false)
  assert.equal(newsDue({ seen: seen.slice(1), at: now - DAY }, now), false)
  assert.equal(newsDue({ seen: seen.slice(1), at: now - 3 * DAY }, now), true)
  assert.deepEqual(unseenNews({ seen: seen.slice(1), at: 0 }).map((n) => n.id), [seen[0]])
})

test('novidades: ids não se repetem e os textos são curtos', () => {
  assert.equal(new Set(NEWS.map((n) => n.id)).size, NEWS.length)
  for (const n of NEWS) assert.ok(n.title.length <= 32 && n.text.length <= 125, `${n.id}: texto comprido`)
})
