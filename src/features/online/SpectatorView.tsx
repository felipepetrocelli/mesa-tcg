import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card } from '../decks/cards'
import { Spectator, type RoomStatus, type SpecMsg } from './room'
import type { PlayerState } from '../../shared/types'
import { cleanLook, DEFAULT_LOOK } from '../../../shared/look'
import { OppAvatar } from '../profile/Avatar'
import type { OppLook } from './roomMessages'
import type { PublicBoard } from '../game/virtual'
import { Icon } from '../../shared/Icon'
import { LogText } from '../../shared/LogText'
import { OppBoardView } from '../game/VirtualPlay'
import { readSeries, type Series } from '../../../shared/series'
import { SeriesScore } from './SeriesBar'

type Who = 'host' | 'guest'
type Side = { name: string; board: PublicBoard | null; state: PlayerState | null; stream: MediaStream | null; look: OppLook }
const EMPTY: Side = { name: '', board: null, state: null, stream: null, look: DEFAULT_LOOK }

function Vid({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay playsInline muted className="spec-video" />
}

/** Modo espectador: assiste a uma partida pelo código da sala, sem poder mexer em nada. */
export function SpectatorView({ code, byId, onExit }: { code: string; byId: Map<string, Card>; onExit: () => void }) {
  const [status, setStatus] = useState<{ s: RoomStatus; d?: string }>({ s: 'conectando' })
  const [sides, setSides] = useState<Record<Who, Side>>({ host: EMPTY, guest: EMPTY })
  const [turn, setTurn] = useState<{ activeIsHost: boolean; turn: number } | null>(null)
  const [series, setSeries] = useState<Series | null>(null)
  const [log, setLog] = useState<{ who: Who | null; text: string }[]>([])
  const [sound, setSound] = useState(false)
  const audio = useRef<HTMLAudioElement[]>([])

  useEffect(() => {
    const add = (who: Who | null, text: string) => setLog((l) => [...l.slice(-300), { who, text }])
    const set = (who: Who, f: (s: Side) => Side) => setSides((x) => ({ ...x, [who]: f(x[who]) }))
    const sp = new Spectator(code, {
      onStatus: (s, d) => setStatus({ s, d }),
      onStream: (who, st) => set(who, (x) => ({ ...x, stream: st })),
      onMessage: ({ from, m }: SpecMsg) => {
        switch (m.type) {
          case 'hello':
            set(from, (x) => ({ ...x, name: m.name || x.name }))
            break
          case 'look':
            set(from, (x) => ({ ...x, look: { ...cleanLook(m.look), acc: typeof m.acc === 'string' ? m.acc : undefined } }))
            break
          case 'state':
            set(from, (x) => ({ ...x, state: m.state, name: m.state.name || x.name }))
            break
          case 'vboard':
            set(from, (x) => ({ ...x, board: m.board }))
            break
          case 'turn':
            setTurn((t) => {
              if (!t || t.turn !== m.turn) add(null, `Turno ${m.turn} começou.`)
              return { activeIsHost: m.activeIsHost, turn: m.turn }
            })
            break
          case 'series':
            if (from === 'host') setSeries(readSeries(m.s))
            break
          case 'vlog':
          case 'chat':
            add(from, m.text)
            break
          case 'attack':
            add(from, `ataca ${m.attack.target.kind === 'leader' ? 'o Líder' : m.attack.target.name} com ${m.attack.attackerName} (${m.attack.power}).`)
            break
          case 'battle':
            add(from, m.result.text)
            break
          case 'gameover':
            add(null, `Fim de jogo: ${m.reason}`)
            break
          case 'dice':
            add(from, 'jogou os dados para decidir quem começa.')
            break
        }
      },
    })
    sp.start()
    return () => sp.close()
  }, [code])

  // Som: o navegador só toca áudio depois de um clique.
  useEffect(() => {
    audio.current.forEach((a) => (a.muted = !sound))
  }, [sound])

  const names = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of [sides.host, sides.guest])
      for (const c of [s.board?.leader, ...(s.board?.chars ?? []), ...(s.board?.trash ?? [])]) {
        const cd = c && byId.get(c.id)
        if (cd) m.set(cd.name, cd.id)
      }
    return m
  }, [sides, byId])
  const nm = (w: Who) => sides[w].name || (w === 'host' ? 'Anfitrião' : 'Convidado')
  const active: Who | null = turn ? (turn.activeIsHost ? 'host' : 'guest') : null

  const half = (w: Who) => {
    const s = sides[w]
    return (
      <div className={`half spec-half ${w === 'host' ? 'my-half' : 'opp-half'} ${s.board ? 'is-virtual' : ''} ${active === w ? 'active' : ''}`}>
        <div className="spec-head">
          <OppAvatar name={nm(w)} avatar={s.look.avatar} acc={s.look.acc} size={26} />
          <strong>{nm(w)}</strong>
          {s.state && !s.board && (
            <span className="muted small">
              Vida {s.state.life} · DON!! {s.state.donActive}/{s.state.don}
            </span>
          )}
          {active === w && <span className="my-turn">jogando</span>}
        </div>
        <div className="spec-row">
          {s.board ? <OppBoardView b={s.board} byId={byId} onFocus={() => {}} who={nm(w)} look={s.look} mine={w === 'host'} /> : null}
          {s.stream && !s.board && <Vid stream={s.stream} />}
          {!s.board && !s.stream && <span className="muted">Esperando o tabuleiro ou a câmera de {nm(w)}…</span>}
        </div>
        {s.stream && (
          <audio
            autoPlay
            muted={!sound}
            ref={(el) => {
              if (el && el.srcObject !== s.stream) el.srcObject = s.stream
              if (el && !audio.current.includes(el)) audio.current.push(el)
            }}
          />
        )}
      </div>
    )
  }

  return (
    <div className="table spectator">
      <main className="board2">
        <section className="play spec-play">
          {half('guest')}
          {half('host')}
        </section>
        <aside className="side2">
          <div className="side-top">
            <strong>Assistindo a sala {code}</strong>
            <span className={`status ${status.s}`}>{status.s === 'conectado' ? 'Conectado' : status.d || 'Conectando…'}</span>
            <span className="muted small">Você só assiste: ninguém vê você e nada do que você clica muda a partida.</span>
            <span className="row">
              <button onClick={() => setSound((x) => !x)}><Icon name={sound ? 'sound' : 'soundOff'} size={17} /> {sound ? 'Som ligado' : 'Ligar som'}</button>
              <button onClick={onExit}><Icon name="exit" size={17} /> Sair</button>
            </span>
          </div>
          {series && <SeriesScore series={series} seat={0} names={[nm('host'), nm('guest')]} />}
          <div className="solo-turn">{turn ? <span>Turno {turn.turn}: <strong className="my-turn">{active ? nm(active) : ''}</strong></span> : <span>A partida ainda não começou.</span>}</div>
          <div className="panel log">
            <div className="log-list">
              {[...log].reverse().map((e, i) => (
                <div key={i} className={`log-item ${e.who == null ? 'sistema' : e.who === 'host' ? 'eu' : 'oponente'}`}>
                  {e.who && <span className="who">{nm(e.who)}</span>} <LogText text={e.text} names={names} />
                </div>
              ))}
            </div>
          </div>
        </aside>
      </main>
    </div>
  )
}
