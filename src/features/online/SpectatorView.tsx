import { useEffect, useMemo, useRef, useState } from 'react'
import { LiveDialog } from '../../app/lazy'
import type { Card } from '../decks/cards'
import { OppAvatar } from '../profile/Avatar'
import { Icon } from '../../shared/Icon'
import { isTurnLine, LogText } from '../../shared/LogText'
import { counterLine } from '../game/counters'
import { OppBoardView } from '../game/VirtualPlay'
import { SeriesScore } from './SeriesBar'
import { useWatch, type Who } from './useWatch'

function Vid({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay playsInline muted className="spec-video" />
}

/** Modo espectador: assiste a uma partida pelo código da sala, sem poder mexer em nada. */
export function SpectatorView({ code, byId, onExit }: { code: string; byId: Map<string, Card>; onExit: () => void }) {
  const { status, sides, turn, series, log, game } = useWatch(code)
  const [live, setLive] = useState(false)
  const [sound, setSound] = useState(false)
  const audio = useRef<HTMLAudioElement[]>([])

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
  const active: Who | null = turn?.active ?? null

  const half = (w: Who) => {
    const s = sides[w]
    return (
      <div className={`half spec-half ${w === 'host' ? 'my-half' : 'opp-half'} ${s.board ? 'is-virtual' : ''} ${active === w ? 'active' : ''}`}>
        <div className="spec-head">
          <OppAvatar name={nm(w)} avatar={s.look.avatar} acc={s.look.acc} size={26} />
          <strong>{nm(w)}</strong>
          {s.state && !s.board && (
            <span className="muted small">
              {counterLine(s.state, game)}
            </span>
          )}
          {active === w && <span className="my-turn">jogando</span>}
        </div>
        <div className="spec-row">
          {s.board ? <OppBoardView theirTurn={active === w} b={s.board} byId={byId} onFocus={() => {}} who={nm(w)} look={s.look} mine={w === 'host'} /> : null}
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
              <button onClick={() => setLive(true)} title="Tela limpa para gravar ou transmitir a partida"><Icon name="live" size={17} /> Transmitir</button>
              <button onClick={onExit}><Icon name="exit" size={17} /> Sair</button>
            </span>
          </div>
          {series && <SeriesScore series={series} seat={0} names={[nm('host'), nm('guest')]} />}
          <div className="solo-turn">{turn ? <span>Turno {turn.turn}: <strong className="my-turn">{active ? nm(active) : ''}</strong></span> : <span>A partida ainda não começou.</span>}</div>
          <div className="panel log">
            <div className="log-list">
              {[...log].reverse().map((e, i) => (
                <div key={i} className={`log-item ${e.who == null ? 'sistema' : e.who === 'host' ? 'eu' : 'oponente'} ${isTurnLine(e.text) ? 'turn-line' : ''}`}>
                  {e.who && <span className="who">{nm(e.who)}</span>} <LogText text={e.text} names={names} said={e.chat} />
                </div>
              ))}
            </div>
          </div>
        </aside>
      </main>
      {live && <LiveDialog code={code} seat={null} allowed={null} onClose={() => setLive(false)} />}
    </div>
  )
}
