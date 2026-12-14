import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:arquivo` gera um único HTML que abre com dois cliques, sem servidor.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'arquivo' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'arquivo' ? { outDir: 'dist-arquivo' } : {},
}))
