import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { Lobby } from './components/Lobby'
import { VideoView, type Teach } from './components/VideoView'
import { Counters } from './components/Counters'
import { IdentifyDialog } from './components/IdentifyDialog'
import { CardPanel } from './components/CardPanel'
import { VirtualBoard } from './components/VirtualBoard'
import { DeckBuilder } from './components/DeckBuilder'
import { AccountBox } from './components/AccountBox'
import { HoverPreview } from './components/HoverPreview'
import { AuthError, fetchCloudDecks, forgetSession, loadSession, mergeDecks, pushCloudDecks, signIn, signOut, type Session } from './lib/account'
import { OppBoardView, VirtualPlay, type Act } from './components/VirtualPlay'
import { loadDecks, saveDecks, type Deck } from './lib/decks'
import { startTurn, toPublic, type PublicBoard, type VState } from './lib/virtual'
import { setPreferredCards, type Tracked } from './lib/useRecognition'
import { loadCatalog, type Card } from './lib/cards'
import { listCameras, openCamera, stopStream, voiceOnlyStream, voiceOnlyStreams, type CamDevice } from './lib/media'
import { Room, newRoomCode, type RoomStatus } from './lib/room'
import { initialState, type LogEntry, type Msg, type PlayerState } from './lib/types'

type Panels = { side: boolean; card: boolean; log: boolean; myCam: boolean; oppCam: boolean; oppRecog: boolean }
const DEFAULT_PANELS: Panels = { side: true, card: true, log: true, myCam: true, oppCam: false, oppRecog: true }

/** Seção do painel lateral que abre e fecha. */
function Fold({ title, open, onToggle, grow, children }: { title: string; open: boolean; onToggle: () => void; grow?: boolean; children: React.ReactNode }) {
  return (
    <section className={`fold ${open ? 'open' : ''} ${grow && open ? 'grow' : ''}`}>
      <button className="fold-head" onClick={onToggle}>
        <span>{open ? '▾' : '▸'}</span> {title}
      </button>
      {open && <div className="fold-body">{children}</div>}
    </section>
  )
}

/** Toca a voz do oponente mesmo com o vídeo dele escondido. */
function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <audio ref={ref} autoPlay />
}

type Turn = { activeIsHost: boolean; turn: number } | null

const STATUS_TEXT: Record<RoomStatus, string> = {
  conectando: 'Conectando ao servidor de salas…',
  aguardando: 'Aguardando o oponente entrar',
  conectado: 'Conectado',
  desconectado: 'Oponente desconectou',
  erro: 'Erro',
}

