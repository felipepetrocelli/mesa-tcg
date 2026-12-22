/** Versão do app: hora em que foi compilado (vite define). Os jogadores trocam na mensagem 'hello'. */
declare const __BUILD__: string | undefined
export const BUILD: string = typeof __BUILD__ !== 'undefined' ? __BUILD__ : '0'

/** Compara a minha versão com a do oponente: quem tem a mais antiga precisa recarregar a página. */
export function versionNote(mine: string, theirs: string | undefined, oppName: string): string | null {
  const a = Number(mine)
  const b = Number(theirs ?? 0)
  if (!a || a === b) return null
  if (b > a) return 'Seu app está numa versão mais antiga que a do oponente. Recarregue a página (Ctrl+F5) para jogar sem erros.'
  return `O app de ${oppName} está numa versão mais antiga. Peça para recarregar a página (Ctrl+F5), senão algumas ações podem não chegar.`
}

/**
 * Avisa quando foi publicada uma versão nova (só no site; no arquivo não há servidor).
 * Confere /version.json a cada 5 minutos e quando a aba volta a ficar visível.
 */
export function watchNewVersion(onNew: () => void): () => void {
  if (typeof window === 'undefined' || !/^https?:$/.test(location.protocol) || BUILD === '0') return () => {}
  let done = false
  const check = async () => {
    if (done || document.visibilityState === 'hidden') return
    try {
      const r = await fetch('/version.json', { cache: 'no-store' })
      if (!r.ok) return
      const v = (await r.json()) as { build?: string }
      if (Number(v.build) > Number(BUILD)) {
        done = true
        onNew()
      }
    } catch {
      /* sem internet: tenta de novo depois */
    }
  }
  const t = window.setInterval(check, 5 * 60_000)
  const vis = () => void check()
  document.addEventListener('visibilitychange', vis)
  void check()
  return () => {
    clearInterval(t)
    document.removeEventListener('visibilitychange', vis)
  }
}
