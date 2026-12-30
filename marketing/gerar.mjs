// Gera as imagens dos posts: node marketing/gerar.mjs <pasta de saída> [parte do nome do post]
import { readdirSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')
const [saida, so = ''] = process.argv.slice(2)
if (!saida) throw new Error('Diga a pasta de saída')
const posts = fileURLToPath(new URL('posts/', import.meta.url))
mkdirSync(saida, { recursive: true })
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } })
for (const f of readdirSync(posts).filter((f) => f.endsWith('.html') && f.includes(so))) {
  await p.goto('file://' + join(posts, f))
  await p.evaluate(() => document.fonts.ready)
  const s = await p.locator('section').all()
  for (let i = 0; i < s.length; i++) await s[i].screenshot({ path: join(saida, f.replace('.html', s.length > 1 ? `-${i + 1}.png` : '.png')) })
}
await b.close()
