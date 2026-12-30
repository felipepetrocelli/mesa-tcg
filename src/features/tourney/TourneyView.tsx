import { GAME_NAMES, gameTag, toGame } from '../../../shared/games'
import { G, PLAYABLE } from '../../games'
import { GAME, setGame } from '../../games/current'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { LOCALE, pick, tr } from '../../i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { askNotif, bgNotify } from '../account/bgNotify'
import { PRESET_DECKS } from '../../data/presetDecks'
import {
  addBot,
  botOf,
  champion,
  joinLobby,
  needsAccount,
  newLobby,
  removePlayer,
  startTourney,
  finished,
  FORMAT_HELP,
  FORMAT_LABEL,
  matchRoom,
  reportGames,
  roundDone,
  seatOf,
  setResult,
  standings,
  tourneyIds,
  type TBot,
  type TBotLevel,
  type TFormat,
  type Tourney,
} from './tourney'
import { createRemote, forgetTourney, loadRemote, myTourneys, rememberTourney, setCurMatch, tourneyOnline, updateRemote } from './tourneyStore'
import { DIGITAL_ON } from '../../shared/digital'

type Props = {
  myName: string
  initialCode?: string
  /** Pode entrar numa sala agora (nome e câmera/deck prontos)? */
  ready: boolean
  notReadyText: string
  /** Abre a sala da partida: quem está à esquerda cria, o outro entra. */
  onPlay: (room: string, host: boolean) => void
  onClose: () => void
  /** O nome digitado no torneio vale também para a tela inicial. */
  onName?: (name: string) => void
  /** Assistir a uma mesa do torneio (espectador). */
  onWatch?: (room: string, code: string) => void
  /** Partida contra um robô do torneio (na Prática solo). */
  onPlayBot?: (m: BotMatch) => void
  /** Aberto pela página de um grupo: o torneio criado entra na lista dele. */
  group?: TourneyGroup
  /** Quem abriu cuida do grupo do torneio: pode começar e arrumar a sala, mesmo sem ter criado e sem jogar. */
  staff?: boolean
  /** Conta logada: é por ela que o torneio reconhece a pessoa em outro aparelho. */
  user?: string
}
export type TourneyGroup = { name: string; add: (code: string, starts: number | null) => Promise<void> }

