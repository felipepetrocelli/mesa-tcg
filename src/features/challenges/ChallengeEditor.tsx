import { useEffect, useMemo, useState } from 'react'
import { MAX_DON, MAX_TITLE, type Challenge } from '../../../shared/challenge'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import type { Session } from '../account/account'
import { searchCards, type Card } from '../decks/cards'
import { DeckOptions } from '../decks/DeckOptions'
import type { Deck } from '../decks/decks'
import { LEVEL_NAME, type Daily } from '../game/daily'
import type { Verdict } from '../game/puzzleCheck'
import { checkBoard, createChallenge } from './challenges'
import { bare, boardOf, EMPTY_DRAFT, FIELD_ZONES, fits, isEmpty, loadDraft, missing, saveDraft, ZONE_MAX, type Who, type Zone } from './draft'

const ZONES: { z: Zone; name: string; one: string; opp?: string }[] = [
  { z: 'leader', name: 'Líder', one: 'Escolher o Líder' },
  { z: 'chars', name: 'Personagens', one: 'Pôr Personagem' },
  { z: 'stage', name: 'Estágio', one: 'Pôr Estágio' },
  { z: 'hand', name: 'Mão', one: 'Pôr carta na mão' },
  { z: 'life', name: 'Vida', one: 'Pôr carta na vida', opp: 'A primeira é a de cima.' },
  { z: 'trash', name: 'Lixo', one: 'Pôr carta no lixo' },
]
const WHO: Record<Who, string> = { me: 'Quem resolve', opp: 'Oponente' }

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="ch-step">
      <span className="small">{label}</span>
      <button aria-label={`${label}: menos um`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button aria-label={`${label}: mais um`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

/** Escolha das cartas de um lugar da mesa: as do deck escolhido primeiro, ou a busca em todas. */
function Picker({ zone, title, left, decks, byId, onPick, onClose }: { zone: Zone; title: string; /** Quantas ainda cabem. */ left: number; decks: Deck[]; byId: Map<string, Card>; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [deck, setDeck] = useState(0)
  const [added, setAdded] = useState(0)
  const all = useMemo(() => [...byId.values()].filter((c) => c.id === c.baseId && fits(zone, c)), [byId, zone])
  const list = useMemo(() => {
    if (q.trim()) return searchCards(all, q, 60)
    const ids = zone === 'leader' ? decks.map((d) => d.leader ?? '') : Object.keys(decks[deck]?.cards ?? {})
    const own = new Set(ids.map((id) => id.split('_')[0]))
    return all.filter((c) => own.has(c.id)).sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || a.id.localeCompare(b.id))
  }, [q, all, zone, decks, deck])
  return (
    <Dialog className="ch-picker" icon="cards" title={title} onClose={onClose}>
      <div className="row ch-pick-top">
        <input value={q} aria-label="Buscar carta" placeholder="Nome ou código da carta" onChange={(e) => setQ(e.target.value)} />
        {zone !== 'leader' && !q.trim() && (
          <label className="small">
            Cartas do deck
            <select value={deck} onChange={(e) => setDeck(Number(e.target.value))}>
              <DeckOptions decks={decks} />
            </select>
          </label>
        )}
        {ZONE_MAX[zone] > 1 && (
          <button className="primary" onClick={onClose}>
            <Icon name="check" size={16} /> Pronto{added ? ` (${added})` : ''}
          </button>
        )}
      </div>
      {left <= 0 && <p className="small">Não cabem mais cartas aqui.</p>}
      {!list.length && <p className="muted small">{q.trim() ? 'Nenhuma carta encontrada para este lugar.' : 'Este deck não tem cartas para este lugar. Busque pelo nome ou código.'}</p>}
      <div className="ch-grid">
        {list.map((c) => (
          <button
            key={c.id}
            data-card-id={c.id}
            disabled={left <= 0}
            title={`${c.name} (${c.id})`}
            onClick={() => {
              onPick(c.id)
              setAdded(added + 1)
            }}
          >
            <CardImg id={c.id} alt={c.name} card={c} />
            <span translate="no">{c.name}</span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

function verdictText(v: Verdict | null, byId: Map<string, Card>): string {
  if (!v) return 'Não consegui conferir agora. Veja a sua internet e tente de novo.'
  if (v.kind === 'ok') return `Tem solução! Dificuldade: ${LEVEL_NAME[v.level]}.`
  if (v.kind === 'none') return 'Assim não dá para vencer neste turno: o oponente sempre tem uma defesa. Dê mais DON!! ou mais cartas a quem resolve, ou tire vida, counter ou bloqueador do oponente.'
  if (v.kind === 'big') return 'Há jogadas demais para conferir. Tire algumas cartas da mão ou do campo.'
  if (v.kind === 'hidden')
    return 'O resultado depende de algo que ninguém vê (como comprar do deck) ou de escolhas demais do oponente. Troque essas cartas.'
  const names = 'ids' in v ? v.ids.map((id) => byId.get(id)?.name ?? id).join(', ') : ''
  return `O oponente tem carta com efeito que não dá para prever na defesa. Troque: ${names}.`
}

/** Monta a mesa carta por carta, confere se dá para vencer e cria o desafio. */
export function ChallengeEditor({ session, decks, byId, onTest, onCreated, onBack }: { session: Session | null; decks: Deck[]; byId: Map<string, Card>; onTest: (board: Daily, title: string) => void; onCreated: (c: Challenge) => void; onBack: () => void }) {
  const [d, setD] = useState(loadDraft)
  const [pick, setPick] = useState<{ who: Who; z: Zone } | null>(null)
  /** Carta tocada na mesa: mostra o que dá para fazer com ela. */
  const [sel, setSel] = useState<{ who: Who; z: Zone; i: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [verdict, setVerdict] = useState<{ v: Verdict | null; key: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => saveDraft(d), [d])
  const board = d.me.leader.length && d.opp.leader.length ? boardOf(d) : null
  /** Mudou a mesa: a conferência de antes não vale mais. */
  const key = JSON.stringify(board)
  const checked = verdict?.key === key ? verdict : null
  const level = checked?.v?.kind === 'ok' ? checked.v.level : null
  const lack = missing(d, byId)

  const set = (who: Who, z: Zone, f: (l: string[]) => string[]) => setD((cur) => ({ ...cur, [who]: { ...cur[who], [z]: f(cur[who][z]) } }))
  const num = (who: Who, k: 'don' | 'lifeN', n: number) => setD((cur) => ({ ...cur, [who]: { ...cur[who], [k]: n } }))
  const add = (id: string) => {
    if (!pick) return
    const { who, z } = pick
    const max = ZONE_MAX[z]
    set(who, z, (l) => (max === 1 ? [id] : l.length < max ? [...l, id] : l))
    if (max === 1) setPick(null)
  }
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    await f().catch((e: Error) => setErr(e.message))
    setBusy(false)
  }
  const check = () => board && void run(async () => setVerdict({ v: await checkBoard(board, byId), key }))
  const create = () =>
    board &&
    level &&
    void run(async () => {
      const c = await createChallenge(d.title.trim(), { ...board, level })
      saveDraft(null)
      onCreated(c)
    })

  const zone = (who: Who, { z, name, one, opp }: (typeof ZONES)[number]) => {
    if (z === 'life' && who === 'me') return null
    const l = d[who][z]
    const on = sel?.who === who && sel.z === z ? sel.i : -1
    const cur = on >= 0 ? l[on] : undefined
    const field = FIELD_ZONES.includes(z)
    return (
      <div className={`ch-zone z-${z}`} key={z}>
        <span className="small">
          {name}
          {l.length > 0 && ZONE_MAX[z] > 1 ? ` (${l.length})` : ''} {opp && l.length > 1 && <span className="muted">{opp}</span>}
        </span>
        <div className="ch-cards">
          {l.map((c, i) => {
            const cd = byId.get(bare(c))
            return (
              <button key={i} className={`ch-card${c.endsWith('*') ? ' rested' : ''}${i === on ? ' on' : ''}`} data-card-id={bare(c)} title={cd?.name} aria-label={`${cd?.name ?? bare(c)}${c.endsWith('*') ? ' (descansada)' : ''}`} onClick={() => setSel(i === on ? null : { who, z, i })}>
                <CardImg id={bare(c)} alt={cd?.name ?? c} card={cd} />
              </button>
            )
          })}
          {l.length < ZONE_MAX[z] && (
            <button className="ch-add" title={one} aria-label={`${one} (${WHO[who]})`} onClick={() => (setSel(null), setPick({ who, z }))}>
              <Icon name="plus" size={20} />
            </button>
          )}
        </div>
        {cur && (
          <div className="row ch-acts">
            <strong className="small" translate="no">{byId.get(bare(cur))?.name ?? bare(cur)}</strong>
            {field && (
              <button onClick={() => set(who, z, (x) => x.map((c, i) => (i === on ? (c.endsWith('*') ? bare(c) : `${c}*`) : c)))}>
                <Icon name="refresh" size={16} /> {cur.endsWith('*') ? 'Deixar ativa' : 'Descansar'}
              </button>
            )}
            {z === 'leader' && (
              <button onClick={() => (setSel(null), setPick({ who, z }))}>
                <Icon name="swap" size={16} /> Trocar
              </button>
            )}
            {!field && l.length < ZONE_MAX[z] && (
              <button onClick={() => set(who, z, (x) => [...x, cur])}>
                <Icon name="copy" size={16} /> Repetir
              </button>
            )}
            {z === 'life' && on > 0 && (
              <button onClick={() => (set(who, z, (x) => [cur, ...x.filter((_, i) => i !== on)]), setSel({ who, z, i: 0 }))}>
                <Icon name="up" size={16} /> Pôr em cima
              </button>
            )}
            <button onClick={() => (set(who, z, (x) => x.filter((_, i) => i !== on)), setSel(null))}>
              <Icon name="trash" size={16} /> Tirar
            </button>
          </div>
        )}
      </div>
    )
  }
  const side = (who: Who) => (
    <section className={`panel ch-side s-${who}`} aria-label={WHO[who]}>
      <div className="ch-side-head">
        <h3>{WHO[who]}</h3>
        <Stepper label="DON!! ativos" value={d[who].don} max={MAX_DON} onChange={(n) => num(who, 'don', n)} />
        {who === 'me' && <Stepper label="Vidas" value={d.me.lifeN} max={ZONE_MAX.life} onChange={(n) => num('me', 'lifeN', n)} />}
      </div>
      {ZONES.map((z) => zone(who, z))}
    </section>
  )

  return (
    <>
      <div className="row">
        <button className="small-btn" onClick={onBack}>
          <Icon name="back" size={15} /> Desafios
        </button>
        {!isEmpty(d) && (
          <button className="small-btn" onClick={() => confirm('Limpar a mesa e começar outra?') && (setD(EMPTY_DRAFT), setSel(null))}>
            Limpar a mesa
          </button>
        )}
      </div>
      <p className="muted small">Monte o começo de um turno em que dá para vencer na hora. Quem resolve vê tudo, até a mão e a vida do oponente. Clique em uma carta da mesa para descansar ou tirar.</p>
      <div className="ch-sides">
        {side('opp')}
        {side('me')}
      </div>
      <label className="ch-title">
        Nome do desafio
        <input value={d.title} maxLength={MAX_TITLE} placeholder="Ex.: Ache a letal com 6 DON!!" onChange={(e) => setD({ ...d, title: e.target.value })} />
      </label>
      {lack && <p className="muted small">{lack}</p>}
      {busy && !level && <p className="small">Conferindo todas as defesas… Pode levar alguns segundos.</p>}
      {checked && !busy && <p className={`ch-verdict ${level ? 'ok' : 'bad'}`} role="status">{verdictText(checked.v, byId)}</p>}
      {err && <p className="tn-err" role="alert">{err}</p>}
      <div className="row ch-foot">
        {level ? (
          <button className="primary" disabled={busy || !session || !d.title.trim()} onClick={create}>
            Criar desafio
          </button>
        ) : (
          <button className="primary" disabled={busy || !!lack} onClick={check}>
            Conferir se tem solução
          </button>
        )}
        <button disabled={busy || !!lack} onClick={() => board && onTest({ ...board, level: level ?? 1 }, d.title.trim())}>
          <Icon name="play" size={16} /> Jogar para testar
        </button>
        {level && !session && <span className="small">Entre na sua conta, na tela inicial, para criar. A mesa fica guardada neste navegador.</span>}
        {level && session && !d.title.trim() && <span className="small">Dê um nome para o desafio.</span>}
      </div>
      {pick && (
        <Picker
          zone={pick.z}
          title={`${ZONES.find((x) => x.z === pick.z)!.name}: ${WHO[pick.who].toLowerCase()}`}
          left={ZONE_MAX[pick.z] === 1 ? 1 : ZONE_MAX[pick.z] - d[pick.who][pick.z].length}
          decks={decks}
          byId={byId}
          onPick={add}
          onClose={() => setPick(null)}
        />
      )}
    </>
  )
}
