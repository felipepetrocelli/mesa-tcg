import { createPortal } from 'react-dom'
import { RulesButton } from './components/RulesView'
import { bgNotify, syncPush } from './lib/bgNotify'
import { ReplacePrompt } from './components/ReplacePrompt'
import { shareInvite } from './lib/matchmaking'
import { HandTrashPrompt } from './components/HandTrashPrompt'
import { REMOVE_OPS, applyReplace, replaceOptions, type RepOpt } from './lib/replace'
import { useMemo, useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { Lobby } from './components/Lobby'
import { DeckBuilder, SoloPractice, HistoryView, SpectatorView, SharedReplay } from './components/lazy'
import { VideoView, type Teach } from './components/VideoView'
import { Counters } from './components/Counters'
import { IdentifyDialog } from './components/IdentifyDialog'
import { CardPanel } from './components/CardPanel'
import { VirtualBoard } from './components/VirtualBoard'
import { AccountBox } from './components/AccountBox'
import { CardImg } from './components/CardImg'
import { HoverPreview } from './components/HoverPreview'
import { FxLayer } from './components/FxLayer'
import { MobileNav } from './components/MobileNav'
import { GAME_STEPS, Tutorial } from './components/Tutorial'
import { sfx } from './lib/sfx'
import { FeedbackButton } from './components/Feedback'
import { startUsage } from './lib/usage'
import { SfxToggle, showDefense } from './components/FxLayer'
import { TokenBox, type TokenTool } from './components/TokenBox'
import { AttackArrow } from './components/AttackArrow'
import { DragArrow } from './components/DragArrow'
import { EMOTES, EmoteBubble, EmoteButton, type EmoteShow } from './components/Emotes'
import { FriendsPanel } from './components/FriendsPanel'
import { zoneAt } from './lib/zones'
import { LogText } from './components/LogText'
import { CLOCK_OFF, ChessClock, switchClock, type ClockState } from './components/ChessClock'
import { Movable } from './components/Movable'
import { AuthError, fetchCloudDecks, forgetSession, loadSession, mergeDecks, pushCloudDecks, reportResult, signIn, signOut, type Session } from './lib/account'
import { OppBoardView, VirtualPlay, type Act } from './components/VirtualPlay'
import { loadDecks, saveDecks, type Deck } from './lib/decks'
import { PRESET_DECKS } from './data/presetDecks'
import { applyMod, emptyBoard, expireTags, findField, mapCard, moveTo, removeTag, type CardMod, startGame, startTurn, toPublic, type PublicBoard, type VCard, type VState } from './lib/virtual'
import { setPreferredCards, type Tracked } from './lib/useRecognition'
import { loadCatalog, loadDetail, type Card } from './lib/cards'
import { BattlePanel } from './components/BattlePanel'
import { EffectQueue, OppAskBox } from './components/EffectQueue'
import { applyVact, detectEffects, promptFor, withCont, type Prompt, type VAct } from './lib/effectRun'
import { diffMine, diffOpp, reactionPrompts, type RxEvent } from './lib/reactions'
import { loadHistory, pushFrame, saveMatch, type Match } from './lib/history'
import { ChoicePrompt } from './components/ChoicePrompt'
import { reportFromRoom, setResult, updateRemote } from './lib/tourney'
import type { BotMatch } from './components/TourneyView'
import { hasKw, powerOf, type AttackMsg } from './lib/rules'
import { listCameras, openCamera, stopStream, voiceOnlyStream, type CamDevice } from './lib/media'
import { Room, newRoomCode, normalizeCode, type RoomStatus } from './lib/room'
import { DiceRoll, rollDice } from './components/DiceRoll'
import { BUILD, versionNote } from './lib/version'
import { initialState, type LogEntry, type Msg, type PlayerState, type Token } from './lib/types'

type Panels = { side: boolean; card: boolean; log: boolean; myCam: boolean; oppCam: boolean; oppRecog: boolean; tokens: boolean }
const DEFAULT_PANELS: Panels = { side: true, card: true, log: true, myCam: true, oppCam: false, oppRecog: true, tokens: true }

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

/** Partida salva no navegador: recarregar a página ou cair a conexão não perde o jogo. */
type SavedGame = { at: number; isHost: boolean; me: PlayerState; vs: VState | null; turn: Turn; battle?: { role: 'attacker' | 'defender'; attack: AttackMsg } | null; log?: LogEntry[]; over?: boolean }
const gameKey = (code: string) => `mesa.game.${code}`
function loadGame(code: string, isHost: boolean): SavedGame | null {
  try {
    const g = JSON.parse(localStorage.getItem(gameKey(code)) ?? 'null') as SavedGame | null
    if (!g || g.isHost !== isHost || Date.now() - g.at > 12 * 3600_000) return null
    return g
  } catch {
    return null
  }
}
/** Partida online mais recente que ainda não acabou (para voltar depois de fechar a aba sem o link da sala). */
function latestGame(): { code: string; g: SavedGame } | null {
  let best: { code: string; g: SavedGame } | null = null
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k?.startsWith('mesa.game.')) continue
    try {
      const g = JSON.parse(localStorage.getItem(k) ?? 'null') as SavedGame | null
      if (!g || g.over || (!g.vs && !g.turn) || Date.now() - g.at > 12 * 3600_000) continue
      if (!best || g.at > best.g.at) best = { code: k.slice('mesa.game.'.length), g }
    } catch {
      /* ignora */
    }
  }
  return best
}