/** Partida do torneio contra um robô: o resultado volta sozinho para o torneio. */
export type BotMatch = {
  code: string
  r: number
  m: number
  me: number
  bot: TBot
  botName: string
  myName: string
  /** Melhor de 3: jogos meus e do robô antes deste e, quando ele acaba, depois dele. */
  g?: [number, number]
  after?: [number, number]
  /** Do jogo 2 em diante: quem começa (nulo = eu escolho, porque perdi) e os decks do jogo 1 (nomes). */
  first?: 0 | 1 | null
  decks?: [string, string]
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
  const [myName, setMyNameRaw] = useState(p.myName.trim())
  const setMyName = (n: string) => {
    setMyNameRaw(n)
    p.onName?.(n)
  }
  const ids = useMemo(() => tourneyIds(tourneyOnline ? p.user : null), [p.user])
  /** A equipe não entra sozinha como jogadora: só se clicar em entrar. */
  const [wantIn, setWantIn] = useState(!p.staff)

  const load = useCallback(
    async (c: string, quiet = false) => {
      try {
        const st = await loadRemote(c)
        setT(st.data)
        setErr(null)
        rememberTourney(c, st.data.name)
        const pi = seatOf(st.data, ids)
        const saved = localStorage.getItem(meKey(c))
        if (pi >= 0) setMe(pi)
        else if (saved !== null) setMe(Number(saved))
        else {
          const i = st.data.players.findIndex((n) => n.trim().toLowerCase() === p.myName.trim().toLowerCase())
          setMe(i)
        }
      } catch (e) {
        if (!quiet) setErr((e as Error).message)
      }
    },
    [p.myName, ids],
  )

  useEffect(() => {
    if (!code) return
    void load(code)
    // Atualiza sozinho para ver os resultados dos amigos.
    const id = setInterval(() => void load(code, true), 5000)
    return () => clearInterval(id)
  }, [code, load])

  // Sala de espera: entra sozinho com o seu nome (o nome de quem entra aparece para todos).
  const joining = useRef(false)
  // O nome é acertado uma vez por visita: com a mesma conta aberta em dois aparelhos, um não fica trocando o nome do outro.
  const named = useRef<string | null>(null)
  useEffect(() => {
    if (!code || !t || t.status !== 'lobby' || !myName.trim() || joining.current) return
    const i = seatOf(t, ids)
    if (i < 0 && !wantIn) return
    if (i >= 0 && !needsAccount(t, ids) && (t.players[i] === myName.trim() || named.current === `${code} ${myName}`)) return
    joining.current = true
    named.current = `${code} ${myName}`
    updateRemote(code, (x) => joinLobby(x, myName, ids))
      .then((st) => {
        setT(st.data)
        setMe(seatOf(st.data, ids))
      })
      .catch((e: Error) => setErr(e.message))
      .finally(() => (joining.current = false))
  }, [code, t, myName, ids, wantIn])

  const change = async (fn: (x: Tourney) => Tourney) => {
    if (!code) return
    setBusy(true)
    try {
      const st = await updateRemote(code, fn)
      setT(st.data)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }

  const report = (r: number, m: number, w: number | null, g?: [number, number]) =>
    // Placar marcado à mão vale no lugar do que o app já tinha contado.
    change((x) => (g ? reportGames(setResult(x, r, m, null), r, m, g) : setResult(x, r, m, w)))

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
        await nav.share({ title: 'Playmat Live', text: tr(`Torneio "${t.name}" no Playmat Live!`), url: url.toString() })
        return
      } catch {
        /* copia */
      }
    }
    await navigator.clipboard.writeText(tr(text)).catch(() => {})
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
    <Dialog
      className="tourney"
      icon="trophy"
      title={t && code ? t.name : 'Torneio entre amigos'}
      onClose={close}
      actions={
        code && (
          <button
            onClick={() => {
              setCode(null)
              setT(null)
              setErr(null)
            }}
          >
            <Icon name="back" size={16} /> Torneios
          </button>
        )
      }
    >
        {err && <p className="tn-err">{err}</p>}
        {!code && <Start myName={myName} setMyName={setMyName} id={ids[0]} group={p.group} onOpen={(c) => setCode(c)} />}
        {code && !t && !err && <p className="muted">Carregando o torneio…</p>}
        {code && t && toGame(t.game) !== GAME && (
          <p className="resume-bar small">
            <span>Este torneio é de {GAME_NAMES[toGame(t.game)]}. Mude o jogo do app para jogar.</span>
            <button className="primary" onClick={() => setGame(toGame(t.game), { torneio: code })}>
              Mudar para {GAME_NAMES[toGame(t.game)]}
            </button>
          </p>
        )}
        {code && t && t.status === 'lobby' && (
          <Lobby
            t={t}
            code={code}
            ids={ids}
            staff={!!p.staff}
            myName={myName}
            onJoin={(n) => {
              setWantIn(true)
              setMyName(n)
            }}
            busy={busy}
            invite={invite}
            copied={copied}
            onRemove={(i) => void change((x) => removePlayer(x, i))}
            onAddBot={(deck, level) => void change((x) => addBot(x, deck, level))}
            onStart={() => void change(startTourney)}
          />
        )}
        {code && t && t.status !== 'lobby' && (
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
            ready={p.ready && toGame(t.game) === GAME}
            notReadyText={toGame(t.game) === GAME ? p.notReadyText : `Este torneio é de ${GAME_NAMES[toGame(t.game)]}.`}
            onPlay={(r, m, host, room) => {
              setCurMatch({ code, r, m, room, me, ...(t.best === 3 && { g: t.rounds[r][m].g ?? [0, 0] }) })
              p.onPlay(room, host)
            }}
            onWatch={p.onWatch && ((room) => p.onWatch!(room, code))}
            onPlayBot={
              p.onPlayBot &&
              ((r, m, opp) => {
                const bot = botOf(t, opp)
                const x = t.rounds[r][m]
                const g = x.g ?? [0, 0]
                if (bot) p.onPlayBot!({ code, r, m, me, bot, botName: t.players[opp], myName: t.players[me], ...(t.best === 3 && { g: x.a === me ? g : [g[1], g[0]] }) })
              })
            }
          />
        )}
    </Dialog>
  )
}

