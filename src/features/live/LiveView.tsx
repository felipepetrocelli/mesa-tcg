/**
 * Tela de transmissão: só a partida, num palco de 1920 × 1080 que cresce ou encolhe para caber na janela.
 * É uma espectadora da sala; não mostra mãos, chat nem o código.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { VideoView } from '../camera/VideoView'
import { loadCatalog, type Card } from '../decks/cards'
import { AttackArrow } from '../game/AttackArrow'
import { counterValue } from '../game/counters'
import { OppBoardView } from '../game/VirtualPlay'
import { other, useWatch, type Who } from '../online/useWatch'
import { OppAvatar } from '../profile/Avatar'
import { setErrorScreen } from '../account/errorReport'
import { CardImg } from '../../shared/CardImg'
import { onFlash, type Flash } from '../../shared/fx'
import { Icon } from '../../shared/Icon'
import { Logo } from '../../shared/Logo'
import { forceSfx } from '../../shared/sfx'
import { useWakeLock } from '../../shared/wakeLock'
import { takeLive } from './options'
import '../game/match.css'
import './live.css'

const W = 1920
const H = 1080
const fit = () => Math.min(innerWidth / W, innerHeight / H)

function Voice({ stream, onBlocked }: { stream: MediaStream; onBlocked: () => void }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    // Fora do OBS o navegador pode exigir um clique antes de tocar.
    el.play().catch((e: Error) => e.name === 'NotAllowedError' && onBlocked())
  }, [stream, onBlocked])
  return <audio ref={ref} />
}

/** O destaque da vez: carta jogada, evento, bloqueio ou counter. Fica na tela até o próximo. */
function useHighlight() {
  const [flash, setFlash] = useState<Flash | null>(null)
  useEffect(() => onFlash(setFlash), [])
  return [flash, () => setFlash(null)] as const
}

