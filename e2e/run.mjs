// Roda todos os testes de navegador: sobe o PeerJS local, testes de bugs já reportados, duas contas jogando de verdade e um campeonato curto de robôs.
// Só as duas contas: node e2e/run.mjs contas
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
/** Duas contas do cadastro ao placar. Passa quase todo o tempo esperando a tela, então roda junto com os bugs já reportados. */
const accounts = run(['--import', 'tsx', path.join(ROOT, 'e2e/accounts.mjs')])
if (process.argv[2] === 'contas') {
  const code = await accounts
  peer.kill()
  process.exit(code)
}
let code = await run([path.join(ROOT, 'e2e/regress.mjs')])
code = (await accounts) || code
// Campeonato: cada deck pronto contra ele mesmo (as regras são conferidas a cada passo).
const parts = Number(process.env.PARTS ?? 2)
const codes = await Promise.all(
  Array.from({ length: parts }, (_, i) => run([path.join(ROOT, 'e2e/tourney.mjs'), String(i), String(parts), '30', 'normal'], { DECKFILE: path.join(ROOT, 'e2e/decks20.json'), MIRROR: '1', LIMIT: process.env.LIMIT ?? '4' })),
)
code = code || codes.find((c) => c) || 0
peer.kill()
process.exit(code)
