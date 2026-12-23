/**
 * Diz em que linha do código um erro automático aconteceu. O endereço do erro ("/assets/index-Ab12.js:3:4567") é do arquivo
 * comprimido; este script compila de novo a mesma versão, com o mapa, e traduz.
 * Uso: node scripts/error-where.mjs <commit> < detalhes.txt   (o texto de "detalhes técnicos" do aviso)
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

const commit = process.argv[2] ?? ''
if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('Informe o commit que aparece no aviso.')
const text = readFileSync(0, 'utf8')
const root = path.resolve(import.meta.dirname, '..')
const base = mkdtempSync(path.join(tmpdir(), 'erro-'))
const dir = path.join(base, 'app')
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WORKERS_CI_COMMIT_SHA: commit } })
try {
  run('git', ['worktree', 'add', '--detach', dir, commit], root)
  symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'))
  run(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--sourcemap'], dir)
  const files = readdirSync(path.join(dir, 'dist/assets'))
  const maps = new Map()
  for (const [, name, line, col] of text.matchAll(/\/assets\/([\w.-]+?)-[\w-]{8}\.js:(\d+):(\d+)/g)) {
    // O código no fim do nome muda com a hora da compilação; o resto do nome e as posições, não.
    const file = files.find((f) => f.endsWith('.js') && f.replace(/-[\w-]{8}\.js$/, '') === name)
    if (!file) {
      console.log(`${name}:${line}:${col}  (arquivo não encontrado)`)
      continue
    }
    if (!maps.has(file)) maps.set(file, new SourceMap(JSON.parse(readFileSync(path.join(dir, 'dist/assets', `${file}.map`), 'utf8'))))
    const e = maps.get(file).findEntry(Number(line) - 1, Number(col) - 1)
    console.log(e.originalSource ? `${e.originalSource.replace(/^(\.\.\/)+/, '')}:${e.originalLine + 1}${e.name ? `  ${e.name}` : ''}` : `${name}:${line}:${col}  (sem mapa)`)
  }
} finally {
  try {
    run('git', ['worktree', 'remove', '--force', dir], root)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}
