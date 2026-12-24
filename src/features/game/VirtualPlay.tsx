import { Icon } from '../../shared/Icon'
import { ZoneBtns } from './ZoneBtns'
import type { Look } from '../../../shared/look'
import '../profile/look.css'
import { parseEffect } from './effects'
import { playCost, tagDiscount } from './contFx'
import { DeckOptions } from '../decks/DeckOptions'
import { useEffect, useState } from 'react'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import {
  attachDon,
  draw,
  leaveField,
  mapCard,
  moveTo,
  noteEv,
  mulligan,
  newGame,
  shuffle,
  setLifeUp,
  startGame,
  takeLife,
  type PublicBoard,
  type VCard,
  type VState,
  type Zone,
} from './virtual'
import { CardImg } from '../../shared/CardImg'
import { usePreloadCards } from './preloadCards'
import { Movable } from '../../shared/Movable'
import { fxFromPublic, fxFromState, useBoardFx } from '../../shared/fx'
import { formatIssues, getFormat, FORMAT_NAME } from './formats'
import { cantAttack, MAX_CHARS, hasKeyword, hasKw, playBan, powerOf, validateDeck } from './rules'

type Where = 'hand' | 'chars' | 'stage' | 'leader' | 'trash' | 'deck' | 'life'

export function zoneOf(s: VState, uid: string): Where | null {
  if (s.leader?.uid === uid) return 'leader'
  if (s.stage?.uid === uid) return 'stage'
  if (s.chars.some((c) => c.uid === uid)) return 'chars'
  if (s.hand.some((c) => c.uid === uid)) return 'hand'
  if (s.trash.some((c) => c.uid === uid)) return 'trash'
  if (s.deck.some((c) => c.uid === uid)) return 'deck'
  if (s.life.some((c) => c.uid === uid)) return 'life'
  return null
}

function findCard(s: VState, uid: string): VCard | null {
  for (const c of [s.leader, s.stage, ...s.chars, ...s.hand, ...s.trash, ...s.deck, ...s.life]) if (c?.uid === uid) return c
  return null
}

/** Ação: novo estado + texto do registro (público = o oponente também vê). */
export type Act = (next: VState, log?: { text: string; public?: boolean }) => void

type Props = {
  /** Meu tapete e verso das cartas. */
  look?: Look
  /** Efeitos visuais: muda quando o tabuleiro é de outro jogador (prática solo, trocar lado). */
  fxKey?: string | number
  state: VState | null
  act: Act
  reset: (s: VState | null) => void
  byId: Map<string, Card>
  decks: Deck[]
  deckIdx: number
  setDeckIdx: (i: number) => void
  onOpenDecks: () => void
  onFocus: (c: Card) => void
  onReveal: (c: Card, quiet?: boolean, toHand?: 'deck' | 'trash') => void
  /** Partida valendo: "Desistir" no lugar de "Nova partida". */
  onConcede?: () => void
  onUndo?: () => void
  /** Turno atual (número) e se é a minha vez. */
  turnNo: number
  myTurn: boolean
  /** Texto do efeito de cada carta (para palavras-chave como [Blocker] e [Rush]). */
  effects: Map<string, string | null>
  onAttack: (attacker: VCard) => void
  /** Arrastar um atacante até o alvo: começa (carta) e termina (null) o arraste. */
  onAttackDrag?: (attacker: VCard | null) => void
  attacking: boolean
  /** Ainda não pode embaralhar (ex.: primeiro os dados decidem quem começa). */
  startLock?: string
  /** Há uma batalha em andamento (escolher alvo não conta: arrastar de novo troca o atacante). */
  inBattle?: boolean
  /** Controles extras à direita da mão (turno e marcadores). */
  handExtra?: React.ReactNode
  /** Nome e relógio de quem joga, na ponta da mão. */
  nameTag?: React.ReactNode
  /** Abre a janela de efeitos da carta (ex.: [Activate: Main]). */
  onEffect?: (c: VCard) => void
  /** Botão ✨ na carta: só os efeitos que o jogador ativa. */
  onActivate?: (c: VCard) => void
  /** Oponente também é digital: a janela mostra só jogadas válidas (o resto fica em "⋯ Manual"). */
  strict?: boolean
}

/** Momentos em que o próprio jogador decide ativar o efeito da carta em campo. */
export const FX_TIMINGS = ['activateMain', 'main', 'oppAttack'] as const satisfies readonly string[]

type HandSort = 'orig' | 'custo' | 'tipo'
const SORTS: HandSort[] = ['orig', 'custo', 'tipo']
const SORT_NAME: Record<HandSort, string> = { orig: 'Ordem: chegada', custo: 'Ordem: custo', tipo: 'Ordem: tipo' }
const CAT_ORDER = ['Character', 'Event', 'Stage', '']

/** Uma carta do tabuleiro virtual. */
// Imagem do arraste de ataque: uma mira pequena (um elemento de verdade na página;
// imagem invisível ou ainda não carregada faz o Windows mostrar a carta ou cancelar o soltar).
function atkGhost(): HTMLElement {
  let el = document.getElementById('atk-ghost')
  if (!el) {
    el = document.createElement('div')
    el.id = 'atk-ghost'
    el.textContent = '⚔'
    el.style.cssText = 'position:fixed;top:-200px;left:-200px;width:28px;height:28px;border-radius:50%;background:#e8452f;color:#fff;font:16px/28px sans-serif;text-align:center;pointer-events:none;z-index:-1'
    document.body.appendChild(el)
  }
  return el
}