function Start({ myName, setMyName, id, group, onOpen }: { id: string; myName: string; setMyName: (n: string) => void; group?: TourneyGroup; onOpen: (code: string) => void }) {
  const [name, setName] = useState(() => tr(`Torneio de ${new Date().toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' })}`))
  const [format, setFormat] = useState<TFormat>('swiss')
  const [best, setBest] = useState<1 | 3>(1)
  const [roundMin, setRoundMin] = useState(0)
  const [when, setWhen] = useState('')
  const [join, setJoin] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState(myTourneys)
  const create = async () => {
    if (!myName.trim()) return setErr('Digite o seu nome.')
    void askNotif()
    setBusy(true)
    setErr(null)
    try {
      const t = { ...newLobby(name.trim() || 'Torneio', format, myName.trim(), id, roundMin, best), ...gameTag(GAME) }
      const code = await createRemote(t)
      rememberTourney(code, t.name)
      await group?.add(code, when ? new Date(when).getTime() : null)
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
        {PLAYABLE.length > 1 && <p className="muted small">Torneio de {G.short}, o jogo que você escolheu na tela inicial.</p>}
        {group && (
          <p className="small">
            <b translate="no">{group.name}</b> · <span>Os membros recebem um aviso e entram pela página do grupo.</span>
          </p>
        )}
        <label>
          Nome do torneio
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Seu nome
          <input value={myName} maxLength={24} placeholder="Ex.: Felipe" onChange={(e) => setMyName(e.target.value)} />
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
        <label>
          Cada confronto
          <select value={best} onChange={(e) => setBest(Number(e.target.value) as 1 | 3)}>
            <option value={1}>Partida única</option>
            <option value={3}>Melhor de 3</option>
          </select>
        </label>
        {best === 3 && <p className="muted small">Vence o confronto quem ganhar 2 jogos. O placar entra sozinho, jogo a jogo.</p>}
        <label>
          Relógio de rodada
          <select value={roundMin} onChange={(e) => setRoundMin(Number(e.target.value))}>
            <option value={0}>Sem relógio</option>
            {[20, 30, 40, 50, 60, 75, 90].map((m) => (
              <option key={m} value={m}>
                {m} minutos
              </option>
            ))}
          </select>
        </label>
        {group && (
          <label>
            Dia e hora (opcional)
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </label>
        )}
        <p className="muted small">Depois de criar, mande o link ou o código para os amigos. O nome de cada um aparece na lista quando entra.</p>
        {err && <p className="tn-err">{err}</p>}
        <button className="primary" disabled={busy || !myName.trim()} onClick={() => void create()}>
          {busy ? 'Criando…' : 'Criar torneio'}
        </button>
        {!tourneyOnline && <p className="muted small">No arquivo local o torneio fica só neste navegador. Para os amigos entrarem, use o site publicado.</p>}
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
                    <Icon name="close" size={15} />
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

type LobbyProps = {
  t: Tourney
  code: string
  ids: string[]
  staff: boolean
  myName: string
  onJoin: (name: string) => void
  busy: boolean
  invite: () => Promise<void>
  copied: boolean
  onRemove: (i: number) => void
  onStart: () => void
  onAddBot: (deck: string | null, level: TBotLevel) => void
}

/** Sala de espera do torneio: código, convite e a lista de quem já entrou. */
function Lobby({ t, code, ids, staff, myName, onJoin, busy, invite, copied, onRemove, onStart, onAddBot }: LobbyProps) {
  const [botDeck, setBotDeck] = useState('')
  const [botLevel, setBotLevel] = useState<TBotLevel>('normal')
  const created = !!t.owner && ids.includes(t.owner)
  const isOwner = created || staff
  const seat = seatOf(t, ids)
  const joined = seat >= 0
  const [nameIn, setNameIn] = useState(myName)
  const [copiedWhat, setCopiedWhat] = useState<string | null>(null)
  const link = (() => {
    const u = new URL(location.href)
    u.search = ''
    u.hash = ''
    u.searchParams.set('torneio', code)
    return u.toString()
  })()
  const copyText = async (text: string, what: string) => {
    await navigator.clipboard.writeText(tr(text)).catch(() => {})
    setCopiedWhat(what)
    setTimeout(() => setCopiedWhat(null), 2000)
  }
  return (
    <div className="tn-lobby">
      <div className="row tn-meta">
        <span className="tn-chip">{FORMAT_LABEL[t.format]}</span>
        {t.best === 3 && <span className="tn-chip">Melhor de 3</span>}
        <span className="tn-chip">
          Código <b>{code}</b>
        </span>
        <button className="primary" onClick={() => void invite()}>
          {copied ? 'Copiado!' : 'Convidar amigos'}
        </button>
      </div>
      {tourneyOnline && (
        <div className="row tn-link">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button onClick={() => void copyText(link, 'link')}>{copiedWhat === 'link' ? 'Copiado!' : 'Copiar link'}</button>
          <button onClick={() => void copyText(code, 'code')}>{copiedWhat === 'code' ? 'Copiado!' : 'Copiar código'}</button>
        </div>
      )}
      <p className="muted small">
        {isOwner
          ? 'Mande o link (botão acima) ou o código para os amigos. Cada um que entra aparece aqui. Quando todos estiverem na lista, clique em Começar.'
          : 'Você está na sala de espera. Quando todos entrarem, quem criou o torneio começa e a 1ª rodada é sorteada.'}
      </p>
      {created && tourneyOnline && ids.length === 1 && <p className="muted small">Quer começar o torneio em outro aparelho? Entre na sua conta aqui e lá.</p>}
      {!joined && (
        <div className="row tn-joinname">
          <input value={nameIn} maxLength={24} placeholder="Seu nome" onChange={(e) => setNameIn(e.target.value)} />
          <button className="primary" disabled={!nameIn.trim()} onClick={() => { void askNotif(); onJoin(nameIn.trim()) }}>
            Entrar no torneio
          </button>
        </div>
      )}
      <h3>
        Jogadores na sala · {t.players.length}
        <span className="tn-live" title="Atualiza sozinho" />
      </h3>
      <ul className="tn-players">
        {t.players.map((n, i) => (
          <li key={i} className={i === seat ? 'me' : ''}>
            <span className="tn-pn">{i + 1}</span>
            <span>
              {n}
              {botOf(t, i) && <span className="muted small"> · {botOf(t, i)!.deck ?? 'deck aleatório'}</span>}
              {i === 0 && <span className="muted small"> · criou o torneio</span>}
              {i === seat && <span className="muted small"> · você</span>}
            </span>
            {isOwner && i > 0 && (
              <button className="small-btn" title="Tirar da sala" disabled={busy} onClick={() => onRemove(i)}>
                <Icon name="close" size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {DIGITAL_ON && isOwner && (
        <div className="row tn-addbot">
          <strong>Completar com robô</strong>
          <label>
            Deck
            <select value={botDeck} onChange={(e) => setBotDeck(e.target.value)}>
              <option value="">Aleatório</option>
              {PRESET_DECKS.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dificuldade
            <select value={botLevel} onChange={(e) => setBotLevel(e.target.value as TBotLevel)}>
              <option value="easy">Fácil</option>
              <option value="normal">Normal</option>
              <option value="hard">Difícil</option>
            </select>
          </label>
          <button disabled={busy || t.players.length >= 64} onClick={() => onAddBot(botDeck || null, botLevel)}>
            Adicionar robô
          </button>
          <span className="muted small">Você joga contra o robô na Prática solo e o resultado entra sozinho. Robô contra robô é decidido na hora.</span>
        </div>
      )}
      {isOwner ? (
        <button className="primary tn-startbtn" disabled={busy || t.players.length < 2} onClick={onStart}>
          {t.players.length < 2 ? 'Esperando pelo menos mais 1 jogador…' : `Começar torneio com ${t.players.length} jogadores`}
        </button>
      ) : (
        <p className="tn-wait">Esperando {t.players[0]} começar o torneio…</p>
      )}
    </div>
  )
}

type BoardProps = {
  t: Tourney
  code: string
  me: number
  setMe: (i: number) => void
  busy: boolean
  report: (r: number, m: number, w: number | null, g?: [number, number]) => Promise<void>
  invite: () => Promise<void>
  copied: boolean
  ready: boolean
  notReadyText: string
  onPlay: (r: number, m: number, host: boolean, room: string) => void
  onPlayBot?: (r: number, m: number, opp: number) => void
  onWatch?: (room: string) => void
}

/** Relógio da rodada: tempo que falta (atualiza a cada segundo). */
function RoundClock({ start, min }: { start: number; min: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const left = Math.round((start + min * 60000 - now) / 1000)
  if (left <= 0) return <span className="tn-chip tn-clock over" title="Quem criou o torneio decide os resultados que faltam">Tempo esgotado</span>
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  return <span className={`tn-chip tn-clock${left < 300 ? ' low' : ''}`} title={`Rodada de ${min} minutos`}>{mm}:{ss}</span>
}

function Board({ t, code, me, setMe, busy, report, invite, copied, ready, notReadyText, onPlay, onPlayBot, onWatch }: BoardProps) {
  const st = standings(t)
  const champ = champion(t)
  const done = finished(t)
  const [showAll, setShowAll] = useState(false)
  const cur = t.rounds.findIndex((r) => !roundDone(r))
  const curIdx = cur < 0 ? t.rounds.length - 1 : cur
  const shown = showAll ? t.rounds.map((_, i) => i).reverse() : [curIdx]
  // Aviso no celular/PC quando começa uma rodada nova ou o torneio acaba (app em segundo plano).
  const seenRound = useRef<string | null>(null)
  useEffect(() => {
    const k = `${t.rounds.length}:${done}`
    if (seenRound.current && seenRound.current !== k) bgNotify(done ? 'O torneio terminou! Veja a classificação.' : `Rodada ${t.rounds.length} do torneio começou. Sua mesa está pronta.`, 'torneio')
    seenRound.current = k
  }, [t.rounds.length, done])
  const editable = (r: number) => t.format === 'rr' || r === t.rounds.length - 1
  return (
    <div className="tn-board">
      <div className="row tn-meta">
        <span className="tn-chip">{FORMAT_LABEL[t.format]}</span>
        {t.best === 3 && <span className="tn-chip">Melhor de 3</span>}
        <span className="tn-chip">
          Rodada {Math.min(curIdx + 1, t.maxRounds)} de {t.maxRounds}
        </span>
        {!done && !!t.roundMin && t.roundStart?.[curIdx] && <RoundClock start={t.roundStart[curIdx]} min={t.roundMin} />}
        <span className="tn-chip">
          Código <b>{code}</b>
        </span>
        <button onClick={() => void invite()}>{copied ? 'Copiado!' : 'Convidar amigos'}</button>
        <label className="tn-me">
          Quem é você?
          <select value={me} onChange={(e) => setMe(Number(e.target.value))}>
            <option value={-1}>Só olhando</option>
            {t.players.map((n, i) =>
              botOf(t, i) ? null : (
                <option key={i} value={i}>
                  {n}
                </option>
              ),
            )}
          </select>
        </label>
      </div>
      {champ !== null && (
        <div className="tn-champ">
          <Icon name="trophy" size={20} /> 1º lugar: <b>{t.players[champ]}</b>!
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
                const oppIdx = me === m.a ? m.b : m.a
                const vsBot = mine && !!botOf(t, oppIdx)
                return (
                  <div key={i} className={`tn-match${mine ? ' mine' : ''}`}>
                    <span className="tn-table">Mesa {t.rounds[r].slice(0, i).filter((x) => x.b !== null).length + 1}</span>
                    <span className={`tn-p${m.w === m.a ? ' win' : m.w === m.b ? ' lose' : ''}`}>{A}</span>
                    <span className="tn-vs">{m.g ? <b>{m.g[0]} × {m.g[1]}</b> : '×'}</span>
                    <span className={`tn-p${m.w === m.b ? ' win' : m.w === m.a ? ' lose' : ''}`}>{B}</span>
                    <span className="tn-actions">
                      {m.w === null && !mine && onWatch && !botOf(t, m.a) && !botOf(t, m.b) && (
                        <button title={`Assistir à mesa (sala ${room})`} onClick={() => onWatch(room)}>
                          <Icon name="eye" size={15} /> Assistir
                        </button>
                      )}
                      {DIGITAL_ON && m.w === null && vsBot && onPlayBot && (
                        <button className="primary" onClick={() => onPlayBot(r, i, oppIdx)}>
                          {m.g ? 'Continuar contra o robô' : 'Jogar contra o robô'}
                        </button>
                      )}
                      {m.w === null && mine && !vsBot && (
                        <button
                          className="primary"
                          disabled={!ready}
                          title={ready ? `Sala ${room}` : notReadyText}
                          onClick={() => onPlay(r, i, me === m.a, room)}
                        >
                          {me === m.a ? 'Criar sala' : 'Entrar na sala'}
                        </button>
                      )}
                      {m.w === null && editable(r) && t.best === 3 && (
                        <select
                          value=""
                          disabled={busy}
                          aria-label={`Marcar o resultado de ${A} contra ${B}`}
                          onChange={(e) => void report(r, i, null, e.target.value.split('-').map(Number) as [number, number])}
                        >
                          <option value="">Marcar resultado…</option>
                          <option value="2-0">{A} venceu por 2 × 0</option>
                          <option value="2-1">{A} venceu por 2 × 1</option>
                          <option value="0-2">{B} venceu por 2 × 0</option>
                          <option value="1-2">{B} venceu por 2 × 1</option>
                        </select>
                      )}
                      {m.w === null && editable(r) && t.best !== 3 && (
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
                          <Icon name="undo" size={15} /> Desfazer
                        </button>
                      )}
                    </span>
                    {!DIGITAL_ON && m.w === null && vsBot && editable(r) && <span className="muted small tn-hint">O app não tem mais partidas contra o robô. Quem criou o torneio marca aqui quem venceu.</span>}
                    {DIGITAL_ON && m.w === null && vsBot && <span className="muted small tn-hint">Partida na Prática solo contra o robô ({botOf(t, oppIdx)!.deck ?? 'deck sorteado'}). O resultado entra sozinho no fim.</span>}
                    {m.w === null && mine && !vsBot && (
                      <span className="muted small tn-hint">
                        {!ready && <b>{notReadyText} </b>}
                        {me === m.a ? `Você cria a sala ${room}; ${B} entra nela.` : `${A} cria a sala ${room}; espere e entre.`} {t.best === 3 ? 'O placar entra sozinho a cada jogo.' : 'O resultado entra sozinho no fim da partida.'}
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
                <th>{pick('V', 'W')}</th>
                <th>{pick('D', 'L')}</th>
                {t.best === 3 && <th title="Jogos vencidos e perdidos (o saldo desempata)">Jogos</th>}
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
                  {t.best === 3 && <td>{s.games[0]}–{s.games[1]}</td>}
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
