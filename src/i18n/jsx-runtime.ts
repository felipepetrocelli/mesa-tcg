/**
 * O React chama estas funções para cada elemento (jsxImportSource no tsconfig e no vite.config).
 * Em português, no PC, são as do próprio React; na tela de toque só troca "clique" por "toque"; em inglês, o texto do elemento passa antes pelo dicionário.
 * translate="no" num elemento deixa o texto dele como está (nome de jogador, mensagem de alguém…).
 */
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime'
import { EN, TOUCH, tr } from './index'

export { Fragment }
export type { JSX } from 'react/jsx-runtime'

type Props = Record<string, unknown>
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label']

/** Textos e números vizinhos são uma frase só ("Faltam ", 3, " cartas"). A quantidade de filhos não muda, para o React não remontar nada. */
export function childrenIn(kids: unknown[], t: (s: string) => string): unknown[] {
  let out: unknown[] | null = null
  for (let i = 0; i < kids.length; i++) {
    if (typeof kids[i] !== 'string' && typeof kids[i] !== 'number') continue
    let j = i
    let text = ''
    for (; j < kids.length; j++) {
      const k = kids[j]
      if (typeof k === 'string' || typeof k === 'number') text += k
      else if (k !== null && k !== undefined && typeof k !== 'boolean') break
    }
    const done = t(text)
    if (done !== text) {
      out ??= [...kids]
      for (let x = i; x < j; x++) out[x] = x === i ? done : null
    }
    i = j
  }
  return out ?? kids
}

function propsIn(type: unknown, props: Props): Props {
  if ((typeof type !== 'string' && type !== Fragment) || props.translate === 'no') return props
  let out: Props | null = null
  const set = (k: string, v: unknown) => {
    if (v !== props[k]) (out ??= { ...props })[k] = v
  }
  if (type !== Fragment) for (const a of ATTRS) if (typeof props[a] === 'string') set(a, tr(props[a]))
  const c = props.children
  if (typeof c === 'string') {
    // <option> sem value usa o próprio texto como valor.
    if (type === 'option' && props.value === undefined) set('value', c)
    set('children', tr(c))
  } else if (Array.isArray(c)) set('children', childrenIn(c, tr))
  return out ?? props
}

export const jsx: typeof reactJsx = EN || TOUCH ? (type, props, key) => reactJsx(type, propsIn(type, props as Props), key) : reactJsx
export const jsxs: typeof reactJsxs = EN || TOUCH ? (type, props, key) => reactJsxs(type, propsIn(type, props as Props), key) : reactJsxs
