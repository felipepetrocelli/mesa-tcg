// Roda todos os testes de navegador: sobe o PeerJS local, testes de bugs já reportados e um campeonato curto de robôs.
// Antes: npm run build:e2e (gera dist-e2e/ apontando para o PeerJS local).
import { spawn } from 'node:child_process'
import path from 'node:path'
import { ROOT } from './lib.mjs'

const peer = spawn(process.execPath, [path.join(ROOT, 'e2e/peer-server.mjs')], { stdio: 'inherit' })
await new Promise((r) => setTimeout(r, 1500))
const run = (args, env = {}) =>
  new Promise((res) => {
    const p = spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } })
    p.on('exit', (code) => res(code ?? 1))
  })
let code = await run([path.join(ROOT, 'e2e/regress.mjs')])
// Campeonato: cada deck pronto contra ele mesmo (as regras são conferidas a cada passo).
const parts = Number(process.env.PARTS ?? 2)
const codes = await Promise.all(
  Array.from({ length: parts }, (_, i) => run([path.join(ROOT, 'e2e/tourney.mjs'), String(i), String(parts), '30', 'normal'], { DECKFILE: path.join(ROOT, 'e2e/decks20.json'), MIRROR: '1', LIMIT: process.env.LIMIT ?? '4' })),
)
code = code || codes.find((c) => c) || 0
peer.kill()
process.exit(code)