const STATUS_TEXT: Record<RoomStatus, string> = {
  conectando: 'Conectando ao servidor de salas…',
  aguardando: 'Aguardando o oponente entrar',
  conectado: 'Conectado',
  desconectado: 'Oponente desconectou',
  reconectando: 'Reconectando',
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
  // Microfone começa mutado.
  const [micOn, setMicOn] = useState(false)

  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState<RoomStatus>('conectando')
  const [statusDetail, setStatusDetail] = useState<string>()
  const [remote, setRemote] = useState<MediaStream | null>(null)

  const [me, setMe] = useState<PlayerState>(() => initialState(name))
  const [opp, setOpp] = useState<PlayerState | null>(null)
  const [turn, setTurn] = useState<Turn>(null)
  const [emote, setEmote] = useState<EmoteShow | null>(null)
  const reqMsgRef = useRef<((m: Extract<Msg, { type: 'req' }>) => void) | null>(null)
  const [dice, setDice] = useState<{ rounds: [number, number][]; key: number; hidden?: boolean } | null>(null)
  /** Quem começa, já escolhido nos dados (a partida começa quando todos decidirem a mão). */
  const [first, setFirst] = useState<boolean | null>(null)
  /** Aviso de versões diferentes do app entre os dois jogadores. */
  const [verWarn, setVerWarn] = useState<string | null>(null)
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
  const [deckIdx, setDeckIdxRaw] = useState(() => Number(localStorage.getItem('mesa.activeDeck') ?? -1) || 0)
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
  const [solo, setSolo] = useState(false)
  /** Partida do torneio contra um robô (Prática solo com o resultado indo para o torneio). */
  const [tmatch, setTmatch] = useState<BotMatch | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  useEffect(() => startUsage(), [])
  const [replayId, setReplayId] = useState<string | null>(() => new URLSearchParams(location.search).get('replay'))
  const [watching, setWatching] = useState<string | null>(null)
  const [spectators, setSpectators] = useState(0)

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
  // Logado: o nome do jogador vem da conta.
  const sessionUser = session?.user
  // Liga este aparelho à conta para receber avisos com o app fechado (convites de amigos, torneio).
  useEffect(() => {
    void syncPush()
  }, [sessionUser])
  useEffect(() => {
    if (sessionUser) {
      setNameRaw(sessionUser)
      localStorage.setItem('mesa.name', sessionUser)
    }
  }, [sessionUser])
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
  // Decks do jogador + decks prontos (os prontos não vão para a nuvem).
  const playDecks = useMemo(() => [...decks, ...PRESET_DECKS], [decks])
  const activeDeck: Deck | null = deckIdx >= 0 ? (playDecks[deckIdx] ?? null) : null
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
  /** Cartas que o oponente buscou para a mão (janela para eu ver qual foi). */
  const [battleHidden, setBattleHidden] = useState(false)
  /** Marcadores sobre a minha câmera e sobre a do oponente. */
  const [myTokens, setMyTokens] = useState<Token[]>([])
  const [oppTokens, setOppTokens] = useState<Token[]>([])
  const [handPop, setHandPop] = useState<{ id: string; name: string; from: 'deck' | 'trash' }[]>([])

  // Aviso chamativo (sua vez, ataque): faixa na tela, bipe e título da aba piscando se ela estiver em segundo plano.
  const [toast, setToast] = useState<string | null>(null)
  const notify = useCallback((text: string) => {
    setToast(text)
    setTimeout(() => setToast((t) => (t === text ? null : t)), 2600)
    sfx('notify')
    bgNotify(text, 'jogo')
    if (document.hidden) {
      const base = document.title.replace(/^🔔 .*? · /, '')
      document.title = `🔔 ${text} · ${base}`
      const back = () => {
        document.title = base
        document.removeEventListener('visibilitychange', back)
      }
      document.addEventListener('visibilitychange', back)
    }
  }, [])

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
          {
            const note = versionNote(BUILD, m.v, m.name)
            setVerWarn(note)
            if (note) addLog('sistema', note)
          }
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
        case 'emote':
          if (EMOTES.includes(m.text as (typeof EMOTES)[number])) {
            setEmote({ text: m.text, from: 'opp', key: Date.now() })
            addLog('oponente', m.text)
          }
          break
        case 'coin':
          addLog('sistema', `${m.by} jogou a moeda: ${m.result.toUpperCase()}`)
          break
        case 'dice':
          setDice({ rounds: m.rounds, key: m.at })
          addLog('sistema', `${oppNameRef.current} jogou os dados para decidir quem começa.`)
          break
        case 'turn':
          setTurn({ activeIsHost: m.activeIsHost, turn: m.turn })
          break
        case 'first':
          setFirst(m.activeIsHost)
          break
        case 'vmod': {
          const cur = vsRef.current
          const card = cur ? findField(cur, m.uid) : null
          if (!cur || !card) break
          const nm = byIdRef.current.get(card.id)?.name ?? card.id
          if (m.mod) actRef.current?.(applyMod(cur, m.uid, m.mod), { text: `${oppNameRef.current} pôs ${modText(m.mod)} em ${nm}.`, public: false })
          else if (m.removeTag != null) actRef.current?.(removeTag(cur, m.uid, m.removeTag), { text: `${oppNameRef.current} tirou um marcador de ${nm}.`, public: false })
          break
        }
        case 'vact': {
          const cur = vsRef.current
          if (!cur) break
          if (m.act.op === 'choose') {
            setChooseAsk(m.act)
            notify(`Efeito do oponente: escolha uma opção (${m.act.src ?? 'efeito'}).`)
            break
          }
          if (m.act.op === 'handTrash' && cur.hand.length) {
            setHandAsk(m.act)
            notify(`Efeito do oponente: escolha ${m.act.n ?? 1} carta(s) da sua mão para descartar.`)
            break
          }
          // Uma carta minha pode ficar em campo pagando um custo ("… instead")? Eu decido antes.
          if (REMOVE_OPS.includes(m.act.op)) {
            const t = turnRef.current
            const r = roomRef.current
            const mine = !!t && !!r && t.activeIsHost === r.isHost
            const u = (m.act.uids ?? []).find((x) => replaceOptions(cur, x, m.act.op, 'effect', mine, t?.turn ?? 0, byIdRef.current, effectsRef.current).length)
            if (u) {
              setRepAsk({ act: m.act, uid: u, opts: replaceOptions(cur, u, m.act.op, 'effect', mine, t?.turn ?? 0, byIdRef.current, effectsRef.current) })
              notify('Efeito do oponente: uma carta sua pode ficar em campo. Decida na janela.')
              break
            }
          }
          const { next, text } = applyVact(cur, m.act, byIdRef.current)
          actRef.current?.(next, { text: `${oppNameRef.current}: ${text}`, public: false })
          notify(`Efeito do oponente: ${text}`)
          break
        }
        case 'vask':
          setAsks((l) => [...l, { id: m.id, text: m.text }])
          addLog('oponente', `pede: ${m.text}`)
          notify(`Efeito do oponente: ${m.text}`)
          break
        case 'vaskdone':
          // Oponente de câmera concluiu: a marca e a seta do ataque somem.
          setOppTokens((cur) => {
            if (!cur.some((t) => t.id.startsWith('atk'))) return cur
            const next = cur.filter((t) => !t.id.startsWith('atk'))
            roomRef.current?.send({ type: 'tokens', tokens: next, on: 'receiver' })
            return next
          })
          addLog('oponente', `concluiu: ${m.text}`)
          notify(`${oppNameRef.current} concluiu: ${m.text}`)
          break
        case 'clock':
          setClock((c) => {
            const t = turnRef.current
            const running = c.runningHost ?? (t ? t.activeIsHost : null)
            return { limitMin: m.limitMin, usedHost: m.usedHost, usedGuest: m.usedGuest, runningHost: m.limitMin ? running : null, since: m.limitMin && running != null ? Date.now() : null }
          })
          break
        case 'identify':
          addLog('sistema', `${m.by} identificou sua carta: ${m.name} (${m.cardId})`)
          break
        case 'vboard':
          fireRxRef.current(diffOpp(oppBoardRef.current, m.board, cardsRef.current))
          oppBoardRef.current = m.board
          setOppBoard(m.board)
          break
        case 'vlog':
          addLog('oponente', m.text)
          break
        case 'decklist':
          setPreferredCards(m.ids)
          setOppIds(m.ids)
          if (m.ids.length) addLog('sistema', `Oponente vai jogar com "${m.name}": o reconhecimento prioriza as ${m.ids.length} cartas dessa lista.`)
          break
        case 'attack':
          // Mesmo ataque reenviado depois de uma queda: ignora.
          if (battleRef.current?.attack.attackerUid === m.attack.attackerUid && battleRef.current.role === 'defender') break
          setBattle({ role: 'defender', attack: m.attack })
          if (m.attack.target.kind === 'leader' && vsRef.current?.leader) fireRxRef.current([{ kind: 'attacked', uid: vsRef.current.leader.uid }])
          setBattleHidden(false)
          notify('Você está sendo atacado!')
          addLog('oponente', `ataca ${m.attack.target.kind === 'leader' ? 'seu Líder' : m.attack.target.name} com ${m.attack.attackerName} (${m.attack.power}).`)
          break
        case 'atkready':
          setBattle((b) => (b && b.role === 'defender' ? { ...b, attack: { ...b.attack, waitFx: false } } : b))
          break
        case 'battle': {
          const atk = battleRef.current?.role === 'attacker' ? battleRef.current.attack : null
          if (atk) {
            const ev: RxEvent[] = []
            if (m.result.hit && atk.target.kind === 'leader') ev.push({ kind: 'damage', side: 'opp', attackerUid: atk.attackerUid })
            if (/bloqueou com/.test(m.result.text)) ev.push({ kind: 'blocker', side: 'opp' })
            if (/foi nocauteado/.test(m.result.text)) ev.push({ kind: 'battleKo', attackerUid: atk.attackerUid })
            fireRxRef.current(ev)
          }
          setBattle(null)
          addLog('oponente', m.result.text)
          showDefense(m.result, 'Oponente')
          if (m.result.defeated) setGameOver({ won: true, text: 'Você venceu! O Líder do oponente foi atingido sem vidas.' })
          break
        }
        case 'req':
          reqMsgRef.current?.(m)
          break
        case 'gameover':
          setGameOver({ won: true, text: `Você venceu! ${m.reason}` })
          addLog('sistema', `Fim de jogo: ${m.reason}`)
          break
        case 'tokens':
          if (m.on === 'receiver') setMyTokens(m.tokens)
          else setOppTokens(m.tokens)
          break
        case 'reveal':
          if (!m.quiet) addLog('oponente', `revelou ${m.name} (${m.cardId}).`)
          revealRef.current?.(m.cardId)
          if (m.toHand) setHandPop((l) => [...l, { id: m.cardId, name: m.name, from: m.toHand! }])
          break
      }
    },
    [addLog, notify],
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
    const saved = loadGame(normalizeCode(code), isHost)
    if (saved && (saved.vs || saved.turn)) {
      setMe({ ...saved.me, name: fresh.name })
      undoStack.current = []
      vsRef.current = saved.vs
      setVs(saved.vs)
      prevTurnRef.current = saved.turn?.turn
      setTurn(saved.turn)
      if (saved.log) {
        logId.current = Math.max(logId.current, ...saved.log.map((e) => e.id))
        setLog(saved.log)
      }
      if (saved.battle) setBattle(saved.battle)
      addLog('sistema', `Partida restaurada${saved.turn ? ` (turno ${saved.turn.turn})` : ''}.`)
    } else setMe(fresh)
    const r = new Room({
      isHost,
      code,
      localStream: stream,
      events: {
        onStatus: (s, d) => {
          setStatus(s)
          setStatusDetail(d)
          if (s === 'conectado') bgNotify('O oponente entrou na sala. Bora jogar!', 'sala')
          if (s === 'desconectado' || s === 'aguardando') {
            setOpp(null)
            oppRef.current = null
          }
        },
        onRemoteStream: setRemote,
        onMessage,
        onSpectators: setSpectators,
      },
    })
    r.myName = name.trim()
    r.start()
    ;(window as unknown as { __mesaRoom?: Room }).__mesaRoom = r
    setRoom(r)
  }

  // Ao conectar, manda apresentação e estado atual.
  const meRef = useRef(me)
  meRef.current = me
  const myTokensRef = useRef(myTokens)
  myTokensRef.current = myTokens
  const modeRef = useRef(mode)
  modeRef.current = mode
  const turnRef = useRef(turn)
  turnRef.current = turn
  useEffect(() => {
    if (status !== 'conectado' || !room) return
    room.send({ type: 'hello', name: meRef.current.name, v: BUILD })
    room.send({ type: 'state', state: meRef.current })
    if (room.isHost && turnRef.current) room.send({ type: 'turn', ...turnRef.current })
    room.send({ type: 'tokens', tokens: myTokensRef.current, on: 'sender' })
    if (modeRef.current === 'virtual') room.send({ type: 'vboard', board: vsRef.current ? toPublic(vsRef.current) : emptyBoard() })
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

  const throwDice = () => {
    if (!room) return
    const rounds = rollDice()
    const at = Date.now()
    setDice({ rounds, key: at })
    room.send({ type: 'dice', rounds, at })
    const [h, g] = rounds[rounds.length - 1]
    const mineV = room.isHost ? h : g
    const oppV = room.isHost ? g : h
    addLog('sistema', `Dados: ${me.name} ${mineV} × ${oppV} ${opp?.name ?? 'oponente'}${rounds.length > 1 ? ` (${rounds.length - 1} empate${rounds.length > 2 ? 's' : ''} antes)` : ''}.`)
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
  const myTurnRef = useRef(myTurn)
  myTurnRef.current = myTurn

  // Dados: a janela some quando alguém escolhe quem começa.
  useEffect(() => {
    if (turn) setDice(null)
  }, [turn])
  // Ordem do começo: 1) os dois entram, 2) dados e quem começa, 3) mão inicial e mulligan, 4) turno 1.
  // Os dois com deck digital: os dados rolam sozinhos assim que o oponente entra (o anfitrião joga).
  const autoDice = !!room?.isHost && status === 'conectado' && mode === 'virtual' && !!oppBoard && !turn && !dice && first == null
  // Quem começa já foi escolhido: o anfitrião começa o turno 1 quando todos com deck digital decidiram a mão.
  const handsReady = (mode !== 'virtual' || !!vs?.started) && (!oppBoard || oppBoard.started !== false)
  useEffect(() => {
    if (!room?.isHost || first == null || turn || !handsReady || status !== 'conectado') return
    setTurn({ activeIsHost: first, turn: 1 })
    room.send({ type: 'turn', activeIsHost: first, turn: 1 })
  }, [room, first, turn, handsReady, status])
  const throwDiceRef = useRef<() => void>(() => {})
  throwDiceRef.current = throwDice
  useEffect(() => {
    if (!autoDice) return
    const t = window.setTimeout(() => throwDiceRef.current(), 600)
    return () => window.clearTimeout(t)
  }, [autoDice])
  // Esperando a mão inicial (depois dos dados).
  const diceWait = first == null ? null : mode === 'virtual' && !vs?.started ? 'Mantenha a mão (ou faça mulligan) para começar.' : oppBoard && oppBoard.started === false ? `Esperando ${opp?.name ?? 'o oponente'} decidir a mão.` : null

  // Como ver o oponente que joga com câmera: vídeo, vídeo com cartas digitais por cima ou só o tabuleiro digital.
  const oppCamRef = useRef<HTMLDivElement>(null)
  const [oppView, setOppView] = useState<'cam' | 'overlay' | 'digital'>(() => (localStorage.getItem('mesa.oppView') as 'cam' | 'overlay' | 'digital' | null) ?? 'overlay')
  const chooseOppView = (v: 'cam' | 'overlay' | 'digital') => {
    setOppView(v)
    localStorage.setItem('mesa.oppView', v)
  }

  // Marcador escolhido na caixa lateral (vale para a minha mesa e para a do oponente).
  const [tokTool, setTokTool] = useState<TokenTool | null>(null)
  useEffect(() => {
    if (!tokTool) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setTokTool(null)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [tokTool])

  // Painéis que o jogador pode esconder (lembrados no navegador).
  const [panels, setPanels] = useState<Panels>(() => ({ ...DEFAULT_PANELS, ...JSON.parse(localStorage.getItem('mesa.panels') ?? '{}') }))
  const togglePanel = (k: keyof Panels) =>
    setPanels((p) => {
      const n = { ...p, [k]: !p[k] }
      localStorage.setItem('mesa.panels', JSON.stringify(n))
      return n
    })

  // Fila de efeitos de cartas ([On Play], [On K.O.], [Trigger]…) esperando o jogador.
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const effectsRef = useRef<Map<string, string | null>>(new Map())
  const cardsRef = useRef<Map<string, Card>>(new Map())
  const [effects, setEffects] = useState<Map<string, string | null>>(new Map())
  effectsRef.current = effects
  cardsRef.current = byId
  const pushPrompt = useCallback((p: Prompt | null) => {
    if (p) setPrompts((l) => [...l, p])
  }, [])
  /** Efeitos de reação ("When …") que um acontecimento dispara nas minhas cartas. */
  const fireRx = (events: RxEvent[], st: VState | null = vsRef.current) => {
    if (!st || !events.length) return
    const t = turnRef.current
    const r = roomRef.current
    const found = reactionPrompts(st, events, cardsRef.current, effectsRef.current, !!t && !!r && t.activeIsHost === r.isHost, t?.turn)
    if (found.length) setPrompts((l) => [...l, ...found])
  }
  const fireRxRef = useRef(fireRx)
  fireRxRef.current = fireRx
  // Partida virtual: toda ação guarda o estado anterior (para desfazer) e avisa o oponente.
  const act: Act = useCallback(
    (next, log) => {
      const found = detectEffects(vsRef.current, next, log?.text, cardsRef.current, effectsRef.current, myTurnRef.current)
      if (found.length) setPrompts((l) => [...l, ...found])
      fireRxRef.current(diffMine(vsRef.current, next, cardsRef.current, log?.text), next)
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

  // Avisa quando começa o meu turno.
  const myTurnNow = !!room && !!turn && turn.activeIsHost === room.isHost
  const lastNotified = useRef(0)
  useEffect(() => {
    if (!myTurnNow || !turn || turn.turn === lastNotified.current) return
    lastNotified.current = turn.turn
    notify(`Sua vez! Turno ${turn.turn}`)
  }, [myTurnNow, turn, notify])

  // Modo câmera: no começo do meu turno os DON!! entram sozinhos (+1 no 1º turno de quem começa, depois +2, até 10)
  // e todos ficam ativos (desvirar).
  useEffect(() => {
    if (mode !== 'fisico' || !myTurnNow || !turn) return
    const cur = meRef.current
    if ((cur.donTurn ?? 0) === turn.turn) return
    // turno menor que o último registrado = partida nova: recomeça do zero
    const base = (cur.donTurn ?? 0) > turn.turn ? 0 : cur.don
    const add = turn.turn === 1 ? 1 : 2
    const don = Math.min(10, base + add)
    const next = { ...cur, don, donActive: don, donTurn: turn.turn }
    setMe(next)
    room?.send({ type: 'state', state: next })
    addLog('eu', `turno ${turn.turn}: +${don - base} DON!! (${don} no total, todos ativos).`)
  }, [mode, myTurnNow, turn, room, addLog])


  // Bônus de poder contínuo (efeitos das cartas) calculado na hora, para mostrar e mandar ao oponente.
  const oppSeen = useMemo(
    () =>
      oppBoard
        ? {
            life: oppBoard.lifeCount,
            hand: oppBoard.handCount,
            don: oppBoard.donActive + oppBoard.donRested + [oppBoard.leader, ...oppBoard.chars].reduce((t, c) => t + (c?.don ?? 0), 0),
            chars: oppBoard.chars,
            leader: oppBoard.leader,
            aura: oppBoard.aura,
          }
        : null,
    [oppBoard],
  )
  const [asks, setAsks] = useState<{ id: number; text: string }[]>([])
  const [handAsk, setHandAsk] = useState<VAct | null>(null)
  const [chooseAsk, setChooseAsk] = useState<VAct | null>(null)
  const [repAsk, setRepAsk] = useState<{ act: VAct; uid: string; opts: RepOpt[] } | null>(null)
  const answerRep = (o: RepOpt | null) => {
    const r = repAsk
    setRepAsk(null)
    let cur = vsRef.current
    if (!r || !cur) return
    const nm = byIdRef.current.get(cur.chars.find((c) => c.uid === r.uid)?.id ?? '')?.name ?? '?'
    const texts: string[] = []
    let rest = r.act
    if (o) {
      cur = applyReplace(cur, o, turnRef.current?.turn ?? 0)
      rest = { ...r.act, uids: (r.act.uids ?? []).filter((x) => x !== r.uid) }
      texts.push(`${nm} ficou em campo em vez de sair (${o.label}).`)
    }
    if (rest.uids?.length) {
      const x = applyVact(cur, rest, byIdRef.current)
      cur = x.next
      texts.push(x.text)
    }
    actRef.current?.(cur, { text: `${oppNameRef.current}: ${texts.join(' ')}`, public: true })
  }
  const vsShown = useMemo(() => (vs ? withCont(vs, effects, byId, myTurn, oppSeen) : vs), [vs, effects, byId, myTurn, oppSeen])
  const sendVact = (a: VAct) => {
    room?.send({ type: 'vact', act: a })
  }
  const askId = useRef(0)
  const askOpp = (text: string) => {
    room?.send({ type: 'vask', id: ++askId.current, text })
    notify('Pedido enviado ao oponente: ele confirma quando fizer no tabuleiro dele.')
  }
  const answerAsk = (id: number) => {
    const a = asks.find((x) => x.id === id)
    setAsks((l) => l.filter((x) => x.id !== id))
    if (a) {
      room?.send({ type: 'vaskdone', id, text: a.text })
      addLog('eu', `concluiu: ${a.text}`)
      setMyTokens((cur) => {
        if (!cur.some((t) => t.id.startsWith('atk'))) return cur
        const next = cur.filter((t) => !t.id.startsWith('atk'))
        room?.send({ type: 'tokens', tokens: next, on: 'sender' })
        return next
      })
    }
  }
  // Manda o tabuleiro público ao oponente sempre que muda.
  useEffect(() => {
    // Jogando com cartas físicas, o oponente deve ver a câmera, não o tabuleiro virtual.
    if (status === 'conectado') room?.send({ type: 'vboard', board: mode === 'virtual' ? (vsShown ? toPublic(vsShown) : emptyBoard()) : null })
  }, [vsShown, room, status, mode])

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
    let s = vsRef.current
    const turnChanged = prevTurnRef.current !== turn?.turn
    prevTurnRef.current = turn?.turn
    if (!s || !myTurn || !turn || turn.turn <= s.lastTurnDone) return
    if (!s.started) {
      if (!turnChanged) return
      // Começou o turno sem fechar a mão inicial: mantém a mão e coloca as vidas automaticamente.
      const life = (s.leader ? byId.get(s.leader.id)?.cost : null) ?? 5
      s = startGame(s, life)
      act(s, { text: `manteve a mão automaticamente e colocou ${life} vidas.`, public: true })
    }
    const first = turn.turn === 1
    if (!first && s.deck.length === 0) {
      // Sem cartas para comprar: derrota.
      const reason = `${me.name} não tinha cartas para comprar (deck vazio).`
      setGameOver({ won: false, text: `Você perdeu: ${reason}` })
      room?.send({ type: 'gameover', loser: me.name, reason })
      addLog('sistema', `Fim de jogo: ${reason}`)
      return
    }
    const add = Math.min(s.donDeck, first ? 1 : 2)
    act(startTurn(s, { first, turn: turn.turn }), {
      text: `começou o turno ${turn.turn}: desvirou tudo${first ? ', não compra no 1º turno' : ', comprou 1'} e recebeu +${add} DON!!.`,
      public: true,
    })
  }, [myTurn, turn, vs?.started, act])
  const prevTurnRef = useRef<number | undefined>(undefined)

  // Bônus de poder de efeitos valem até o fim do turno.
  useEffect(() => {
    const s = vsRef.current
    if (!s || !turn) return
    const has = (c: VCard | null) => !!c?.boost
    const exp = expireTags(s, turn.turn)
    if (exp === s && !has(s.leader) && !has(s.stage) && !s.chars.some(has)) return
    const clear = (c: VCard | null) => (c && c.boost ? { ...c, boost: 0 } : c)
    const next = { ...exp, leader: clear(exp.leader), stage: clear(exp.stage), chars: exp.chars.map((c) => clear(c)!) }
    vsRef.current = next
    setVs(next)
  }, [turn?.turn])

  // Texto de efeito e [Trigger] das cartas do meu deck (para palavras-chave).
  const deckKey = vs ? [vs.leader?.id, ...[...vs.deck, ...vs.hand, ...vs.life].map((c) => c.id)].sort().join(',').slice(0, 4000) : ''
  useEffect(() => {
    const s = vsRef.current
    if (!s || !byId.size) return
    const ids = [...new Set([s.leader, ...s.deck, ...s.hand, ...s.life, ...s.chars, s.stage, ...s.trash].filter(Boolean).map((c) => c!.id))]
    let cancel = false
    Promise.all(ids.map((id) => (byId.get(id) ? loadDetail(byId.get(id)!) : null))).then((ds) => {
      if (cancel) return
      const m = new Map<string, string | null>()
      for (const d of ds) {
        if (!d) continue
        m.set(d.id, d.effect)
        if (d.trigger) m.set(`trigger:${d.id}`, d.trigger)
      }
      setEffects(m)
    })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckKey.length > 0, vs?.deckName, byId.size])

  // Batalha: quem ataca escolhe o alvo; quem defende decide bloqueio e counter e resolve.
  const [battle, setBattle] = useState<{ role: 'attacker' | 'defender'; attack: AttackMsg } | null>(null)
  const battleRef = useRef(battle)
  battleRef.current = battle
  // Guarda a partida a cada mudança (a que acabou fica marcada e não é oferecida para voltar).
  const gameOverRef = useRef(false)
  useEffect(() => {
    if (!room) return
    const g: SavedGame = { at: Date.now(), isHost: room.isHost, me, vs, turn, battle, log: log.slice(-150), ...(gameOverRef.current ? { over: true } : {}) }
    try {
      localStorage.setItem(gameKey(room.code), JSON.stringify(g))
    } catch {
      /* sem espaço: segue sem salvar */
    }
  }, [room, me, vs, turn, battle, log])
  const [picking, setPicking] = useState<VCard | null>(null)
  // Jogador da câmera contra deck digital: menu de ações numa carta do oponente.
  const [oppMenu, setOppMenu] = useState<{ c: VCard; kind: 'leader' | 'char' | 'stage' } | null>(null)
  const [camAtk, setCamAtk] = useState({ name: '', power: 5000, da: false, banish: false, unblock: false, open: false })
  const camAttack = () => {
    const m = oppMenu
    if (!m || m.kind === 'stage') return
    const attack: AttackMsg = {
      attackerUid: `cam-${Date.now()}`,
      attackerId: '',
      attackerName: camAtk.name.trim() || 'Carta física',
      power: camAtk.power,
      target: { kind: m.kind, uid: m.c.uid, id: m.c.id, name: byId.get(m.c.id)?.name ?? m.c.id },
      doubleAttack: camAtk.da,
      banish: camAtk.banish,
      unblockable: camAtk.unblock,
    }
    room?.send({ type: 'attack', attack })
    setBattle({ role: 'attacker', attack })
    addLog('eu', `atacou ${m.kind === 'leader' ? 'o Líder' : attack.target.name} com ${attack.attackerName} (${attack.power}).`)
    setOppMenu(null)
    setCamAtk((a) => ({ ...a, open: false }))
  }
  const camEffect = (a: VAct, text: string) => {
    room?.send({ type: 'vact', act: { ...a, src: 'carta física', turn: turn?.turn } })
    addLog('eu', `${text} (no tabuleiro do oponente).`)
    setOppMenu(null)
  }
  const [triggers, setTriggers] = useState<VCard[]>([])
  const [gameOver, setGameOver] = useState<{ won: boolean; text: string } | null>(null)
  /** A partida acabou (fica true depois de fechar a janela de fim, para mostrar o botão de revanche). */
  const [ended, setEnded] = useState(false)
  useEffect(() => {
    if (gameOver) setEnded(true)
    gameOverRef.current = !!gameOver
    if (!room) return
    try {
      const g = JSON.parse(localStorage.getItem(gameKey(room.code)) ?? 'null') as SavedGame | null
      if (g) localStorage.setItem(gameKey(room.code), JSON.stringify({ ...g, over: !!gameOver || undefined }))
    } catch {
      /* segue */
    }
  }, [gameOver, room])
  /** Pedido em andamento (revanche ou desfazer): de mim (aguardando) ou do oponente (aceitar/recusar). */
  const [req, setReq] = useState<{ kind: 'rematch' | 'undo'; from: 'me' | 'opp'; text?: string } | null>(null)
  const REQ_NAME = { rematch: 'revanche (jogar de novo)', undo: 'desfazer a última ação' } as const
  const rematch = () => {
    setGameOver(null)
    setEnded(false)
    setTurn(null)
    setDice(null)
    setFirst(null)
    setBattle(null)
    setPrompts([])
    setTriggers([])
    setPicking(null)
    setPhysAtk(null)
    setMyTokens([])
    setOppTokens([])
    setMe((cur) => ({ ...initialState(cur.name) }))
    resetVs(null)
    addLog('sistema', '🔁 Revanche! Nova partida: escolham o deck, embaralhem e comprem.')
  }
  const askReq = (kind: 'rematch' | 'undo', text?: string) => {
    if (!room) return
    room.send({ type: 'req', kind, op: 'ask', text })
    setReq({ kind, from: 'me', text })
  }
  const answerReq = (yes: boolean) => {
    if (!req || req.from !== 'opp') return
    room?.send({ type: 'req', kind: req.kind, op: yes ? 'yes' : 'no' })
    if (yes && req.kind === 'rematch') rematch()
    if (yes && req.kind === 'undo') addLog('sistema', `Você deixou ${opp?.name ?? 'o oponente'} desfazer a última ação.`)
    setReq(null)
  }
  reqMsgRef.current = (m) => {
    const who = opp?.name ?? 'O oponente'
    if (m.op === 'ask') {
      setReq({ kind: m.kind, from: 'opp', text: m.text })
      notify(`${who} pediu ${REQ_NAME[m.kind]}.`)
    } else if (m.op === 'cancel') setReq((r) => (r?.from === 'opp' ? null : r))
    else {
      setReq((r) => (r?.from === 'me' && r.kind === m.kind ? null : r))
      if (m.op === 'no') notify(`${who} recusou: ${REQ_NAME[m.kind]}.`)
      else if (m.kind === 'rematch') rematch()
      else undo()
    }
  }
  const [tut, setTut] = useState(false)
  useEffect(() => {
    if (gameOver) sfx(gameOver.won ? 'win' : 'lose')
    // Com login: a partida entra no perfil; se foi partida rápida, conta no ranking.
    if (gameOver && room && session) {
      const quick = sessionStorage.getItem('mesa.quick') === room.code
      reportResult(session, {
        won: gameOver.won,
        quick,
        opp: oppNameRef.current,
        leader: vsRef.current?.leader?.id ?? '',
        oppLeader: oppBoard?.leader?.id ?? '',
        deck: vsRef.current?.deckName ?? '',
        turns: turnRef.current?.turn ?? 0,
      })
        .then((p) => quick && notify(`Ranking: ${gameOver.won ? '+3' : '−1'} ponto${gameOver.won ? 's' : ''} (total ${p.points}).`))
        .catch(() => {})
      if (quick) sessionStorage.removeItem('mesa.quick')
    }
    // Partida de torneio: manda o resultado para a chave sozinho.
    if (gameOver && room)
      reportFromRoom(room.code, gameOver.won)
        .then((t) => t && notify(`Resultado registrado no torneio "${t.name}".`))
        .catch(() => notify('Não consegui registrar o resultado no torneio. Marque na tela do torneio.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver])
  // Regra: quem fica com 0 cartas no deck perde na hora.
  const deckOutSent = useRef(false)
  useEffect(() => {
    if (!vs?.started || vs.deck.length > 0) {
      deckOutSent.current = false
      return
    }
    if (deckOutSent.current || mode !== 'virtual') return
    deckOutSent.current = true
    const reason = `${me.name} ficou sem cartas no deck.`
    setGameOver({ won: false, text: `Você perdeu: ${reason}` })
    room?.send({ type: 'gameover', loser: me.name, reason })
    addLog('sistema', `Fim de jogo: ${reason}`)
  }, [vs?.started, vs?.deck.length, mode, me.name, room, addLog])
  /** Ataque contra quem joga com cartas físicas: pergunta o alvo (Líder ou um Personagem) numa caixa. */
  const [physAtk, setPhysAtk] = useState<VCard | null>(null)
  const physAtkRef = useRef<VCard | null>(null)
  physAtkRef.current = physAtk
  const physAttack = (attacker: VCard, target: string | null) => {
    setPhysAtk(null)
    const c = byId.get(attacker.id)
    const pw = powerOf(attacker, c, true)
    const alvo = target == null ? 'o Líder' : target === '?' ? 'a carta marcada no vídeo' : 'um Personagem'
    act(mapCard(vsRef.current!, attacker.uid, (x) => ({ ...x, rested: true })), {
      text: `atacou ${alvo} com ${c?.name ?? attacker.id} (${pw}). O oponente joga com cartas físicas: ele resolve a defesa e confirma.`,
      public: true,
    })
    // Aviso para o jogador da câmera resolver a defesa no tabuleiro físico e confirmar.
    if (room) askOpp(`⚔️ ${c?.name ?? attacker.id} (${pw}${hasKw(attacker, effects.get(attacker.id), 'Double Attack') ? ', Double Attack' : ''}) está atacando ${target == null ? 'o seu Líder' : target === '?' ? 'a carta marcada no seu vídeo' : 'um Personagem seu'}. Faça bloqueio/counter e confirme quando resolver`)
  }
  /** Arrastar o atacante: contra deck digital mostra os alvos (como o botão Atacar); contra câmera, solta no vídeo. */
  const dragAtkRef = useRef<VCard | null>(null)
  const [dragAtk, setDragAtk] = useState<VCard | null>(null)
  const onAttackDrag = (c: VCard | null) => {
    dragAtkRef.current = c
    setDragAtk(c)
    if (c && oppBoard) setPicking(c)
    if (!c) setPicking(null)
  }
  /** Soltou o atacante no vídeo do oponente (cartas físicas): a zona diz se é o Líder ou um Personagem, e um sinal marca o ponto nas duas telas. */
  const dropPhysAttack = (n: { x: number; y: number }) => {
    const a = dragAtkRef.current ?? physAtkRef.current
    if (!a) return
    const z = zoneAt(n.x, n.y)
    physAttack(a, z === 'leader' ? null : z === 'characters' ? 'char' : '?')
    const tok: Token = { id: 'atk' + Math.random().toString(36).slice(2, 7), kind: 'label', text: `⚔️ ${byId.get(a.id)?.name ?? 'Ataque'}`, color: '#ff3b30', from: a.uid, ...n }
    const add = (list: Token[]) => [...list.filter((t) => !t.id.startsWith('atk')), tok]
    setOppTokens((cur) => {
      const next = add(cur)
      room?.send({ type: 'tokens', tokens: next, on: 'receiver' })
      return next
    })
    // O sinal some sozinho depois de um tempo.
    setTimeout(() => {
      setOppTokens((cur) => {
        if (!cur.some((t) => t.id === tok.id)) return cur
        const next = cur.filter((t) => t.id !== tok.id)
        roomRef.current?.send({ type: 'tokens', tokens: next, on: 'receiver' })
        return next
      })
    }, 30000)
  }
  const startAttack = (attacker: VCard) => {
    if (!oppBoard) {
      setPhysAtk(attacker)
      return
    }
    setPicking(attacker)
  }
  const chooseTarget = (t: VCard, kind: 'leader' | 'char') => {
    const a = picking
    const s = vsRef.current
    if (!a || !s) return
    const card = byId.get(a.id)
    const eff = effects.get(a.id)
    const attack: AttackMsg = {
      attackerUid: a.uid,
      attackerId: a.id,
      attackerName: card?.name ?? a.id,
      power: powerOf(a, card, true),
      target: { kind, uid: t.uid, id: t.id, name: byId.get(t.id)?.name ?? t.id },
      doubleAttack: hasKw(a, eff, 'Double Attack'),
      banish: hasKw(a, eff, 'Banish'),
      unblockable: hasKw(a, eff, 'Unblockable'),
    }
    const wa = promptFor(a, 'whenAttacking', effects, turn?.turn)
    if (wa) attack.waitFx = true
    setPicking(null)
    act(mapCard(s, a.uid, (x) => ({ ...x, rested: true })), {
      text: `atacou ${kind === 'leader' ? 'o Líder' : attack.target.name} com ${attack.attackerName} (${attack.power}).`,
    })
    room?.send({ type: 'attack', attack })
    setBattle({ role: 'attacker', attack })
    pushPrompt(wa)
    fireRx([{ kind: 'attack', uid: a.uid, targetLeader: kind === 'leader' }])
  }
  const resolveDefense = (next: VState, result: { text: string; hit: boolean; defeated: boolean }, trig: VCard[]) => {
    act(next, { text: result.text })
    if (result.hit && battle?.attack.target.kind === 'leader') fireRx([{ kind: 'damage', side: 'mine' }], next)
    room?.send({ type: 'battle', result })
    setBattle(null)
    if (trig.length) setTriggers(trig)
    if (result.defeated) setGameOver({ won: false, text: 'Você perdeu: seu Líder foi atingido sem vidas.' })
  }

  // Nomes de cartas citados no registro viram links com zoom (cartas dos dois decks).
  const [oppIds, setOppIds] = useState<string[]>([])
  const logNames = useMemo(() => {
    const m = new Map<string, string>()
    const add = (id: string | null | undefined) => {
      const c = id ? byId.get(id) : undefined
      if (c) m.set(c.name, c.id)
    }
    if (activeDeck) {
      add(activeDeck.leader)
      Object.keys(activeDeck.cards).forEach(add)
    }
    oppIds.forEach(add)
    if (oppBoard) [oppBoard.leader, oppBoard.stage, ...oppBoard.chars, ...oppBoard.trash].forEach((c) => add(c?.id))
    recent.forEach((c) => add(c.id))
    return m
  }, [activeDeck, oppIds, oppBoard, recent, byId])

  // Relógio de xadrez (opcional): troca quem está correndo a cada turno.
  const [clock, setClock] = useState<ClockState>(CLOCK_OFF)
  const clockRef = useRef(clock)
  clockRef.current = clock
  const lastClockTurn = useRef<string>('')
  useEffect(() => {
    if (!room) return
    const key = turn ? `${turn.turn}:${turn.activeIsHost}` : ''
    if (key === lastClockTurn.current) return
    const passedByMe = !!turn && lastClockTurn.current !== '' && turn.activeIsHost !== room.isHost
    lastClockTurn.current = key
    const next = switchClock(clockRef.current, turn ? turn.activeIsHost : null)
    setClock(next)
    // Quem acabou de passar manda o tempo usado, para os dois relógios ficarem iguais.
    if (passedByMe && next.limitMin) room.send({ type: 'clock', limitMin: next.limitMin, usedHost: next.usedHost, usedGuest: next.usedGuest })
  }, [turn, room])
  const setClockLimit = (min: number) => {
    const t = turnRef.current
    const next: ClockState = { limitMin: min, usedHost: 0, usedGuest: 0, since: min && t ? Date.now() : null, runningHost: min && t ? t.activeIsHost : null }
    setClock(next)
    room?.send({ type: 'clock', limitMin: min, usedHost: 0, usedGuest: 0 })
    addLog('sistema', min ? `Relógio ligado: ${min} min para cada jogador.` : 'Relógio desligado.')
  }

  // Marcadores da caixa lateral nas cartas digitais: clicar numa carta do campo (minha ou do oponente)
  // aplica o marcador escolhido; clicar numa etiqueta da carta tira ela.
  const actRef = useRef(act)
  const roomRef = useRef(room)
  roomRef.current = room
  actRef.current = act
  const byIdRef = useRef(byId)
  byIdRef.current = byId
  const oppNameRef = useRef('Oponente')
  oppNameRef.current = opp?.name ?? 'Oponente'
  const oppBoardRef = useRef(oppBoard)
  oppBoardRef.current = oppBoard
  const tokToolRef = useRef(tokTool)
  tokToolRef.current = tokTool

  // Histórico: cada mudança dos tabuleiros vira um quadro da partida (para o replay).
  const matchRef = useRef<Match | null>(null)
  const matchLogId = useRef(0)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!room || !turn) return
    const curKey = `mesa.curMatch.${room.code}.${room.isHost ? 'h' : 'g'}`
    let m = matchRef.current
    if (!m) {
      // Recarregou a página: continua a partida que já estava sendo gravada.
      const id = localStorage.getItem(curKey)
      m = (id && loadHistory().find((x) => x.id === id)) || null
      if (m) matchLogId.current = Infinity
    }
    if (!m || turn.turn < m.turns) {
      m = { id: `${room.code}-${Date.now().toString(36)}`, at: Date.now(), upd: Date.now(), kind: 'online', me: { name: me.name, deck: '' }, opp: { name: '', deck: '' }, result: null, turns: 0, frames: [], log: [] }
      matchLogId.current = 0
      localStorage.setItem(curKey, m.id)
    }
    // Linhas novas do registro.
    const fresh = matchLogId.current === Infinity ? [] : log.filter((e) => e.id > matchLogId.current)
    if (log.length) matchLogId.current = log[log.length - 1].id
    const mlog = fresh.length ? [...m.log, ...fresh.map((e) => ({ from: e.from, text: e.text }))] : m.log
    const frame = { t: turn.turn, a: vs ? toPublic(vs) : null, h: vs ? vs.hand.map((c) => c.id) : [], b: oppBoard, n: mlog.length }
    m = {
      ...m,
      turns: Math.max(m.turns, turn.turn),
      me: { name: me.name, deck: vs?.deckName ?? activeDeck?.name ?? '', leader: vs?.leader?.id ?? m.me.leader },
      opp: { name: oppNameRef.current, deck: oppBoard?.deckName ?? m.opp.deck, leader: oppBoard?.leader?.id ?? m.opp.leader },
      result: gameOver ? (gameOver.won ? 'win' : 'loss') : m.result,
      frames: pushFrame(m.frames, frame),
      log: mlog,
    }
    matchRef.current = m
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const snap = m
    saveTimer.current = setTimeout(() => saveMatch(snap), gameOver ? 0 : 1500)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, turn, vs, oppBoard, log, gameOver])
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null
      const cardEl = el?.closest<HTMLElement>('.mat [data-uid]')
      if (!cardEl) return
      const uid = cardEl.dataset.uid!
      const mine = !!cardEl.closest('.my-half')
      const theirs = !!cardEl.closest('.opp-half')
      const tagEl = el?.closest<HTMLElement>('.vc-tag')
      const tool = tokToolRef.current
      if (!tool && !tagEl) return
      const s = vsRef.current
      const ob = oppBoardRef.current
      const card = mine && s ? findField(s, uid) : theirs && ob ? ([ob.leader, ob.stage, ...ob.chars].find((c) => c?.uid === uid) ?? null) : null
      if (!card) return
      e.preventDefault()
      e.stopPropagation()
      const nm = byIdRef.current.get(card.id)?.name ?? card.id
      if (tagEl && !tool) {
        const i = Number(tagEl.dataset.tag)
        if (mine && s) actRef.current(removeTag(s, uid, i), { text: `tirou um marcador de ${nm}.`, public: true })
        else roomRef.current?.send({ type: 'vmod', uid, removeTag: i })
        return
      }
      if (!tool) return
      const mod = tool as CardMod
      if (mine && s) actRef.current(applyMod(s, uid, mod), { text: `pôs ${modText(mod)} em ${nm}.`, public: true })
      else {
        roomRef.current?.send({ type: 'vmod', uid, mod })
        addLog('eu', `pôs ${modText(mod)} em ${nm} (do oponente).`)
        // Se o tabuleiro do oponente não mudar, o app dele está desatualizado.
        const before = JSON.stringify(ob)
        setTimeout(() => {
          if (JSON.stringify(oppBoardRef.current) === before) notify('O marcador não chegou: o oponente precisa recarregar o site (ou abrir o arquivo novo).')
        }, 3000)
      }
      if (!e.shiftKey) setTokTool(null)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [addLog, notify])

  // Passar turno pede confirmação quando ainda sobra DON!! ativo ou carta que pode atacar.
  const [confirmEnd, setConfirmEnd] = useState(false)
  useEffect(() => {
    if (!myTurn) setConfirmEnd(false)
  }, [myTurn])
  const endTurn = () => {
    const t = turnRef.current
    if (!t || !room) return
    setConfirmEnd(false)
    const cur = vsRef.current
    if (cur?.extraTurn) {
      // Turno extra (efeito de carta): continuo jogando.
      actRef.current?.({ ...cur, extraTurn: undefined }, { text: 'começa o turno extra.', public: true })
      setTurnAndSend({ activeIsHost: room.isHost, turn: t.turn + 1 })
      addLog('sistema', `${meRef.current.name} joga um turno extra.`)
      return
    }
    setTurnAndSend({ activeIsHost: !room.isHost, turn: t.turn + 1 })
    addLog('sistema', `${meRef.current.name} passou o turno.`)
  }
  const readyAttackers =
    vs && turn && myTurn && turn.turn > 2
      ? [vs.leader, ...vs.chars].filter((c) => c && !c.rested && (c === vs.leader || c.playedTurn !== turn.turn || hasKw(c, effects.get(c.id), 'Rush'))).length
      : 0
  const leftovers = vs && myTurn
    ? [vs.donActive > 0 ? `${vs.donActive} DON!! ativo${vs.donActive > 1 ? 's' : ''}` : '', readyAttackers ? `${readyAttackers} pode${readyAttackers > 1 ? 'm' : ''} atacar` : ''].filter(Boolean).join(', ')
    : ''

  // Guia "o que fazer agora", conforme o momento da partida.
  const guide: { text: string; alert?: boolean } | null = (() => {
    if (!room || status !== 'conectado') return null
    if (battle?.role === 'defender') return { text: `Você está sendo atacado por ${battle.attack.attackerName} (${battle.attack.power}). Escolha bloqueador e counters na janela de defesa.`, alert: true }
    if (battle?.role === 'attacker') return { text: `Atacando com ${battle.attack.attackerName}: aguarde o oponente decidir bloqueio e counters.` }
    if (dragAtk && !oppBoard) return { text: `Solte ${byId.get(dragAtk.id)?.name ?? 'o atacante'} no vídeo do oponente, em cima do Líder ou do Personagem que você quer atacar.` }
    if (picking) return { text: `Escolha o alvo de ${byId.get(picking.id)?.name ?? 'seu ataque'}: o Líder do oponente ou um Personagem descansado. Esc cancela.` }
    if (triggers.length) return { text: 'Você revelou um [Trigger]: decida se usa o efeito.', alert: true }
    if (!turn && first == null) return { text: mode === 'virtual' && oppBoard ? 'Os dados rolam sozinhos: quem tirar o maior escolhe quem começa. Depois vem a mão inicial.' : 'Clique em 🎲 Jogar dados: quem tirar o maior escolhe quem começa. Depois vem a mão inicial.' }
    if (vs && !vs.started) return { text: vs.hand.length ? 'Veja sua mão: mantenha ou faça mulligan (uma vez só).' : 'Escolha o deck e clique em Embaralhar e comprar 5.' }
    if (!turn) return { text: diceWait ?? 'Começando…' }
    if (!myTurn) return { text: vs ? 'Turno do oponente. Quando ele atacar, a janela de defesa abre para você.' : 'Turno do oponente. Acompanhe pela câmera e use os marcadores se precisar.' }
    if (!vs) return { text: 'Seu turno. Os DON!! do turno já entraram. Use os marcadores para efeitos de poder.' }
    if (turn.turn <= 2) return { text: 'Seu primeiro turno: jogue cartas e dê DON!!. Ninguém ataca ainda. Duplo clique numa carta da mão joga ela.' }
    return { text: `Seu turno: ${vs.donActive} DON!! ativo${vs.donActive === 1 ? '' : 's'}${readyAttackers ? ` e ${readyAttackers} carta${readyAttackers > 1 ? 's' : ''} pronta${readyAttackers > 1 ? 's' : ''} para atacar` : ''}. Jogue cartas (duplo clique), dê DON!! e ataque.` }
  })()

  // Seta do ataque: do atacante até o alvo, nas duas telas.
  // Ataque contra câmera: seta da carta digital até o sinal no vídeo (quem ataca vê no vídeo do oponente; quem está na câmera vê no próprio vídeo).
  const atkTok = oppTokens.find((t) => t.id.startsWith('atk') && t.from) ?? myTokens.find((t) => t.id.startsWith('atk') && t.from)
  const arrow = battle
    ? battle.role === 'attacker'
      ? { from: `.my-half [data-uid="${battle.attack.attackerUid}"]`, to: `.opp-half [data-uid="${battle.attack.target.uid}"]` }
      : { from: `.opp-half [data-uid="${battle.attack.attackerUid}"]`, to: `.my-half [data-uid="${battle.attack.target.uid}"]` }
    : atkTok
      ? { from: `.vp-card[data-uid="${atkTok.from}"]`, to: `[data-tok="${atkTok.id}"]` }
      : null

  const revealRef = useRef<((id: string) => void) | null>(null)
  revealRef.current = (id: string) => {
    const c = byId.get(id)
    if (c) {
      setFocusCrop(null)
      setFocus(c)
      setRecent((r) => [c, ...r.filter((x) => x.id !== c.id)].slice(0, 12))
    }
  }
  const reveal = (c: Card, quiet?: boolean, toHand?: 'deck' | 'trash') => {
    room?.send({ type: 'reveal', cardId: c.id, name: c.name, quiet, toHand })
    if (!quiet) addLog('eu', `revelou ${c.name} (${c.id}).`)
  }
  const closeDecks = useCallback(() => setShowDecks(false), [])
  const focusCard = (c: Card) => {
    setFocusCrop(null)
    setFocus(c)
  }

  const leave = () => {
    if (room) localStorage.removeItem(gameKey(room.code))
    room?.close()
    setRoom(null)
    setRemote(null)
    setOpp(null)
    setTurn(null)
    setFirst(null)
    setLog([])
    setFocus(null)
    setRecent([])
    setOppBoard(null)
    setOppTokens([])
    setMyTokens([])
    setPreferredCards([])
    resetVs(null)
    const url = new URL(location.href)
    url.searchParams.delete('sala')
    history.replaceState(null, '', url)
  }

  useEffect(() => () => room?.close(), [room])

  const deckDialog = showDecks && <DeckBuilder decks={decks} presets={PRESET_DECKS} onSave={setDecks} onClose={closeDecks} account={accountBox} session={session} />

  if (!room && watching) {
    return (
      <>
        <SpectatorView code={watching} byId={byId} onExit={() => setWatching(null)} />
        <HoverPreview />
      <DragArrow />
        <FxLayer byId={byId} />
      </>
    )
  }

  if (!room && (solo || tmatch)) {
    const exit = () => {
      if (tmatch) {
        // Volta para o torneio.
        const url = new URL(location.href)
        url.searchParams.set('torneio', tmatch.code)
        history.replaceState(null, '', url)
      }
      setTmatch(null)
      setSolo(false)
    }
    return (
      <>
        <SoloPractice
          key={tmatch ? `t${tmatch.code}${tmatch.r}${tmatch.m}` : 'solo'}
          decks={playDecks}
          byId={byId}
          onOpenDecks={() => setShowDecks(true)}
          onExit={exit}
          match={
            tmatch
              ? {
                  bot: tmatch.bot,
                  botName: tmatch.botName,
                  myName: tmatch.myName,
                  onResult: (won) => {
                    const { code, r, m, me } = tmatch
                    void updateRemote(code, (t) => {
                      const x = t.rounds[r]?.[m]
                      if (!x || x.b === null || x.w !== null) return t
                      return setResult(t, r, m, won ? me : x.a === me ? x.b : x.a)
                    }).catch(() => {})
                  },
                }
              : undefined
          }
        />
        {deckDialog}
        <HoverPreview />
      <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </>
    )
  }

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
        resume={(() => {
          const fromUrl = normalizeCode(params.get('sala') ?? '')
          const last = fromUrl ? null : latestGame()
          const c = fromUrl || last?.code || ''
          const g = fromUrl ? (loadGame(c, true) ?? loadGame(c, false)) : (last?.g ?? null)
          if (!g || g.over || (!g.vs && !g.turn)) return undefined
          const host = g.isHost
          return {
            text: `Você tem uma partida em andamento na sala ${c}${g.turn ? ` (turno ${g.turn.turn})` : ''}.`,
            onResume: () => void startRoom(host, c),
          }
        })()}
        onCreate={() => void startRoom(true, newRoomCode())}
        session={session}
        onCreateCode={async () => {
          if (!local && mode !== 'virtual') return null
          const c = newRoomCode()
          await startRoom(true, c)
          return c
        }}
        onJoin={(code) => void startRoom(false, code)}
        onHost={(code) => void startRoom(true, code)}
        mode={mode}
        setMode={setMode}
        decks={playDecks}
        deckIdx={deckIdx}
        setDeckIdx={setDeckIdx}
        onOpenDecks={() => setShowDecks(true)}
        account={accountBox}
        onSolo={() => setSolo(true)}
        onTourneyBot={setTmatch}
        onHistory={() => setShowHistory(true)}
        byId={byId}
        onWatch={(c) => setWatching(normalizeCode(c))}
      />
      {deckDialog}
      {showHistory && <HistoryView byId={byId} onClose={() => setShowHistory(false)} />}
      {replayId && (
        <SharedReplay
          id={replayId}
          byId={byId}
          onClose={() => {
            setReplayId(null)
            const u = new URL(location.href)
            u.searchParams.delete('replay')
            history.replaceState(null, '', u)
          }}
        />
      )}
      <HoverPreview />
      <DragArrow />
      </>
    )
  }

  // Aberto como arquivo local, o link não serve para o oponente: compartilha só o código.
  const isFile = location.protocol === 'file:'
  const shareUrl = isFile ? room.code : `${location.origin}${location.pathname}?sala=${room.code}`

  // Partida virtual em andamento: turno e marcadores ficam ao lado da mão.
  const turnInHand = mode === 'virtual' && !!vs && !!turn
  const turnInner = (
    <>
          {turn ? (
            <>
              <span>
                Turno {turn.turn}: <strong className={myTurn ? 'my-turn' : ''}>{myTurn ? 'seu' : `de ${opp?.name ?? 'oponente'}`}</strong>
              </span>
              <button
                className="primary"
                disabled={!myTurn || status !== 'conectado' || confirmEnd}
                title={leftovers ? `Ainda sobra: ${leftovers}` : ''}
                onClick={() => {
                  if (leftovers) {
                    setConfirmEnd(true)
                    return
                  }
                  endTurn()
                }}
              >
                Passar turno
              </button>
              {confirmEnd && createPortal(
                // Janela por cima de tudo (dentro da mão ela era cortada).
                <span className="end-confirm floating">
                  <span>
                    Passar o turno? Ainda sobra: <strong>{leftovers}</strong>
                  </span>
                  <span className="ec-btns">
                    <button className="primary" onClick={endTurn}>
                      Sim
                    </button>
                    <button onClick={() => setConfirmEnd(false)}>Não</button>
                  </span>
                </span>,
                document.body,
              )}
            </>
          ) : (
            <>
              {first != null ? (
                <span>
                  {first === room.isHost ? 'Você começa.' : `${opp?.name ?? 'O oponente'} começa.`} {diceWait ?? ''}
                </span>
              ) : (
              <>
              <span>Quem começa?</span>
              {dice ? (
                <button onClick={() => setDice({ ...dice, hidden: false })} disabled={!dice.hidden}>
                  🎲 Ver dados
                </button>
              ) : (
                <button
                  className="primary"
                  onClick={throwDice}
                  disabled={status !== 'conectado'}
                  title="Cada jogador rola um dado; quem tirar o maior escolhe quem começa"
                >
                  🎲 Jogar dados
                </button>
              )}
              </>
              )}
            </>
          )}
    </>
  )
  const tokenBoxEl = (compact?: boolean) => (
    <TokenBox
      compact={compact}
      tool={tokTool}
      setTool={setTokTool}
      myCount={mode === 'fisico' ? myTokens.length : 0}
      oppCount={oppBoard ? 0 : oppTokens.length}
      onClearMine={() => {
        setMyTokens([])
        room?.send({ type: 'tokens', tokens: [], on: 'sender' })
      }}
      onClearOpp={() => {
        setOppTokens([])
        room?.send({ type: 'tokens', tokens: [], on: 'receiver' })
      }}
    />
  )

  const topContent = (
    <>
        <strong className="brand-mini">Playmat <span>Live</span></strong>
        <span className={`status ${status}`}>
          {STATUS_TEXT[status]}
          {statusDetail ? `: ${statusDetail}` : ''}
        </span>
        <span className="room">
          Sala <code>{room.code}</code>
          <button onClick={() => navigator.clipboard.writeText(shareUrl)}>{isFile ? 'Copiar código' : 'Copiar link'}</button>
          <button onClick={() => void shareInvite(shareUrl, room.code, isFile).then((r) => r === 'copied' && notify('Convite copiado: cole no WhatsApp ou onde quiser.'))} title="Mandar o convite da sala para um amigo">
            📨 Convidar
          </button>
          {ended && !gameOver && status === 'conectado' && !req && (
            <button className="primary" onClick={() => askReq('rematch')} title="Pedir ao oponente para jogar de novo, na mesma sala">
              🔁 Revanche
            </button>
          )}
          {session && status === 'aguardando' && <FriendsPanel session={session} roomCode={room.code} mode={mode} />}
          {room.isHost && (
            <label className="small spec-allow" title="Quem tiver o código pode assistir pelo botão 👁 Assistir do lobby, sem jogar">
              <input type="checkbox" defaultChecked={room.allowSpectators} onChange={(e) => (room.allowSpectators = e.target.checked)} /> 👁 {spectators ? `${spectators} assistindo` : 'Espectadores'}
            </label>
          )}
        </span>
        {/* Modo câmera: turno, dados e Passar turno ficam numa janela flutuante, fácil de ver e de mover. */}
        {!turnInHand && mode === 'virtual' && <span className="turnbar">{turnInner}</span>}
        {!turnInHand && mode !== 'virtual' && (
          <Movable id="partida-cam" className="game-float">
            <span className="gf-title">Partida</span>
            <span className="turnbar">{turnInner}</span>
          </Movable>
        )}
        <span className="spacer" />
        <SfxToggle />
        <FeedbackButton where={`partida ${room.code}`} compact />
        <RulesButton />
        <button onClick={() => setTut(true)} title="Passo a passo de como jogar">
          ❓
        </button>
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
    </>
  )

  return (
    <div className={`table ${tokTool ? 'placing-cards' : ''}`}>
      {!panels.side && <header className="topbar">{topContent}</header>}

      <main className={`board2 ${panels.side ? '' : 'no-side'}`}>
        <RemoteAudio stream={remote} />
        <section className="play">
          <div className={`half opp-half ${oppBoard ? 'is-virtual' : 'is-cam'}`}>
            <div className={`half-head ${oppBoard ? 'inline' : ''}`}>
              <h2>{opp?.name ?? 'Oponente'}</h2>
              {opp && !oppBoard && <Counters state={opp} editable={false} />}
              <span className="spacer" />
              {!oppBoard && (
                <span className="seg">
                  {(
                    [
                      ['cam', '📷 Câmera'],
                      ['overlay', '📷+🃏 Câmera com cartas digitais'],
                      ['digital', '🃏 Tabuleiro digital'],
                    ] as const
                  ).map(([k, label]) => (
                    <button key={k} className={oppView === k ? 'on' : ''} onClick={() => chooseOppView(k)}>
                      {label}
                    </button>
                  ))}
                </span>
              )}
            </div>
            {oppBoard ? (
              <OppBoardView
                b={oppBoard}
                byId={byId}
                onFocus={focusCard}
                onTarget={picking ? chooseTarget : undefined}
                attackActive={!!picking && hasKw(picking, null, 'Ataca ativos')}
                onCardMenu={mode !== 'virtual' ? (c, kind) => setOppMenu({ c, kind }) : undefined}
              />
            ) : (
              <div ref={oppCamRef} className={`opp-cam view-${oppView}`}>
                <VideoView
                  stream={remote}
                  muted
                  overlayCards={oppView === 'overlay'}
                  label="Mesa do oponente"
                  placeholder={
                    status === 'aguardando'
                      ? isFile
                        ? `Mande o código ${room.code} para o oponente`
                        : 'Mande o link da sala para o oponente'
                      : 'Aguardando vídeo do oponente'
                  }
                  controls
                  autoFrame
                  tokens={oppTokens}
                  onTokens={(t) => {
                    setOppTokens(t)
                    room?.send({ type: 'tokens', tokens: t, on: 'receiver' })
                  }}
                  tool={tokTool}
                  onToolUsed={() => setTokTool(null)}
                  onAtkDrop={!oppBoard && mode === 'virtual' ? dropPhysAttack : undefined}
                  atkPick={!!physAtk && !oppBoard}
                  rotateKey="mesa.oppRotate"
                  onFullscreen={() => {
                    if (document.fullscreenElement) void document.exitFullscreen()
                    else void oppCamRef.current?.requestFullscreen?.()
                  }}
                  className={oppView === 'digital' ? 'big pip' : 'big'}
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
                {oppView === 'digital' && (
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
          {mode === 'fisico' && (
            <div className="half my-half my-cam">
              <VideoView
                stream={local}
                muted
                label="Sua mesa (como o oponente vê)"
                className="big"
                zones
                tokens={myTokens}
                tool={tokTool}
                onToolUsed={() => setTokTool(null)}
                onTokens={(t) => {
                  setMyTokens(t)
                  room?.send({ type: 'tokens', tokens: t, on: 'sender' })
                }}
              />
            </div>
          )}
          {mode === 'virtual' && (
            <div className={`half my-half ${vs ? '' : 'idle'}`}>
              {(picking || physAtk || battle?.role === 'attacker' || (triggers.length > 0 && vs)) && (
              <Movable id="avisos" className="float-stack">
              {physAtk && (
                <div className="battle-bar cam-atk">
                  <span>
                    ⚔️ Atacar com <strong>{byId.get(physAtk.id)?.name}</strong> ({powerOf(physAtk, byId.get(physAtk.id), true)}): clique no vídeo do oponente, em cima da carta que você quer atacar (Líder ou Personagem).
                  </span>
                  <span className="row">
                    <span className="muted small">Sem vídeo?</span>
                    <button className="mini" onClick={() => physAttack(physAtk, null)}>
                      ❤️ Líder
                    </button>
                    <button className="mini" onClick={() => physAttack(physAtk, '')}>
                      🃏 Personagem
                    </button>
                    <button onClick={() => setPhysAtk(null)}>Cancelar</button>
                  </span>
                </div>
              )}
              {picking && (
                <div className="battle-bar">
                  ⚔️ Escolha o alvo de <strong>{byId.get(picking.id)?.name}</strong>: toque ou solte no Líder do oponente ou num Personagem descansado.
                  <button onClick={() => setPicking(null)}>Cancelar</button>
                </div>
              )}
              {battle?.role === 'attacker' && (
                <div className="battle-bar">
                  ⏳ Aguardando a defesa de {opp?.name ?? 'oponente'} contra {battle.attack.attackerName} ({battle.attack.power})…
                  <button className="mini" onClick={() => setBattle(null)} title="Use se a conexão caiu durante a batalha">
                    Cancelar espera
                  </button>
                </div>
              )}

              {triggers.length > 0 && vs && (
                <div className="battle-bar trigger">
                  ✨ <strong>{byId.get(triggers[0].id)?.name}</strong> tem [Trigger]: {effects.get(`trigger:${triggers[0].id}`)}
                  <button
                    className="primary"
                    onClick={() => {
                      const t = triggers[0]
                      const c = byId.get(t.id)
                      act(moveTo(vsRef.current!, t.uid, 'trash'), { text: `ativou o [Trigger] de ${c?.name ?? t.id} (resolvam o efeito na voz).`, public: true })
                      if (c) reveal(c, true)
                      pushPrompt(promptFor(t, 'trigger', effects))
                      fireRx([{ kind: 'trigger' }])
                      setTriggers((l) => l.slice(1))
                    }}
                  >
                    Ativar
                  </button>
                  <button onClick={() => setTriggers((l) => l.slice(1))}>Deixar na mão</button>
                </div>
              )}
              </Movable>
              )}
              {battle?.role === 'defender' && vs &&
                (battleHidden ? (
                  <button className="battle-reopen primary" onClick={() => setBattleHidden(false)}>
                    ⚔️ Defesa pendente: {battle.attack.attackerName} ({battle.attack.power}). Abrir
                  </button>
                ) : (
                  <BattlePanel
                    attack={battle.attack}
                    state={vsShown ?? vs}
                    byId={byId}
                    effects={effects}
                    onResolve={resolveDefense}
                    onClose={() => setBattleHidden(true)}
                    turnNo={turn?.turn ?? 0}
                    onBlockFx={(c) => pushPrompt(promptFor(c, 'onBlock', effects, turn?.turn))}
                    attacker={oppBoard ? ([oppBoard.leader, ...oppBoard.chars].find((c) => c?.uid === battle.attack.attackerUid) ?? null) : null}
                    waiting={battle.attack.waitFx ? `${opp?.name ?? 'O oponente'} ainda está usando o efeito [When Attacking] do atacante.` : null}
                  />
                ))}
              {prompts[0] && vs && (
                <EffectQueue
                  key={prompts[0].key}
                  prompt={prompts[0]}
                  pending={prompts.length}
                  state={vsShown ?? vs}
                  act={act}
                  byId={byId}
                  effects={effects}
                  turnNo={turn?.turn ?? 0}
                  myTurn={myTurn}
                  oppBoard={oppBoard}
                  applyOpp={room && oppBoard ? sendVact : undefined}
                  askOpp={room ? askOpp : undefined}
                  onReveal={(c) => reveal(c, true, 'deck')}
                  onDone={() => {
                    if (prompts[0].timing === 'whenAttacking') room?.send({ type: 'atkready' })
                    setPrompts((l) => l.slice(1))
                  }}
                />
              )}
              <VirtualPlay
                strict={!!oppBoard}
                onActivate={(c) => pushPrompt(promptFor(c, ['activateMain', 'main', 'oppAttack'], effects, turn?.turn))}
                onEffect={(c) => pushPrompt(promptFor(c, ['activateMain', 'main', 'oppAttack'], effects, turn?.turn))}
                state={vsShown}
                act={act}
                reset={resetVs}
                byId={byId}
                decks={playDecks}
                deckIdx={deckIdx}
                setDeckIdx={setDeckIdx}
                onOpenDecks={() => setShowDecks(true)}
                onFocus={focusCard}
                onReveal={reveal}
                onUndo={
                  undoStack.current.length && !battle
                    ? room && status === 'conectado' && oppBoard
                      ? () => askReq('undo', [...log].reverse().find((l) => l.from === 'eu')?.text)
                      : undo
                    : undefined
                }
                turnNo={turn?.turn ?? 0}
                myTurn={myTurn}
                effects={effects}
                onAttack={startAttack}
                onAttackDrag={onAttackDrag}
                attacking={!!battle || !!picking || !!physAtk}
                inBattle={!!battle}
                startLock={room && !turn && first == null ? (status !== 'conectado' ? 'Esperando o oponente entrar na sala.' : 'Primeiro os dados decidem quem começa.') : undefined}
                handExtra={
                  turnInHand ? (
                    <div className="hand-extra">
                      <span className="turnbar hand-turn">{turnInner}</span>
                      {tokenBoxEl(true)}
                    </div>
                  ) : null
                }
              />
            </div>
          )}
        </section>

        {arrow && <AttackArrow from={arrow.from} to={arrow.to} />}
        {panels.side && (
          <aside className="side2">
            <div className="side-top">{topContent}</div>
            <div className="player-head">
              <h2>{me.name}</h2>
              {!vs?.started && <Counters state={me} editable={!vs} onChange={updateMe} />}
            </div>
            {guide && <div className={`guide ${guide.alert ? 'alert' : ''}`}>🧭 {guide.text}</div>}
            <ChessClock
              clock={clock}
              isHost={room.isHost}
              myName={me.name}
              oppName={opp?.name ?? 'Oponente'}
              onLimit={setClockLimit}
              onTimeout={(mine) => {
                const who = mine ? me.name : (opp?.name ?? 'Oponente')
                addLog('sistema', `⏰ Acabou o tempo de ${who}.`)
                if (mine) notify('⏰ Seu tempo acabou!')
              }}
            />
            {room && !turnInHand && (
              <Fold title="Marcadores" open={panels.tokens} onToggle={() => togglePanel('tokens')}>
                {tokenBoxEl()}
              </Fold>
            )}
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
            <Fold title="Registro e chat" open={panels.log} onToggle={() => togglePanel('log')} grow>
              <div className="panel log">
                <div className="log-list">
                  {[...log].reverse().map((e) => (
                    <div key={e.id} className={`log-item ${e.from}`}>
                      <span className="who">
                        {e.from === 'eu' ? me.name : e.from === 'oponente' ? (opp?.name ?? 'Oponente') : '•'}
                      </span>{' '}
                      <LogText text={e.text} names={logNames} />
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
      <DragArrow />
      <FxLayer byId={byId} />
      <MobileNav />
      {tut && <Tutorial id="game" steps={GAME_STEPS} onClose={() => setTut(false)} />}
      {handPop.length > 0 && (
        <div className="hand-pop" onClick={() => setHandPop([])}>
          <div className="hand-pop-box" onClick={(e) => e.stopPropagation()}>
            <h3>
              {opp?.name ?? 'Oponente'} adicionou à mão{handPop.every((c) => c.from === 'trash') ? ' (do lixo)' : handPop.every((c) => c.from === 'deck') ? ' (do deck)' : ''}
            </h3>
            <div className="hand-pop-cards">
              {handPop.map((c, i) => {
                const card = byId.get(c.id)
                return (
                  <div key={i} className="hand-pop-card" data-card-id={c.id}>
                    <CardImg id={c.id} alt={c.name} card={card} />
                    <span>
                      {c.name} <small className="muted">{c.from === 'trash' ? 'do lixo' : 'do deck'}</small>
                    </span>
                  </div>
                )
              })}
            </div>
            <button className="primary" onClick={() => setHandPop([])}>
              OK
            </button>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
      <OppAskBox asks={asks} onDone={answerAsk} />
      {chooseAsk && vs && (
        <ChoicePrompt
          title="Escolha uma opção"
          src={chooseAsk.src}
          options={[`O oponente compra ${chooseAsk.n ?? 1} carta${(chooseAsk.n ?? 1) > 1 ? 's' : ''}`, `Eu descarto ${chooseAsk.trash ?? 1} da mão`]}
          onPick={(i) => {
            const a = chooseAsk
            setChooseAsk(null)
            if (i === 0) {
              room?.send({ type: 'vact', act: { op: 'draw', n: a.n ?? 1, src: a.src } })
              addLog('sistema', `${meRef.current.name} escolheu: o oponente compra ${a.n ?? 1} (efeito de ${a.src ?? '?'}).`)
            } else if (vsRef.current?.hand.length) setHandAsk({ op: 'handTrash', n: a.trash ?? 1, src: a.src })
          }}
        />
      )}
      {handAsk && vs && (
        <HandTrashPrompt
          hand={vs.hand}
          n={handAsk.n ?? 1}
          src={handAsk.src}
          byId={byId}
          onDone={(uids) => {
            const a = handAsk
            setHandAsk(null)
            const cur = vsRef.current
            if (!cur) return
            const { next, text } = applyVact(cur, { ...a, uids }, byIdRef.current)
            actRef.current?.(next, { text: `${oppNameRef.current}: ${text}`, public: true })
          }}
        />
      )}
      {repAsk && (
        <ReplacePrompt
          targetName={byId.get(vs?.chars.find((c) => c.uid === repAsk.uid)?.id ?? '')?.name ?? '?'}
          how="Efeito do oponente"
          opts={repAsk.opts}
          onPick={answerRep}
        />
      )}
      {verWarn && room && (
        <div className="ver-warn" role="alert">
          <span>⚠ {verWarn}</span>
          {verWarn.startsWith('Seu app') && (
            <button className="mini primary" onClick={() => location.reload()}>
              Recarregar
            </button>
          )}
          <button className="mini" onClick={() => setVerWarn(null)} title="Fechar">
            ✕
          </button>
        </div>
      )}
      {dice && !dice.hidden && !turn && first == null && (
        <DiceRoll
          rounds={dice.rounds}
          rollKey={dice.key}
          iAmHost={room.isHost}
          myName={me.name}
          oppName={opp?.name ?? 'Oponente'}
          waitMsg={null}
          onChoose={(meFirst) => {
            const f = meFirst ? room.isHost : !room.isHost
            setFirst(f)
            room.send({ type: 'first', activeIsHost: f })
            addLog('sistema', meFirst ? `${me.name} escolheu começar.` : `${me.name} escolheu que ${opp?.name ?? 'o oponente'} começa.`)
            room.send({ type: 'vlog', text: meFirst ? `${me.name} escolheu começar.` : `${me.name} escolheu que você começa.` })
          }}
          onClose={() => setDice({ ...dice, hidden: true })}
        />
      )}
      {oppMenu && (() => {
        const m = oppMenu
        const nm = byId.get(m.c.id)?.name ?? m.c.id
        const atkWhy = !myTurn ? 'só no seu turno' : (turn?.turn ?? 0) <= 2 ? 'ninguém ataca no 1º turno de cada jogador' : battle ? 'já há uma batalha' : m.kind === 'stage' ? 'Estágio não é alvo' : m.kind === 'char' && !m.c.rested ? 'só Personagem descansado pode ser atacado' : null
        const u = [m.c.uid]
        return (
          <Movable id="menu-oponente" className="effect-queue opp-menu">
            <div className="eq-head">
              <strong>{nm}</strong>
              <span className="muted small">carta do oponente (deck digital)</span>
              <button className="va-x" onClick={() => setOppMenu(null)}>✕</button>
            </div>
            {!atkWhy ? (
              camAtk.open ? (
                <div className="eq-choose">
                  <label className="small">Sua carta que ataca <input value={camAtk.name} placeholder="ex.: Líder, Zoro" onChange={(e) => setCamAtk({ ...camAtk, name: e.target.value })} /></label>
                  <label className="small">Poder do ataque <input type="number" step={1000} value={camAtk.power} onChange={(e) => setCamAtk({ ...camAtk, power: Number(e.target.value) || 0 })} /></label>
                  <div className="row small">
                    <label><input type="checkbox" checked={camAtk.da} onChange={(e) => setCamAtk({ ...camAtk, da: e.target.checked })} /> Double Attack</label>
                    <label><input type="checkbox" checked={camAtk.banish} onChange={(e) => setCamAtk({ ...camAtk, banish: e.target.checked })} /> Banish</label>
                    <label><input type="checkbox" checked={camAtk.unblock} onChange={(e) => setCamAtk({ ...camAtk, unblock: e.target.checked })} /> Unblockable</label>
                  </div>
                  <div className="row">
                    <button className="primary attack-btn" onClick={camAttack}>⚔️ Declarar ataque</button>
                    <button onClick={() => setCamAtk({ ...camAtk, open: false })}>Voltar</button>
                  </div>
                </div>
              ) : (
                <button className="attack-btn" onClick={() => setCamAtk({ ...camAtk, open: true })}>⚔️ Atacar esta carta</button>
              )
            ) : (
              <span className="muted small">Ataque: {atkWhy}.</span>
            )}
            <div className="small muted">Efeitos das suas cartas físicas nesta carta:</div>
            <div className="eq-actions">
              {m.kind === 'char' && <button onClick={() => camEffect({ op: 'ko', uids: u }, `KO em ${nm}`)}>KO</button>}
              {m.kind !== 'stage' && !m.c.rested && <button onClick={() => camEffect({ op: 'rest', uids: u }, `descansou ${nm}`)}>Descansar</button>}
              {m.kind === 'char' && <button onClick={() => camEffect({ op: 'bounce', uids: u }, `devolveu ${nm} para a mão do oponente`)}>Voltar para a mão</button>}
              {m.kind === 'char' && <button onClick={() => camEffect({ op: 'bottom', uids: u }, `mandou ${nm} para o fundo do deck`)}>Fundo do deck</button>}
              {m.kind !== 'stage' && [-3000, -2000, -1000, 1000].map((v) => (
                <button key={v} className="mini" onClick={() => camEffect({ op: 'power', uids: u, value: v }, `${v > 0 ? '+' : '−'}${Math.abs(v)} de poder em ${nm}`)}>{v > 0 ? '+' : '−'}{Math.abs(v)}</button>
              ))}
              {m.kind === 'char' && <button onClick={() => camEffect({ op: 'label', uids: u, label: 'Não ataca' }, `${nm} não pode atacar`)}>Não ataca</button>}
              {m.kind !== 'stage' && <button onClick={() => camEffect({ op: 'label', uids: u, label: 'Efeito negado' }, `negou o efeito de ${nm}`)}>Negar efeito</button>}
            </div>
            <div className="eq-actions">
              <button onClick={() => camEffect({ op: 'lifeTrash' }, 'mandou 1 vida do oponente para o lixo')}>1 vida dele → lixo</button>
              <button onClick={() => camEffect({ op: 'lifeToHand' }, 'causou 1 de dano (vida para a mão)')}>Causar 1 dano</button>
            </div>
          </Movable>
        )
      })()}
      {status === 'conectado' && (
        <EmoteButton
          onSend={(text) => {
            room?.send({ type: 'emote', text })
            setEmote({ text, from: 'me', key: Date.now() })
            addLog('eu', text)
          }}
        />
      )}
      <EmoteBubble show={emote} />
      {req && (
        <div className={`req-bar ${req.from}`}>
          {req.from === 'opp' ? (
            <>
              <span>
                🙋 <strong>{opp?.name ?? 'O oponente'}</strong> pediu {REQ_NAME[req.kind]}
                {req.text ? <span className="muted small"> ({req.text})</span> : null}.
              </span>
              <button className="primary" onClick={() => answerReq(true)}>
                Aceitar
              </button>
              <button onClick={() => answerReq(false)}>Recusar</button>
            </>
          ) : (
            <>
              <span>⏳ Pedido enviado: {REQ_NAME[req.kind]}. Aguardando {opp?.name ?? 'o oponente'}…</span>
              <button
                onClick={() => {
                  room?.send({ type: 'req', kind: req.kind, op: 'cancel' })
                  setReq(null)
                }}
              >
                Cancelar
              </button>
            </>
          )}
        </div>
      )}
      {gameOver && (
        <div className="overlay" onClick={() => setGameOver(null)}>
          <div className={`dialog gameover ${gameOver.won ? 'won' : 'lost'}`}>
            <h2>{gameOver.won ? '🏆 Vitória!' : 'Derrota'}</h2>
            <p>{gameOver.text}</p>
            <div className="row" style={{ justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
              {room && status === 'conectado' && (
                <button className="primary" disabled={req?.from === 'me'} onClick={() => askReq('rematch')}>
                  {req?.from === 'me' ? 'Aguardando o oponente…' : '🔁 Revanche'}
                </button>
              )}
              <button onClick={() => setGameOver(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}
      {crop && <IdentifyDialog crop={crop} onChoose={chooseCard} onClose={closeIdentify} />}
    </div>
  )
}

/** Texto do registro para um marcador posto numa carta digital. */
function modText(m: CardMod) {
  if (m.kind === 'power') return `${(m.value ?? 0) > 0 ? '+' : '−'}${Math.abs(m.value ?? 0)} de poder`
  if (m.kind === 'count') return 'um contador'
  if (m.kind === 'chip') return 'uma ficha'
  return `"${m.text}"`
}