export function VCardView({
  c,
  card,
  selected,
  onClick,
  small,
  power,
  target,
  drag,
  onDoubleClick,
  onEffect,
  onDonDrop,
  onCardDrop,
  canAct,
  onAtkStart,
  onAtkEnd,
  onAtkDrop,
}: {
  /** Arrastar esta carta para atacar (começa a escolha do alvo). */
  onAtkStart?: () => void
  onAtkEnd?: () => void
  /** Soltar um atacante arrastado em cima desta carta (do oponente): ataca ela. */
  onAtkDrop?: () => void
  /** Destaque: a carta tem uma ação possível agora (jogar, atacar, ativar efeito). */
  canAct?: boolean
  /** Soltar um DON!! ativo arrastado sobre a carta: anexa. */
  onDonDrop?: () => void
  /** Soltar outra carta em cima desta (campo cheio: troca, esta vai para o lixo). */
  onCardDrop?: (uid: string) => void
  /** Botão ✨ na carta: usar um efeito ativável dela. */
  onEffect?: () => void
  drag?: boolean
  onDoubleClick?: () => void
  c: VCard
  card?: Card
  selected?: boolean
  onClick?: () => void
  small?: boolean
  power?: number
  target?: boolean
}) {
  return (
    <button data-card-id={c.id} data-uid={c.uid} onDoubleClick={onDoubleClick} className={`vp-card ${c.rested ? 'rested' : ''} ${selected ? 'sel' : ''} ${small ? 'sm' : ''} ${target ? 'target' : ''} ${canAct ? 'can-act' : ''}`} onClick={onClick}
      title={card ? `${card.name} · ${c.id}` : c.id}
      draggable={drag || !!onAtkStart}
      onDragStart={drag || onAtkStart ? (e) => {
        // Carta que pode atacar: arrastar = seta de ataque, nunca mover a carta.
        if (drag && !onAtkStart) e.dataTransfer.setData('text/x-uid', c.uid)
        if (onAtkStart) {
          e.dataTransfer.setData('text/x-atk', c.uid)
          // A seta (DragArrow) mostra o ataque: sem a imagem fantasma da carta.
          e.dataTransfer.setDragImage(atkGhost(), 14, 14)
          onAtkStart()
        }
        e.dataTransfer.effectAllowed = 'move'
      } : undefined}
      onDragEnd={onAtkEnd}
      onDragOver={onDonDrop || onCardDrop || onAtkDrop ? (e) => {
        if (onAtkDrop && e.dataTransfer.types.includes('text/x-atk')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('atk-hot') }
        else if (onDonDrop && e.dataTransfer.types.includes('text/x-don')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('don-hot') }
        else if (onCardDrop && e.dataTransfer.types.includes('text/x-uid')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add('swap-hot') }
      } : undefined}
      onDragLeave={onDonDrop || onCardDrop || onAtkDrop ? (e) => e.currentTarget.classList.remove('don-hot', 'swap-hot', 'atk-hot') : undefined}
      onDrop={onDonDrop || onCardDrop || onAtkDrop ? (e) => {
        e.currentTarget.classList.remove('don-hot', 'swap-hot', 'atk-hot')
        if (onAtkDrop && e.dataTransfer.types.includes('text/x-atk')) { e.preventDefault(); e.stopPropagation(); onAtkDrop() }
        else if (onDonDrop && e.dataTransfer.types.includes('text/x-don')) { e.preventDefault(); e.stopPropagation(); onDonDrop() }
        else if (onCardDrop && e.dataTransfer.types.includes('text/x-uid')) {
          const u = e.dataTransfer.getData('text/x-uid')
          if (u && u !== c.uid) { e.preventDefault(); e.stopPropagation(); onCardDrop(u) }
        }
      } : undefined}
    >
      <CardImg id={c.id} alt={card?.name ?? c.id} card={card} className="vc-img" />
      {!!c.don && <span className="vc-don">+{c.don} DON</span>}
      {!!((c.cm ?? 0) + (c.cc ?? 0)) && (
        <span className={`vc-cost ${(c.cm ?? 0) + (c.cc ?? 0) < 0 ? 'neg' : ''}`} title="Custo mudado por efeito">
          custo {Math.max(0, (card?.cost ?? 0) + (c.cm ?? 0) + (c.cc ?? 0))}
        </span>
      )}
      {(!!c.tags?.length || !!c.cnt || !!c.ck?.length) && (
        <span className="vc-tags">
          {c.ck?.map((k) => (
            <span key={k} className="vc-tag kw" title="Ganha por efeito contínuo da carta">
              {k}
            </span>
          ))}
          {!!c.cnt && (
            <span className="vc-tag cnt" data-tag="-1" title="Contador (clique para diminuir)">
              {c.cnt}
            </span>
          )}
          {c.tags?.map((t, i) => (
            <span key={i} className={`vc-tag ${t.t ? 'txt' : 'chip'}`} data-tag={i} style={t.c ? { background: t.c } : undefined} title="Clique para tirar">
              {t.t ?? ''}
            </span>
          ))}
        </span>
      )}
      {onEffect && (
        <span
          className="vc-fx"
          role="button"
          title="Usar efeito desta carta"
          onClick={(e) => {
            e.stopPropagation()
            onEffect()
          }}
        >
          <Icon name="bolt" size={16} /> Ativar
        </span>
      )}
      {power != null && <span className={`vc-pow ${power !== (card?.power ?? 0) ? 'mod' : ''}`}>{power}{!!card?.power && power !== card.power && <small>{power > card.power ? '+' : '−'}{Math.abs(power - card.power)}</small>}</span>}
    </button>
  )
}

/** Pilha de vida (cartas viradas, sobrepostas). */
/** Pilha da vida (de baixo para cima). up[i] = id da carta virada para cima; onFlip vira a carta i (só nas suas). */
/** Qual mesa escreveu --hand-h por último. */
let handOwner: object | null = null

export function LifeStack({ n, up, byId, onFlip }: { n: number; up?: (string | null)[]; byId?: Map<string, Card>; onFlip?: (i: number) => void }) {
  return (
    <div className="life-stack" style={{ height: `calc(var(--cw) * 0.66 + ${Math.max(0, n - 1)} * var(--cw) * 0.12)` }}>
      {Array.from({ length: n }, (_, i) => {
        const id = up?.[i] ?? null
        const name = id ? (byId?.get(id)?.name ?? id) : ''
        const pos = i === n - 1 ? 'de cima' : i === 0 ? 'de baixo' : `${n - i}ª de cima`
        const title = id ? `${name} (virada para cima, ${pos})` : onFlip ? `Vida ${pos}: dois cliques para virar para cima (o oponente vê)` : undefined
        const style = { top: `calc(${i} * var(--cw) * 0.12)` }
        const inner = id ? <CardImg id={id} alt={name} className="life-up-img" /> : null
        return onFlip ? (
          <button key={i} type="button" className={`life-card${id ? ' up' : ''}`} style={style} title={title} data-card-id={id ?? undefined} onDoubleClick={() => onFlip(i)}>
            {inner}
          </button>
        ) : (
          <span key={i} className={`life-card${id ? ' up' : ''}`} style={style} title={title} data-card-id={id ?? undefined}>
            {inner}
          </span>
        )
      })}
      <b className={`life-n${n <= 1 ? ' low' : ''}`}>{n}</b>
    </div>
  )
}

/** Tapete e verso do jogador: as regras de look.css valem para tudo que está dentro da mesa. */
const lookAttrs = (l?: Look) => ({ 'data-mat': l?.mat || undefined, 'data-back': l?.back || undefined })

export function CardBack({ n, label }: { n: number; label: string }) {
  return (
    <div className="vback">
      <span className="vb-n">{n}</span>
      <span className="vb-l">{label}</span>
    </div>
  )
}