export default function App() {
  const params = new URLSearchParams(location.search)
  const [name, setNameRaw] = useState(() => localStorage.getItem('mesa.name') ?? '')
  const setName = (n: string) => {
    setNameRaw(n)
    localStorage.setItem('mesa.name', n)
  }

  const [cameras, setCameras] = useState<CamDevice[]>([])
  const [cameraId, setCameraId] = useState(() => localStorage.getItem('mesa.cam') ?? '')
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [camError, setCamError] = useState<string | null>(null)
  const [micOn, setMicOn] = useState(true)

  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState<RoomStatus>('conectando')
  const [statusDetail, setStatusDetail] = useState<string>()
  const [remote, setRemote] = useState<MediaStream | null>(null)

  const [me, setMe] = useState<PlayerState>(() => initialState(name))
  const [opp, setOpp] = useState<PlayerState | null>(null)
  const [turn, setTurn] = useState<Turn>(null)
  const [log, setLog] = useState<LogEntry[]>([])
  const [chat, setChat] = useState('')
  const [crop, setCrop] = useState<string | null>(null)
  const [focus, setFocus] = useState<Card | null>(null)
  const [recent, setRecent] = useState<Card[]>([])
  const [focusCrop, setFocusCrop] = useState<string | null>(null)
  const teachRef = useRef<Teach | null>(null)
  const [oppTracks, setOppTracks] = useState<{ tracks: Tracked[]; size: { w: number; h: number } }>({ tracks: [], size: { w: 1280, h: 720 } })
  const onOppTracks = useCallback((tracks: Tracked[], size: { w: number; h: number }) => setOppTracks({ tracks, size }), [])
  const focusTeach = useRef<Teach | null>(null)
  const logId = useRef(0)

  // Deck virtual
  const [mode, setModeRaw] = useState<'fisico' | 'virtual'>(() => (localStorage.getItem('mesa.mode') === 'virtual' ? 'virtual' : 'fisico'))
  const setMode = (m: 'fisico' | 'virtual') => {
    setModeRaw(m)
    localStorage.setItem('mesa.mode', m)
  }
  const [decks, setDecksRaw] = useState<Deck[]>(loadDecks)
  // Deck que vou usar (físico ou virtual): o oponente recebe a lista para identificar melhor minhas cartas.
  const [deckIdx, setDeckIdxRaw] = useState(() => Number(localStorage.getItem('mesa.activeDeck') ?? 0) || 0)
  const setDeckIdx = (i: number) => {
    setDeckIdxRaw(i)
    localStorage.setItem('mesa.activeDeck', String(i))
  }
  const setDecks = useCallback((d: Deck[]) => {
    setDecksRaw((old) => {
      // Deck novo entra no topo da lista: passa a ser o deck em uso.
      if (d.length > old.length) {
        setDeckIdxRaw(0)
        localStorage.setItem('mesa.activeDeck', '0')
      }
      return d
    })
    saveDecks(d)
  }, [])
  const [showDecks, setShowDecks] = useState(false)

  // Conta: decks salvos na nuvem.
  const [session, setSession] = useState<Session | null>(loadSession)
  const [sync, setSync] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const cloudReady = useRef(false)
  const decksRef = useRef(decks)
  decksRef.current = decks
  const onAuthLost = useCallback((e: unknown) => {
    if (e instanceof AuthError) {
      forgetSession()
      setSession(null)
    }
    setSync('error')
    setSyncError((e as Error).message)
  }, [])
  // Ao entrar (ou abrir o site já logado): junta os decks da nuvem com os deste navegador.
  useEffect(() => {
    cloudReady.current = false
    if (!session) return
    let cancel = false
    fetchCloudDecks(session)
      .then((cloud) => {
        if (cancel) return
        const merged = mergeDecks(decksRef.current, cloud)
        setDecksRaw(merged)
        saveDecks(merged)
        cloudReady.current = true
        setSync('saved')
        if (JSON.stringify(merged) !== JSON.stringify(cloud)) return pushCloudDecks(session, merged)
      })
      .catch(onAuthLost)
    return () => {
      cancel = true
    }
  }, [session, onAuthLost])
  // Cada mudança nos decks vai para a nuvem (com uma pequena espera).
  useEffect(() => {
    if (!session || !cloudReady.current) return
    setSync('saving')
    const t = setTimeout(() => {
      pushCloudDecks(session, decks)
        .then(() => {
          setSync('saved')
          setSyncError(null)
        })
        .catch(onAuthLost)
    }, 800)
    return () => clearTimeout(t)
  }, [decks, session, onAuthLost])
  const accountBox = (
    <AccountBox
      session={session}
      sync={sync}
      syncError={syncError}
      onSignIn={async (u, p, create) => setSession(await signIn(u, p, create))}
      onSignOut={() => {
        if (session) void signOut(session)
        setSession(null)
        setSync('idle')
      }}
    />
  )
  const activeDeck: Deck | null = deckIdx >= 0 ? (decks[deckIdx] ?? null) : null
  const [vs, setVs] = useState<VState | null>(null)
  const vsRef = useRef<VState | null>(null)
  vsRef.current = vs
  const undoStack = useRef<VState[]>([])
  const [oppBoard, setOppBoard] = useState<PublicBoard | null>(null)
  const [byId, setById] = useState<Map<string, Card>>(new Map())
  useEffect(() => {
    if (mode !== 'virtual' && !oppBoard) return
    if (byId.size) return
    loadCatalog()
      .then((all) => setById(new Map(all.map((c) => [c.id, c]))))
      .catch(() => {})
  }, [mode, oppBoard, byId.size])
  const oppRef = useRef<PlayerState | null>(null)

  const addLog = useCallback((from: LogEntry['from'], text: string) => {
    setLog((l) => [...l.slice(-199), { id: ++logId.current, at: Date.now(), from, text }])
  }, [])

  // Abre a câmera (e reabre quando o jogador troca de câmera).
  useEffect(() => {
    let cancelled = false
    let opened: MediaStream | null = null
    openCamera(cameraId || undefined)
      .then(async (s) => {
        if (cancelled) return stopStream(s)
        opened = s
        s.getAudioTracks().forEach((t) => (t.enabled = micOn))
        setCamError(null)
        setLocal((old) => {
          if (old && old !== s) stopStream(old)
          return s
        })
        const cams = await listCameras()
        setCameras(cams)
        const usedId = s.getVideoTracks()[0]?.getSettings().deviceId
        if (usedId && cameraId && usedId !== cameraId) localStorage.setItem('mesa.cam', usedId)
      })
      .catch((e: Error) => {
        if (cancelled) return
        listCameras().then(setCameras).catch(() => {})
        setCamError(
          e.name === 'NotAllowedError'
            ? 'Acesso à câmera negado. Libere a câmera nas permissões do navegador (ícone de cadeado ao lado do endereço).'
            : e.name === 'NotFoundError'
              ? 'Nenhuma câmera encontrada. Confira se a webcam está conectada e se não está sendo usada por outro programa (Zoom, Teams, Discord, OBS).'
              : e.name === 'NotReadableError'
                ? 'A câmera está sendo usada por outro programa (Zoom, Teams, Discord, OBS). Feche-o e recarregue a página.'
                : `Não consegui abrir a câmera: ${e.message}`,
        )
      })
    return () => {
      cancelled = true
      void opened
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraId])

  useEffect(() => {
    if (room && local) void room.replaceStream(local)
  }, [room, local])

  useEffect(() => {
    local?.getAudioTracks().forEach((t) => (t.enabled = micOn))
  }, [micOn, local])

  const chooseCamera = (id: string) => {
    setCameraId(id)
    localStorage.setItem('mesa.cam', id)
  }

  // Mensagens do oponente.
  const onMessage = useCallback(
    (m: Msg) => {
      switch (m.type) {
        case 'hello':
          addLog('sistema', `${m.name} entrou na mesa.`)
          break
        case 'state': {
          const prev = oppRef.current
          if (prev && prev.life !== m.state.life) {
            addLog('oponente', `Vida ${prev.life} → ${m.state.life}`)
          }
          oppRef.current = m.state
          setOpp(m.state)
          break
        }
        case 'chat':
          addLog('oponente', m.text)
          break
        case 'coin':
          addLog('sistema', `${m.by} jogou a moeda: ${m.result.toUpperCase()}`)
          break
        case 'turn':
          setTurn({ activeIsHost: m.activeIsHost, turn: m.turn })
          break
        case 'identify':
          addLog('sistema', `${m.by} identificou sua carta: ${m.name} (${m.cardId})`)
          break
        case 'vboard':
          setOppBoard(m.board)
          break
        case 'vlog':
          addLog('oponente', m.text)
          break
        case 'decklist':
          setPreferredCards(m.ids)
          if (m.ids.length) addLog('sistema', `Oponente vai jogar com "${m.name}": o reconhecimento prioriza as ${m.ids.length} cartas dessa lista.`)
          break
        case 'reveal':
          if (!m.quiet) addLog('oponente', `revelou ${m.name} (${m.cardId}).`)
          revealRef.current?.(m.cardId)
          break
      }
    },
    [addLog],
  )

  const startRoom = async (isHost: boolean, code: string) => {
    let stream = local
    if (!stream) {
      if (mode !== 'virtual') return
      stream = await voiceOnlyStream(name.trim())
      setLocal(stream)
    }
    const url = new URL(location.href)
    url.searchParams.set('sala', code)
    history.replaceState(null, '', url)
    const fresh = initialState(name.trim())
    setMe(fresh)
    const r = new Room({
      isHost,
      code,
      localStream: stream,
      events: {
        onStatus: (s, d) => {
          setStatus(s)
          setStatusDetail(d)
          if (s === 'desconectado' || s === 'aguardando') {
            setOpp(null)
            oppRef.current = null
          }
        },
        onRemoteStream: setRemote,
        onMessage,
      },
    })
    r.start()
    setRoom(r)
  }

  // Ao conectar, manda apresentação e estado atual.
  const meRef = useRef(me)
  meRef.current = me
  const turnRef = useRef(turn)
  turnRef.current = turn
  useEffect(() => {
    if (status !== 'conectado' || !room) return
    room.send({ type: 'hello', name: meRef.current.name })
    room.send({ type: 'state', state: meRef.current })
    if (room.isHost && turnRef.current) room.send({ type: 'turn', ...turnRef.current })
    if (vsRef.current) room.send({ type: 'vboard', board: toPublic(vsRef.current) })
    addLog('sistema', 'Conectado ao oponente.')
  }, [status, room, addLog])

  const updateMe = (s: PlayerState) => {
    if (s.life !== me.life) addLog('eu', `Vida ${me.life} → ${s.life}`)
    setMe(s)
    room?.send({ type: 'state', state: s })
  }

  const sendChat = () => {
    const text = chat.trim()
    if (!text) return
    room?.send({ type: 'chat', text, at: Date.now() })
    addLog('eu', text)
    setChat('')
  }

  const flipCoin = () => {
    const bit = crypto.getRandomValues(new Uint8Array(1))[0] & 1
    const result = bit ? 'cara' : 'coroa'
    room?.send({ type: 'coin', result, by: me.name, at: Date.now() })
    addLog('sistema', `${me.name} jogou a moeda: ${result.toUpperCase()}`)
  }

  const setTurnAndSend = (t: NonNullable<Turn>) => {
    setTurn(t)
    room?.send({ type: 'turn', ...t })
  }

  const chooseCard = (c: Card) => {
    setCrop(null)
    setFocusCrop(null)
    if (teachRef.current?.(c)) addLog('sistema', `Anotado: essa carta é ${c.name} (${c.id}). O reconhecimento vai lembrar.`)
    teachRef.current = null
    setFocus(c)
    setRecent((r) => [c, ...r.filter((x) => x.id !== c.id)].slice(0, 12))
    room?.send({ type: 'identify', cardId: c.id, name: c.name, by: me.name })
    addLog('eu', `identificou ${c.name} (${c.id})`)
  }
  const closeIdentify = useCallback(() => {
    teachRef.current = null
    setCrop(null)
  }, [])

  const myTurn = !!room && !!turn && turn.activeIsHost === room.isHost

  // Painéis que o jogador pode esconder (lembrados no navegador).
  const [panels, setPanels] = useState<Panels>(() => ({ ...DEFAULT_PANELS, ...JSON.parse(localStorage.getItem('mesa.panels') ?? '{}') }))
  const togglePanel = (k: keyof Panels) =>
    setPanels((p) => {
      const n = { ...p, [k]: !p[k] }
      localStorage.setItem('mesa.panels', JSON.stringify(n))
      return n
    })

  // Partida virtual: toda ação guarda o estado anterior (para desfazer) e avisa o oponente.
  const act: Act = useCallback(
    (next, log) => {
      if (vsRef.current) undoStack.current = [...undoStack.current.slice(-39), vsRef.current]
      vsRef.current = next
      setVs(next)
      if (log) {
        addLog('eu', log.text)
        if (log.public) room?.send({ type: 'vlog', text: log.text })
      }
    },
    [addLog, room],
  )
  const undo = () => {
    const prev = undoStack.current.pop()
    if (!prev || !vsRef.current) return
    // O turno já iniciado continua marcado, para não repetir compra e DON!!.
    const next = { ...prev, lastTurnDone: vsRef.current.lastTurnDone }
    vsRef.current = next
    setVs(next)
    addLog('eu', 'desfez a última ação.')
    room?.send({ type: 'vlog', text: 'desfez a última ação.' })
  }
  const resetVs = (s: VState | null) => {
    undoStack.current = []
    vsRef.current = s
    setVs(s)
  }

  // Manda a lista de cartas do meu deck ao oponente (ajuda o reconhecimento dele).
  useEffect(() => {
    if (status !== 'conectado' || !room) return
    const ids = activeDeck ? [...(activeDeck.leader ? [activeDeck.leader] : []), ...Object.keys(activeDeck.cards)] : []
    room.send({ type: 'decklist', name: activeDeck?.name ?? '', ids })
  }, [activeDeck, room, status])

  // Manda o tabuleiro público ao oponente sempre que muda.
  useEffect(() => {
    if (status === 'conectado') room?.send({ type: 'vboard', board: vs ? toPublic(vs) : null })
  }, [vs, room, status])

  // Contadores (vida e DON!!) vêm do tabuleiro virtual.
  useEffect(() => {
    if (!vs || !vs.started) return
    const attached = [vs.leader, vs.stage, ...vs.chars].reduce((a, c) => a + (c?.don ?? 0), 0)
    const next = { ...meRef.current, life: vs.life.length, don: vs.donActive + vs.donRested + attached, donActive: vs.donActive }
    if (next.life === meRef.current.life && next.don === meRef.current.don && next.donActive === meRef.current.donActive) return
    setMe(next)
    room?.send({ type: 'state', state: next })
  }, [vs, room])

  // Início do meu turno: desvirar, comprar (menos no 1º turno de quem começa) e DON!!.
  useEffect(() => {
    const s = vsRef.current
    if (!s || !s.started || !myTurn || !turn || turn.turn <= s.lastTurnDone) return
    const first = turn.turn === 1
    const add = Math.min(s.donDeck, first ? 1 : 2)
    act(startTurn(s, { first, turn: turn.turn }), {
      text: `começou o turno ${turn.turn}: desvirou tudo${first ? ', não compra no 1º turno' : ', comprou 1'} e recebeu +${add} DON!!.`,
      public: true,
    })
  }, [myTurn, turn, vs?.started, act])

  const revealRef = useRef<((id: string) => void) | null>(null)
  revealRef.current = (id: string) => {
    const c = byId.get(id)
    if (c) {
      setFocusCrop(null)
      setFocus(c)
      setRecent((r) => [c, ...r.filter((x) => x.id !== c.id)].slice(0, 12))
    }
  }
  const reveal = (c: Card, quiet?: boolean) => {
    room?.send({ type: 'reveal', cardId: c.id, name: c.name, quiet })
    if (!quiet) addLog('eu', `revelou ${c.name} (${c.id}).`)
  }
  const closeDecks = useCallback(() => setShowDecks(false), [])
  const focusCard = (c: Card) => {
    setFocusCrop(null)
    setFocus(c)
  }

  const leave = () => {
    room?.close()
    setRoom(null)
    setRemote(null)
    setOpp(null)
    setTurn(null)
    setLog([])
    setFocus(null)
    setRecent([])
    setOppBoard(null)
    setPreferredCards([])
    resetVs(null)
    const url = new URL(location.href)
    url.searchParams.delete('sala')
    history.replaceState(null, '', url)
  }

  useEffect(() => () => room?.close(), [room])

  const deckDialog = showDecks && <DeckBuilder decks={decks} onSave={setDecks} onClose={closeDecks} account={accountBox} />

  if (!room) {
    return (
      <>
      <Lobby
        name={name}
        setName={setName}
        cameras={cameras}
        cameraId={cameraId}
        setCameraId={chooseCamera}
        preview={local}
        camError={camError}
        initialCode={params.get('sala') ?? ''}
        onCreate={() => void startRoom(true, newRoomCode())}
        onJoin={(code) => void startRoom(false, code)}
        mode={mode}
        setMode={setMode}
        decks={decks}
        deckIdx={deckIdx}
        setDeckIdx={setDeckIdx}
        onOpenDecks={() => setShowDecks(true)}
        account={accountBox}
      />
      {deckDialog}
      <HoverPreview />
      </>
    )
  }

  // Aberto como arquivo local, o link não serve para o oponente: compartilha só o código.
  const isFile = location.protocol === 'file:'
  const shareUrl = isFile ? room.code : `${location.origin}${location.pathname}?sala=${room.code}`

  return (
    <div className="table">
      <header className="topbar">
        <strong>Mesa TCG</strong>
        <span className={`status ${status}`}>
          {STATUS_TEXT[status]}
          {statusDetail ? `: ${statusDetail}` : ''}
        </span>
        <span className="room">
          Sala <code>{room.code}</code>
          <button onClick={() => navigator.clipboard.writeText(shareUrl)}>{isFile ? 'Copiar código' : 'Copiar link'}</button>
        </span>
        <span className="turnbar">
          {turn ? (
            <>
              <span>
                Turno {turn.turn}: <strong className={myTurn ? 'my-turn' : ''}>{myTurn ? 'seu' : `de ${opp?.name ?? 'oponente'}`}</strong>
              </span>
              <button
                className="primary"
                disabled={!myTurn || status !== 'conectado'}
                onClick={() => {
                  setTurnAndSend({ activeIsHost: !room.isHost, turn: turn.turn + 1 })
                  addLog('sistema', `${me.name} passou o turno.`)
                }}
              >
                Passar turno
              </button>
            </>
          ) : (
            <>
              <span>Quem começa?</span>
              <button onClick={flipCoin} disabled={status !== 'conectado'}>
                🪙 Moeda
              </button>
              <button disabled={status !== 'conectado'} onClick={() => setTurnAndSend({ activeIsHost: room.isHost, turn: 1 })}>
                Eu
              </button>
              <button disabled={status !== 'conectado'} onClick={() => setTurnAndSend({ activeIsHost: !room.isHost, turn: 1 })}>
                Oponente
              </button>
            </>
          )}
        </span>
        <span className="spacer" />
        <button onClick={() => togglePanel('side')} title="Mostrar ou esconder o painel lateral">
          {panels.side ? '⇥ Painel' : '⇤ Painel'}
        </button>
        <select value={cameraId} onChange={(e) => chooseCamera(e.target.value)} title="Trocar câmera">
          {cameras.map((c) => (
            <option key={c.deviceId} value={c.deviceId}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setMode(mode === 'virtual' ? 'fisico' : 'virtual')}
          title="Alternar entre cartas físicas (câmera) e deck virtual"
        >
          {mode === 'virtual' ? '📷 Físicas' : '🃏 Virtual'}
        </button>
        <button onClick={() => setShowDecks(true)} title="Meus decks">🗂️ Decks</button>
        <button onClick={() => setMicOn((m) => !m)}>{micOn ? '🎙️ Mic' : '🔇 Mudo'}</button>
        <button onClick={leave}>Sair</button>
      </header>

      <main className={`board2 ${panels.side ? '' : 'no-side'}`}>
        <RemoteAudio stream={remote} />
        <section className="play">
          <div className={`half opp-half ${oppBoard ? 'is-virtual' : 'is-cam'}`}>
            <div className={`half-head ${oppBoard ? 'inline' : ''}`}>
              <h2>{opp?.name ?? 'Oponente'}</h2>
              {opp && !oppBoard && <Counters state={opp} editable={false} />}
              <span className="spacer" />
              {!oppBoard && (
                <button className="small-btn" onClick={() => togglePanel('oppRecog')}>
                  {panels.oppRecog ? 'Esconder tabuleiro reconhecido' : 'Mostrar tabuleiro reconhecido'}
                </button>
              )}
            </div>
            {oppBoard ? (
              <OppBoardView b={oppBoard} byId={byId} onFocus={focusCard} />
            ) : (
              <div className={`opp-cam ${panels.oppRecog ? 'with-recog' : ''}`}>
                <VideoView
                  stream={remote}
                  muted
                  label="Mesa do oponente"
                  placeholder={
                    status === 'aguardando'
                      ? isFile
                        ? `Mande o código ${room.code} para o oponente`
                        : 'Mande o link da sala para o oponente'
                      : 'Aguardando vídeo do oponente'
                  }
                  controls
                  className="big"
                  onPick={(cropImg, teach) => {
                    teachRef.current = teach
                    setCrop(cropImg)
                  }}
                  recognize
                  onTracks={onOppTracks}
                  onCardClick={(c, cropImg, teach) => {
                    focusTeach.current = teach
                    setFocusCrop(cropImg)
                    setFocus(c)
                    setRecent((r) => [c, ...r.filter((x) => x.id !== c.id)].slice(0, 12))
                    if (!panels.card) togglePanel('card')
                  }}
                />
                {panels.oppRecog && (
                  <VirtualBoard
                    tracks={oppTracks.tracks}
                    size={oppTracks.size}
                    player={opp}
                    onFocus={(c) => {
                      setFocusCrop(null)
                      setFocus(c)
                    }}
                  />
                )}
              </div>
            )}
          </div>
          {mode === 'virtual' && (
            <div className="half my-half">
              <VirtualPlay
                state={vs}
                act={act}
                reset={resetVs}
                byId={byId}
                decks={decks}
                deckIdx={deckIdx}
                setDeckIdx={setDeckIdx}
                onOpenDecks={() => setShowDecks(true)}
                onFocus={focusCard}
                onReveal={reveal}
                onUndo={undoStack.current.length ? undo : undefined}
              />
            </div>
          )}
        </section>

        {panels.side && (
          <aside className="side2">
            <div className="player-head">
              <h2>{me.name}</h2>
              {!vs?.started && <Counters state={me} editable={!vs} onChange={updateMe} />}
            </div>
            <Fold title="Carta" open={panels.card} onToggle={() => togglePanel('card')}>
              <CardPanel
                focus={focus}
                recent={recent}
                onFocus={(c) => {
                  setFocusCrop(null)
                  setFocus(c)
                }}
                onCorrect={
                  focusCrop
                    ? () => {
                        teachRef.current = focusTeach.current
                        setCrop(focusCrop)
                      }
                    : undefined
                }
              />
            </Fold>
            {oppBoard && (
              <Fold title="Câmera do oponente" open={panels.oppCam} onToggle={() => togglePanel('oppCam')}>
                <VideoView stream={remote} muted label="" className="small" />
              </Fold>
            )}
            {!(local && voiceOnlyStreams.has(local)) && (
              <Fold title="Sua câmera" open={panels.myCam} onToggle={() => togglePanel('myCam')}>
                <VideoView stream={local} muted label="" className="small" zones={mode === 'fisico'} />
              </Fold>
            )}
            <Fold title="Registro e chat" open={panels.log} onToggle={() => togglePanel('log')} grow>
              <div className="panel log">
                <div className="log-list">
                  {[...log].reverse().map((e) => (
                    <div key={e.id} className={`log-item ${e.from}`}>
                      <span className="who">
                        {e.from === 'eu' ? me.name : e.from === 'oponente' ? (opp?.name ?? 'Oponente') : '•'}
                      </span>{' '}
                      {e.text}
                    </div>
                  ))}
                </div>
                <div className="row">
                  <input
                    value={chat}
                    placeholder="Mensagem"
                    onChange={(e) => setChat(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                    disabled={status !== 'conectado'}
                  />
                  <button onClick={sendChat} disabled={status !== 'conectado'}>
                    Enviar
                  </button>
                </div>
              </div>
            </Fold>
          </aside>
        )}
      </main>
      {deckDialog}
      <HoverPreview />
      {crop && <IdentifyDialog crop={crop} onChoose={chooseCard} onClose={closeIdentify} />}
    </div>
  )
}
