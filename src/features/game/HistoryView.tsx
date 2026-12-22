import { BASE } from '../account/account'
import { StatsView } from '../profile/StatsView'
import { useEffect, useMemo, useState } from 'react'
import type { Card } from '../decks/cards'
import { deleteMatch, loadHistory, type Match } from './history'
import { CardImg } from '../../shared/CardImg'
import { LogText } from '../../shared/LogText'
import { OppBoardView } from './VirtualPlay'

const KIND: Record<Match['kind'], string> = { online: 'Online', solo: 'Prática solo', robo: 'Contra o robô' }
const fmt = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Lista das partidas guardadas neste navegador e o replay jogada a jogada. */
export function HistoryView({ byId, onClose }: { byId: Map<string, Card>; onClose: () => void }) {
  const [list, setList] = useState(loadHistory)
  const [open, setOpen] = useState<Match | null>(null)
  const [tab, setTab] = useState<'hist' | 'stats'>('hist')
  if (open) return <Replay m={open} byId={byId} onBack={() => setOpen(null)} onClose={onClose} />
  const name = (id?: string) => (id ? (byId.get(id)?.name ?? id) : '?')
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog history" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>{tab === 'hist' ? '📜 Histórico de partidas' : '📊 Estatísticas'}</strong>
          <div className="seg">
            <button className={tab === 'hist' ? 'on' : ''} onClick={() => setTab('hist')}>
              📜 Partidas
            </button>
            <button className={tab === 'stats' ? 'on' : ''} onClick={() => setTab('stats')}>
              📊 Estatísticas
            </button>
          </div>
          <button onClick={onClose}>Fechar</button>
        </div>
        {tab === 'stats' && <StatsView byId={byId} />}
        {tab === 'hist' && (
        <>
        <p className="muted small">As últimas {12} partidas ficam guardadas neste navegador. Clique numa para rever jogada a jogada.</p>
        {!list.length && <p className="muted">Nenhuma partida ainda. Jogue uma partida online, na Prática solo ou contra o robô.</p>}
        <div className="hist-list">
          {list.map((m) => (
            <div key={m.id} className={`hist-item ${m.result ?? ''}`}>
              <button className="hist-open" onClick={() => setOpen(m)}>
                <span className="hist-res">{m.result === 'win' ? '🏆 Vitória' : m.result === 'loss' ? 'Derrota' : 'Sem resultado'}</span>
                <span>
                  <b>{name(m.me.leader)}</b> <span className="muted">({m.me.name})</span> × <b>{name(m.opp.leader)}</b> <span className="muted">({m.opp.name})</span>
                </span>
                <span className="muted small">
                  {KIND[m.kind]} · {fmt(m.at)} · {m.turns} turno{m.turns === 1 ? '' : 's'} · {m.frames.length} jogadas
                </span>
              </button>
              <button
                className="mini"
                title="Apagar do histórico"
                onClick={() => {
                  deleteMatch(m.id)
                  setList(loadHistory())
                }}
              >
                🗑
              </button>
            </div>
          ))}
        </div>
        </>
        )}
      </div>
    </div>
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
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>🎬 Replay compartilhado</strong>
          <button onClick={onClose}>Fechar</button>
        </div>
        <p>{err || 'Carregando…'}</p>
      </div>
    </div>
  )
}

function ShareButton({ m }: { m: Match }) {
  const [msg, setMsg] = useState<string | null>(null)
  const share = async () => {
    if (BASE === null) return setMsg('Compartilhar só funciona no site publicado.')
    setMsg('Enviando…')
    try {
      const r = await fetch(`${BASE}/api/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ match: m }) })
      const d = (await r.json()) as { id?: string; error?: string }
      if (!r.ok || !d.id) throw new Error(d.error ?? `Erro ${r.status}`)
      const url = `${location.origin}${location.pathname}?replay=${d.id}`
      await navigator.clipboard?.writeText(url).catch(() => {})
      setMsg(url)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  return (
    <span className="replay-share">
      <button onClick={() => void share()} title="Cria um link para qualquer pessoa assistir esta partida, sem conta">
        🔗 Compartilhar
      </button>
      {msg && (msg.startsWith('http') ? <input readOnly value={msg} onFocus={(e) => e.target.select()} title="Link copiado" /> : <span className="small muted">{msg}</span>)}
      {msg?.startsWith('http') && <span className="small muted">Link copiado!</span>}
    </span>
  )
}

function Replay({ m, byId, onBack, onClose, shared }: { m: Match; byId: Map<string, Card>; onBack: () => void; onClose: () => void; shared?: boolean }) {
  const last = Math.max(0, m.frames.length - 1)
  const [i, setI] = useState(last)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setI((x) => (x >= last ? (setPlaying(false), x) : x + 1)), 900)
    return () => clearInterval(t)
  }, [playing, last])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
      if (e.key === 'ArrowRight') setI((x) => Math.min(last, x + 1))
      if (e.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [last, onBack])
  const f = m.frames[i]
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
  const log = f ? m.log.slice(0, f.n) : m.log
  // Turnos: atalhos para o primeiro quadro de cada turno.
  const turnStarts = useMemo(() => {
    const out: { t: number; i: number }[] = []
    m.frames.forEach((fr, k) => {
      if (!out.length || out[out.length - 1].t !== fr.t) out.push({ t: fr.t, i: k })
    })
    return out
  }, [m])
  return (
    <div className="overlay replay-ov">
      <div className="dialog replay-win">
        <div className="dialog-head">
          <strong>
            📜 {m.me.name} × {m.opp.name} · {fmt(m.at)}
          </strong>
          <span className="row">
            {!shared && <ShareButton m={m} />}
            {!shared && <button onClick={onBack}>← Lista</button>}
            <button onClick={onClose}>Fechar</button>
          </span>
        </div>
        <div className="replay-body">
          <div className="replay-boards">
            {m.frames.every((fr) => !fr.a && !fr.b) && <p className="muted">Essa partida foi só com câmera: não há tabuleiro digital para rever, só o registro ao lado.</p>}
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
            <div className="log-list">
              {[...log].reverse().map((e, k) => (
                <div key={k} className={`log-item ${e.from}`}>
                  {e.from !== 'sistema' && <span className="who">{e.from === 'eu' ? m.me.name : m.opp.name}</span>} <LogText text={e.text} names={names} />
                </div>
              ))}
            </div>
          </div>
        </div>
        {m.frames.length > 0 && (
          <div className="replay-ctl">
            <button onClick={() => setI(0)} disabled={i === 0}>
              ⏮
            </button>
            <button onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>
              ◀
            </button>
            <button onClick={() => setPlaying((p) => !p)}>{playing ? '⏸' : '▶ Assistir'}</button>
            <button onClick={() => setI((x) => Math.min(last, x + 1))} disabled={i === last}>
              ▶
            </button>
            <button onClick={() => setI(last)} disabled={i === last}>
              ⏭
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
          </div>
        )}
      </div>
    </div>
  )
}