export function VirtualPlay({ state: s, act, reset, byId, decks, deckIdx, setDeckIdx, onOpenDecks, onFocus, onReveal, onUndo, onConcede, turnNo, myTurn, effects, onAttack, onAttackDrag, attacking, inBattle, startLock, handExtra, nameTag, onEffect, onActivate, strict, fxKey, look }: Props) {
  usePreloadCards(s)
  const [warn, setWarn] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [donNote, setDonNote] = useState<{ name: string; n: number; text: string } | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  // Avisos somem sozinhos depois de alguns segundos.
  useEffect(() => {
    if (!warn) return
    const t = setTimeout(() => setWarn(null), 5000)
    return () => clearTimeout(t)
  }, [warn])

  // Esc fecha a seleção e a janela do deck/lixo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setSel(null)
      setView(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // Altura real da barra da mão (no celular ela fica fixa embaixo): a mesa ganha esse espaço para rolar até o fim.
  const [handEl, handRef] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = handEl
    if (!el || typeof ResizeObserver === 'undefined') return
    // Mais de uma mesa pode existir por um instante (troca de tela): só quem escreveu por último apaga.
    const me = {}
    const set = () => {
      handOwner = me
      document.documentElement.style.setProperty('--hand-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (handOwner === me) document.documentElement.style.removeProperty('--hand-h')
    }
  }, [handEl])
  const [handMin, setHandMinState] = useState(() => localStorage.getItem('mesa.handMin') === '1')
  const setHandMin = (f: (m: boolean) => boolean) =>
    setHandMinState((m) => {
      const n = f(m)
      localStorage.setItem('mesa.handMin', n ? '1' : '0')
      return n
    })
  // Ordem da mão: como chegou, por custo ou por tipo (lembrada no navegador).
  const [handSort, setHandSort] = useState<HandSort>(() => (localStorage.getItem('mesa.handSort') as HandSort | null) ?? 'orig')
  const cycleSort = () =>
    setHandSort((h) => {
      const n = SORTS[(SORTS.indexOf(h) + 1) % SORTS.length]
      localStorage.setItem('mesa.handSort', n)
      return n
    })
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      if ((e.key === 'o' || e.key === 'O') && !e.ctrlKey && !e.metaKey && !e.altKey) cycleSort()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const [view, setView] = useState<'trash' | 'deck' | null>(null)
  /** Campo cheio: carta que quer entrar; o jogador escolhe qual Personagem vai para o lixo. */
  const [swap, setSwap] = useState<{ uid: string } | null>(null)
  /** Cartas do deck que estou olhando (busca no topo). null = deck inteiro. */
  const [looked, setLooked] = useState<string[] | null>(null)

  useBoardFx(fxFromState(s), { side: 'me', byId, resetKey: fxKey })
  if (!s) {
    const d = decks[deckIdx] ?? decks[0]
    const errs = d && byId.size ? validateDeck(d, byId) : []
    const fmt = getFormat()
    const fmtWarn = d && byId.size && !errs.length && !d.sealed ? formatIssues(d, byId, fmt) : []
    return (
      <div className="panel vplay vp-prep">
        {d?.leader && <CardImg key={d.leader} id={d.leader} alt="" className="prep-leader" card={byId.get(d.leader)} />}
        <div className="prep-main">
        <h2>Seu deck virtual</h2>
        {decks.length === 0 ? (
          <p className="muted">Você ainda não tem decks. Monte um ou cole a lista de um deck.</p>
        ) : (
          <div className="row">
            <select value={decks[deckIdx] ? deckIdx : 0} onChange={(e) => setDeckIdx(Number(e.target.value))}>
              <DeckOptions decks={decks} />
            </select>
            <button
              className="primary"
              disabled={!d || errs.length > 0 || !!startLock}
              title={startLock}
              onClick={() => d && act(newGame(d), { text: `embaralhou o deck "${d.name}" e comprou 5 cartas.`, public: true })}
            >
              Embaralhar e comprar 5
            </button>
            {startLock && <span className="small muted">{startLock}</span>}
          </div>
        )}
        {errs.length > 0 && (
          <div className="rule-errs">
            <strong>Esse deck não segue as regras:</strong>
            <ul>
              {errs.slice(0, 6).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <span className="muted small">Ajuste em "Meus decks".</span>
          </div>
        )}
        {fmtWarn.length > 0 && (
          <div className="vp-format-warn">
            <Icon name="report" size={16} /> Fora do formato {FORMAT_NAME[fmt]} (dá para jogar se o oponente concordar):
            <ul>
              {fmtWarn.slice(0, 4).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <button className="prep-decks" onClick={onOpenDecks}>Meus decks</button>
        </div>
      </div>
    )
  }

  const name = (c: VCard | null | undefined) => (c ? (byId.get(c.id)?.name ?? c.id) : '')
  const leaderCard = s.leader ? byId.get(s.leader.id) : undefined
  const leaderLife = leaderCard?.cost ?? 5
  const selCard = sel ? findCard(s, sel) : null
  const selZone = sel ? zoneOf(s, sel) : null
  const pick = (c: VCard) => {
    setManual(false)
    setSel(c.uid === sel ? null : c.uid)
    const card = byId.get(c.id)
    if (card) onFocus(card)
  }

  const sortedHand =
    handSort === 'orig'
      ? s.hand
      : [...s.hand].sort((a, b) => {
          const ca = byId.get(a.id)
          const cb = byId.get(b.id)
          if (handSort === 'tipo') {
            const d = CAT_ORDER.indexOf(ca?.category ?? '') - CAT_ORDER.indexOf(cb?.category ?? '')
            if (d) return d
          }
          return (ca?.cost ?? 0) - (cb?.cost ?? 0) || (ca?.name ?? '').localeCompare(cb?.name ?? '')
        })
  /** Duplo clique na mão: joga a carta no lugar certo (Personagem, Estágio ou evento). */
  const playQuick = (c: VCard) => {
    const cat = byId.get(c.id)?.category
    const zone: Zone | null = cat === 'Character' ? 'chars' : cat === 'Stage' ? 'stage' : cat === 'Event' ? 'trash' : null
    if (zone) move(zone, c.uid)
  }
  const ZONE_NAME: Record<Zone, string> = {
    hand: 'para a mão',
    chars: 'como Personagem',
    stage: 'no Estágio',
    trash: 'no lixo',
    deckTop: 'no topo do deck',
    deckBottom: 'no fundo do deck',
    life: 'na vida',
    leader: '',
  }
  const move = (zone: Zone, uid: string | null = sel, swapOut?: string) => {
    // Campo cheio: a carta que sai vai para o lixo antes (regra: o 6º Personagem substitui um do campo).
    const s0 = s
    const st = swapOut ? moveTo(s0, swapOut, 'trash') : s0
    const pre = swapOut ? `mandou ${name(findCard(s0, swapOut))} para o lixo (campo cheio) e ` : ''
    const actX: typeof act = (n, log) => act(n, log && { ...log, text: pre + log.text })
    const selCard = uid ? findCard(st, uid) : null
    const selZone = uid ? zoneOf(st, uid) : null
    if (!selCard || !selZone) return
    if (selZone === zone) return
    if (zone === 'chars' && st.chars.length >= MAX_CHARS) return setSwap({ uid: selCard.uid })
    const from = selZone
    const hidden = (from === 'hand' || from === 'deck' || from === 'life') && (zone === 'hand' || zone === 'deckTop' || zone === 'deckBottom' || zone === 'life')
    const n = name(selCard)
    let text: string
    if (from === 'trash' && zone === 'hand') {
      // Carta que volta do lixo para a mão: o oponente vê qual foi.
      actX(moveTo(st, selCard.uid, zone), { text: `pegou ${n} do lixo para a mão.`, public: true })
      const card = byId.get(selCard.id)
      if (card) onReveal(card, true, 'trash')
      setSel(null)
      return
    }
    if (from === 'deck' && zone === 'hand') {
      // Carta buscada no deck vai para a mão revelada ao oponente.
      text = `adicionou ${n} do deck à mão (revelada).`
      actX(moveTo(st, selCard.uid, zone), { text, public: true })
      const card = byId.get(selCard.id)
      if (card) onReveal(card, true, 'deck')
      setSel(null)
      return
    }
    if (from === 'hand' && (zone === 'chars' || zone === 'stage' || zone === 'trash')) {
      // Jogar da mão segue as regras: só no seu turno, paga o custo com DON!! ativos, até 5 personagens.
      const card = byId.get(selCard.id)
      const cat = card?.category
      const cost = card ? playCost(card, st, byId, effects) : 0
      if (zone === 'trash' && cat !== 'Event') {
        actX(moveTo(st, selCard.uid, 'trash'), { text: `descartou ${n}.`, public: true })
        setSel(null)
        return
      }
      if (zone === 'chars' && cat !== 'Character') return setWarn(`${n} não é um Personagem.`)
      if (zone === 'stage' && cat !== 'Stage') return setWarn(`${n} não é um Estágio.`)
      const counterEvent = cat === 'Event' && hasKeyword(effects.get(selCard.id), 'Counter')
      if (!myTurn && !counterEvent) return setWarn('Você só pode jogar cartas no seu turno (no turno do oponente, só eventos [Counter]).')
      const ban = zone === 'trash' && counterEvent ? null : playBan(st, card)
      if (ban) return setWarn(ban)
      if (cost > st.donActive) return setWarn(`${n} custa ${cost} DON!! e você tem ${st.donActive} ativos.`)
      let next = moveTo({ ...st, donActive: st.donActive - cost, donRested: st.donRested + cost }, selCard.uid, zone)
      if (zone === 'chars') next = mapCard(next, selCard.uid, (c) => ({ ...c, playedTurn: turnNo }))
      // Desconto de "a próxima vez que jogar…" foi usado: a etiqueta sai.
      const td = card && zone === 'chars' ? tagDiscount(card, st) : null
      if (td) next = mapCard(next, td.uid, (c) => ({ ...c, tags: (c.tags ?? []).filter((t) => t.t !== td.text) }))
      if (zone === 'stage') next = mapCard(next, selCard.uid, (c) => ({ ...c, playedTurn: turnNo }))
      // Evento usado: as reações ("When you activate an Event") veem pelo registro.
      if (zone === 'trash') next = noteEv(next, { op: 'event', by: 'mine', uid: selCard.uid, id: selCard.id })
      setWarn(null)
      actX(next, { text: zone === 'trash' ? `usou o evento ${n} (pagou ${cost} DON!!).` : `jogou ${n} ${ZONE_NAME[zone]} (pagou ${cost} DON!!).`, public: true })
      if (zone === 'trash') {
        if (card) onReveal(card, true)
        setSel(null)
      }
      return
    }
    if (false) text = ''
    else if (zone === 'trash' && (from === 'chars' || from === 'stage')) text = `${n} foi para o lixo (KO).`
    else if (zone === 'trash' && from === 'hand') text = `usou/descartou ${n} (lixo).`
    else if (hidden) text = `moveu uma carta ${from === 'hand' ? 'da mão' : from === 'deck' ? 'do deck' : 'da vida'} ${ZONE_NAME[zone]}.`
    else text = `colocou ${n} ${ZONE_NAME[zone]}.`
    // Personagem arrastado do campo para o lixo: conta como K.O. (é o que o jogador está dizendo).
    const moved = zone === 'trash' && from === 'chars' ? leaveField(st, selCard.uid, 'ko', 'opp') : moveTo(st, selCard.uid, zone)
    actX(moved, { text, public: true })
    if (zone !== 'chars' && zone !== 'stage') setSel(null)
  }
  /** Escolheu para onde a carta vai: faz o movimento e fecha a janela de ações. */
  const moveAndClose = (zone: Zone) => {
    move(zone)
    setSel(null)
  }
  // Arrastar e soltar: a carta vai para a zona onde for solta (mesmas regras do clique).
  const drop = (zone: Zone) => ({
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('text/x-uid')) {
        e.preventDefault()
        e.currentTarget.classList.add('drop-hot')
      }
    },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('drop-hot'),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      e.currentTarget.classList.remove('drop-hot')
      const uid = e.dataTransfer.getData('text/x-uid')
      if (uid) move(zone, uid)
    },
  })
  const toggleRest = () => {
    if (!selCard) return
    act(
      mapCard(s, selCard.uid, (c) => ({ ...c, rested: !c.rested })),
      { text: `${selCard.rested ? 'desvirou' : 'descansou'} ${name(selCard)}.`, public: true },
    )
  }
  const giveDon = (c: VCard) => {
    if (!myTurn) return setWarn('DON!! só pode ser dado no seu turno.')
    if (!s.donActive) return setWarn('Você não tem DON!! ativo.')
    const n = (c.don ?? 0) + 1
    act(attachDon(s, c.uid), { text: `deu +1 DON!! para ${name(c)} (${n} anexado${n > 1 ? 's' : ''}).`, public: true })
    // Efeitos que dependem de DON!! anexado: "[DON!! xN] ..." e "quando receber DON!!".
    const eff = effects.get(c.id) ?? ''
    const notes: string[] = []
    for (const m of eff.matchAll(/\[DON!! x(\d+)\]([^[]*(?:\[(?!DON!!)[^\]]*\][^[]*)*)/g)) if (Number(m[1]) === n) notes.push(m[0].trim())
    for (const m of eff.matchAll(/[^.]*DON!! cards? (?:is|are) given[^.]*\./gi)) notes.push(m[0].trim())
    if (notes.length) setDonNote({ name: name(c), n, text: notes.join(' ') })
  }
  const donOn = () => selCard && giveDon(selCard)
  const boost = (d: number) =>
    selCard &&
    act(mapCard(s, selCard.uid, (c) => ({ ...c, boost: (c.boost ?? 0) + d })), {
      text: `${d > 0 ? '+' : '−'}${Math.abs(d)} de poder em ${name(selCard)} até o fim do turno (efeito).`,
      public: true,
    })
  const firstTurns = turnNo <= 2
  const canAttack = (c: VCard, zone: string | null) => {
    if (zone !== 'leader' && zone !== 'chars') return 'Só Líder e Personagens atacam.'
    if (!myTurn) return 'Só no seu turno.'
    if (firstTurns) return 'Ninguém ataca no primeiro turno de cada jogador.'
    if (c.rested) return 'A carta está descansada.'
    if (cantAttack(c)) return 'Um efeito impede esta carta de atacar.'
    if (zone === 'chars' && c.playedTurn === turnNo && !hasKw(c, effects.get(c.id), 'Rush', 'Rush: Character')) return 'Entrou neste turno (só ataca com [Rush]).'
    return null
  }
  const donOff = () =>
    selCard &&
    selCard.don &&
    act({ ...mapCard(s, selCard.uid, (c) => ({ ...c, don: (c.don ?? 1) - 1 })), donRested: s.donRested + 1 }, { text: `tirou 1 DON!! de ${name(selCard)}.`, public: true })

  /** Carta em campo com efeito que o jogador ativa ([Activate: Main], [Main] de Estágio, no ataque do oponente): botão ✨. */
  const fxFor = (c: VCard) => {
    if (!onActivate) return undefined
    const segs = parseEffect(effects.get(c.id)).filter(
      (g) => (FX_TIMINGS as readonly string[]).includes(g.timing) && (!g.don || (c.don ?? 0) >= g.don) && !(c.opt === turnNo && /\[Once Per Turn\]/.test(g.text)),
    )
    return segs.length ? () => onActivate(c) : undefined
  }
  /** Borda de destaque: o que dá para fazer agora (jogar da mão, atacar, ativar efeito). */
  const canActHand = (c: VCard) => {
    if (!s.started || !myTurn) return false
    const card = byId.get(c.id)
    if (!card || playCost(card, s, byId, effects) > s.donActive || playBan(s, card)) return false
    if (card.category === 'Character' || card.category === 'Stage') return true
    return card.category === 'Event' && parseEffect(effects.get(c.id)).some((g) => g.timing === 'main')
  }
  const atkDrag = (c: VCard, zone: 'leader' | 'chars') =>
    onAttackDrag && s.started && !inBattle && !canAttack(c, zone) ? { onAtkStart: () => onAttackDrag(c), onAtkEnd: () => onAttackDrag(null) } : {}
  const canActField = (c: VCard, zone: 'leader' | 'chars' | 'stage') =>
    s.started && myTurn && !attacking && ((zone !== 'stage' && !canAttack(c, zone)) || !!fxFor(c))
  const startDisabled = s.started
  const attachedTotal = [s.leader, s.stage, ...s.chars].reduce((a, c) => a + (c?.don ?? 0), 0)

  const viewing = view === 'trash' ? [...s.trash].reverse() : view === 'deck' ? (looked ? s.deck.filter((c) => looked.includes(c.uid)) : s.deck) : []
  const lookTop = (n: number) => {
    const k = Math.min(n, s.deck.length)
    setLooked(s.deck.slice(0, k).map((c) => c.uid))
    setView('deck')
    act(s, { text: `olhou ${k} carta${k > 1 ? 's' : ''} do topo do deck.`, public: true })
  }
  const restToBottom = () => {
    const rest = viewing.map((c) => c.uid)
    if (!rest.length) return
    const keep = s.deck.filter((c) => !rest.includes(c.uid))
    act({ ...s, deck: [...keep, ...viewing] }, { text: `colocou ${rest.length} carta${rest.length > 1 ? 's' : ''} no fundo do deck.`, public: true })
    setView(null)
    setSel(null)
  }

  const restToTrash = () => {
    const rest = viewing.map((c) => c.uid)
    if (!rest.length) return
    const keep = s.deck.filter((c) => !rest.includes(c.uid))
    const names = viewing.map((c) => byId.get(c.id)?.name ?? c.id).join(', ')
    act({ ...s, deck: keep, trash: [...s.trash, ...viewing.map((c) => ({ uid: c.uid, id: c.id }))] }, { text: `mandou ${rest.length} carta${rest.length > 1 ? 's' : ''} do topo do deck para o lixo: ${names}.`, public: true })
    setView(null)
    setSel(null)
  }

  return (
    <div className="panel vplay" {...lookAttrs(look)}>

      {!s.started && (
        <Movable id="avisos" className="vplay-setup">
          <span>Mão inicial ({s.hand.length} cartas).</span>
          <button
            disabled={s.mulliganUsed}
            onClick={() => act(mulligan(s), { text: 'fez mulligan (trocou a mão inicial).', public: true })}
          >
            {s.mulliganUsed ? 'Mulligan já usado' : 'Mulligan (trocar mão)'}
          </button>
          <button
            className="primary"
            disabled={startDisabled}
            onClick={() => act(startGame(s, leaderLife), { text: `manteve a mão e colocou ${leaderLife} vidas.`, public: true })}
          >
            Manter mão e colocar {leaderLife} vidas
          </button>
        </Movable>
      )}

      <div className="mat mine">
        <div className="area a-life" {...drop('life')}>
          <span className="a-label">Vida · {s.life.length}</span>
          <LifeStack
            n={s.life.length}
            up={s.life.map((c) => (c.up ? c.id : null))}
            byId={byId}
            onFlip={(i) => {
              const c = s.life[i]
              const nm = byId.get(c.id)?.name ?? c.id
              act(setLifeUp(s, c.uid, !c.up), { text: c.up ? 'virou 1 carta da vida para baixo.' : `virou ${nm} da vida para cima.`, public: true })
            }}
          />
          <ZoneBtns
            title="Vida"
            main={
              <button className="mini" disabled={!s.life.length} title="Tomar dano: a carta de cima da vida vai para a mão" onClick={() => act(takeLife(s), { text: `tomou 1 de dano (vida ${s.life.length} → ${s.life.length - 1}).`, public: true })}>
                Dano
              </button>
            }
          >
            <button className="mini" disabled={!s.life.length} title="Carta de cima da vida vai para o lixo" onClick={() => act(moveTo(s, s.life[s.life.length - 1].uid, 'trash'), { text: 'mandou 1 vida para o lixo.', public: true })}>
              → lixo
            </button>
            <button className="mini" disabled={!s.deck.length} title="Topo do deck vai para a vida" onClick={() => act(moveTo(s, s.deck[0].uid, 'life'), { text: 'adicionou o topo do deck à vida.', public: true })}>
              + vida
            </button>
          </ZoneBtns>
        </div>
        <div className="area a-chars" {...drop('chars')}>
          <span className="a-label">Personagens · {s.chars.length}/5</span>
          <div className="a-cards">
            {s.chars.map((c) => (
              <VCardView key={c.uid} drag c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} canAct={canActField(c, 'chars')} {...atkDrag(c, 'chars')} power={powerOf(c, byId.get(c.id), myTurn)} onEffect={fxFor(c)} onDonDrop={() => giveDon(c)} onCardDrop={(u) => zoneOf(s, u) !== 'chars' && move('chars', u, s.chars.length >= MAX_CHARS ? c.uid : undefined)} />
            ))}
            <EmptySlots n={s.chars.length} />
          </div>
        </div>
        <div className="area a-leader">
          <span className="a-label">Líder</span>
          {s.leader && <VCardView c={s.leader} card={leaderCard} selected={sel === s.leader.uid} onClick={() => pick(s.leader!)} canAct={canActField(s.leader, 'leader')} {...atkDrag(s.leader, 'leader')} power={powerOf(s.leader, leaderCard, myTurn)} onEffect={fxFor(s.leader)} onDonDrop={() => giveDon(s.leader!)} />}
        </div>
        <div className="area a-stage" {...drop('stage')}>
          <span className="a-label">Estágio</span>
          {s.stage ? <VCardView drag c={s.stage} card={byId.get(s.stage.id)} selected={sel === s.stage.uid} onClick={() => pick(s.stage!)} canAct={canActField(s.stage, 'stage')} onEffect={fxFor(s.stage)} /> : <div className="vempty" />}
        </div>
        <div className="area a-deck" {...drop('deckTop')}>
          <span className="a-label">Deck</span>
          <CardBack n={s.deck.length} label="cartas" />
          <ZoneBtns
            title="Deck"
            main={
              <button className="mini" disabled={!s.deck.length} onClick={() => act(draw(s), { text: 'comprou 1 carta.', public: true })}>
                Comprar
              </button>
            }
          >
            <button
              className={`mini ${view === 'deck' ? 'on' : ''}`}
              onClick={() => {
                if (view === 'deck') return setView(null)
                setLooked([])
                setView('deck')
              }}
            >
              Buscar
            </button>
            <button className="mini" onClick={() => act({ ...s, deck: shuffle(s.deck) }, { text: 'embaralhou o deck.', public: true })}>
              Embaralhar
            </button>
          </ZoneBtns>
        </div>
        <div className="area a-dondeck">
          <span className="a-label">DON!! deck</span>
          <div className="don-back">{s.donDeck}</div>
          <button className="mini" disabled={!s.donDeck} onClick={() => act({ ...s, donDeck: s.donDeck - 1, donActive: s.donActive + 1 }, { text: 'pegou +1 DON!! do deck de DON!!.', public: true })}>
            +1
          </button>
        </div>
        <div className="area a-cost">
          <span className="a-label">
            Área de custo · {s.donActive} ativos · {s.donRested} descansados{attachedTotal ? ` · ${attachedTotal} anexados` : ''}
          </span>
          <div className="don-back" title="Deck de DON!!">{s.donDeck}</div>
          <button className="mini" disabled={!s.donDeck} title="Pegar 1 DON!! do deck de DON!!" onClick={() => act({ ...s, donDeck: s.donDeck - 1, donActive: s.donActive + 1 }, { text: 'pegou +1 DON!! do deck de DON!!.', public: true })}>
            +1
          </button>
          <div className="don-row">
            {Array.from({ length: s.donActive }, (_, i) => (
              <button
                key={'a' + i}
                className="don-chip"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/x-don', '1')
                  e.dataTransfer.effectAllowed = 'move'
                }}
                title="Clique para pagar (descansar) 1 DON!! · arraste até o Líder ou um Personagem para anexar"
                onClick={() => act({ ...s, donActive: s.donActive - 1, donRested: s.donRested + 1 }, { text: `pagou 1 DON!! (${s.donActive - 1} ativos).`, public: true })}
              >
                DON!!
              </button>
            ))}
            {Array.from({ length: s.donRested }, (_, i) => (
              <span key={'r' + i} className="don-chip rested">
                DON!!
              </span>
            ))}
            {!s.donActive && !s.donRested && <span className="muted small">sem DON!!</span>}
          </div>
          <ZoneBtns title="DON!!">
            <button
              className="mini"
              disabled={!s.donActive && !s.donRested}
              onClick={() =>
                act(s.donRested ? { ...s, donRested: s.donRested - 1, donDeck: s.donDeck + 1 } : { ...s, donActive: s.donActive - 1, donDeck: s.donDeck + 1 }, {
                  text: 'devolveu 1 DON!! ao deck de DON!!.',
                  public: true,
                })
              }
            >
              Devolver 1
            </button>
          </ZoneBtns>
        </div>
        <div className="area a-trash" {...drop('trash')}>
          <span className="a-label">Lixo · {s.trash.length}</span>
          {s.trash.length ? (
            <VCardView c={s.trash[s.trash.length - 1]} card={byId.get(s.trash[s.trash.length - 1].id)} onClick={() => setView(view === 'trash' ? null : 'trash')} />
          ) : (
            <div className="vempty" />
          )}
        </div>
      </div>

      {view && (
        <div className="vviewer">
          <div className="row">
            <strong>
              {view === 'trash'
                ? `Lixo (${s.trash.length})`
                : looked
                  ? `Olhando ${viewing.length} do topo (deck: ${s.deck.length})`
                  : `Deck inteiro (${s.deck.length})`}
            </strong>
            {view === 'deck' && (
              <>
                <span className="muted small">Olhar do topo:</span>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <button key={n} className="small-btn peek-n" disabled={n > s.deck.length} onClick={() => lookTop(n)}>
                    {n}
                  </button>
                ))}
                <button
                  className="small-btn"
                  onClick={() => {
                    setLooked(null)
                    act(s, { text: 'procurou no deck inteiro.', public: true })
                  }}
                >
                  Deck inteiro
                </button>
              </>
            )}
            <span className="spacer" />
            <button
              className="small-btn"
              onClick={() => {
                if (view === 'deck') act({ ...s, deck: shuffle(s.deck) }, { text: 'embaralhou o deck.', public: true })
                setView(null)
              }}
            >
              {view === 'deck' ? 'Fechar e embaralhar' : 'Fechar'}
            </button>
            {view === 'deck' && looked && viewing.length > 0 && (
              <>
                <button className="small-btn" onClick={restToBottom} title="As cartas que ainda estão aqui vão para o fundo do deck">
                  Todas → fundo do deck
                </button>
                <button className="small-btn" onClick={restToTrash} title="As cartas que ainda estão aqui vão para o lixo">
                  Todas → lixo
                </button>
              </>
            )}
            {view === 'deck' && (
              <button className="small-btn" onClick={() => setView(null)}>
                Fechar sem embaralhar
              </button>
            )}
          </div>
          {view === 'deck' && looked?.length === 0 && <p className="muted small">Escolha quantas cartas do topo quer olhar (1 a 10) ou o deck inteiro.</p>}
          {view === 'deck' && viewing.length > 0 && <p className="muted small">Clique numa carta e escolha "Mão": ela vai para a sua mão e aparece para o oponente.</p>}
          <div className="vz-cards">
            {viewing.map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} small selected={sel === c.uid} onClick={() => pick(c)} />
            ))}
          </div>
        </div>
      )}

      {swap && findCard(s, swap.uid) && (
        <Movable id="campo-cheio" className="swap-win">
          <strong>Campo cheio ({MAX_CHARS} Personagens)</strong>
          <p className="small">
            Para jogar <b>{name(findCard(s, swap.uid))}</b>, escolha qual Personagem vai para o lixo. Dica: arraste a carta nova em cima da que deve sair.
          </p>
          <div className="eq-cands">
            {s.chars.map((c) => (
              <button
                key={c.uid}
                data-card-id={c.id}
                className="eq-cand mine"
                onClick={() => {
                  const u = swap.uid
                  setSwap(null)
                  move('chars', u, c.uid)
                }}
              >
                <CardImg id={c.id} alt={name(c)} card={byId.get(c.id)} />
                <span className="small">{name(c)}</span>
              </button>
            ))}
          </div>
          <button onClick={() => setSwap(null)}>Cancelar</button>
        </Movable>
      )}
      {warn && (
        <Movable id="aviso-regra" className="rule-warn" onClick={() => setWarn(null)}>
          <Icon name="report" size={16} /> {warn} <span className="muted small">(clique para fechar)</span>
        </Movable>
      )}
      {donNote && (
        <Movable id="aviso-don" className="rule-warn don-note" onClick={() => setDonNote(null)}>
          <Icon name="spark" size={16} /> <strong>{donNote.name}</strong> com {donNote.n} DON!!: {donNote.text} <span className="muted small">(clique para fechar)</span>
        </Movable>
      )}
      {selCard && selZone && (
        <Movable id="acoes" className="vactions">
          <button className="va-x" title="Fechar (Esc)" onClick={() => setSel(null)}>
            <Icon name="close" size={18} />
          </button>
          <strong>{name(selCard)}</strong>
          {(() => {
            const card = byId.get(selCard.id)
            const cat = card?.category
            const cost = card ? playCost(card, s, byId, effects) : 0
            const onField = selZone === 'chars' || selZone === 'stage' || selZone === 'leader'
            const btns: React.ReactNode[] = []
            let hint = ''
            if (selZone === 'hand') {
              // Só as jogadas que a regra permite agora.
              const counterEv = cat === 'Event' && hasKeyword(effects.get(selCard.id), 'Counter')
              const mainEv = cat === 'Event' && parseEffect(effects.get(selCard.id)).some((g) => g.timing === 'main')
              const pay = cost <= s.donActive
              if (!s.started) hint = 'Feche a mão inicial antes de jogar.'
              else if (!myTurn && !counterEv) hint = 'No turno do oponente só dá para usar eventos [Counter] (na defesa).'
              else if (!pay) hint = `Custa ${cost} DON!! e você tem ${s.donActive} ativos.`
              else if (cat === 'Character') {
                if (!myTurn) hint = ''
                else if (s.chars.length >= MAX_CHARS) btns.push(<button key="p" className="primary" title="Campo cheio: você escolhe qual Personagem vai para o lixo" onClick={() => moveAndClose('chars')}>Jogar e trocar ({cost} DON!!)</button>)
                else btns.push(<button key="p" className="primary" onClick={() => moveAndClose('chars')}>Jogar ({cost} DON!!)</button>)
              } else if (cat === 'Stage' && myTurn) btns.push(<button key="s" className="primary" onClick={() => moveAndClose('stage')}>Jogar Estágio ({cost} DON!!)</button>)
              else if (cat === 'Event' && ((myTurn && mainEv) || counterEv)) btns.push(<button key="e" className="primary" onClick={() => moveAndClose('trash')}>Usar evento ({cost} DON!!)</button>)
              else if (cat === 'Event') hint = 'Este evento não tem efeito para usar agora.'
            }
            if (onField) {
              if (onEffect && parseEffect(effects.get(selCard.id)).some((g) => (FX_TIMINGS as readonly string[]).includes(g.timing)))
                btns.push(
                  <button key="fx" className="effect-btn" title="Usar um efeito desta carta" onClick={() => { onEffect(selCard); setSel(null) }}>
                    <Icon name="bolt" size={16} /> Ativar efeito
                  </button>,
                )
              if (selZone !== 'stage') {
                const why = canAttack(selCard, selZone)
                if (!why && !attacking)
                  btns.push(
                    <button key="atk" className="attack-btn" title="Escolha o alvo no tabuleiro do oponente" onClick={() => { onAttack(selCard); setSel(null) }}>
                      <Icon name="sword" size={16} /> Atacar
                    </button>,
                  )
                else if (why && myTurn) hint = `Não pode atacar: ${why}`
                if (myTurn && s.donActive) btns.push(<button key="d+" className="don-btn" onClick={donOn}>+1 DON!!</button>)
              }
            }
            return (
              <>
                {btns}
                {hint && <span className="muted small va-hint">{hint}</span>}
                {strict && (
                  <button className={`mini va-manual ${manual ? 'on' : ''}`} title="Mover ou ajustar à mão (para resolver efeitos)" onClick={() => setManual((m) => !m)}>
                    ⋯ Manual
                  </button>
                )}
                {(manual || !strict) && (
                  <span className="va-manual-row">
                    {onField && (
                      <>
                        <button onClick={() => { toggleRest(); setSel(null) }}>{selCard.rested ? 'Desvirar' : 'Descansar'}</button>
                        {!!selCard.don && <button onClick={donOff}>−1 DON!!</button>}
                        <button className="mini" title="+1000 de poder até o fim do turno" onClick={() => boost(1000)}>+1000</button>
                        <button className="mini" title="−1000 de poder até o fim do turno" onClick={() => boost(-1000)}>−1000</button>
                      </>
                    )}
                    {selZone !== 'leader' && (
                      <>
                        {selZone !== 'hand' && <button onClick={() => moveAndClose('hand')}>Mão</button>}
                        {selZone !== 'trash' && <button onClick={() => moveAndClose('trash')}>{selZone === 'hand' ? 'Descartar' : 'Lixo'}</button>}
                        <button onClick={() => moveAndClose('deckTop')}>Topo do deck</button>
                        <button onClick={() => moveAndClose('deckBottom')}>Fundo do deck</button>
                        {selZone !== 'life' && <button onClick={() => moveAndClose('life')}>Vida</button>}
                        {selZone !== 'chars' && (selZone !== 'hand' || !strict) && cat === 'Character' && <button onClick={() => moveAndClose('chars')}>Personagem</button>}
                        {selZone !== 'stage' && (selZone !== 'hand' || !strict) && cat === 'Stage' && <button onClick={() => moveAndClose('stage')}>Estágio</button>}
                      </>
                    )}
                  </span>
                )}
              </>
            )
          })()}
        </Movable>
      )}

      <div ref={handRef} className={`vhand ${handMin ? 'min' : ''}`} {...drop('hand')}>
        <button className="hand-min-btn" onClick={() => setHandMin((m) => !m)} title={handMin ? 'Mostrar as cartas da mão' : 'Minimizar a mão para ver mais do campo'}>
          <Icon name={handMin ? 'up' : 'down'} size={15} /> {handMin ? 'Mostrar mão' : 'Minimizar'}
        </button>
        <span className="hand-label">
          {nameTag}
          <span className="hand-n">Mão · {s.hand.length}</span>
          <small>só você vê</small>
        </span>
        <div className="vz-cards">
          {sortedHand.map((c) => (
            <VCardView key={c.uid} drag c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} canAct={canActHand(c)} onDoubleClick={() => playQuick(c)} />
          ))}
        </div>
        <div className="hand-tools">
          <button onClick={cycleSort} title="Ordem da mão (tecla O)">
            <Icon name="swap" size={16} /> {SORT_NAME[handSort]}
          </button>
          {onUndo && (
            <button onClick={onUndo} title="Desfaz a última ação">
              <Icon name="undo" size={16} /> Desfazer
            </button>
          )}
          {onConcede ? (
            <button className="hand-concede" onClick={onConcede} title="Encerra a partida: o oponente vence">
              <Icon name="flag" size={16} /> Desistir
            </button>
          ) : (
          <button
            className="hand-new"
            onClick={() => {
              if (confirm('Encerrar esta partida virtual? O tabuleiro será limpo.')) {
                reset(null)
                setSel(null)
              }
            }}
          >
            Nova partida
          </button>
          )}
        </div>
        {handExtra}
      </div>
    </div>
  )
}

