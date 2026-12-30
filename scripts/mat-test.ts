// Testa o reconhecimento (o mesmo do worker) em prints da câmera. Uso: npx tsx scripts/mat-test.ts img...
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
;(globalThis as unknown as { self: object }).self = { postMessage() {} }
const W = await import('../src/features/camera/recog.worker.ts')
const names = JSON.parse(readFileSync('/tmp/pr/byid.json', 'utf8'))
if (process.env.PREFER) W.setPreferForTest(process.env.PREFER.split(','))
for (const f of process.argv.slice(2)) {
  const load = async (w?: number) => {
    let s = sharp(f)
    if (w) s = s.resize({ width: w })
    const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    return { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
  }
  const full = await load()
  const small = full.width > 1280 ? await load(1280) : full
  const t0 = performance.now()
  const res = W.recognizeFrame(small, full)
  console.log(`\n# ${f} ${full.width}x${full.height} ${(performance.now() - t0) | 0}ms ${res.filter((r) => !r.weak).length} cartas`)
  for (const r of res.filter((r) => !r.weak).sort((a, b) => a.quad[0].y - b.quad[0].y || a.quad[0].x - b.quad[0].x)) {
    const c = r.quad.reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 })
    console.log(`  @${c.x | 0},${c.y | 0} ${r.top[0].score.toFixed(3)} ${r.top[0].id} ${names[r.top[0].id.split('_')[0]]?.name ?? ''}  | ${r.top[1].id} ${r.top[1].score.toFixed(3)}`)
  }
}
