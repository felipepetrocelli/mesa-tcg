import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { LOCALE } from '../../i18n'
import { BASE, type Session } from '../account/account'
import { canNominate } from '../highlights/candidate'
import { NominateDialog } from '../highlights/NominateDialog'
import { StatsView } from '../profile/StatsView'
import { useContext, useEffect, useMemo, useState } from 'react'
import type { Card } from '../decks/cards'
import { deleteMatch, loadHistory, restoreMatch, type Match } from './history'
import { withoutHidden } from './frames'
import { analyze } from './analysis'
import { SavedSummary } from '../summary/MatchSummary'
import { pruneShots } from '../summary/shotStore'
import { MatchAnalysis } from './MatchAnalysis'
import { PlayFrom, turnPoints } from './playFrom'
import { PlayFromDialog } from './PlayFromDialog'
import { ShareStory } from '../../app/lazy'
import { winStory, type Story } from '../share/story'
import { CardImg } from '../../shared/CardImg'
import { LogText } from '../../shared/LogText'
import { OppBoardView } from './VirtualPlay'
import { DIGITAL_ON } from '../../shared/digital'

const KIND: Record<Match['kind'], string> = { online: 'Online', solo: 'Prática solo', robo: 'Contra o robô' }
const fmt = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Lista das partidas guardadas neste navegador e o replay jogada a jogada. */
export function HistoryView({ byId, session, onClose }: { byId: Map<string, Card>; session?: Session | null; onClose: () => void }) {
  const [nominee, setNominee] = useState<Match | null>(null)
  const [list, setList] = useState(loadHistory)
  // Partida apagada leva as fotos junto; só ao fechar a janela, porque dá para desfazer.
  useEffect(() => () => void pruneShots(), [])
  const [open, setOpen] = useState<Match | null>(null)
  const [tab, setTab] = useState<'hist' | 'stats'>('hist')
  const [story, setStory] = useState<Story | null>(null)
  /** Apagada há pouco: dá para desfazer por alguns segundos. */
  const [gone, setGone] = useState<Match | null>(null)
  useEffect(() => {
    if (!gone) return
    const t = setTimeout(() => setGone(null), 8000)
    return () => clearTimeout(t)
  }, [gone])
  if (open) return <Replay m={open} byId={byId} onBack={() => setOpen(null)} onClose={onClose} />
  const name = (id?: string) => (id ? (byId.get(id)?.name ?? id) : '?')
  return (
    <Dialog
      className="history"
      icon="history"
      title={tab === 'hist' ? 'Histórico de partidas' : 'Estatísticas'}
      onClose={onClose}
      actions={
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'hist', label: 'Partidas', icon: 'history' },
            { id: 'stats', label: 'Estatísticas', icon: 'chart' },
          ]}
        />
      }
    >
        {tab === 'stats' && <StatsView byId={byId} />}
        {tab === 'hist' && (
        <>
        {list.length ? (
          <p className="muted small">{DIGITAL_ON ? <>As últimas {12} partidas ficam guardadas neste navegador. Clique numa para rever jogada a jogada.</> : <>As últimas {12} partidas ficam guardadas neste navegador. Clique numa para rever o resumo.</>}</p>
        ) : (
          <div className="no-items">
            <Icon name="history" size={34} />
            <strong>Nenhuma partida ainda</strong>
            <p className="muted small">{DIGITAL_ON ? 'Jogue uma partida online, na Prática solo ou contra o robô.' : 'Jogue uma partida online: o resumo dela aparece aqui.'}</p>
          </div>
        )}
        {gone && (
          <div className="undo-bar" role="status">
            <span>Partida apagada do histórico.</span>
            <button
              onClick={() => {
                restoreMatch(gone)
                setList(loadHistory())
                setGone(null)
              }}
            >
              <Icon name="undo" size={16} /> Desfazer
            </button>
          </div>
        )}
        <div className="hist-list">
          {list.map((m) => (
            <div key={m.id} className={`hist-item ${m.result ?? ''}`}>
              <button className="hist-open" onClick={() => setOpen(m)}>
                <span className="hist-res">{m.result === 'win' ? 'Vitória' : m.result === 'loss' ? 'Derrota' : 'Sem resultado'}</span>
                <span>
                  <b>{name(m.me.leader)}</b> <span className="muted">({m.me.name})</span> × <b>{name(m.opp.leader)}</b> <span className="muted">({m.opp.name})</span>
                </span>
                <span className="muted small">
                  {KIND[m.kind]} · {fmt(m.at)} · {m.turns} turno{m.turns === 1 ? '' : 's'} · {m.frames.length} jogadas
                </span>
              </button>
              {m.result === 'win' && m.kind !== 'solo' && !m.watched && (
                <button className="mini" title="Compartilhar vitória nos stories" aria-label="Compartilhar vitória nos stories" onClick={() => setStory(winStory(m, byId))}>
                  <Icon name="image" size={18} />
                </button>
              )}
              {DIGITAL_ON && canNominate(m, session?.user) && (
                <button className="mini" title="Indicar para os destaques" aria-label="Indicar para os destaques" onClick={() => setNominee(m)}>
                  <Icon name="star" size={17} />
                </button>
              )}
              <button
                className="mini"
                title="Apagar do histórico"
                aria-label="Apagar do histórico"
                onClick={() => {
                  deleteMatch(m.id)
                  setList(loadHistory())
                  setGone(m)
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            </div>
          ))}
        </div>
        </>
        )}
        {DIGITAL_ON && nominee && session && <NominateDialog m={nominee} session={session} byId={byId} onClose={() => setNominee(null)} />}
        {story && <ShareStory story={story} onClose={() => setStory(null)} />}
    </Dialog>
  )
}

