import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:arquivo` gera um único HTML que abre com dois cliques, sem servidor.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'arquivo' ? [react(), viteSingleFile()] : [react()],
  // Versão do app (hora da compilação): os dois jogadores comparam ao entrar na sala.
  define: { __BUILD__: JSON.stringify(String(Date.now())) },
  build: mode === 'arquivo' ? { outDir: 'dist-arquivo' } : {},
}))
