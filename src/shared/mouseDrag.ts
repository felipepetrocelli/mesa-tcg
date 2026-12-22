/**
 * Arrastar com o mouse sem o arrastar-e-soltar do sistema operacional.
 *
 * No Windows o arrastar nativo do navegador às vezes não entrega o "soltar" (a carta ou a seta seguem o mouse,
 * mas nada acontece ao soltar). Aqui o arraste nativo é cancelado e o jogo mesmo simula os eventos
 * (dragstart, dragenter, dragover, dragleave, drop, dragend) com um DataTransfer próprio, a partir do mouse.
 * Os componentes continuam usando onDragStart/onDragOver/onDrop normalmente.
 * No toque (celular/tablet) o mesmo sistema vale: segurar a carta ~0,25 s e mover o dedo começa o arraste;
 * mexer o dedo antes disso rola a tela normalmente; segurar parado (sem mover) deixa a carta grande abrir.
 */

type Drag = {
  src: HTMLElement
  dt: DataTransfer
  over: HTMLElement | null
  accepted: boolean
  ghost: HTMLElement | null
  dx: number
  dy: number
  x: number
  y: number
}

let cur: Drag | null = null
let lastPointer = 'mouse'

function fire(el: Element, type: string, d: Drag, x: number, y: number): boolean {
  const ev = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: d.dt })
  el.dispatchEvent(ev)
  return ev.defaultPrevented
}

function under(x: number, y: number): HTMLElement | null {
  return (document.elementFromPoint(x, y) as HTMLElement | null) ?? null
}

let frame = 0

function move(e: MouseEvent) {
  const d = cur
  if (!d) return
  if (!(e.buttons & 1)) return finish(e.clientX, e.clientY, false)
  moveTo(e.clientX, e.clientY)
}

function moveTo(x: number, y: number) {
  const d = cur
  if (!d) return
  d.x = x
  d.y = y
  // A carta segue o mouse na hora; procurar a zona embaixo dele só uma vez por quadro (mouses rápidos mandam centenas de eventos).
  if (d.ghost) d.ghost.style.transform = `translate3d(${d.x - d.dx}px, ${d.y - d.dy}px, 0)`
  if (!frame) frame = requestAnimationFrame(tick)
}

function tick() {
  frame = 0
  const d = cur
  if (!d) return
  fire(d.src, 'drag', d, d.x, d.y)
  const el = under(d.x, d.y)
  if (el !== d.over) {
    if (d.over) fire(d.over, 'dragleave', d, d.x, d.y)
    if (el) fire(el, 'dragenter', d, d.x, d.y)
    d.over = el
  }
  d.accepted = el ? fire(el, 'dragover', d, d.x, d.y) : false
  const cursor = d.accepted ? 'grabbing' : 'no-drop'
  if (document.body.style.cursor !== cursor) document.body.style.cursor = cursor
}

function finish(x: number, y: number, drop: boolean) {
  const d = cur
  if (!d) return
  cur = null
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  window.removeEventListener('mousemove', move, true)
  window.removeEventListener('mouseup', up, true)
  window.removeEventListener('keydown', key, true)
  window.removeEventListener('touchmove', tmove, true)
  window.removeEventListener('touchend', tend, true)
  window.removeEventListener('touchcancel', tcancel, true)
  d.ghost?.remove()
  document.body.classList.remove('mouse-dragging')
  document.body.style.cursor = ''
  const el = under(x, y)
  if (drop && el) {
    // Confere de novo no ponto de soltar (o último dragover pode ter sido em outro lugar).
    if (el !== d.over) {
      if (d.over) fire(d.over, 'dragleave', d, x, y)
      fire(el, 'dragenter', d, x, y)
    }
    if (fire(el, 'dragover', d, x, y)) fire(el, 'drop', d, x, y)
    else fire(el, 'dragleave', d, x, y)
  } else if (d.over) fire(d.over, 'dragleave', d, x, y)
  fire(d.src, 'dragend', d, x, y)
}