/** Abre um replay compartilhado (?replay=código). */
export function SharedReplay({ id, byId, onClose }: { id: string; byId: Map<string, Card>; onClose: () => void }) {
  const [m, setM] = useState<Match | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (BASE === null) return setErr('Abra o link no site publicado para ver o replay.')
    fetch(`${BASE}/api/replay/${encodeURIComponent(id)}`)
      .then(async (r) => {
        const d = (await r.json()) as { match?: Match; error?: string }
        if (!r.ok || !d.match) throw new Error(d.error ?? 'Replay não encontrado.')
        setM(d.match)
      })
      .catch((e: Error) => setErr(e.message))
  }, [id])
  if (m) return <Replay m={m} byId={byId} onBack={onClose} onClose={onClose} shared />
  return (
    <Dialog icon="play" title="Replay compartilhado" onClose={onClose}>
      <p>{err || 'Carregando…'}</p>
    </Dialog>
  )
}

function ShareButton({ m }: { m: Match }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const share = async () => {
    if (BASE === null) return setMsg('Compartilhar só funciona no site publicado.')
    setMsg('Enviando…')
    try {
      const r = await fetch(`${BASE}/api/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ match: { ...withoutHidden(m), accs: undefined } }) })
      const d = (await r.json()) as { id?: string; error?: string }
      if (!r.ok || !d.id) throw new Error(d.error ?? `Erro ${r.status}`)
      const url = `${location.origin}${location.pathname}?replay=${d.id}`
      // O iPhone não deixa copiar depois de esperar o servidor: aí o jogador copia do campo.
      setCopied(await navigator.clipboard.writeText(url).then(() => true, () => false))
      setMsg(url)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  return (
    <span className="replay-share">
      <button onClick={() => void share()} title="Cria um link para qualquer pessoa assistir esta partida, sem conta">
        <Icon name="link" size={16} /> Compartilhar
      </button>
      {msg && (msg.startsWith('http') ? <input readOnly value={msg} onFocus={(e) => e.target.select()} title="Link da partida" /> : <span className="small muted">{msg}</span>)}
      {msg?.startsWith('http') && <span className="small muted">{copied ? 'Link copiado!' : 'Toque no link e copie.'}</span>}
    </span>
  )
}

/** Replay de uma partida. `analysis`: já abre na análise (fim da partida); `fromStart`: abre na primeira jogada; sem `onBack`, não há lista para voltar. */
export function Replay({ m, byId, onBack, onClose, shared, analysis, fromStart }: { m: Match; byId: Map<string, Card>; onBack?: () => void; onClose: () => void; shared?: boolean; analysis?: boolean; fromStart?: boolean }) {
  // Sem os dois tabuleiros digitais (cartas físicas) não há o que analisar.
  const hasAnalysis = DIGITAL_ON || m.frames.some((fr) => fr.a && fr.b)
  const [side, setSide] = useState<'log' | 'analise' | 'fotos'>(analysis && hasAnalysis ? 'analise' : 'log')
  const report = useMemo(() => analyze(m, byId), [m, byId])
  const last = Math.max(0, m.frames.length - 1)
  const [i, setI] = useState(fromStart ? 0 : last)
  const [playing, setPlaying] = useState(false)
  /** Jogar de novo a partir de um turno: só com os dois tabuleiros digitais. */
  const from = useContext(PlayFrom)
  const canPlay = useMemo(() => !!from && turnPoints(m).length > 0, [from, m])
  const [picking, setPicking] = useState(false)
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setI((x) => (x >= last ? (setPlaying(false), x) : x + 1)), 900)
    return () => clearInterval(t)
  }, [playing, last])
  useEffect(() => {
    // Antes de todos: com o replay aberto por cima de uma partida, as setas não podem mexer nela.
    const k = (e: KeyboardEvent) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.stopImmediatePropagation()
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
      if (e.key === 'ArrowRight') setI((x) => Math.min(last, x + 1))
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [last])
  const f = m.frames[i]
  const noBoards = m.frames.every((fr) => !fr.a && !fr.b)
  const names = useMemo(() => {
    const out = new Map<string, string>()
    for (const fr of [m.frames[0], m.frames[last]])
      for (const b of [fr?.a, fr?.b])
        for (const c of [b?.leader, ...(b?.chars ?? []), ...(b?.trash ?? [])]) {
          const cd = c && byId.get(c.id)
          if (cd) out.set(cd.name, cd.id)
        }
    return out
  }, [m, last, byId])
  // No fim, o registro inteiro: o que veio depois do último quadro também conta.
  const log = f && i < last ? m.log.slice(0, f.n) : m.log
  // Turnos: atalhos para o primeiro quadro de cada turno.
  const turnStarts = useMemo(() => {
    const out: { t: number; i: number }[] = []
    m.frames.forEach((fr, k) => {
      if (!out.length || out[out.length - 1].t !== fr.t) out.push({ t: fr.t, i: k })
    })
    return out
  }, [m])
  return (
    <Dialog
      className="replay-win"
      icon="history"
      title={`${m.me.name} × ${m.opp.name} · ${fmt(m.at)}`}
      onClose={onClose}
      stay
      actions={
        !shared && (
          <>
            {/* Partida com tabuleiro digital não ganha link novo. */}
            {(DIGITAL_ON || noBoards) && <ShareButton m={m} />}
            {onBack && (
              <button onClick={onBack}>
                <Icon name="back" size={16} /> Lista
              </button>
            )}
          </>
        )
      }
    >
        <div className="replay-body">
          <div className="replay-boards">
            {noBoards && m.cam && !shared && <SavedSummary m={m} byId={byId} />}
            {noBoards && (!m.cam || shared) && <p className="muted">Essa partida foi só com câmera: não há tabuleiro digital para rever, só o registro ao lado.</p>}
            {f?.b && (
              <div className="replay-side theirs-side">
                <span className="a-label">{m.opp.name}</span>
                <OppBoardView b={f.b} byId={byId} onFocus={() => {}} who={m.opp.name} fxKey={m.id} />
              </div>
            )}
            {f?.a && (
              <div className="replay-side mine-side">
                <span className="a-label">{m.me.name}</span>
                <div className="replay-hand">
                  <span className="a-label">Mão · {f.h.length}</span>
                  {f.h.map((id, k) => (
                    <span key={k} className="replay-card" data-card-id={id}>
                      <CardImg id={id} alt={byId.get(id)?.name ?? id} card={byId.get(id)} />
                    </span>
                  ))}
                </div>
                <OppBoardView b={f.a} byId={byId} onFocus={() => {}} who={m.me.name} fxKey={m.id} />
              </div>
            )}
          </div>
          <div className="replay-log panel log">
            <Tabs
              className="replay-tabs"
              value={side}
              onChange={setSide}
              items={[
                { id: 'log', label: 'Registro', icon: 'book' },
                ...(hasAnalysis ? [{ id: 'analise' as const, label: 'Análise', icon: 'trend' as const }] : []),
                ...(m.cam && !shared && !noBoards ? [{ id: 'fotos' as const, label: 'Resumo', icon: 'image' as const }] : []),
              ]}
            />
            {side === 'fotos' && <SavedSummary m={m} byId={byId} />}
            {side === 'analise' && !byId.size && <p className="muted small">Carregando as cartas…</p>}
            {side === 'analise' && byId.size > 0 && <MatchAnalysis m={m} report={report} at={i} onGo={(k) => (setPlaying(false), setI(k))} />}
            {side === 'log' && <div className="log-list">
              {[...log].reverse().map((e, k) => (
                <div key={k} className={`log-item ${e.from}`}>
                  {e.from !== 'sistema' && <span className="who">{e.from === 'eu' ? m.me.name : m.opp.name}</span>} <LogText text={e.text} names={names} />
                </div>
              ))}
            </div>}
          </div>
        </div>
        {m.frames.length > 0 && !(noBoards && m.cam) && (
          <div className="replay-ctl">
            <button onClick={() => setI(0)} disabled={i === 0} title="Ir para o começo" aria-label="Ir para o começo">
              <Icon name="first" />
            </button>
            <button onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} title="Voltar uma jogada" aria-label="Voltar uma jogada">
              <Icon name="prev" />
            </button>
            <button onClick={() => setPlaying((p) => !p)}>{playing ? <><Icon name="pause" size={17} /> Pausar</> : <><Icon name="play" size={17} /> Assistir</>}</button>
            <button onClick={() => setI((x) => Math.min(last, x + 1))} disabled={i === last} title="Avançar uma jogada" aria-label="Avançar uma jogada">
              <Icon name="next" />
            </button>
            <button onClick={() => setI(last)} disabled={i === last} title="Ir para o fim" aria-label="Ir para o fim">
              <Icon name="last" />
            </button>
            <input type="range" min={0} max={last} value={i} onChange={(e) => setI(Number(e.target.value))} />
            <span className="replay-n">
              Turno {f?.t ?? 0} · {i + 1}/{m.frames.length}
            </span>
            <select value={turnStarts.findLast((x) => x.i <= i)?.i ?? 0} onChange={(e) => setI(Number(e.target.value))} title="Ir para o turno">
              {turnStarts.map((x) => (
                <option key={x.i} value={x.i}>
                  Turno {x.t}
                </option>
              ))}
            </select>
            {DIGITAL_ON && canPlay && (
              <button className="primary replay-play" disabled={!byId.size} title="Continue a partida a partir de um turno, contra o robô" onClick={() => (setPlaying(false), setPicking(true))}>
                <Icon name="robot" size={17} /> Jogar daqui
              </button>
            )}
          </div>
        )}
        {DIGITAL_ON && from && picking && <PlayFromDialog m={m} at={i} decks={from.decks} byId={byId} onStart={from.start} onClose={() => setPicking(false)} />}
    </Dialog>
  )
}
