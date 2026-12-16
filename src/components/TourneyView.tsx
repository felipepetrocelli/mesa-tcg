import { useCallback, useEffect, useState } from 'react'
import {
  champion,
  createRemote,
  createTourney,
  finished,
  FORMAT_HELP,
  FORMAT_LABEL,
  forgetTourney,
  loadRemote,
  matchRoom,
  myTourneys,
  rememberTourney,
  roundDone,
  setCurMatch,
  setResult,
  standings,
  tourneyOnline,
  updateRemote,
  type TFormat,
  type Tourney,
} from '../lib/tourney'

type Props = {
  myName: string
  initialCode?: string
  /** Pode entrar numa sala agora (nome e câmera/deck prontos)? */
  ready: boolean
  notReadyText: string
  /** Abre a sala da partida: quem está à esquerda cria, o outro entra. */
  onPlay: (room: string, host: boolean) => void
  onClose: () => void
}

const meKey = (code: string) => `mesa.tme.${code}`

/** Torneio entre amigos: criar, entrar por código, rodadas, resultados e classificação. */
export function TourneyView(p: Props) {
  const [code, setCode] = useState<string | null>(p.initialCode || null)
  const [t, setT] = useState<Tourney | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [me, setMe] = useState<number>(-1)

  const load = useCallback(
    async (c: string, quiet = false) => {
      try {
        const st = await loadRemote(c)
        setT(st.data)
        setErr(null)
        rememberTourney(c, st.data.name)
        const saved = localStorage.getItem(meKey(c))
        if (saved !== null) setMe(Number(saved))
        else {
          const i = st.data.players.findIndex((n) => n.trim().toLowerCase() === p.myName.trim().toLowerCase())
          setMe(i)
        }
      } catch (e) {
        if (!quiet) setErr((e as Error).message)
      }
    },
    [p.myName],
  )

  useEffect(() => {
    if (!code) return
    void load(code)
    // Atualiza sozinho para ver os resultados dos amigos.
    const id = setInterval(() => void load(code, true), 5000)
    return () => clearInterval(id)
  }, [code, load])

  const report = async (r: number, m: number, w: number | null) => {
    if (!code) return
    setBusy(true)
    try {
      const st = await updateRemote(code, (x) => setResult(x, r, m, w))
      setT(st.data)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }

  const invite = async () => {
    if (!code || !t) return
    const url = new URL(location.href)
    url.search = ''
    url.searchParams.set('torneio', code)
    const text = tourneyOnline
      ? `Torneio "${t.name}" no Playmat Live! Entre aqui: ${url.toString()} (código ${code})`
      : `Torneio "${t.name}" no Playmat Live, código ${code}`
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
    if (nav.share && tourneyOnline) {
      try {
        await nav.share({ title: 'Playmat Live', text: `Torneio "${t.name}" no Playmat Live!`, url: url.toString() })
        return
      } catch {
        /* copia */
      }
    }
    await navigator.clipboard.writeText(text).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const close = () => {
    const url = new URL(location.href)
    if (url.searchParams.has('torneio')) {
      url.searchParams.delete('torneio')
      history.replaceState(null, '', url)
    }
    p.onClose()
  }

  return (
    <div className="overlay" onClick={close}>
      <div className="dialog tourney" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>🏆 {t && code ? t.name : 'Torneio entre amigos'}</strong>
          {code && (
            <button
              onClick={() => {
                setCode(null)
                setT(null)
                setErr(null)
              }}
            >
              ← Torneios
            </button>
          )}
          <button onClick={close}>Fechar</button>
        </div>
        {err && <p className="tn-err">{err}</p>}
        {!code && <Start myName={p.myName} onOpen={(c) => setCode(c)} />}
        {code && !t && !err && <p className="muted">Carregando o torneio…</p>}
        {code && t && (
          <Board
            t={t}
            code={code}
            me={me}
            setMe={(i) => {
              setMe(i)
              localStorage.setItem(meKey(code), String(i))
            }}
            busy={busy}
            report={report}
            invite={invite}
            copied={copied}
            ready={p.ready}
            notReadyText={p.notReadyText}
            onPlay={(r, m, host, room) => {
              setCurMatch({ code, r, m, room, me })
              p.onPlay(room, host)
            }}
          />
        )}
      </div>
    </div>
  )
}

function Start({ myName, onOpen }: { myName: string; onOpen: (code: string) => void }) {
  const [name, setName] = useState(() => `Torneio de ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`)
  const [players, setPlayers] = useState(myName.trim() ? myName.trim() + '\n' : '')
  const [format, setFormat] = useState<TFormat>('swiss')
  const [join, setJoin] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState(myTourneys)
  const names = [...new Set(players.split(/\r?\n|,/).map((s) => s.trim().slice(0, 24)).filter(Boolean))]
  const create = async () => {
    if (names.length < 2) return setErr('Coloque pelo menos 2 jogadores.')
    if (names.length > 64) return setErr('No máximo 64 jogadores.')
    setBusy(true)
    setErr(null)
    try {
      const t = createTourney(name.trim() || 'Torneio', names, format)
      const code = await createRemote(t)
      rememberTourney(code, t.name)
      onOpen(code)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <div className="tn-start">
      <section className="panel">
        <h3>Criar torneio</h3>
        <label>
          Nome
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Jogadores (um por linha) · {names.length}
          <textarea rows={6} value={players} placeholder={'Felipe\nAna\nBruno\nCarla'} onChange={(e) => setPlayers(e.target.value)} />
        </label>
        <label>
          Formato
          <select value={format} onChange={(e) => setFormat(e.target.value as TFormat)}>
            {(Object.keys(FORMAT_LABEL) as TFormat[]).map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">{FORMAT_HELP[format]}</p>
        {err && <p className="tn-err">{err}</p>}
        <button className="primary" disabled={busy || names.length < 2} onClick={() => void create()}>
          {busy ? 'Criando…' : 'Criar e sortear a 1ª rodada'}
        </button>
        {!tourneyOnline && <p className="muted small">No arquivo local o torneio fica só neste navegador. Para os amigos verem pelo celular, use o site publicado.</p>}
      </section>
      <section className="panel">
        <h3>Entrar num torneio</h3>
        <div className="row">
          <input value={join} maxLength={5} placeholder="Código do torneio" onChange={(e) => setJoin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          <button disabled={join.length !== 5} onClick={() => onOpen(join)}>
            Entrar
          </button>
        </div>
        {list.length > 0 && (
          <>
            <h3>Meus torneios</h3>
            <ul className="tn-list">
              {list.map((x) => (
                <li key={x.code}>
                  <button className="link" onClick={() => onOpen(x.code)}>
                    {x.name} <span className="muted">({x.code})</span>
                  </button>
                  <button
                    className="small-btn"
                    title="Tirar da lista"
                    onClick={() => {
                      forgetTourney(x.code)
                      setList(myTourneys())
                    }}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}

type BoardProps = {
  t: Tourney
  code: string
  me: number
  setMe: (i: number) => void
  busy: boolean
  report: (r: number, m: number, w: number | null) => Promise<void>
  invite: () => Promise<void>
  copied: boolean
  ready: boolean
  notReadyText: string
  onPlay: (r: number, m: number, host: boolean, room: string) => void
}

function Board({ t, code, me, setMe, busy, report, invite, copied, ready, notReadyText, onPlay }: BoardProps) {
  const st = standings(t)
  const champ = champion(t)
  const done = finished(t)
  const [showAll, setShowAll] = useState(false)
  const cur = t.rounds.findIndex((r) => !roundDone(r))
  const curIdx = cur < 0 ? t.rounds.length - 1 : cur
  const shown = showAll ? t.rounds.map((_, i) => i).reverse() : [curIdx]
  const editable = (r: number) => t.format === 'rr' || r === t.rounds.length - 1
  return (
    <div className="tn-board">
      <div className="row tn-meta">
        <span className="tn-chip">{FORMAT_LABEL[t.format]}</span>
        <span className="tn-chip">
          Rodada {Math.min(curIdx + 1, t.maxRounds)} de {t.maxRounds}
        </span>
        <span className="tn-chip">
          Código <b>{code}</b>
        </span>
        <button onClick={() => void invite()}>{copied ? 'Copiado!' : '📨 Convidar amigos'}</button>
        <label className="tn-me">
          Quem é você?
          <select value={me} onChange={(e) => setMe(Number(e.target.value))}>
            <option value={-1}>Só olhando</option>
            {t.players.map((n, i) => (
              <option key={i} value={i}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {champ !== null && (
        <div className="tn-champ">
          🏆 1º lugar: <b>{t.players[champ]}</b>!
        </div>
      )}
      <div className="tn-cols">
        <section>
          <div className="row tn-rhead">
            <h3>{showAll ? 'Todas as rodadas' : done ? 'Última rodada' : `Rodada ${curIdx + 1}`}</h3>
            {t.rounds.length > 1 && (
              <button className="small-btn" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Só a atual' : 'Ver todas'}
              </button>
            )}
          </div>
          {shown.map((r) => (
            <div key={r} className="tn-round">
              {showAll && <h4>Rodada {r + 1}</h4>}
              {t.rounds[r].map((m, i) => {
                const A = t.players[m.a]
                if (m.b === null)
                  return (
                    <div key={i} className="tn-match bye">
                      <span className={`tn-p${t.format === 'rr' ? '' : ' win'}`}>{A}</span>
                      <span className="muted small">{t.format === 'rr' ? 'folga nesta rodada' : 'folga (conta como vitória)'}</span>
                    </div>
                  )
                const B = t.players[m.b]
                const mine = me === m.a || me === m.b
                const room = matchRoom(code, r, i)
                return (
                  <div key={i} className={`tn-match${mine ? ' mine' : ''}`}>
                    <span className="tn-table">Mesa {t.rounds[r].slice(0, i).filter((x) => x.b !== null).length + 1}</span>
                    <span className={`tn-p${m.w === m.a ? ' win' : m.w === m.b ? ' lose' : ''}`}>{A}</span>
                    <span className="tn-vs">×</span>
                    <span className={`tn-p${m.w === m.b ? ' win' : m.w === m.a ? ' lose' : ''}`}>{B}</span>
                    <span className="tn-actions">
                      {m.w === null && mine && (
                        <button
                          className="primary"
                          disabled={!ready}
                          title={ready ? `Sala ${room}` : notReadyText}
                          onClick={() => onPlay(r, i, me === m.a, room)}
                        >
                          {me === m.a ? '▶ Criar sala' : '▶ Entrar na sala'}
                        </button>
                      )}
                      {m.w === null && editable(r) && (
                        <>
                          <button disabled={busy} onClick={() => void report(r, i, m.a)}>
                            Venceu {A}
                          </button>
                          <button disabled={busy} onClick={() => void report(r, i, m.b!)}>
                            Venceu {B}
                          </button>
                        </>
                      )}
                      {m.w !== null && editable(r) && (
                        <button className="small-btn" disabled={busy} onClick={() => void report(r, i, null)} title="Apagar o resultado">
                          ↺ Desfazer
                        </button>
                      )}
                    </span>
                    {m.w === null && mine && (
                      <span className="muted small tn-hint">
                        {!ready && <b>{notReadyText} </b>}
                        {me === m.a ? `Você cria a sala ${room}; ${B} entra nela.` : `${A} cria a sala ${room}; espere e entre.`} O resultado entra sozinho no fim da partida.
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {!done && cur >= 0 && t.format !== 'rr' && <p className="muted small">A próxima rodada é sorteada sozinha quando todos os resultados desta entrarem.</p>}
        </section>
        <section>
          <h3>Classificação</h3>
          <table className="stats-table tn-table-st">
            <thead>
              <tr>
                <th>#</th>
                <th>Jogador</th>
                <th>V</th>
                <th>D</th>
                <th title="Soma das vitórias dos adversários (desempate)">Desemp.</th>
              </tr>
            </thead>
            <tbody>
              {st.map((s, k) => (
                <tr key={s.i} className={`${s.i === me ? 'me' : ''}${s.out ? ' out' : ''}`}>
                  <td>{k + 1}</td>
                  <td>
                    {s.name}
                    {s.byes && t.format !== 'rr' ? <span className="muted small"> ({s.byes} folga{s.byes > 1 ? 's' : ''})</span> : null}
                    {s.out && <span className="muted small"> · eliminado</span>}
                  </td>
                  <td>{s.wins}</td>
                  <td>{s.losses}</td>
                  <td>{s.tb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}
