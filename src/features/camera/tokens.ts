import type { TokenTool } from '../../games/types'
import type { Token } from '../../shared/types'

/** O que sai da caixa vai limpo para a mesa: nome e dica são só do botão. */
export const toolOf = ({ name: _n, hint: _h, ...t }: TokenTool & { name?: string; hint?: string }): TokenTool => t

export const sameTool = (a: TokenTool | null, b: TokenTool) => !!a && a.kind === b.kind && a.value === b.value && a.step === b.step && a.text === b.text && a.color === b.color

/** Contador que anda de `step` em `step` (dano): some ao chegar a 0 e nunca apaga com clique duplo. */
export const isAmount = (t: Pick<Token, 'kind' | 'step'>) => t.kind === 'count' && !!t.step

/** Soma `n` em um contador; o de valor (dano) some em 0. */
export const bump = (list: Token[], id: string, n: number): Token[] =>
  list.flatMap((t) => {
    if (t.id !== id) return [t]
    const value = Math.max(0, (t.value ?? 0) + n)
    return isAmount(t) && value === 0 ? [] : [{ ...t, value }]
  })

/** Clique em um marcador que já está na mesa. `tool`: o que está escolhido na caixa (dano sobre dano soma o valor dele). null = nada muda. */
export function clickToken(list: Token[], t: Token, minus: boolean, tool: TokenTool | null): Token[] | null {
  if (t.kind === 'power') return list.map((x) => (x.id === t.id ? { ...x, value: (x.value ?? 0) + (minus ? -1000 : 1000) } : x))
  if (t.kind !== 'count') return null
  if (isAmount(t) && tool && isAmount(tool) && tool.color === t.color) return bump(list, t.id, tool.value ?? 0)
  return bump(list, t.id, (t.step ?? 1) * (minus ? -1 : 1))
}

/** Marcador novo no ponto clicado. Cura sem dano embaixo não põe nada. */
export const placeToken = (list: Token[], tool: TokenTool, at: { x: number; y: number }, id: string): Token[] | null =>
  isAmount(tool) && (tool.value ?? 0) <= 0 ? null : [...list, { ...tool, id, ...at }]
