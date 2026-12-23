import { Icon } from '../../shared/Icon'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sfx } from '../../shared/sfx'
import { botDefense, botMs, type BotLevel } from './bot'
import type { Card } from '../decks/cards'
import type { Defense } from './sim'
import { costOf, hasKw, powerOf, type AttackMsg, type BattleResult } from './rules'
import type { OppView } from './contFx'
import { counterEvent, extraPrompt, type CounterEvent } from './counterEvent'
import type { Prompt } from './effectRun'
import { findField, flipLife, leaveField, mapCard, moveTo, noteEv, type VCard, type VState } from './virtual'
import { applyReplace, botPicksReplace, replaceOptions } from './replace'
import { noKoInBattle } from './targets'
import { TipButton } from './TipButton'
import type { Tip } from './advise'
import { handCounter } from './handCounter'
import { CardImg } from '../../shared/CardImg'
import { useCardText } from '../../shared/cardLang'

type Props = {
  attack: AttackMsg
  state: VState
  byId: Map<string, Card>
  effects: Map<string, string | null>
  /** Resultado: novo estado, texto do registro, resultado para o atacante e cartas de vida com [Trigger]. */
  onResolve: (next: VState, result: BattleResult, triggers: VCard[]) => void
  /** Esconde a janela (a defesa continua pendente). */
  onClose?: () => void
  /** Carta atacante como está agora no tabuleiro do oponente (poder com efeitos de [When Attacking]). */
  attacker?: VCard | null
  /** O atacante saiu de campo (efeito): a batalha termina sem dano. */
  attackerGone?: boolean
  /** O atacante ainda está resolvendo efeitos [When Attacking]: espera antes de concluir. */
  waiting?: string | null
  /** Robô defende sozinho (Prática solo contra o robô). */
  auto?: boolean
  botLevel?: BotLevel
  /** Robô difícil: escolhe a defesa por simulação (null = usa as regras fixas). */
  think?: () => Promise<Defense | null>
  /** Dica do treino, com o que já foi decidido: alvo de agora, se é um bloqueador, e o poder que os efeitos já somaram. */
  tip?: (now: { target: string; blocked: boolean; plus: number }) => Promise<Tip | null>
  /** Turno atual ([Once Per Turn] de "mudar o alvo do ataque"). */
  turnNo?: number
  /** O bloqueador escolhido tem [On Block]: abre o efeito dele. */
  onBlockFx?: (c: VCard) => void
  /** Eventos [Counter] com mais efeito: guarda o estado já pago e abre o resto na fila, antes do dano. */
  onEvents: (next: VState, text: string, prompts: Prompt[]) => void
  /** Há efeito aberto na fila (o robô espera antes de concluir). */
  busy?: boolean
  /** O que se vê do atacante (condições e filtros dos efeitos). */
  opp?: OppView | null
}