export function LiveView() {
  const [o, setO] = useState(takeLive)
  const { status, sides, turn, series, log, attack, winner, game } = useWatch(o.code, true)
  const [byId, setById] = useState<Map<string, Card>>(new Map())
  const [flash, clearFlash] = useHighlight()
  const [scale, setScale] = useState(fit)
  const [awake, setAwake] = useState(false)
  const [joined, setJoined] = useState(false)
  useWakeLock(true)

  useEffect(() => {
    setErrorScreen('tela de transmissão')
    document.title = 'Playmat Live'
  }, [])
  useEffect(() => forceSfx(o.sfx), [o.sfx])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stop = false
    const load = () =>
      void loadCatalog()
        .then((all) => !stop && setById(new Map(all.map((c) => [c.id, c]))))
        .catch(() => {
          if (!stop) timer = setTimeout(load, 5000)
        })
    load()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [])
  useLayoutEffect(() => {
    const f = () => setScale(fit())
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [])
  // Os botões só aparecem com o mouse mexendo: no OBS e na gravação parada, nunca.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const f = () => {
      setAwake(true)
      clearTimeout(t)
      t = setTimeout(() => setAwake(false), 2500)
    }
    const evs = ['pointermove', 'pointerdown', 'keydown'] as const
    evs.forEach((e) => addEventListener(e, f))
    return () => {
      evs.forEach((e) => removeEventListener(e, f))
      clearTimeout(t)
    }
  }, [])
  useEffect(() => {
    if (status.s === 'conectado') setJoined(true)
  }, [status.s])
  // Partida nova: o destaque da anterior sai.
  const turnNo = turn?.turn ?? 0
  const clear = useRef(clearFlash)
  clear.current = clearFlash
  useEffect(() => {
    if (turnNo === 1) clear.current()
  }, [turnNo])

  const low = o.bottom
  const top = other(low)
  const nm = (w: Who) => (o.names && sides[w].name) || (w === low ? 'Jogador 1' : 'Jogador 2')
  /** Os textos do jogo trazem o nome de quem joga: troca também neles. */
  const hide = (t: string) => {
    if (o.names) return t
    return (['host', 'guest'] as const).filter((w) => sides[w].name).sort((a, b) => sides[b].name.length - sides[a].name.length).reduce((s, w) => s.replaceAll(sides[w].name, nm(w)), t)
  }
  // Fica fora o chat, o que fala com um dos jogadores ("você começa") e o turno, que já está ao lado.
  const last = useMemo(() => [...log].reverse().find((e) => !e.chat && !/\bvocê\b|^Turno \d/i.test(e.text)), [log])
  const cams = !sides.host.board && !sides.guest.board
  const muteVoice = useRef(() => setO((x) => ({ ...x, voice: [] }))).current

  const plate = (w: Who) => {
    const { board, state: s, look } = sides[w]
    // Antes de escolher o deck o tabuleiro vem vazio, com tudo em zero.
    const b = board?.leader ? board : null
    const life = board && !b ? null : b ? b.lifeCount : s?.life
    const main = game.counters[0]
    const others = s && !b ? game.counters.slice(1).filter((d) => counterValue(s, d, game.counters) !== d.start) : []
    const don = game.id !== 'onepiece' ? null : b ? [b.donActive, b.donActive + b.donRested] : s ? [s.donActive, s.don] : null
    return (
      <div className={`lv-plate ${w === low ? 'low' : 'top'} ${turn?.active === w && !winner ? 'active' : ''}`}>
        <div className="lv-name">
          <OppAvatar name={nm(w)} avatar={o.names ? look.avatar : ''} acc={o.names ? look.acc : undefined} size={52} />
          <strong translate={o.names ? 'no' : undefined}>{nm(w)}</strong>
          {series?.best === 3 && <span className="lv-wins" title="Jogos vencidos">{series.w[w === 'host' ? 0 : 1]}</span>}
        </div>
        {life != null && (
          <dl className="lv-nums">
            <div className={`big ${main.win === undefined && life <= Math.max(1, main.start / 5) ? 'low' : ''}`}><dt>{main.label}</dt><dd>{life}</dd></div>
            {others.map((d) => <div key={d.id}><dt>{d.label}</dt><dd>{counterValue(s!, d, game.counters)}</dd></div>)}
            {don && <div><dt>DON!!</dt><dd>{don[0]}<small>/{don[1]}</small></dd></div>}
            {b && <div><dt>Mão</dt><dd>{b.handCount}</dd></div>}
            {b && <div><dt>Deck</dt><dd>{b.deckCount}</dd></div>}
          </dl>
        )}
      </div>
    )
  }
  const field = (w: Who) => {
    const s = sides[w]
    return (
      <div className={`lv-field half live-${w} ${s.board?.leader ? 'digital' : 'cam'} ${turn?.active === w && !winner ? 'active' : ''}`}>
        {s.board && !s.board.leader ? (
          <span className="lv-wait">Escolhendo o deck</span>
        ) : s.board ? (
          <OppBoardView b={s.board} byId={byId} onFocus={() => {}} who={nm(w)} look={s.look} mine={w === low} />
        ) : s.stream ? (
          <VideoView stream={s.stream} muted label="" className="big" tokens={s.tokens} />
        ) : (
          <span className="lv-wait">{joined && s.name ? <>Esperando a mesa de {nm(w)}</> : 'Esperando o jogador'}</span>
        )}
      </div>
    )
  }
  const sel = (w: Who, uid: string) => `.live-${w} [data-uid="${CSS.escape(uid)}"]`

  return (
    <div className={`lv ${awake ? 'awake' : ''}`}>
      <main className={`lv-stage ${cams ? 'cams' : 'boards'}`} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {plate(top)}
        {field(top)}
        <div className={`lv-strip ${winner ? 'win' : attack ? 'atk' : ''}`}>
          {winner ? (
            <strong><Icon name="trophy" size={34} /> {nm(winner)} venceu</strong>
          ) : (
            <>
              <strong className="lv-turn">{turn ? <>Turno {turn.turn}</> : joined ? 'Preparando a partida' : ''}</strong>
              <span className="lv-last">
                {attack ? (
                  <><Icon name="sword" size={28} /> {attack.a.attackerName} ({attack.a.power}) ataca {attack.a.target.kind === 'leader' ? 'o Líder' : attack.a.target.name}</>
                ) : last ? (
                  <>
                    {last.who && <b translate={o.names ? 'no' : undefined}>{nm(last.who)}</b>} <span>{hide(last.text)}</span>
                  </>
                ) : null}
              </span>
              {joined && status.s !== 'conectado' && <span className="lv-lost">Reconectando…</span>}
            </>
          )}
        </div>
        {field(low)}
        <div className="lv-high">
          {flash ? (
            <div key={flash.id} className={`lv-flash ${flash.tone ?? ''}`}>
              <div className={`lv-cards n${Math.min(flash.cards.length, 4)}`}>
                {flash.cards.slice(0, 4).map((c, i) => (
                  <span key={i}>
                    <CardImg key={c.id} id={c.id} alt={byId.get(c.id)?.name ?? c.id} card={byId.get(c.id)} />
                    {c.tag && <b>{c.tag}</b>}
                  </span>
                ))}
              </div>
              <p>{hide(flash.title)}</p>
            </div>
          ) : (
            <div className="lv-brand" translate="no">
              <Logo size={120} />
              <strong>Playmat <span>Live</span></strong>
            </div>
          )}
        </div>
        {plate(low)}
      </main>
      {!joined && (
        <div className="lv-msg" role="status">
          <Logo size={72} />
          <strong>{!o.code ? 'Este link não tem o código da sala' : status.d ? status.d : 'Conectando à partida…'}</strong>
          {!o.code && <span>Abra a partida, clique em Transmitir e copie o link de novo.</span>}
        </div>
      )}
      {attack?.a.target.uid && <AttackArrow from={sel(attack.by, attack.a.attackerUid)} to={sel(other(attack.by), attack.a.target.uid)} />}
      {o.voice.map((w) => sides[w].stream && <Voice key={w} stream={sides[w].stream!} onBlocked={muteVoice} />)}
      <div className="lv-ctl">
        <button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}><Icon name="full" size={18} /> Tela cheia</button>
        <button onClick={() => setO((x) => ({ ...x, voice: x.voice.length ? [] : ['host', 'guest'] }))}><Icon name={o.voice.length ? 'sound' : 'soundOff'} size={18} /> {o.voice.length ? 'Desligar vozes' : 'Ligar vozes'}</button>
        <button onClick={() => setO((x) => ({ ...x, names: !x.names }))}><Icon name="user" size={18} /> {o.names ? 'Esconder nomes' : 'Mostrar nomes'}</button>
        <button onClick={() => setO((x) => ({ ...x, bottom: other(x.bottom) }))}><Icon name="swap" size={18} /> Trocar os lados</button>
      </div>
    </div>
  )
}
