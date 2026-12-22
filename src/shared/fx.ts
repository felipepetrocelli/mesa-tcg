/**
 * Efeitos visuais do tabuleiro: carta entrando, KO, dano no líder, DON!! anexado, e o "destaque"
 * (janela rápida que mostra ao jogador as cartas que o oponente usou: counter, evento, carta jogada).
 */
import { useLayoutEffect, useRef } from 'react'
import type { Card } from '../features/decks/cards'
import { sfx } from './sfx'
import type { PublicBoard, VCard, VState } from '../features/game/virtual'

export type Flash = { id: number; title: string; cards: { id: string; tag?: string }[]; tone?: 'counter' | 'event' | 'play' | 'trigger' | 'block' | 'ko'; ms?: number }
type FlashIn = Omit<Flash, 'id'>
const subs = new Set<(f: Flash) => void>()
let fid = 0
export function flashCards(f: FlashIn) {
  const x = { ...f, id: ++fid }
  subs.forEach((cb) => cb(x))
}
export function onFlash(cb: (f: Flash) => void) {
  subs.add(cb)
  return () => void subs.delete(cb)
}

export type FxBoard = { field: VCard[]; trash: VCard[]; life: number; hand: number }
export const fxFromState = (s: VState | null | undefined): FxBoard | null =>
  s ? { field: [s.leader, s.stage, ...s.chars].filter(Boolean) as VCard[], trash: s.trash, life: s.life.length, hand: s.hand.length } : null
export const fxFromPublic = (b: PublicBoard | null | undefined): FxBoard | null =>
  b ? { field: [b.leader, b.stage, ...b.chars].filter(Boolean) as VCard[], trash: b.trash, life: b.lifeCount, hand: b.handCount } : null

const find = (uid: string) => document.querySelector<HTMLElement>(`[data-uid="${CSS.escape(uid)}"]`)
function pulse(el: HTMLElement | null, cls: string, ms = 700) {
  if (!el) return
  el.classList.remove(cls)
  void el.offsetWidth
  el.classList.add(cls)
  setTimeout(() => el.classList.remove(cls), ms)
}
function ghost(el: HTMLElement, r: DOMRect, cls: string) {
  const g = el.cloneNode(true) as HTMLElement
  g.removeAttribute('data-uid')
  g.removeAttribute('data-card-id')
  g.className = `${el.className} fx-ghost ${cls}`
  Object.assign(g.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '80', pointerEvents: 'none' })
  document.body.appendChild(g)
  setTimeout(() => g.remove(), 900)
}

/**
 * Compara o tabuleiro com o anterior e anima o que mudou (e toca o som).
 * side "opp": também mostra o destaque das cartas que o oponente jogou e dos eventos que usou.
 * resetKey: quando muda (ex.: trocou o lado na prática solo), só grava sem animar.
 */
export function useBoardFx(b: FxBoard | null, opts: { side: 'me' | 'opp'; byId: Map<string, Card>; who?: string; resetKey?: string | number; off?: boolean }) {
  const prev = useRef<{ b: FxBoard; key?: string | number } | null>(null)
  const els = useRef(new Map<string, { el: HTMLElement; r: DOMRect }>())
  useLayoutEffect(() => {
    const p = prev.current
    const record = () => {
      prev.current = b ? { b, key: opts.resetKey } : null
      const m = new Map<string, { el: HTMLElement; r: DOMRect }>()
      for (const c of b?.field ?? []) {
        const el = find(c.uid)
        if (el) m.set(c.uid, { el, r: el.getBoundingClientRect() })
      }
      els.current = m
    }
    if (!b || !p || p.key !== opts.resetKey || opts.off) return record()
    const before = new Map(p.b.field.map((c) => [c.uid, c]))
    const now = new Map(b.field.map((c) => [c.uid, c]))
    const added = b.field.filter((c) => !before.has(c.uid))
    const removed = p.b.field.filter((c) => !now.has(c.uid))
    // Mudança grande demais (outro jogo, reconectou): não anima.
    if (added.length + removed.length > 6) return record()
    const nm = (id: string) => opts.byId.get(id)?.name ?? id
    const trashIds = new Set(b.trash.map((c) => c.uid))
    const oldTrash = new Set(p.b.trash.map((c) => c.uid))
    for (const c of added) {
      pulse(find(c.uid), 'fx-enter', 800)
      sfx('play')
    }
    if (opts.side === 'opp') {
      const shown = added.filter((c) => opts.byId.get(c.id)?.category !== 'Leader')
      if (shown.length) flashCards({ title: `${opts.who ?? 'Oponente'} jogou ${shown.map((c) => nm(c.id)).join(', ')}`, cards: shown.map((c) => ({ id: c.id })), tone: 'play', ms: 1800 })
    }
    for (const c of removed) {
      const old = els.current.get(c.uid)
      const ko = trashIds.has(c.uid)
      if (old) ghost(old.el, old.r, ko ? 'ko' : 'bounce')
      sfx(ko ? 'ko' : 'bounce')
    }
    // Eventos usados (foram para o lixo sem estar em campo).
    const evs = b.trash.filter((c) => !oldTrash.has(c.uid) && !before.has(c.uid) && opts.byId.get(c.id)?.category === 'Event')
    if (evs.length) {
      sfx('event')
      if (opts.side === 'opp') flashCards({ title: `${opts.who ?? 'Oponente'} usou o evento ${evs.map((c) => nm(c.id)).join(', ')}`, cards: evs.map((c) => ({ id: c.id })), tone: 'event', ms: 2600 })
    }
    for (const c of b.field) {
      const o = before.get(c.uid)
      if (!o) continue
      if ((c.don ?? 0) > (o.don ?? 0)) {
        pulse(find(c.uid), 'fx-don')
        sfx('don')
      }
      if (c.rested && !o.rested) sfx('tap')
      if (!c.rested && o.rested) pulse(find(c.uid), 'fx-ready', 500)
    }
    if (b.life < p.b.life) {
      const leader = b.field.find((c) => opts.byId.get(c.id)?.category === 'Leader')
      if (leader) pulse(find(leader.uid), 'fx-hit', 700)
      sfx('damage')
    } else if (b.life > p.b.life) sfx('life')
    else if (b.hand > p.b.hand && !added.length) sfx('draw')
    record()
  })
}
