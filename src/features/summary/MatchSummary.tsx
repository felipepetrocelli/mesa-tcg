/** Resumo da partida por câmera: as cartas dos dois decks, o contador final, duração e fotos dos momentos principais. */
import { useEffect, useMemo, useState } from 'react'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'
import type { Card } from '../decks/cards'
import type { Match } from '../game/history'
import { G } from '../../games'
import { finalLabel, matchGame } from '../game/counters'
import { duration, type Moment } from './moments'
import { loadShots } from './shotStore'
import './summary.css'

function Side({ p, byId, won, lead }: { lead: string; p: { name: string; leader?: string }; byId: Map<string, Card>; won: boolean }) {
  const card = p.leader ? byId.get(p.leader) : undefined
  return (
    <div className={`sum-side ${won ? 'won' : ''}`}>
      {p.leader ? (
        <span className="sum-card" data-card-id={p.leader}>
          <CardImg id={p.leader} alt={card?.name ?? p.leader} card={card} />
        </span>
      ) : (
        <span className="sum-card none">
          <Icon name="user" size={26} />
        </span>
      )}
      <b translate="no">{p.name}</b>
      <span className="muted small">{p.leader ? (card?.name ?? p.leader) : lead === 'Líder' ? 'Líder não identificado' : `Sem ${lead}`}</span>
    </div>
  )
}

/** Líderes, placar e duração. `score`: mostrar os jogos da melhor de 3 (no fim da partida a janela já mostra). */
export function SummaryHead({ m, byId, score }: { m: Match; byId: Map<string, Card>; score?: boolean }) {
  const [a, b] = m.end?.life ?? []
  const game = matchGame(m)
  return (
    <div className="sum-head">
      <Side lead={game.lead.label} p={m.me} byId={byId} won={m.result === 'win'} />
      <div className="sum-mid">
        {a != null && b != null && (
          <>
            <span className="muted small">{finalLabel(game)}</span>
            <b className="sum-life">
              {a} × {b}
            </b>
          </>
        )}
        {score && m.end?.score && (
          <span className="small">
            Melhor de 3: {m.end.score[0]} × {m.end.score[1]}
          </span>
        )}
        {m.end && (
          <span className="sum-fact">
            <Icon name="clock" size={15} /> {duration(m.end.at - m.at)}
          </span>
        )}
        <span className="muted small">
          {m.turns} turno{m.turns === 1 ? '' : 's'}
        </span>
      </div>
      <Side lead={game.lead.label} p={m.opp} byId={byId} won={m.result === 'loss'} />
    </div>
  )
}

function useUrl(b?: Blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!b) return setUrl('')
    const u = URL.createObjectURL(b)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [b])
  return url
}

function Photo({ blob, label }: { blob?: Blob; label: string }) {
  const url = useUrl(blob)
  if (!url) return null
  return (
    <figure>
      <img src={url} alt={label} />
      <figcaption translate="no">{label}</figcaption>
    </figure>
  )
}

/** Miniatura de um momento. `blob`: qual das fotos dele mostrar. */
export function Thumb({ m, blob, on, text, onClick }: { m: Moment; blob?: Blob; on: boolean; text: string; onClick: () => void }) {
  const url = useUrl(blob)
  return (
    <button className={`sum-thumb ${on ? 'on' : ''}`} aria-pressed={on} title={text} onClick={onClick}>
      {url && <img src={url} alt="" />}
      <span>{m.kind === 'start' ? 'Começo' : m.kind === 'end' ? 'Fim' : `Turno ${m.turn}`}</span>
    </button>
  )
}

/** Fotos dos momentos principais: a escolhida em cima, as outras embaixo. */
export function SummaryPhotos({ moments, names, label = G.counters[0].label }: { moments: Moment[]; names: [string, string]; /** Nome do contador principal do jogo da partida. */ label?: string }) {
  const [at, setAt] = useState<number | null>(null)
  const texts = useMemo(
    () =>
      moments.map((m) => {
        if (m.kind === 'start') return 'Começo da partida'
        if (m.kind === 'end') return `Fim da partida, no turno ${m.turn}`
        if (m.kind === 'turn') return `Começo do turno ${m.turn}`
        return `Turno ${m.turn}: ${m.life!.map((d) => `${label} de ${names[d.who === 'me' ? 0 : 1]}: ${d.from} → ${d.to}`).join(' · ')}`
      }),
    [moments, names, label],
  )
  if (!moments.length) return null
  // Abre no golpe mais recente que tem foto; sem dano, no fim.
  const first = moments.findLastIndex((m) => m.kind === 'life')
  const picked = moments.findIndex((m) => m.at === at)
  const i = picked >= 0 ? picked : first >= 0 ? first : moments.length - 1
  const m = moments[i]
  return (
    <section className="sum-photos">
      <h3>Momentos da partida</h3>
      <div className="sum-pair">
        <Photo blob={m.opp} label={names[1]} />
        <Photo blob={m.mine} label={names[0]} />
      </div>
      <div className="sum-cap">
        <button disabled={i === 0} onClick={() => setAt(moments[i - 1].at)} title="Foto anterior" aria-label="Foto anterior">
          <Icon name="prev" />
        </button>
        <span role="status">{texts[i]}</span>
        <button disabled={i === moments.length - 1} onClick={() => setAt(moments[i + 1].at)} title="Próxima foto" aria-label="Próxima foto">
          <Icon name="next" />
        </button>
      </div>
      <div className="sum-strip">
        {moments.map((x, k) => (
          <Thumb key={x.at} m={x} blob={x.opp ?? x.mine} on={k === i} text={texts[k]} onClick={() => setAt(x.at)} />
        ))}
      </div>
      <p className="muted small">As fotos ficam só neste aparelho e saem junto com a partida do histórico.</p>
    </section>
  )
}

/** Resumo de uma partida do histórico. */
export function SavedSummary({ m, byId }: { m: Match; byId: Map<string, Card> }) {
  const [moments, setMoments] = useState<Moment[] | null>(null)
  useEffect(() => {
    let live = true
    void loadShots(m.id).then((x) => live && setMoments(x))
    return () => {
      live = false
    }
  }, [m.id])
  const names = useMemo<[string, string]>(() => [m.me.name, m.opp.name], [m.me.name, m.opp.name])
  return (
    <div className="sum-saved">
      <SummaryHead m={m} byId={byId} score />
      {moments && (moments.length ? <SummaryPhotos moments={moments} names={names} label={matchGame(m).counters[0].label} /> : <p className="muted small">Sem fotos desta partida neste aparelho.</p>)}
    </div>
  )
}
