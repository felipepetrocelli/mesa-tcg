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
