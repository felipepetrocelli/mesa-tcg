import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Versão do app (hora da compilação): os dois jogadores comparam ao entrar na sala, e as abas abertas
// comparam com /version.json para avisar que saiu uma versão nova. O commit ali diz ao GitHub qual versão está no ar (scripts/watch-deploy.mjs).
const BUILD = String(Date.now())
/** Commit desta versão, para achar no código o lugar de um erro avisado (scripts/error-where.mjs). */
function commit() {
  try {
    return process.env.WORKERS_CI_COMMIT_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
const versionFile: Plugin = {
  name: 'version-json',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, commit: commit() }) })
  },
}

// O texto das telas passa pelo tradutor (src/i18n/jsx-runtime.ts).
const jsx = react({ jsxImportSource: '@i18n' })

// `npm run build:arquivo` gera um único HTML que abre com dois cliques, sem servidor.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'arquivo' ? [jsx, viteSingleFile()] : [jsx, versionFile],
  resolve: { alias: { '@i18n': fileURLToPath(new URL('./src/i18n', import.meta.url)) } },
  define: { __BUILD__: JSON.stringify(BUILD), __COMMIT__: JSON.stringify(commit()), __DIGITAL__: JSON.stringify(process.env.VITE_DIGITAL === '1') },
  build: mode === 'arquivo' ? { outDir: 'dist-arquivo' } : {},
}))