function up(e: MouseEvent) {
  if (!cur) return
  e.preventDefault()
  e.stopPropagation()
  finish(e.clientX, e.clientY, true)
  // O clique que vem depois do soltar não deve abrir o menu da carta.
  const eat = (c: MouseEvent) => {
    c.stopPropagation()
    c.preventDefault()
  }
  window.addEventListener('click', eat, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', eat, true), 0)
}

function key(e: KeyboardEvent) {
  if (e.key === 'Escape' && cur) finish(cur.x, cur.y, false)
}

function start(e: DragEvent) {
  // Só o arraste nativo do mouse; os eventos que nós mesmos disparamos passam. No toque o arraste nativo é cancelado (o nosso cuida).
  if (!e.isTrusted || cur) return
  if (lastPointer !== 'mouse') {
    if (lastPointer === 'touch') e.preventDefault()
    return
  }
  const src = (e.target as HTMLElement | null)?.closest?.('[draggable="true"]') as HTMLElement | null
  if (!src) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (!begin(src, e.clientX, e.clientY)) return
  window.addEventListener('mousemove', move, true)
  window.addEventListener('mouseup', up, true)
  window.addEventListener('keydown', key, true)
}

/** Começa o arraste da carta src no ponto (x, y). Devolve false se a carta não quis ser arrastada. */
function begin(src: HTMLElement, x: number, y: number): boolean {
  const dt = new DataTransfer()
  const d: Drag = { src, dt, over: null, accepted: false, ghost: null, dx: 0, dy: 0, x, y }
  cur = d
  if (fire(src, 'dragstart', d, x, y) || !dt.types.length) {
    cur = null
    return false
  }
  // Imagem que segue o mouse: a própria carta (menos no ataque, que mostra a seta).
  if (!dt.types.includes('text/x-atk')) {
    const r = src.getBoundingClientRect()
    const g = src.cloneNode(true) as HTMLElement
    g.classList.remove('can-act', 'sel', 'target', 'atk-hot', 'swap-hot')
    g.classList.add('mouse-ghost')
    for (const n of [g, ...g.querySelectorAll('[data-uid],[data-card-id]')]) {
      n.removeAttribute('data-uid')
      n.removeAttribute('data-card-id')
    }
    g.style.cssText = `position:fixed;left:0;top:0;width:${r.width}px;height:${r.height}px;margin:0;pointer-events:none;z-index:9999;opacity:.85;will-change:transform;transition:none;animation:none;transform:translate3d(${r.left}px,${r.top}px,0)`
    document.body.appendChild(g)
    d.ghost = g
    d.dx = x - r.left
    d.dy = y - r.top
  }
  document.body.classList.add('mouse-dragging')
  return true
}

// ---------- Toque ----------
/** Tempo segurando antes de poder arrastar, e quanto o dedo pode mexer antes disso sem virar rolagem. */
const HOLD_MS = 250
const SLOP = 8
let hold: { src: HTMLElement; id: number; x0: number; y0: number; ready: boolean; timer: number } | null = null

function clearHold() {
  if (hold) clearTimeout(hold.timer)
  hold = null
}

function tstart(e: TouchEvent) {
  if (cur || e.touches.length !== 1) return clearHold()
  const t = e.touches[0]
  const src = (e.target as HTMLElement | null)?.closest?.('[draggable="true"]') as HTMLElement | null
  clearHold()
  if (!src) return
  const h = { src, id: t.identifier, x0: t.clientX, y0: t.clientY, ready: false, timer: 0 }
  h.timer = window.setTimeout(() => (h.ready = true), HOLD_MS)
  hold = h
}

const touchOf = (e: TouchEvent, id: number) => [...e.changedTouches].find((t) => t.identifier === id)

/** Antes do arraste: decide se o dedo está rolando a tela (soltou cedo) ou arrastando a carta (segurou e mexeu). */
function tpre(e: TouchEvent) {
  const h = hold
  if (!h || cur) return
  const t = touchOf(e, h.id)
  if (!t) return
  const far = Math.hypot(t.clientX - h.x0, t.clientY - h.y0) > SLOP
  if (!far) {
    if (h.ready) e.preventDefault() // segurando: a tela não rola
    return
  }
  if (!h.ready) return clearHold() // mexeu cedo: é rolagem
  e.preventDefault()
  clearHold()
  touchId = h.id
  if (!begin(h.src, h.x0, h.y0)) return
  window.addEventListener('touchmove', tmove, { capture: true, passive: false })
  window.addEventListener('touchend', tend, { capture: true, passive: false })
  window.addEventListener('touchcancel', tcancel, true)
  moveTo(t.clientX, t.clientY)
}

let touchId = -1
function tmove(e: TouchEvent) {
  if (!cur) return
  const t = [...e.touches].find((x) => x.identifier === touchId) ?? e.touches[0]
  if (!t) return
  e.preventDefault()
  moveTo(t.clientX, t.clientY)
}

function tend(e: TouchEvent) {
  if (!cur) return
  e.preventDefault() // sem o clique que o navegador simula depois do toque
  const t = [...e.changedTouches].find((x) => x.identifier === touchId) ?? e.changedTouches[0]
  finish(t?.clientX ?? cur.x, t?.clientY ?? cur.y, true)
}

function tcancel() {
  if (cur) finish(cur.x, cur.y, false)
}

export function enableMouseDrag() {
  if (typeof window === 'undefined' || typeof DataTransfer === 'undefined') return
  try {
    new DragEvent('dragover', { dataTransfer: new DataTransfer() })
  } catch {
    return // navegador sem DataTransfer construível: fica o arrastar nativo.
  }
  window.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType), true)
  document.addEventListener('dragstart', start, true)
  window.addEventListener(
    'touchstart',
    (e) => {
      lastPointer = 'touch'
      tstart(e)
    },
    { capture: true, passive: true },
  )
  window.addEventListener('touchmove', tpre, { capture: true, passive: false })
  window.addEventListener('touchend', clearHold, true)
  window.addEventListener('touchcancel', clearHold, true)
  // Durante o arraste com o dedo, o "segurar" não abre a carta grande nem o menu do navegador.
  window.addEventListener('contextmenu', (e) => cur && e.preventDefault(), true)
}
