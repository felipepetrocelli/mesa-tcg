import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * Pilha das janelas abertas: Esc e o Voltar do celular fecham só a de cima, e o Tab não sai dela.
 * O Voltar funciona com uma entrada a mais no histórico do navegador enquanto houver janela aberta.
 */
type Win = { close: () => void; box?: () => HTMLElement | null; esc: boolean }
const open: Win[] = []
let guard = false
/** Voltar pedido por nós (a janela fechou no botão): não fecha mais nada. */
let leaving: string | null = null

const pushGuard = () => {
  if (guard) return
  // Ao tirar a entrada, o navegador devolveria a rolagem de antes, por cima de um botão que acabou de levar a outra parte da tela.
  history.scrollRestoration = 'manual'
  history.pushState({ janela: 1 }, '', location.href)
  guard = true
}
/** Depois de uma mudança: guarda a entrada extra se há janela aberta, tira se não há. */
let idle: ReturnType<typeof setTimeout> | undefined
const settle = () => {
  clearTimeout(idle)
  if (leaving !== null) return
  if (open.length) pushGuard()
  // Tirar a entrada leva um instante: espera um pouco, para não atropelar quem fecha uma janela e já abre outra.
  else if (guard) idle = setTimeout(leave, 1000)
}
const leave = () => {
  guard = false
  leaving = location.href
  history.back()
}

const onPop = () => {
  // O navegador devolve a rolagem depois deste aviso: só volta ao normal passado esse momento.
  setTimeout(() => {
    if (!guard) history.scrollRestoration = 'auto'
  }, 300)
  if (leaving !== null) {
    // A janela pode ter mudado o endereço (sala, torneio): vale o último.
    if (location.href !== leaving) history.replaceState(null, '', leaving)
    leaving = null
    settle()
    return
  }
  if (!guard) return
  guard = false
  // Voltar sem janela aberta, antes de a entrada extra sair: vale para a página.
  if (!open.length) {
    clearTimeout(idle)
    history.back()
    return
  }
  const last = open.length === 1
  open.at(-1)!.close()
  // A janela pode não fechar (pergunta antes de sair) ou haver outra embaixo: a entrada extra volta.
  setTimeout(settle, last ? 100 : 0)
}

const FOCUS = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])'
const onKey = (e: KeyboardEvent) => {
  const top = open.at(-1)
  if (!top) return
  if (e.key === 'Escape') {
    // A carta travada na tela fica por cima e fecha antes.
    if (!top.esc || document.querySelector('.hover-preview.pinned')) return
    e.preventDefault()
    e.stopImmediatePropagation()
    top.close()
    return
  }
  const box = top.box?.()
  if (e.key !== 'Tab' || !box) return
  const items = [...box.querySelectorAll<HTMLElement>(FOCUS)].filter((x) => x.getClientRects().length)
  if (!items.length) return e.preventDefault()
  const at = document.activeElement
  const inside = at instanceof HTMLElement && box.contains(at) && at !== box
  if (e.shiftKey ? !inside || at === items[0] : !inside || at === items.at(-1)) {
    e.preventDefault()
    items.at(e.shiftKey ? -1 : 0)!.focus()
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', onPop)
  window.addEventListener('keydown', onKey, true)
}

/** Enquanto a tela estiver montada (e `on`), Esc e Voltar chamam `close`. Com `box`, o foco entra na janela e volta para onde estava ao fechar. */
export function useWindow(close: () => void, { box, on = true, esc = true }: { box?: RefObject<HTMLElement | null>; on?: boolean; esc?: boolean } = {}) {
  const last = useRef(close)
  useEffect(() => {
    last.current = close
  })
  // Antes de a janela aparecer: em aparelho lento, o Voltar pode vir logo em seguida.
  useLayoutEffect(() => {
    if (!on) return
    const w: Win = { close: () => last.current(), box: box && (() => box.current), esc }
    open.push(w)
    settle()
    const before = document.activeElement
    const el = box?.current
    if (el && !el.contains(before)) el.focus({ preventScroll: true })
    return () => {
      open.splice(open.indexOf(w), 1)
      setTimeout(settle)
      if (el && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [on, esc, box])
}