/** "[On Your Opponent's Attack] [Once Per Turn] You may turn 1 card … face-down (precisa ter uma virada para cima): Change the target of the attack to your [X] with N base power or more" (ST36-005). */
const REDIRECT = /\[On Your Opponent's Attack\] \[Once Per Turn\] You may turn 1 card from the top or bottom of your Life cards face-down: Change the target of the attack to your \[([^\]]+)\] with (\d+) base power or more/

/** Defesa: bloqueador, counters da mão, bônus de efeitos; depois resolve o dano. */
export function BattlePanel({ attack: atk0, state: s, byId, effects, onResolve, onClose, attacker, waiting, auto, botLevel, think, tip, turnNo = 0, onBlockFx, onEvents, busy, opp = null, attackerGone }: Props) {
  // Poder e palavras-chave do atacante ao vivo (efeitos [When Attacking] mudam durante a batalha).
  const atkEff = effects.get(atk0.attackerId)
  const tr = useCardText()
  const attack: AttackMsg = attacker
    ? {
        ...atk0,
        power: powerOf(attacker, byId.get(attacker.id), true),
        doubleAttack: atk0.doubleAttack || hasKw(attacker, atkEff, 'Double Attack'),
        banish: atk0.banish || hasKw(attacker, atkEff, 'Banish'),
        unblockable: atk0.unblockable || hasKw(attacker, atkEff, 'Unblockable'),
      }
    : atk0
  // "Your opponent cannot activate a [Blocker] … 5000 or more power": etiquetas "Sem [Blocker] ≥5000", "≤2000", "≤5 custo".
  const noBlock = (attacker?.tags ?? []).map((t) => /^Sem \[Blocker\] (≥|≤)(\d+)( custo)?$/.exec(t.t ?? '')).filter((m): m is RegExpExecArray => !!m)
  const blockAllowed = (c: VCard) =>
    noBlock.every((m) => {
      const v = m[3] ? costOf(c, byId.get(c.id)?.cost ?? 0) : powerOf(c, byId.get(c.id), false)
      return m[1] === '≥' ? v < Number(m[2]) : v > Number(m[2])
    })
  // Janela solta: arrasta pelo título.
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    const sx = e.clientX - pos.x
    const sy = e.clientY - pos.y
    const move = (ev: PointerEvent) => setPos({ x: ev.clientX - sx, y: ev.clientY - sy })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const [blocker, setBlocker] = useState<string | null>(atk0.blocker ?? null)
  // [On Block]: quando um bloqueador entra no lugar do alvo, o efeito dele abre (uma vez por bloqueio).
  const blockFxDone = useRef<string | null>(atk0.blocker ?? null)
  useEffect(() => {
    if (!blocker || blockFxDone.current === blocker) return
    blockFxDone.current = blocker
    const c = s.chars.find((x) => x.uid === blocker)
    if (c) onBlockFx?.(c)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocker])
  const [counters, setCounters] = useState<string[]>([])
  const [extra, setExtra] = useState(0)

  const name = (c: VCard | null | undefined) => (c ? (byId.get(c.id)?.name ?? c.id) : '')
  // [Unblockable] no atacante: ninguém bloqueia.
  const blockers = attack.unblockable ? [] : s.chars.filter((c) => !c.rested && c.uid !== attack.target.uid && hasKw(c, effects.get(c.id), 'Blocker', 'Bloqueador') && blockAllowed(c))
  const hcv = (c: VCard | undefined) => (c ? handCounter(c, s, byId, effects) : 0)
  const counterCards0 = s.hand.filter((c) => handCounter(c, s, byId, effects) > 0)
  const [redirect, setRedirect] = useState<{ src: string; to: string } | null>(null)
  // Eventos [Counter] da mão: pagam o custo em DON!! e somam o poder do texto.
  const counterEvents = s.hand
    .map((c) => counterEvent(c, byId.get(c.id), findField(s, blocker ?? redirect?.to ?? atk0.target.uid), { s, opp, myTurn: false, byId, effects, turn: turnNo }))
    .filter((x): x is CounterEvent => !!x)
  /** Eventos já pagos, com o resto do efeito resolvido na fila: o poder deles continua valendo nesta batalha. */
  const [paidEv, setPaidEv] = useState<{ value: number; parts: string[]; used: NonNullable<BattleResult['used']> }>({ value: 0, parts: [], used: [] })
  const [events, setEvents] = useState<string[]>([])
  /** Cartas da mão descartadas para pagar o custo de cada evento (uid do evento → uids). */
  const [evPay, setEvPay] = useState<Record<string, string[]>>({})
  const [paying, setPaying] = useState<{ uid: string; n: number; picked: string[] } | null>(null)
  const payUsed = new Set(Object.values(evPay).flat())
  const counterCards = counterCards0.filter((c) => !payUsed.has(c.uid))
  // Mudar o alvo do ataque (não descansa, vale contra [Unblockable]): custo virar 1 vida para baixo.
  const redirects = s.life.at(-1)?.up || s.life[0]?.up
    ? [s.leader, s.stage, ...s.chars].flatMap((src) => {
        const m = src && src.opt !== turnNo ? REDIRECT.exec(effects.get(src.id) ?? '') : null
        if (!src || !m) return []
        return s.chars.filter((c) => c.uid !== atk0.target.uid && byId.get(c.id)?.name === m[1] && (byId.get(c.id)?.power ?? 0) >= Number(m[2])).map((c) => ({ src: src.uid, to: c.uid }))
      })
    : []
  const [step, setStep] = useState<'block' | 'counter'>(atk0.blocker ? 'counter' : 'block')
  const curStep = (blockers.length || redirects.length) && !auto ? step : 'counter'
  const evCost = events.reduce((t, uid) => t + (counterEvents.find((e) => e.c.uid === uid)?.cost ?? 0), 0)
  const evPower = events.reduce((t, uid) => t + (counterEvents.find((e) => e.c.uid === uid)?.value ?? 0), 0)
  const targetUid = blocker ?? redirect?.to ?? attack.target.uid
  const target = s.leader?.uid === targetUid ? s.leader : s.chars.find((c) => c.uid === targetUid)
  const targetIsLeader = s.leader?.uid === targetUid
  /** "If this Character would be K.O.'d, you may … instead": formas de ficar em campo se perder a batalha. */
  const repOpts = target && !targetIsLeader ? replaceOptions(s, target.uid, 'ko', 'battle', false, turnNo, byId, effects, opp, attack.attackerId).filter((o) => !o.costs.some((c) => c.kind === 'restOpp')) : []
  /** Qual forma de ficar em campo usar se perder a batalha (-1 = nenhuma). */
  const [repIdx, setRepIdx] = useState(0)
  /** "cannot be K.O.'d in battle" (sempre ou só contra alguns atacantes: "by <Slash> attribute cards", "by Leaders"). */
  const noKoBattle = (v: VCard) => noKoInBattle(v, byId.get(atk0.attackerId), effects)
  /** "If you would take damage, you may trash this Character instead" (Gloriosa). */
  const dmgRep = targetIsLeader ? s.chars.find((c) => /If you would take damage, you may trash this Character instead/.test(effects.get(c.id) ?? '')) : undefined
  const [useDmgRep, setUseDmgRep] = useState(false)
  const counterTotal = counters.filter((u) => s.hand.some((h) => h.uid === u)).reduce((a, uid) => a + hcv(s.hand.find((h) => h.uid === uid)), 0)
  const defPower = target ? powerOf(target, byId.get(target.id), false) + counterTotal + evPower + paidEv.value + extra : 0
  const hit = attack.power >= defPower

  // Robô: escolhe bloqueador e counters, mostra a escolha e conclui.
  const [planned, setPlanned] = useState(false)
  useEffect(() => {
    // Espera os efeitos da fila (mudar o alvo, bônus de poder): a defesa se decide com o ataque como ele ficou.
    if (!auto || waiting || planned || busy) return
    let stale = false
    const t = setTimeout(async () => {
      const tgt = s.leader?.uid === atk0.target.uid ? s.leader : s.chars.find((c) => c.uid === atk0.target.uid)
      if (!tgt) {
        // O alvo saiu de campo (efeito de [When Attacking]): só conclui, o ataque termina.
        setPlanned(true)
        return
      }
      const info = (c: VCard) => ({ uid: c.uid, power: powerOf(c, byId.get(c.id), false), cost: byId.get(c.id)?.cost ?? 0 })
      const thought = think ? await think() : null
      if (stale) return
      const pl = thought ?? botDefense({
        atk: attack.power,
        doubleAttack: !!attack.doubleAttack,
        targetIsLeader: s.leader?.uid === tgt.uid,
        life: s.life.length,
        target: info(tgt),
        blockers: blockers.map(info),
        counters: [
          ...counterCards.map((c) => ({ uid: c.uid, value: hcv(c), cost: 0 })),
          ...counterEvents.filter((e) => e.value > 0 && e.payTrash <= s.hand.length - 1 && e.payDon <= s.donActive + s.donRested).map((e) => ({ uid: e.c.uid, value: e.value, cost: e.cost })),
        ],
        don: s.donActive,
        level: botLevel,
      })
      setBlocker(pl.blocker)
      setCounters(pl.use.filter((u) => counterCards.some((c) => c.uid === u)))
      // Paga os descartes dos eventos com as cartas que sobraram (as de menor counter).
      const evs = pl.use.filter((u) => counterEvents.some((e) => e.c.uid === u))
      const free = s.hand.filter((h) => !pl.use.includes(h.uid)).sort((a, b) => hcv(a) - hcv(b))
      const pay: Record<string, string[]> = {}
      const okEv: string[] = []
      for (const u of evs) {
        const e = counterEvents.find((x) => x.c.uid === u)!
        if (free.length < e.payTrash) continue
        pay[u] = free.splice(0, e.payTrash).map((h) => h.uid)
        okEv.push(u)
      }
      setEvPay(pay)
      setEvents(okEv)
      setPlanned(true)
    }, botMs(think ? 300 : 900))
    return () => {
      stale = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, waiting, planned, busy, attack.power, attack.target.uid])
  useEffect(() => {
    if (!planned || busy) return
    const t = setTimeout(() => resolveRef.current(), botMs(1300))
    return () => clearTimeout(t)
  }, [planned, busy, paidEv])
  const resolveRef = useRef(() => {})

  const resolve = () => {
    if (!target || attackerGone) {
      // Regra: se o atacante ou o alvo sai de campo antes do dano, a batalha termina sem dano.
      onResolve(s, { text: `${attack.attackerName} atacou, mas o ${target ? 'atacante' : 'alvo'} saiu de campo: o ataque terminou sem dano.`, hit: false, defeated: false, used: paidEv.used, defPower: 0, atkPower: attack.power }, [])
      return
    }
    let n: VState = s
    const parts: string[] = [...paidEv.parts]
    /** Paga um evento e devolve o texto do registro. */
    const payEvent = (uid: string): string => {
      const e = counterEvents.find((x) => x.c.uid === uid)
      if (!e) return ''
      n = noteEv(moveTo({ ...n, donActive: n.donActive - e.cost, donRested: n.donRested + e.cost }, uid, 'trash'), { op: 'event', by: 'mine', uid, id: e.c.id })
      const paid = evPay[uid] ?? []
      for (const pu of paid) n = moveTo(n, pu, 'trash')
      if (e.payDon) {
        const fa = Math.min(e.payDon, n.donActive)
        const fr = Math.min(e.payDon - fa, n.donRested)
        n = { ...n, donActive: n.donActive - fa, donRested: n.donRested - fr, donDeck: n.donDeck + fa + fr }
      }
      const paidTxt = paid.length ? `, descartou ${paid.map((pu) => name(s.hand.find((h) => h.uid === pu))).join(', ')}` : ''
      return `evento ${name(e.c)} (pagou ${e.cost} DON!!${e.payDon ? `, devolveu ${e.payDon} DON!!` : ''}${paidTxt}${e.value ? `, +${e.value}` : ''})`
    }
    // Evento com mais efeito ("Then, draw 1 card"): paga agora, resolve o resto na fila e volta para concluir a defesa.
    if (events.some((u) => counterEvents.find((e) => e.c.uid === u)?.extra)) {
      const texts = events.map(payEvent).filter(Boolean)
      const list = events.map((u) => counterEvents.find((e) => e.c.uid === u)).filter((e): e is CounterEvent => !!e)
      setPaidEv((l) => ({ value: l.value + evPower, parts: [...l.parts, ...texts], used: [...l.used, ...list.map((e) => ({ id: e.c.id, v: e.value, kind: 'event' as const }))] }))
      setEvents([])
      setEvPay({})
      sfx('counter')
      onEvents(n, `ativou na defesa: ${texts.join(', ')}.`, list.map(extraPrompt).filter((x): x is Prompt => !!x))
      return
    }
    if (redirect) {
      n = mapCard(flipLife(n, false, 1)[0], redirect.src, (c) => ({ ...c, opt: turnNo }))
      parts.push(`mudou o alvo para ${name(s.chars.find((c) => c.uid === redirect.to))} (efeito de ${name([s.leader, s.stage, ...s.chars].find((c) => c?.uid === redirect.src))}, virou 1 vida para baixo)`)
    }
    if (blocker) {
      n = mapCard(n, blocker, (c) => ({ ...c, rested: true }))
      parts.push(`bloqueou com ${name(target)}`)
    }
    for (const uid of counters.filter((u) => s.hand.some((h) => h.uid === u))) {
      const c = s.hand.find((h) => h.uid === uid)
      n = moveTo(n, uid, 'trash')
      if (c) parts.push(`counter ${name(c)} (+${hcv(c)})`)
    }
    for (const uid of events) {
      const t = payEvent(uid)
      if (t) parts.push(t)
    }
    if (extra) parts.push(`efeitos ${extra > 0 ? '+' : ''}${extra}`)
    const triggers: VCard[] = []
    let defeated = false
    let outcome: string
    if (!hit) outcome = `${name(target)} resistiu (${defPower} contra ${attack.power}).`
    else if (targetIsLeader && dmgRep && (auto ? n.life.length <= 2 : useDmgRep) && n.chars.some((c) => c.uid === dmgRep.uid)) {
      n = moveTo(n, dmgRep.uid, 'trash')
      outcome = `o Líder não levou dano: ${name(dmgRep)} foi para o lixo no lugar (efeito da carta).`
    } else if (targetIsLeader) {
      const dmg = attack.doubleAttack ? 2 : 1
      let taken = 0
      for (let i = 0; i < dmg; i++) {
        if (!n.life.length) {
          defeated = true
          break
        }
        const top = n.life[n.life.length - 1]
        n = { ...n, life: n.life.slice(0, -1), ...(attack.banish ? { trash: [...n.trash, top] } : { hand: [...n.hand, top] }) }
        taken++
        if (!attack.banish && (byId.get(top.id) as (Card & { trigger?: string }) | undefined) && effects.get(`trigger:${top.id}`)) triggers.push(top)
      }
      outcome = defeated
        ? `o Líder foi atingido sem vidas: DERROTA.`
        : `o Líder levou ${taken} de dano (${attack.banish ? 'vida para o lixo, [Banish]' : 'vida para a mão'}; restam ${n.life.length}).`
    } else if (noKoBattle(target)) {
      outcome = `${name(target)} não pode ser nocauteado em batalha (efeito da carta).`
    } else {
      const ro = repOpts.length ? (auto ? botPicksReplace(n, repOpts, byId) : (repOpts[repIdx] ?? null)) : null
      if (ro) {
        n = applyReplace(n, ro, turnNo, byId)
        outcome = `${name(target)} seria nocauteado, mas ficou em campo (${ro.label}).`
      } else {
        n = leaveField(n, target.uid, 'ko', 'battle', atk0.attackerId)
        outcome = `${name(target)} foi nocauteado (KO).`
      }
    }
    const text = `defendeu ${attack.attackerName} (${attack.power})${parts.length ? ': ' + parts.join(', ') : ''}. ${hit ? 'Ataque passou:' : ''} ${outcome}`
    if (blocker) sfx('block')
    if (counters.length || events.length) sfx('counter')
    const used = [
      ...paidEv.used,
      ...counters.map((u) => ({ id: s.hand.find((h) => h.uid === u)?.id ?? '', v: hcv(s.hand.find((h) => h.uid === u)), kind: 'counter' as const })),
      ...events.map((u) => ({ id: s.hand.find((h) => h.uid === u)?.id ?? '', v: counterEvents.find((e) => e.c.uid === u)?.value ?? 0, kind: 'event' as const })),
    ].filter((x) => x.id)
    const blockerId = blocker ? s.chars.find((c) => c.uid === blocker)?.id : undefined
    onResolve(n, { text, hit, defeated, used, blockerId, ...(blocker ? { blockerUid: blocker } : {}), defPower, atkPower: attack.power }, triggers)
  }
  useEffect(() => {
    resolveRef.current = resolve
  })

  return (
    <div className="battle float-win" style={{ transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` }}>
      <div className="battle-head drag-handle" onPointerDown={startDrag} title="Arraste para mover">
        {onClose && (
          <button className="win-x" onClick={onClose} title="Esconder (a defesa continua pendente)">
            <Icon name="close" size={18} />
          </button>
        )}
        <Icon name="sword" size={16} /> <strong>{attack.attackerName}</strong> ataca seu{' '}
        <strong>{attack.target.kind === 'leader' ? 'Líder' : attack.target.name}</strong> com <b className="pow">{attack.power}</b>
        {attack.doubleAttack && <span className="kw">[Double Attack]</span>}
        {attack.banish && <span className="kw">[Banish]</span>}
        {attack.unblockable && <span className="kw">[Unblockable]</span>}
        {noBlock.map((m) => (
          <span key={m[0]} className="kw">
            {m[0]}
          </span>
        ))}
      </div>
      {auto && (
        <div className="battle-body">
          {!planned ? (
            <span className="muted"><Icon name="robot" size={16} /> O robô está pensando na defesa…</span>
          ) : (
            <span>
              <Icon name="robot" size={16} /> {blocker ? `Bloqueou com ${name(s.chars.find((c) => c.uid === blocker))}` : 'Sem bloqueio'}
              {counters.length + events.length ? ` · usou ${[...counters, ...events].map((u) => name(s.hand.find((h) => h.uid === u))).join(', ')}` : ' · sem counters'}
            </span>
          )}
        </div>
      )}
      {!auto && (
        <div className="battle-step">
          {blockers.length > 0 && <span className={curStep === 'block' ? 'on' : ''}>1. Bloquear</span>}
          <span className={curStep === 'counter' ? 'on' : ''}>{blockers.length > 0 ? '2. ' : ''}Counters e eventos</span>
        </div>
      )}
      {!auto && curStep === 'block' && (
        <div className="battle-body">
          <div className="battle-col">
            <span className="a-label">Quer bloquear? Clique em Bloquear na carta</span>
            <div className="a-cards">
              {blockers.map((c) => (
                <button key={c.uid} data-card-id={c.id} data-tip-uid={c.uid} className="pick" onClick={() => { setBlocker(c.uid); setStep('counter') }}>
                  <CardImg id={c.id} alt={name(c)} card={byId.get(c.id)} />
                  <span className="pick-tag"><Icon name="shield" size={16} /> Bloquear · {powerOf(c, byId.get(c.id), false)}</span>
                </button>
              ))}
            </div>
            {redirects.length > 0 && (
              <div className="row">
                {redirects.map((r) => (
                  <button key={r.src + r.to} className={redirect?.to === r.to ? 'primary' : ''} onClick={() => setRedirect(redirect?.to === r.to ? null : r)} title="Efeito da carta: vira 1 carta da vida para baixo e o ataque passa a mirar este Personagem">
                    <Icon name="repeat" size={16} /> Mudar o alvo para {name(s.chars.find((c) => c.uid === r.to))}
                    {redirect?.to === r.to && <Icon name="check" size={16} />}
                  </button>
                ))}
              </div>
            )}
            <div className="row">
              <button className="primary" onClick={() => { setBlocker(null); setStep('counter') }}>
                Não bloquear
              </button>
            </div>
          </div>
          {createPortal(<BlockButtons uids={blockers.map((c) => c.uid)} onPick={(u) => { setBlocker(u); setStep('counter') }} />, document.body)}
        </div>
      )}
      {!auto && curStep === 'counter' && dmgRep && (
        <label className="small battle-rep">
          <input type="checkbox" checked={useDmgRep} onChange={(e) => setUseDmgRep(e.target.checked)} /> Se o ataque passar, mandar {name(dmgRep)} para o lixo em vez de levar dano
        </label>
      )}
      {!auto && curStep === 'counter' && repOpts.length > 0 && (
        <label className="small battle-rep">
          Se {name(target)} for nocauteado:{' '}
          <select value={repIdx} onChange={(e) => setRepIdx(Number(e.target.value))}>
            {repOpts.map((o, i) => (
              <option key={i} value={i}>
                ficar em campo ({o.label})
              </option>
            ))}
            {!repOpts.some((o) => o.must) && <option value={-1}>deixar sair</option>}
          </select>
        </label>
      )}
      {!auto && curStep === 'counter' && (
      <div className="battle-body">
        {(blockers.length > 0 || redirects.length > 0) && (
          <div className="battle-col">
            <span className="a-label">Bloqueio{redirect ? ` · alvo: ${name(s.chars.find((c) => c.uid === redirect.to))}` : ''}</span>
            <span className="small">
              {blocker ? <><Icon name="shield" size={16} /> Bloqueando com <b>{name(s.chars.find((c) => c.uid === blocker))}</b></> : 'Sem bloqueio'}{' '}
              {/* Bloqueio declarado não volta atrás: os efeitos dos dois lados já dispararam. */}
              {!blocker && (
                <button className="link-btn" onClick={() => setStep('block')}>
                  trocar
                </button>
              )}
            </span>
          </div>
        )}
        <div className="battle-col">
          <span className="a-label">Counter da mão</span>
          {counterCards.length === 0 && <span className="muted small">Nenhuma carta com counter na mão.</span>}
          <div className="a-cards">
            {counterCards.map((c) => (
              <button
                key={c.uid}
                data-card-id={c.id}
                data-tip-uid={c.uid}
                className={`pick ${counters.includes(c.uid) ? 'on' : ''}`}
                disabled={!!paying}
                onClick={() => setCounters((l) => (l.includes(c.uid) ? l.filter((x) => x !== c.uid) : [...l, c.uid]))}
              >
                <CardImg id={c.id} alt={name(c)} card={byId.get(c.id)} />
                <span className="pick-tag">+{hcv(c)}</span>
              </button>
            ))}
          </div>
        </div>
        {counterEvents.length > 0 && (
          <div className="battle-col">
            <span className="a-label">Eventos [Counter] · {s.donActive - evCost} DON!! ativos</span>
            <div className="a-cards">
              {counterEvents.map((e) => {
                const on = events.includes(e.c.uid)
                const spare = s.hand.filter((h) => h.uid !== e.c.uid && !counters.includes(h.uid) && !events.includes(h.uid) && !payUsed.has(h.uid)).length
                const can = on || (e.cost <= s.donActive - evCost && e.payTrash <= spare && !payUsed.has(e.c.uid) && !paying)
                const why = e.cost > s.donActive - evCost ? 'DON!! insuficiente' : e.payTrash > spare ? `precisa descartar ${e.payTrash} carta` : ''
                return (
                  <button
                    key={e.c.uid}
                    data-card-id={e.c.id}
                    data-tip-uid={e.c.uid}
                    className={`pick ${on ? 'on' : ''}`}
                    disabled={!can}
                    title={`${name(e.c)} · custo ${e.cost}: ${tr(e.text)}${why ? ` (${why})` : ''}`}
                    onClick={() => {
                      if (on) {
                        setEvents((l) => l.filter((x) => x !== e.c.uid))
                        setEvPay((p) => {
                          const q = { ...p }
                          delete q[e.c.uid]
                          return q
                        })
                      } else if (e.payTrash) setPaying({ uid: e.c.uid, n: e.payTrash, picked: [] })
                      else setEvents((l) => [...l, e.c.uid])
                    }}
                  >
                    <CardImg id={e.c.id} alt={name(e.c)} card={byId.get(e.c.id)} />
                    <span className="pick-tag">
                      {e.value ? `+${e.value}` : 'efeito'} · {e.cost}🟣{e.payTrash ? ` · descarta ${e.payTrash}` : ''}
                    </span>
                  </button>
                )
              })}
            </div>
            {paying && (
              <div className="ev-pay">
                <span className="small">
                  Para usar <b>{name(s.hand.find((h) => h.uid === paying.uid))}</b>, escolha {paying.n} carta{paying.n > 1 ? 's' : ''} da mão para descartar:
                </span>
                <div className="a-cards">
                  {s.hand
                    .filter((h) => h.uid !== paying.uid && !counters.includes(h.uid) && !events.includes(h.uid) && !payUsed.has(h.uid))
                    .map((h) => (
                      <button
                        key={h.uid}
                        data-card-id={h.id}
                        className={`pick ${paying.picked.includes(h.uid) ? 'on' : ''}`}
                        onClick={() =>
                          setPaying((p) => (!p ? p : p.picked.includes(h.uid) ? { ...p, picked: p.picked.filter((x) => x !== h.uid) } : { ...p, picked: p.n === 1 ? [h.uid] : [...p.picked, h.uid].slice(0, p.n) }))
                        }
                      >
                        <CardImg id={h.id} alt={name(h)} card={byId.get(h.id)} />
                      </button>
                    ))}
                </div>
                <div className="row">
                  <button
                    className="primary"
                    disabled={paying.picked.length !== paying.n}
                    onClick={() => {
                      setEvPay((p) => ({ ...p, [paying.uid]: paying.picked }))
                      setEvents((l) => [...l, paying.uid])
                      setPaying(null)
                    }}
                  >
                    Descartar e usar
                  </button>
                  <button onClick={() => setPaying(null)}>Cancelar</button>
                </div>
              </div>
            )}
            <span className="muted small">Se o evento faz mais coisas (ex.: comprar), elas abrem ao concluir, antes do dano.</span>
          </div>
        )}
        <div className="battle-col battle-extra">
          <span className="a-label">Outros efeitos (±poder)</span>
          <div className="row">
            <button className="mini" onClick={() => setExtra((x) => x - 1000)}>
              −1000
            </button>
            <b>{extra >= 0 ? '+' : ''}{extra}</b>
            <button className="mini" onClick={() => setExtra((x) => x + 1000)}>
              +1000
            </button>
          </div>
          <span className="muted small">Some aqui bônus que o app não calculou.</span>
        </div>
      </div>
      )}
      <div className="battle-foot">
        <span>
          Defesa: <b className="pow">{defPower}</b> × Ataque: <b className="pow">{attack.power}</b> →{' '}
          {target && attackerGone ? (
            <strong className="good">o atacante saiu de campo, o ataque termina</strong>
          ) : target ? (
            <strong className={hit ? 'bad' : 'good'}>{hit ? (targetIsLeader ? 'leva dano' : 'KO') : 'resiste'}</strong>
          ) : (
            <strong className="good">o alvo saiu de campo, o ataque termina</strong>
          )}
        </span>
        {waiting && <span className="eq-warn"><Icon name="clock" size={16} /> {waiting}</span>}
        {tip && target && !attackerGone && !waiting && <TipButton at={`${targetUid}|${paidEv.value}|${extra}|${s.hand.length}`} ask={() => tip({ target: targetUid, blocked: !!blocker, plus: paidEv.value + extra })} />}
        <button className="primary" onClick={resolve} disabled={!!waiting || auto || (!!target && (curStep === 'block' || !!paying))}>
          Concluir defesa
        </button>
      </div>
    </div>
  )
}

/** Botões "🛡 Bloquear" em cima das cartas do campo que podem bloquear. */
function BlockButtons({ uids, onPick }: { uids: string[]; onPick: (uid: string) => void }) {
  const [, setT] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setT((n) => n + 1), 300)
    return () => clearInterval(t)
  }, [])
  return (
    <>
      {uids.map((u) => {
        const el = document.querySelector(`[data-uid="${CSS.escape(u)}"]`)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return (
          <button key={u} className="card-btn" style={{ left: r.left + r.width / 2, top: r.top + r.height * 0.78 }} onClick={() => onPick(u)}>
            <Icon name="shield" size={16} /> Bloquear
          </button>
        )
      })}
    </>
  )
}