/** Lugares vazios até o limite de Personagens. */
const EmptySlots = ({ n }: { n: number }) => Array.from({ length: Math.max(0, MAX_CHARS - n) }, (_, i) => <span key={`vaga${i}`} className="vslot" aria-hidden />)

/** Tabuleiro virtual do oponente (só a parte pública). */
export function OppBoardView({
  b,
  byId,
  onFocus,
  onTarget,
  attackActive,
  onCardMenu,
  fxKey,
  who,
  fxOff,
  mine,
  look,
  theirTurn,
  head,
}: {
  /** Nome e relógio de quem joga este tabuleiro. */
  head?: React.ReactNode
  /** É a vez de quem joga este tabuleiro: o DON!! anexado soma no poder. */
  theirTurn?: boolean
  /** Tapete e verso escolhidos por quem joga este tabuleiro. */
  look?: Look
  /** Desenha com o meu lado do tapete (quem está embaixo, ao assistir). */
  mine?: boolean
  /** Efeitos visuais: muda quando o tabuleiro mostrado é de outro jogador (reinicia sem animar). */
  fxKey?: string | number
  /** Nome de quem joga este tabuleiro, para os destaques ("Oponente jogou …"). */
  who?: string
  fxOff?: boolean
  b: PublicBoard
  byId: Map<string, Card>
  onFocus: (c: Card) => void
  /** Escolhendo alvo de ataque: líder ou personagem descansado. */
  onTarget?: (c: VCard, kind: 'leader' | 'char') => void
  /** O atacante pode atacar Personagens ativos (efeito "can also attack active Characters"). */
  attackActive?: boolean
  /** Clique numa carta (jogador da câmera abre o menu de ações nela). */
  onCardMenu?: (c: VCard, kind: 'leader' | 'char' | 'stage') => void
}) {
  const [showTrash, setShowTrash] = useState(false)
  useBoardFx(fxFromPublic(b), { side: 'opp', byId, who, resetKey: fxKey, off: fxOff })
  const f = (c: VCard) => {
    const card = byId.get(c.id)
    if (card) onFocus(card)
  }
  const top = b.trash[b.trash.length - 1]
  const attached = [b.leader, b.stage, ...b.chars].reduce((a, c) => a + (c?.don ?? 0), 0)
  // Provocação: com essa carta em campo, só ela pode ser atacada.
  const taunt = b.chars.find((c) => c.ck?.includes('Provocar'))
  const canHit = (c: VCard) => (taunt ? c.uid === taunt.uid : !!c.rested || !!attackActive)
  return (
    <div className="panel vplay opp" {...lookAttrs(look)}>
      <div className="opp-hand">
        {head}
        <span className="muted small">{b.deckName}</span>
        <span className="a-label">Mão · {b.handCount}</span>
        <div className="hand-backs">
          {Array.from({ length: Math.min(b.handCount, 12) }, (_, i) => (
            <span key={i} className="mini-back" />
          ))}
        </div>
      </div>
      <div className={`mat ${mine ? 'mine' : 'theirs'}`}>
        <div className="area a-life">
          <span className="a-label">Vida · {b.lifeCount}</span>
          <LifeStack n={b.lifeCount} up={b.lifeUp} byId={byId} />
        </div>
        <div className="area a-chars">
          <span className="a-label">Personagens · {b.chars.length}/5</span>
          <div className="a-cards">
            {b.chars.map((c) => (
              <VCardView
                key={c.uid}
                c={c}
                card={byId.get(c.id)}
                power={powerOf(c, byId.get(c.id), !!theirTurn)}
                target={!!onTarget && canHit(c)}
                onAtkDrop={onTarget && canHit(c) ? () => onTarget(c, 'char') : undefined}
                onClick={() => (onTarget && canHit(c) ? onTarget(c, 'char') : (f(c), onCardMenu?.(c, 'char')))}
              />
            ))}
            <EmptySlots n={b.chars.length} />
          </div>
        </div>
        <div className="area a-leader">
          <span className="a-label">Líder</span>
          {b.leader && (
            <VCardView
              c={b.leader}
              card={byId.get(b.leader.id)}
              power={powerOf(b.leader, byId.get(b.leader.id), !!theirTurn)}
              target={!!onTarget && !taunt}
              onAtkDrop={onTarget && !taunt ? () => onTarget(b.leader!, 'leader') : undefined}
              onClick={() => (onTarget && !taunt ? onTarget(b.leader!, 'leader') : (f(b.leader!), onCardMenu?.(b.leader!, 'leader')))}
            />
          )}
        </div>
        <div className="area a-stage">
          <span className="a-label">Estágio</span>
          {b.stage ? <VCardView c={b.stage} card={byId.get(b.stage.id)} onClick={() => (f(b.stage!), onCardMenu?.(b.stage!, 'stage'))} /> : <div className="vempty" />}
        </div>
        <div className="area a-deck">
          <span className="a-label">Deck</span>
          <CardBack n={b.deckCount} label="cartas" />
        </div>
        <div className="area a-dondeck">
          <span className="a-label">DON!! deck</span>
          <div className="don-back">{b.donDeck}</div>
        </div>
        <div className="area a-cost">
          <span className="a-label">
            Área de custo · {b.donActive} ativos · {b.donRested} descansados{attached ? ` · ${attached} anexados` : ''}
          </span>
          <div className="don-back" title="Deck de DON!!">{b.donDeck}</div>
          <div className="don-row">
            {Array.from({ length: b.donActive }, (_, i) => (
              <span key={'a' + i} className="don-chip">
                DON!!
              </span>
            ))}
            {Array.from({ length: b.donRested }, (_, i) => (
              <span key={'r' + i} className="don-chip rested">
                DON!!
              </span>
            ))}
          </div>
        </div>
        <div className="area a-trash">
          <span className="a-label">Lixo · {b.trash.length}</span>
          {top ? <VCardView c={top} card={byId.get(top.id)} onClick={() => setShowTrash((v) => !v)} /> : <div className="vempty" />}
        </div>
      </div>
      {showTrash && b.trash.length > 0 && (
        <div className="vviewer">
          <div className="row">
            <strong>Lixo do oponente ({b.trash.length})</strong>
            <span className="spacer" />
            <button className="small-btn" onClick={() => setShowTrash(false)}>
              Fechar
            </button>
          </div>
          <div className="vz-cards">
            {[...b.trash].reverse().map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} small onClick={() => f(c)} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
