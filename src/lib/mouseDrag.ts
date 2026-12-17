/**
 * Arrastar com o mouse sem o arrastar-e-soltar do sistema operacional.
 *
 * No Windows o arrastar nativo do navegador às vezes não entrega o "soltar" (a carta ou a seta seguem o mouse,
 * mas nada acontece ao soltar). Aqui o arraste nativo é cancelado e o jogo mesmo simula os eventos
 * (dragstart, dragenter, dragover, dragleave, drop, dragend) com um DataTransfer próprio, a partir do mouse.
 * Os componentes continuam usando onDragStart/onDragOver/onDrop normalmente.
 * No toque (celular) quem cuida é o polyfill de touch.ts; os eventos dele não são "isTrusted" e passam direto.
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
  d.x = e.clientX
  d.y = e.clientY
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
  // Só o arraste nativo do mouse; os eventos que nós mesmos (ou o polyfill de toque) disparamos passam.
  if (!e.isTrusted || cur || lastPointer !== 'mouse') return
  const src = (e.target as HTMLElement | null)?.closest?.('[draggable="true"]') as HTMLElement | null
  if (!src) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const dt = new DataTransfer()
  const d: Drag = { src, dt, over: null, accepted: false, ghost: null, dx: 0, dy: 0, x: e.clientX, y: e.clientY }
  cur = d
  if (fire(src, 'dragstart', d, e.clientX, e.clientY) || !dt.types.length) {
    cur = null
    return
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
    d.dx = e.clientX - r.left
    d.dy = e.clientY - r.top
  }
  document.body.classList.add('mouse-dragging')
  window.addEventListener('mousemove', move, true)
  window.addEventListener('mouseup', up, true)
  window.addEventListener('keydown', key, true)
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
}
