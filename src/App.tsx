import { tr } from './i18n'
import { G, HAS_PHOTOS } from './games'
import { GAME, gameKey as byGame, ONE_PIECE, setGame } from './games/current'
import { gameQuery, gameTag, toGame } from '../shared/games'
import { counterChanges, counterOutcome } from './features/game/counters'
import { createPortal } from 'react-dom'
import { RulesButton } from './features/game/RulesView'
import { bgNotify, syncPush } from './features/account/bgNotify'
import { ReplacePrompt } from './features/game/ReplacePrompt'
import { quickAvailable, shareInvite } from './features/online/matchmaking'
import { showInList } from './features/online/openRooms'
import { HandTrashPrompt } from './features/game/HandTrashPrompt'
import { applyReplace, nextReplace, replaceVact, type RepAsk, type RepOpt } from './features/game/replace'
import { boardView } from './features/game/contFx'
import { useMemo, useCallback, useEffect, useRef, useState } from 'react'
import { Lobby } from './app/Lobby'
import { ChallengesView, DailyChallenge, DeckBuilder, FriendPuzzle, NotesDialog, LessonPuzzle, LessonsView, LookView, ShareProfile, SoloPractice, TrainView, HistoryView, SpectatorView, SharedReplay, ShareStory, LiveDialog, Replay, NominateDialog } from './app/lazy'
import type { TrainSetup } from './features/game/training'
import type { ChallengesAt } from './features/challenges/ChallengesView'
import type { PuzzlePlay } from './features/challenges/FriendPuzzle'
import type { LessonAt } from './features/lessons/lessons'
import type { LessonPlay } from './features/lessons/LessonPuzzle'
import { VideoView, type Teach } from './features/camera/VideoView'
import { Counters } from './features/game/Counters'
import { VoiceCounters } from './features/voice/VoiceCounters'
import { IdentifyDialog } from './features/camera/IdentifyDialog'
import { CardPanel } from './shared/CardPanel'
import { VirtualBoard } from './features/camera/VirtualBoard'
import { AccountBox } from './features/account/AccountBox'
import { HoverPreview } from './shared/HoverPreview'
import { FxLayer } from './features/game/FxLayer'
import { MobileNav } from './shared/MobileNav'
import { CAM_STEPS, GAME_STEPS, Tutorial } from './app/Tutorial'
import { sfx } from './shared/sfx'
import { FeedbackButton } from './features/account/Feedback'
import { setErrorScreen } from './features/account/errorReport'
import { SafetyDialog } from './features/online/PlayerSafety'
import { lastQuick, type Target } from './features/online/safety'
import { hit, startUsage } from './features/account/usage'
import { SfxToggle } from './features/game/FxLayer'
import { TokenBox, type TokenTool } from './features/camera/TokenBox'
import { AttackArrow } from './features/game/AttackArrow'
import { DragArrow } from './features/game/DragArrow'
import { EmoteBubble, EmoteButton, type EmoteShow } from './features/online/Emotes'
import { FriendsPanel } from './features/online/FriendsPanel'
import { zoneAt } from './features/camera/zones'
import { isTurnLine, LogText } from './shared/LogText'
import { CLOCK_OFF, ClockAlarm, ClockFace, ClockLimit, sendClock, switchClock, type ClockState } from './features/game/ChessClock'
import { Icon } from './shared/Icon'
import './features/game/match.css'
import { Movable } from './shared/Movable'
import { accountAvailable, AuthError, fetchCloudDecks, fetchPending, fetchProfile, forgetSession, loadSession, mergeDecks, pushCloudDecks, reportResult, signOut, type Session } from './features/account/account'
import { DEFAULT_LOOK } from '../shared/look'
import { Avatar, OppAvatar } from './features/profile/Avatar'
import { myAvatar, syncLook, useMyLook } from './features/profile/look'
import type { OppLook } from './features/online/roomMessages'
import { OppBoardView, VirtualPlay, type Act } from './features/game/VirtualPlay'
import { allCards, decksOf, loadDecks, mergeDecks as mergeGameDecks, saveDecks, type Deck } from './features/decks/decks'
import { loadRun, runDeck, saveRun, type SealedRun } from './features/sealed/sealed'
import { addResult, deviceId, keepVersions, listId } from './features/decks/versions'
import { watchPlayed } from './features/profile/stats'
import { PRESET_DECKS } from './data/presetDecks'
import { applyMod, emptyBoard, endBattle, expireTags, findField, mapCard, moveTo, noteEv, removeTag, type CardMod, startGame, startTurn, toPublic, type PublicBoard, type VCard, type VState } from './features/game/virtual'
import { setPreferredCards, type Tracked } from './features/camera/useRecognition'
import { loadCatalog, loadDetail, type Card } from './features/decks/cards'
import { BattlePanel } from './features/game/BattlePanel'
import { EffectQueue, OppAskBox } from './features/game/EffectQueue'
import { applyVact, atkCostPrompt, detectEffects, endOfTurnPrompts, promptFor, withCont, type Prompt, type VAct } from './features/game/effectRun'
import { deckOut, gameStartPrompt, settle, startOfTurnPrompts, turnStart } from './features/game/fieldRules'
import { attackEvents, battleEndEvents, blockEvents, diffMine, reactionPrompts, type RxEvent } from './features/game/reactions'
import { PlayFrom, type FromStart } from './features/game/playFrom'
import { hiddenOf, pushFrame } from './features/game/frames'
import { SummaryHead, SummaryPhotos } from './features/summary/MatchSummary'
import { useMoments, type Snap } from './features/summary/useMoments'
import { loadHistory, saveMatch, type Match } from './features/game/history'
import { ChoicePrompt } from './features/game/ChoicePrompt'
import { CardChoice, frontOf, Queued } from './features/game/CardChoice'
import { reportGames, setResult } from './features/tourney/tourney'
import { curMatch, reportFromRoom, updateRemote } from './features/tourney/tourneyStore'
import { awaitsNext, gameEnded, mergeSeries, newSeries, nextGame, picksFirst, readSeries, recordGame, seriesDone, seriesFrom, SINGLE, toBest3, type Seat, type Series } from '../shared/series'
import { FirstPick, scoreFor, SeriesMini, SeriesScore } from './features/online/SeriesBar'
import type { BotMatch } from './features/tourney/TourneyView'
import { ATK_COST, attackBan, hasKw, hasTag, powerOf, type AttackMsg, type BattleResult } from './features/game/rules'
import { useWakeLock } from './shared/wakeLock'
import { cameraErrorText, listCameras, openCamera, stopStream, voiceOnlyStream, voiceOnlyStreams, withVideo, type CamDevice } from './features/camera/media'
import { PHONE_CAM, savedPhone } from './features/camera/phoneCam'
import { usePhoneCam } from './features/camera/usePhoneCam'
import { PhoneCamButton, PhoneCamDialog, PhoneCamNote } from './features/camera/PhoneCam'
import { Room, newRoomCode, normalizeCode, type RoomStatus } from './features/online/room'
import { MyVideoNotice, OppVideoNotice } from './features/online/VideoNotice'
import type { SlowCause } from './features/online/videoHealth'
import { DiceRoll, rollDice } from './features/game/DiceRoll'
import { BUILD, watchNewVersion } from './features/online/version'
import { handleRoomMessage, modText, type MsgCtx, type OppVideo } from './features/online/roomMessages'
import { initialFor, startLife, type LogEntry, type Msg, type PlayerState, type Token } from './shared/types'
import { Fold, RemoteAudio } from './shared/Fold'
import { DIGITAL_ON } from './shared/digital'
import { MIN_TURNS } from '../shared/highlights'
import { winStory, type Story } from './features/share/story'
import { NoteButton, NoteReminder } from './features/notes/NoteButton'
import { syncNotes } from './features/notes/noteStore'
import { GameOverDialog, HandPopWindow, NextGameButton, OppCardMenu, REQ_NAME, ReqBar, VersionWarning, type CamAttack, type GameReq, type OppMenuTarget } from './features/online/GameDialogs'
import { canResume, gameKey, latestGame, loadGame, type SavedGame, type Turn } from './features/game/savedGame'

/** Cartas de um deck, em todas as partes, para a câmera procurar primeiro. */
const deckIds = (d: Deck | null) => (d ? [...new Set([...(d.leader ? [d.leader] : []), ...Object.keys(allCards(d))])] : [])

type Panels = { side: boolean; card: boolean; log: boolean; myCam: boolean; oppCam: boolean; oppRecog: boolean; tokens: boolean }
const DEFAULT_PANELS: Panels = { side: true, card: true, log: true, myCam: true, oppCam: false, oppRecog: true, tokens: true }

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
  const [cameraId, setCameraId] = useState(() => (savedPhone()?.state === 'ligado' ? PHONE_CAM : (localStorage.getItem('mesa.cam') ?? '')))
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [camError, setCamError] = useState<string | null>(null)
  // Microfone começa mutado.
  const [micOn, setMicOn] = useState(false)

  const [room, setRoom] = useState<Room | null>(null)
  /** A minha sala aparece na lista de salas abertas? `null`: não se aplica (partida rápida, torneio, sala de outro). */
  const [openRoom, setOpenRoom] = useState<boolean | null>(null)
  const [listed, setListed] = useState(false)
  const [listErr, setListErr] = useState('')
  const [status, setStatus] = useState<RoomStatus>('conectando')
  const [statusDetail, setStatusDetail] = useState<string>()
  const [remote, setRemote] = useState<MediaStream | null>(null)
  /** Vídeo lento: o meu (e por quê), o do oponente (contado pelo app dele) e se o que chega quase parou. */
  const [mySlow, setMySlow] = useState<SlowCause | null>(null)
  const [oppVideo, setOppVideo] = useState<OppVideo>({ cam: false, slow: null })
  const [stalled, setStalled] = useState(false)

  const [me, setMe] = useState<PlayerState>(() => initialFor(G, name))
  const [opp, setOpp] = useState<PlayerState | null>(null)
  const [turn, setTurn] = useState<Turn>(null)
  const [emote, setEmote] = useState<EmoteShow | null>(null)
  const reqMsgRef = useRef<((m: Extract<Msg, { type: 'req' }>) => void) | null>(null)
  const [dice, setDice] = useState<{ rounds: [number, number][]; key: number; hidden?: boolean } | null>(null)
  /** Quem começa, já escolhido nos dados (a partida começa quando todos decidirem a mão). */
  const [first, setFirst] = useState<boolean | null>(null)
  /** Placar da sala: partida única ou melhor de 3. O ref vale já no clique ou na mensagem, antes de a tela redesenhar. */
  const [series, setSeriesRaw] = useState<Series>(SINGLE)
  const seriesRef = useRef(series)
  const setSeries = (s: Series) => {
    seriesRef.current = s
    setSeriesRaw(s)
  }
  /** Partida de torneio: quem manda no formato é o torneio. */
  const [inTourney, setInTourney] = useState(false)
  /** O app do oponente sabe jogar melhor de 3? */
  const [oppBo3, setOppBo3] = useState(false)
  /** Quem já pediu o próximo jogo da série. */
  const [ready, setReadyRaw] = useState({ me: false, opp: false })
  const readyRef = useRef(ready)
  const setReady = (r: typeof ready) => {
    readyRef.current = r
    setReadyRaw(r)
  }
  const seriesMsgRef = useRef<MsgCtx['seriesMsgRef']['current']>(null)
  /** Aviso de versões diferentes do app entre os dois jogadores. */
  const [verWarn, setVerWarn] = useState<string | null>(null)
  /** Saiu uma versão nova do app enquanto esta aba estava aberta. */
  const [newVersion, setNewVersion] = useState(false)
  /** Muda quando o jogador fecha o aviso de partida em andamento (recalcula o aviso). */
  const [, setResumeHidden] = useState(0)
  useEffect(() => watchNewVersion(() => setNewVersion(true)), [])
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
  /** A carta que estou corrigindo é da minha mesa (não avisa o oponente). */
  const teachMine = useRef(false)
  const focusMine = useRef(false)
  const logId = useRef(0)

  // Deck virtual
  const [mode, setModeRaw] = useState<'fisico' | 'virtual'>(() => (DIGITAL_ON && localStorage.getItem('mesa.mode') === 'virtual' ? 'virtual' : 'fisico'))
  const setMode = (m: 'fisico' | 'virtual') => {
    if (!DIGITAL_ON) return
    setModeRaw(m)
    localStorage.setItem('mesa.mode', m)
  }
  // Todos os decks do jogador, de todos os jogos: é esta lista que vai para o navegador e para a conta.
  const [allDecks, setDecksRaw] = useState<Deck[]>(() => keepVersions(loadDecks()))
  const decksRef = useRef(allDecks)
  decksRef.current = allDecks
  /** Só os do jogo escolhido. */
  const decks = useMemo(() => decksOf(allDecks, GAME), [allDecks])
  // Deck que vou usar (físico ou virtual): o oponente recebe a lista para identificar melhor minhas cartas.
  const [deckIdx, setDeckIdxRaw] = useState(() => Number(localStorage.getItem(byGame('mesa.activeDeck')) ?? -1) || 0)
  const setDeckIdx = (i: number) => {
    setDeckIdxRaw(i)
    localStorage.setItem(byGame('mesa.activeDeck'), String(i))
  }
  /** Troca os decks do jogo escolhido; os dos outros jogos ficam como estão. */
  const setDecks = useCallback((next: Deck[]) => {
    const d = keepVersions(mergeGameDecks(decksRef.current, GAME, next))
    setDecksRaw((old) => {
      // Deck novo entra no topo da lista: passa a ser o deck em uso.
      if (d.length > old.length) {
        setDeckIdxRaw(0)
        localStorage.setItem(byGame('mesa.activeDeck'), '0')
      }
      return d
    })
    decksRef.current = d
    saveDecks(d)
  }, [])
  /** Perfil público: mostra os decks de todos os jogos. */
  const setAllDecks = useCallback((next: Deck[]) => {
    const d = keepVersions(next)
    decksRef.current = d
    setDecksRaw(d)
    saveDecks(d)
  }, [])
  // Partida terminada: soma na versão do deck que foi jogada.
  useEffect(
    () =>
      watchPlayed((p) => {
        const d = addResult(decksRef.current, p, deviceId())
        if (d === decksRef.current) return
        decksRef.current = d
        setDecksRaw(d)
        saveDecks(d)
      }),
    [],
  )
  /** Montador aberto; com um deck (ou 'new'), já nele. */
  const [showDecks, setShowDecks] = useState<boolean | Deck | 'new'>(false)
  const [solo, setSolo] = useState(false)
  /** Primeira partida guiada (Prática solo com o treinador). */
  const [guided, setGuided] = useState(false)
  /** Desafio do dia (o link ?desafio abre direto). */
  const [daily, setDaily] = useState(() => DIGITAL_ON && new URLSearchParams(location.search).get('desafio') === '')
  /** Desafios entre amigos: a janela (o link ?desafio=CÓDIGO abre um) e o que está na mesa. */
  const [challenges, setChallenges] = useState<ChallengesAt | null>(() => (DIGITAL_ON && new URLSearchParams(location.search).get('desafio')?.trim().toUpperCase()) || null)
  const [puzzle, setPuzzle] = useState<PuzzlePlay | null>(null)
  /** Aulas por líder: a janela (o link ?aulas abre direto) e a situação que está na mesa. */
  const [lessons, setLessons] = useState<LessonAt | null>(() => (DIGITAL_ON && new URLSearchParams(location.search).has('aulas') ? {} : null))
  const [lessonPlay, setLessonPlay] = useState<LessonPlay | null>(null)
  /** Partida do torneio contra um robô (Prática solo com o resultado indo para o torneio). */
  const [tmatch, setTmatch] = useState<BotMatch | null>(null)
  /** Treinar um confronto: a janela de escolha e a partida atual (n muda a cada partida). */
  const [showTrain, setShowTrain] = useState<boolean | { deck: number }>(false)
  const [train, setTrain] = useState<{ setup: TrainSetup; n: number; resume?: boolean } | null>(null)
  const startTrain = (setup: TrainSetup, resume = false) => {
    hit('bot', { leader: setup.mine.leader, mode: 'virtual' })
    setTrain((cur) => ({ setup, n: (cur?.n ?? 0) + 1, resume }))
  }
  /** Modo selado: a janela e a rodada (boosters e deck), guardada só neste navegador. */
  const [showSealed, setShowSealed] = useState(false)
  const [sealedRun, setSealedRunRaw] = useState(loadRun)
  const setSealedRun = (r: SealedRun | null) => {
    setSealedRunRaw(r)
    saveRun(r)
  }
  /** Partida que continua de um turno do replay (n muda a cada recomeço). */
  const [from, setFrom] = useState<{ start: FromStart; n: number } | null>(null)
  const startFromReplay = (start: FromStart) => {
    hit('bot', { leader: start.p[0].leader?.id, mode: 'virtual' })
    // As janelas de onde ela saiu continuam abertas por baixo: ao sair, o jogador volta para elas.
    setFrom((cur) => ({ start, n: (cur?.n ?? 0) + 1 }))
  }
  /** Anotações por confronto: a lista. */
  const [showNotes, setShowNotes] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  useEffect(() => startUsage(), [])
  const [replayId, setReplayId] = useState<string | null>(() => new URLSearchParams(location.search).get('replay'))
  const [watching, setWatching] = useState<string | null>(null)
  const [spectators, setSpectators] = useState(0)
  const [allowSpec, setAllowSpec] = useState(true)
  /** Tela de transmissão aberta nesta partida: os dois jogadores ficam sabendo. */
  const [onAir, setOnAir] = useState(false)
  const [showLive, setShowLive] = useState(false)
  /** Fotos da mesa para o resumo do fim: cada jogador decide sobre a própria câmera. */
  const [myPhotos, setMyPhotosRaw] = useState(() => localStorage.getItem('mesa.photos') !== '0')
  const [oppPhotos, setOppPhotos] = useState(false)
  const setMyPhotos = (on: boolean) => {
    setMyPhotosRaw(on)
    localStorage.setItem('mesa.photos', on ? '1' : '0')
  }

  // Conta: decks salvos na nuvem.
  const [session, setSession] = useState<Session | null>(loadSession)
  const [sync, setSync] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const cloudReady = useRef(false)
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
    // Traz as anotações dos outros aparelhos antes de precisar delas numa partida.
    void syncNotes()
  }, [sessionUser])
  useEffect(() => {
    if (sessionUser) {
      setNameRaw(sessionUser)
      localStorage.setItem('mesa.name', sessionUser)
    }
  }, [sessionUser])
  // Tapete, verso e figura: os da conta valem em qualquer aparelho.
  const lookState = useMyLook()
  const myLook = lookState.look
  const [oppLook, setOppLook] = useState<OppLook>(DEFAULT_LOOK)
  useEffect(() => void syncLook(session), [session])
  // Ao entrar (ou abrir o site já logado): junta os decks da nuvem com os deste navegador.
  useEffect(() => {
    cloudReady.current = false
    if (!session) return
    let cancel = false
    fetchCloudDecks(session)
      .then((cloud) => {
        if (cancel) return
        const merged = keepVersions(mergeDecks(decksRef.current, cloud))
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
      pushCloudDecks(session, allDecks)
        .then(() => {
          setSync('saved')
          setSyncError(null)
        })
        .catch(onAuthLost)
    }, 800)
    return () => clearTimeout(t)
  }, [allDecks, session, onAuthLost])
  const [showLook, setShowLook] = useState(false)
  /** Janela do perfil público (o link ?perfil abre direto, vindo da própria página). */
  const [showShare, setShowShare] = useState(() => new URLSearchParams(location.search).has('perfil'))
  const closeShare = () => {
    setShowShare(false)
    const url = new URL(location.href)
    if (!url.searchParams.has('perfil')) return
    url.searchParams.delete('perfil')
    history.replaceState(null, '', url)
  }
  const accountBox = (
    <AccountBox
      session={session}
      sync={sync}
      syncError={syncError}
      onSession={setSession}
      onLook={() => setShowLook(true)}
      // Dentro do montador não: salvar o deck aberto desfaria a escolha feita na outra janela.
      onShare={showDecks ? undefined : () => setShowShare(true)}
      onSignOut={() => {
        if (session) void signOut(session)
        setSession(null)
        setSync('idle')
      }}
    />
  )
  // Decks do jogador + decks prontos + o selado (só os do jogador vão para a nuvem). O selado fica no fim: ele vem e vai sem mudar o número dos outros.
  const sealedDeck = useMemo(() => (DIGITAL_ON ? runDeck(sealedRun) : null), [sealedRun])
  const plainDecks = useMemo(() => (ONE_PIECE ? [...decks, ...PRESET_DECKS] : decks), [decks])
  const playDecks = useMemo(() => (sealedDeck ? [...plainDecks, sealedDeck] : plainDecks), [plainDecks, sealedDeck])
  /** Partida rápida vale ranking: na mesa dela o selado não aparece. */
  const tableDecks = useMemo(() => (room && lastQuick()?.code === room.code ? plainDecks : playDecks), [room, plainDecks, playDecks])
  const activeDeck: Deck | null = deckIdx >= 0 ? (playDecks[deckIdx] ?? null) : null
  const [vs, setVs] = useState<VState | null>(null)
  const vsRef = useRef<VState | null>(null)
  vsRef.current = vs
  const undoStack = useRef<VState[]>([])
  const [oppBoard, setOppBoard] = useState<PublicBoard | null>(null)
  const [byId, setById] = useState<Map<string, Card>>(new Map())
  /** Vida com que o meu Líder começa; nos outros jogos, o começo do contador principal. */
  const leaderLife = ONE_PIECE ? startLife(activeDeck?.leader ? byId.get(activeDeck.leader) : null) : ((activeDeck?.leader && G.counters[0].startLead) || G.counters[0].start)
  const leaderLifeRef = useRef(leaderLife)
  leaderLifeRef.current = leaderLife
  useEffect(() => {
    // Os treinos usam sempre o deck virtual, mesmo com "Cartas físicas" marcado na tela inicial.
    // Na sala, as cartas físicas também precisam do catálogo: a Vida inicial é a do Líder.
    if (mode !== 'virtual' && !oppBoard && !solo && !daily && !challenges && !lessons && !guided && !tmatch && !train && !showTrain && !showHistory && !replayId && !watching && !room) return
    if (byId.size) return
    loadCatalog()
      .then((all) => setById(new Map(all.map((c) => [c.id, c]))))
      .catch(() => {})
  }, [mode, oppBoard, byId.size, solo, daily, challenges, lessons, guided, tmatch, train, showTrain, showHistory, replayId, watching, room])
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
      document.title = `🔔 ${tr(text)} · ${base}`
      const back = () => {
        document.title = base
        document.removeEventListener('visibilitychange', back)
      }
      document.addEventListener('visibilitychange', back)
    }
  }, [])

  const addLog = useCallback((from: LogEntry['from'], text: string, said?: boolean) => {
    setLog((l) => [...l.slice(-199), { id: ++logId.current, at: Date.now(), from, text, said }])
  }, [])

  /** Muda para abrir a câmera de novo quando o aparelho a desliga (iPhone: ligação, outro app, falha do Safari). */
  const [camTry, setCamTry] = useState(0)
  const camDrops = useRef(0)
  useEffect(() => {
    if (!local || voiceOnlyStreams.has(local) || cameraId === PHONE_CAM) return
    const vt = local.getVideoTracks()[0]
    if (!vt) return
    const again = () => {
      if (document.visibilityState !== 'visible' || vt.readyState !== 'ended') return
      if (++camDrops.current <= 5) setCamTry((n) => n + 1)
    }
    // "ended" só vem quando o aparelho desliga a câmera; quando o app a desliga, não.
    vt.addEventListener('ended', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      vt.removeEventListener('ended', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [local, cameraId])

  // Celular como câmera: a imagem dele entra no lugar da webcam, com o microfone daqui.
  const localRef = useRef(local)
  localRef.current = local
  const phoneTrack = useRef<MediaStreamTrack | null>(null)
  const phone = usePhoneCam((track) => {
    phoneTrack.current = track
    setCameraId(PHONE_CAM)
    setCamError(null)
    void withVideo(track, localRef.current).then((s) => {
      // Enquanto o microfone abria, o jogador trocou de câmera ou chegou outra imagem.
      if (phoneTrack.current !== track) return s.getAudioTracks().forEach((t) => !localRef.current?.getTracks().includes(t) && t.stop())
      const old = localRef.current
      setLocal(s)
      old?.getTracks().forEach((t) => !s.getTracks().includes(t) && t.stop())
      listCameras().then(setCameras).catch(() => {})
    })
  })

  // Abre a câmera (e reabre quando o jogador troca de câmera ou quando ela cai).
  useEffect(() => {
    if (cameraId === PHONE_CAM) return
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
        setCamError(cameraErrorText(e))
        // Largou o celular e não há webcam: sem isso a última imagem dele ficaria parada na prévia.
        setLocal((l) => (l?.getVideoTracks()[0]?.readyState === 'ended' && !roomRef.current ? null : l))
      })
    return () => {
      cancelled = true
      void opened
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraId, camTry])

  /** Sem imagem: procura a câmera de novo (botão, câmera conectada depois, permissão liberada). */
  const retryCamera = useCallback(() => {
    setCamError(null)
    setCamTry((n) => n + 1)
  }, [])
  useEffect(() => {
    const md = navigator.mediaDevices
    if (!md?.addEventListener) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // Conectar uma webcam avisa várias vezes seguidas: espera assentar.
    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (camError && !local) retryCamera()
        else if (local) listCameras().then(setCameras).catch(() => {})
      }, 600)
    }
    let off = false
    let perm: PermissionStatus | undefined
    const allowed = () => {
      if (perm?.state === 'granted') changed()
    }
    md.addEventListener('devicechange', changed)
    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((p) => {
        if (off) return
        perm = p
        p.addEventListener('change', allowed)
      })
      .catch(() => {})
    return () => {
      off = true
      clearTimeout(timer)
      md.removeEventListener('devicechange', changed)
      perm?.removeEventListener('change', allowed)
    }
  }, [camError, local, retryCamera])

  useWakeLock(!!room)

  useEffect(() => {
    if (room && local) void room.replaceStream(local)
  }, [room, local])

  useEffect(() => {
    local?.getAudioTracks().forEach((t) => (t.enabled = micOn))
  }, [micOn, local])

  const chooseCamera = (id: string) => {
    if (id === PHONE_CAM) return
    phoneTrack.current = null
    phone.stop()
    setCameraId(id)
    localStorage.setItem('mesa.cam', id)
  }

  // Mensagens do oponente.
  // Mensagens do oponente (src/lib/roomMessages.ts). O ctx é renovado a cada render; setters e refs não mudam.
  const msgCtx = useRef<MsgCtx | null>(null)
  const onMessage = useCallback((m: Msg) => {
    if (msgCtx.current) handleRoomMessage(m, msgCtx.current)
  }, [])

  const startRoom = async (isHost: boolean, code: string, waitHost = false) => {
    let stream = local
    if (!stream) {
      if (mode !== 'virtual') return
      stream = await voiceOnlyStream(name.trim())
      setLocal(stream)
    }
    const url = new URL(location.href)
    url.searchParams.set('sala', code)
    history.replaceState(null, '', url)
    const fresh = initialFor(G, name.trim(), leaderLifeRef.current)
    const kept = loadGame(normalizeCode(code), isHost)
    // Partida salva com deck digital, de antes de ele sair do app: não volta.
    const saved = !DIGITAL_ON && kept?.vs ? null : kept
    const cur = curMatch()
    const tour = cur && normalizeCode(cur.room) === normalizeCode(code) ? cur : null
    setInTourney(!!tour)
    // Melhor de 3 em andamento volta de onde parou; no torneio, com os jogos que a chave já tem.
    const s = saved?.series?.best === 3 && !seriesDone(saved.series) ? saved.series : tour?.g ? seriesFrom(tour.g) : (saved?.series ?? SINGLE)
    setSeries(s)
    setReady({ me: false, opp: false })
    setEnded(gameEnded(s))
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
      waitHost,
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
        onMyVideo: setMySlow,
        onVideoStall: setStalled,
        onMessage,
        onSpectators: (n, live) => {
          setSpectators(n)
          setOnAir(live > 0)
        },
      },
    })
    r.myName = name.trim()
    r.start()
    ;(window as unknown as { __mesaRoom?: Room }).__mesaRoom = r
    setAllowSpec(true)
    setMySlow(null)
    setOppVideo({ cam: false, slow: null })
    setStalled(false)
    setRoom(r)
  }

  // Sala aberta: fica na lista só enquanto espera alguém entrar.
  useEffect(() => {
    if (!room || !openRoom || status !== 'aguardando') return
    setListed(false)
    setListErr('')
    return showInList(room.code, room.myName, mode, (ok, error) => {
      setListed(ok)
      setListErr(error ?? '')
    })
  }, [room, openRoom, status, mode])

  // Ao conectar, manda apresentação e estado atual.
  const meRef = useRef(me)
  meRef.current = me
  const myTokensRef = useRef(myTokens)
  myTokensRef.current = myTokens
  const modeRef = useRef(mode)
  modeRef.current = mode
  const sessionRef = useRef(session)
  sessionRef.current = session
  /** Conta do oponente (vazio se ele não está logado). */
  const oppAccRef = useRef('')
  const [safety, setSafety] = useState<Target | null>(null)
  const oppBlkRef = useRef(false)
  const turnRef = useRef(turn)
  turnRef.current = turn
  useEffect(() => {
    if (status !== 'conectado' || !room) return
    room.send({ type: 'hello', name: meRef.current.name, v: BUILD, acc: sessionRef.current?.user, blk: true, bo3: true, ...gameTag(GAME) })
    room.send({ type: 'series', s: seriesRef.current })
    room.send({ type: 'state', state: meRef.current })
    if (room.isHost && turnRef.current) room.send({ type: 'turn', ...turnRef.current })
    // Quem recarregou a página perdeu o relógio: recebe de volta com o tempo já usado.
    if (clockRef.current.limitMin && !endedRef.current) sendClock(room, switchClock(clockRef.current, null))
    room.send({ type: 'tokens', tokens: myTokensRef.current, on: 'sender' })
    if (modeRef.current === 'virtual') room.send({ type: 'vboard', board: vsRef.current ? toPublic(vsRef.current) : emptyBoard() })
    addLog('sistema', 'Conectado ao oponente.')
  }, [status, room, addLog])

  useEffect(() => {
    if (status === 'conectado') room?.send({ type: 'look', look: myLook, acc: sessionRef.current?.user })
  }, [status, room, myLook])

  useEffect(() => {
    if (status === 'conectado') room?.send({ type: 'photos', on: myPhotos })
  }, [status, room, myPhotos])

  // Só o anfitrião sabe quem está assistindo: ele conta ao convidado, também quando a conexão volta.
  const airSent = useRef(false)
  useEffect(() => {
    if (!room?.isHost || status !== 'conectado' || (!onAir && !airSent.current)) return
    airSent.current = onAir
    room.send({ type: 'live', on: onAir })
  }, [room, status, onAir])
  useEffect(() => {
    if (!onAir) return
    addLog('sistema', 'Esta partida está sendo transmitida.')
    notify('Esta partida está sendo transmitida.')
  }, [onAir, addLog, notify])

  const updateMe = (s: PlayerState) => {
    for (const c of counterChanges(me, s)) addLog('eu', c)
    setMe(s)
    room?.send({ type: 'state', state: s })
    // O contador decidiu a partida (último prêmio, vida em 0): pergunta se é o fim. Pode ter sido um toque errado.
    const over = counterOutcome(s)
    if (over !== counterOutcome(me)) setAskEnd(canConcede ? over : null)
  }

  const sendChat = () => {
    const text = chat.trim()
    if (!text) return
    room?.send({ type: 'chat', text, at: Date.now() })
    addLog('eu', text, true)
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
    if (teachMine.current) return
    room?.send({ type: 'identify', cardId: c.id, name: c.name, by: me.name })
    addLog('eu', `identificou ${c.name} (${c.id})`)
  }
  /** Clique numa carta reconhecida no vídeo (do oponente ou no meu). */
  const pickSeen = (c: Card, cropImg: string, teach: Teach, mine: boolean) => {
    focusTeach.current = teach
    focusMine.current = mine
    setFocusCrop(cropImg)
    setFocus(c)
    setRecent((r) => [c, ...r.filter((x) => x.id !== c.id)].slice(0, 12))
    if (!panels.card) togglePanel('card')
  }
  const ignoreCard = () => {
    setCrop(null)
    if (teachRef.current?.(null)) {
      setFocusCrop(null)
      setFocus(null)
      addLog('sistema', 'Anotado: o app não vai mais ler essa imagem.')
    } else addLog('sistema', 'Não havia nada marcado nesse ponto do vídeo. Clique bem no meio do contorno.')
    teachRef.current = null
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
  // Melhor de 3: do jogo 2 em diante, quem perdeu o anterior escolhe quem começa (sem dados).
  const seat: Seat = room?.isHost ? 0 : 1
  const picker = !turn && first == null && status === 'conectado' ? picksFirst(series) : null
  const chooseFirst = (meFirst: boolean) => {
    if (!room) return
    const f = meFirst ? room.isHost : !room.isHost
    setFirst(f)
    room.send({ type: 'first', activeIsHost: f })
    addLog('sistema', meFirst ? `${me.name} escolheu começar.` : `${me.name} escolheu que ${opp?.name ?? 'o oponente'} começa.`)
    room.send({ type: 'vlog', text: meFirst ? 'escolheu começar.' : `escolheu que ${opp?.name ?? 'o oponente'} começa.` })
  }
  const autoDice = picker == null && !!room?.isHost && status === 'conectado' && mode === 'virtual' && !!oppBoard && !turn && !dice && first == null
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
  /** Jogo sem fotos de carta: não há o que pôr por cima do vídeo. */
  const viewNow = !HAS_PHOTOS && oppView === 'overlay' ? 'cam' : oppView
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
    if (!st || !events.length) return 0
    const t = turnRef.current
    const r = roomRef.current
    const found = reactionPrompts(st, events, cardsRef.current, effectsRef.current, !!t && !!r && t.activeIsHost === r.isHost, t?.turn)
    if (found.length) setPrompts((l) => [...l, ...found])
    return found.length
  }
  const fireRxRef = useRef(fireRx)
  fireRxRef.current = fireRx
  // Partida virtual: toda ação guarda o estado anterior (para desfazer) e avisa o oponente.
  const act: Act = useCallback(
    (next0, log) => {
      const next = settle(vsRef.current, next0, effectsRef.current)
      const found = detectEffects(vsRef.current, next, log?.text, cardsRef.current, effectsRef.current, myTurnRef.current)
      if (found.length) setPrompts((l) => [...l, ...found])
      fireRxRef.current(diffMine(vsRef.current, next), next)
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
    const ids = deckIds(activeDeck)
    room.send({ type: 'decklist', name: activeDeck?.name ?? '', ids, ...(!ONE_PIECE && activeDeck?.leader && { lead: activeDeck.leader }) })
  }, [activeDeck, room, status])

  // A mesma lista ajuda a ler a minha mesa, quando ligo "Ler minhas cartas".
  const inPhysRoom = !!room && mode === 'fisico'
  useEffect(() => {
    setPreferredCards(inPhysRoom ? deckIds(activeDeck) : [], 'mine')
  }, [activeDeck, inPhysRoom])

  // Avisa quando começa o meu turno.
  const myTurnNow = !!room && !!turn && turn.activeIsHost === room.isHost
  const lastNotified = useRef(0)
  useEffect(() => {
    if (!myTurnNow || !turn || turn.turn === lastNotified.current) return
    lastNotified.current = turn.turn
    notify(`Sua vez! Turno ${turn.turn}`)
  }, [myTurnNow, turn, notify])

  // Modo câmera: antes do turno 1, a Vida acompanha o Líder do deck escolhido (depois, só muda quem joga).
  useEffect(() => {
    if (mode !== 'fisico' || !room || turnRef.current || endedRef.current || meRef.current.life === leaderLife) return
    const next = { ...meRef.current, life: leaderLife }
    setMe(next)
    room.send({ type: 'state', state: next })
  }, [mode, room, leaderLife])

  // Modo câmera: no começo do meu turno os DON!! entram sozinhos (+1 no 1º turno de quem começa, depois +2, até 10)
  // e todos ficam ativos (desvirar).
  useEffect(() => {
    if (!ONE_PIECE || mode !== 'fisico' || !myTurnNow || !turn) return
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
  const [repAsk, setRepAsk] = useState<RepAsk | null>(null)
  /** Decidiu se uma carta fica em campo; depois pergunta pela próxima carta do mesmo efeito, se houver. */
  const answerRep = (o: RepOpt | null, picked?: string[]) => {
    const r = repAsk
    setRepAsk(null)
    let cur = vsRef.current
    if (!r || !cur) return
    const nm = byIdRef.current.get(cur.chars.find((c) => c.uid === r.uid)?.id ?? '')?.name ?? '?'
    const texts: string[] = []
    let rest = r.act
    const skip = [...(r.skip ?? [])]
    if (o) {
      const ov = replaceVact(cur, o, byIdRef.current, picked)
      cur = applyReplace(cur, o, turnRef.current?.turn ?? 0, byIdRef.current, picked)
      if (ov) roomRef.current?.send({ type: 'vact', act: ov })
      rest = { ...r.act, uids: (r.act.uids ?? []).filter((x) => x !== r.uid) }
      texts.push(`${nm} ficou ${r.act.op === 'rest' ? 'de pé' : 'em campo'} no lugar (${o.label}).`)
    } else skip.push(r.uid)
    const t = turnRef.current
    const nx = nextReplace(cur, rest, !!t && !!roomRef.current && t.activeIsHost === roomRef.current.isHost, t?.turn ?? 0, byIdRef.current, effectsRef.current, boardView(oppBoardRef.current), skip)
    if (nx) {
      if (texts.length) actRef.current?.(cur, { text: `${oppNameRef.current}: ${texts.join(' ')}`, public: true })
      setRepAsk({ act: rest, uid: nx.uid, opts: nx.opts, skip })
      return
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

  // Regra do deck vazio: quem fica com 0 cartas perde na hora; com OP03-040 e P-117 vence; com OP15-022 perde só no fim do turno.
  const deckOutSent = useRef(false)
  const deckOver = (won: boolean, reason: string) => {
    deckOutSent.current = true
    setGameOver(won ? { won, text: `Você venceu: ${reason}` } : { won, text: `Você perdeu: ${reason}` })
    room?.send({ type: 'gameover', loser: won ? oppNameRef.current || 'oponente' : me.name, reason })
    addLog('sistema', `Fim de jogo: ${reason}`)
  }
  // Este efeito vem antes do começo do turno: olha o deck como estava no fim do turno anterior.
  const deckTurn = useRef(turn?.turn)
  useEffect(() => {
    if (deckTurn.current === turn?.turn) return
    const passed = deckTurn.current != null
    deckTurn.current = turn?.turn
    if (passed && !deckOutSent.current && mode === 'virtual' && turn && turn.turn > 1 && deckOut(vsRef.current, effectsRef.current) === 'later') deckOver(false, `${me.name} terminou o turno sem cartas no deck.`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn?.turn])
  useEffect(() => {
    if (!vs?.started || vs.deck.length > 0) {
      deckOutSent.current = false
      return
    }
    // Espera o texto do Líder chegar: ele pode mudar esta regra.
    if (deckOutSent.current || mode !== 'virtual' || !effects.size) return
    const r = deckOut(vs, effects)
    if (r === 'win') deckOver(true, `${me.name} ficou sem cartas no deck (regra do Líder).`)
    else if (r === 'lose') deckOver(false, `${me.name} ficou sem cartas no deck.`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs?.started, vs?.deck.length, mode, me.name, room, addLog, effects])
  // "At the start of the game, play up to 1 … Stage card from your deck" (OP13-079).
  const gameStartDone = useRef(false)
  useEffect(() => {
    if (!vs?.started) {
      gameStartDone.current = false
      return
    }
    if (gameStartDone.current || !effects.size) return
    gameStartDone.current = true
    if (vs.lastTurnDone === 0 && !vs.stage && (turn?.turn ?? 1) <= 2) pushPrompt(gameStartPrompt(vs, effects))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs?.started, effects.size])

  const sotDone = useRef(-1)
  const [sotWait, setSotWait] = useState(-1)
  // Início do meu turno: desvirar, comprar (menos no 1º turno de quem começa) e DON!!.
  useEffect(() => {
    let s = vsRef.current
    const turnChanged = prevTurnRef.current !== turn?.turn
    prevTurnRef.current = turn?.turn
    if (!s || !myTurn || !turn || turn.turn <= s.lastTurnDone) return
    if (!s.started) {
      if (!turnChanged) return
      // Começou o turno sem fechar a mão inicial: mantém a mão e coloca as vidas automaticamente.
      const life = startLife(s.leader ? byId.get(s.leader.id) : null)
      s = startGame(s, life)
      act(s, { text: `manteve a mão automaticamente e colocou ${life} vidas.`, public: true })
    }
    const first = turn.turn === 1
    // "This effect can be activated at the start of your turn.": abre antes de desvirar e comprar; a fase continua quando a fila esvazia.
    if (sotDone.current !== turn.turn) {
      sotDone.current = turn.turn
      const found = startOfTurnPrompts(s, boardView(oppBoardRef.current), byIdRef.current, effectsRef.current)
      if (found.length) {
        setPrompts((l) => [...l, ...found])
        setSotWait(turn.turn)
        return
      }
    }
    if (sotWait === turn.turn && prompts.length) return
    const add = Math.min(s.donDeck, first ? 1 : 2)
    const now = withCont(s, effectsRef.current, byIdRef.current, true, oppSeen)
    act(startTurn(s, { first, turn: turn.turn, ...turnStart(now, now.aura, oppBoardRef.current?.aura, byIdRef.current, effectsRef.current) }), {
      text: `começou o turno ${turn.turn}: desvirou tudo${first ? ', não compra no 1º turno' : ', comprou 1'} e recebeu +${add} DON!!.`,
      public: true,
    })
  }, [myTurn, turn, vs?.started, act, sotWait, prompts.length])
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
    const g: SavedGame = { at: Date.now(), isHost: room.isHost, me, vs, turn, battle, log: log.slice(-150), ...(gameOverRef.current ? { over: true } : {}), series, ...gameTag(GAME) }
    try {
      localStorage.setItem(gameKey(room.code), JSON.stringify(g))
    } catch {
      /* sem espaço: segue sem salvar */
    }
  }, [room, me, vs, turn, battle, log, series])
  const [picking, setPicking] = useState<VCard | null>(null)
  // Jogador da câmera contra deck digital: menu de ações numa carta do oponente.
  const [oppMenu, setOppMenu] = useState<OppMenuTarget | null>(null)
  const camAttack = (camAtk: CamAttack) => {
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
  const [req, setReq] = useState<GameReq | null>(null)
  /** Mesa limpa para outra partida com o mesmo oponente. */
  const resetTable = () => {
    setReady({ me: false, opp: false })
    setGameOver(null)
    setEnded(false)
    setAskEnd(null)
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
    // O oponente e quem assiste recebem já os contadores zerados, sem esperar o meu primeiro turno.
    const fresh = initialFor(G, meRef.current.name, leaderLifeRef.current)
    setMe(fresh)
    room?.send({ type: 'state', state: fresh })
    setClock((c) => ({ ...c, usedHost: 0, usedGuest: 0, runningHost: null, since: null }))
    resetVs(null)
  }
  const rematch = () => {
    setSeries(newSeries(seriesRef.current, 1))
    resetTable()
    addLog('sistema', 'Revanche! Nova partida: escolham o deck, embaralhem e comprem.')
  }
  /** Os dois estão prontos: abre o próximo jogo da melhor de 3. */
  const startNext = () => {
    const s = nextGame(seriesRef.current)
    setSeries(s)
    resetTable()
    addLog('sistema', `Melhor de 3: começa o jogo ${s.game}. Use o mesmo deck.`)
  }
  const askNext = () => {
    const s = seriesRef.current
    if (!room || !awaitsNext(s) || readyRef.current.me) return
    room.send({ type: 'next', n: s.n, game: s.game + 1 })
    if (readyRef.current.opp) startNext()
    else setReady({ ...readyRef.current, me: true })
  }
  /** Os dois aceitaram a melhor de 3. */
  const startBest3 = () => {
    const s = toBest3(seriesRef.current)
    setSeries(s)
    if (awaitsNext(s)) return startNext()
    // Outra série depois de uma que acabou.
    if (gameOver || ended) resetTable()
    addLog('sistema', 'Melhor de 3: vence quem ganhar 2 jogos. Este é o jogo 1.')
  }
  seriesMsgRef.current = (m) => {
    if (!room) return
    if (m.type === 'hello') {
      setOppBo3(!!m.bo3)
      if (m.bo3 || seriesRef.current.best === 1) return
      // App antigo do outro lado: não dá para contar os jogos.
      if (!inTourney) setSeries(newSeries(seriesRef.current, 1))
      addLog('sistema', `O app de ${m.name} ainda não tem melhor de 3. Peça para recarregar a página.`)
      return
    }
    const mine = seriesRef.current
    if (m.type === 'next') {
      if (m.n !== mine.n || m.game !== mine.game + 1) return
      if (readyRef.current.me) return startNext()
      setReady({ ...readyRef.current, opp: true })
      notify(`${opp?.name ?? 'O oponente'} está pronto para o jogo ${m.game}.`)
      return
    }
    const theirs = readSeries(m.s)
    const s = theirs && mergeSeries(mine, theirs, room.isHost)
    if (!s || s === mine) return
    // Perdi o aviso do fim deste jogo (recarreguei a página na hora): encerra aqui também.
    if (s.n === mine.n && s.game === mine.game && gameEnded(s) && !gameEnded(mine) && s.last !== null) {
      const won = s.last === seat
      setGameOver((g) => g ?? { won, text: won ? 'Você venceu este jogo.' : 'Você perdeu este jogo.' })
      return
    }
    setSeries(s)
    if (gameEnded(mine) && !gameEnded(s)) resetTable()
    if (s.best === 3 && mine.best === 1) addLog('sistema', 'Esta partida é uma melhor de 3: vence quem ganhar 2 jogos.')
  }
  // Quem criou a sala manda o placar a cada mudança: acerta o outro lado e aparece para quem assiste.
  useEffect(() => {
    if (room?.isHost && status === 'conectado') room.send({ type: 'series', s: series })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series])
  const names: [string, string] = [me.name, opp?.name ?? 'Oponente']
  const canBest3 = oppBo3 && !inTourney && status === 'conectado'
  const askBest3 = () => askReq('bo3', seriesRef.current.best === 1 ? (gameEnded(seriesRef.current) ? 'a partida que acabou vale como jogo 1' : turn ? 'esta partida vale como jogo 1' : undefined) : undefined)
  const askReq = (kind: GameReq['kind'], text?: string) => {
    if (!room) return
    room.send({ type: 'req', kind, op: 'ask', text })
    setReq({ kind, from: 'me', text })
  }
  const answerReq = (yes: boolean) => {
    if (!req || req.from !== 'opp') return
    room?.send({ type: 'req', kind: req.kind, op: yes ? 'yes' : 'no' })
    if (yes && req.kind === 'rematch') rematch()
    if (yes && req.kind === 'bo3') startBest3()
    if (yes && req.kind === 'win') lose(`${opp?.name ?? 'O oponente'} venceu a partida.`, 'Você confirmou a vitória do oponente.')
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
      else if (m.kind === 'bo3') startBest3()
      // A vitória chega na mensagem de fim de jogo.
      else if (m.kind === 'win') return
      else undo()
    }
  }
  // Líderes da partida: do tabuleiro no deck virtual; com cartas físicas, do deck que cada um escolheu.
  /** Fora do One Piece, impressões diferentes da mesma carta contam como o mesmo deck. */
  const sameCard = (id: string) => byId.get(id)?.same ?? id
  const myLeaderId = () => sameCard((mode === 'fisico' ? activeDeck?.leader : vsRef.current?.leader?.id) ?? '')
  const oppLeaderId = () => sameCard((oppBoard ? oppBoard.leader?.id : ONE_PIECE ? oppIds.find((id) => byId.get(id)?.category === 'Leader') : oppLead) ?? '')
  const [tut, setTut] = useState(false)
  useEffect(() => {
    if (gameOver) sfx(gameOver.won ? 'win' : 'lose')
    // O mesmo fim de jogo pode chegar duas vezes: o placar conta uma.
    const after = gameOver && room ? recordGame(seriesRef.current, gameOver.won ? seat : seat ? 0 : 1) : seriesRef.current
    if (after !== seriesRef.current) setSeries(after)
    // Com login: a partida entra no perfil; se foi partida rápida entre duas contas, conta no ranking quando os dois resultados batem.
    if (gameOver && room && session) {
      const { won } = gameOver
      const rival = oppNameRef.current || 'o oponente'
      const sealedGame = !!(vsRef.current?.sealed || oppBoard?.sealed)
      const counted = (total: number) => notify(`Ranking: ${won ? '+3 pontos' : '−1 ponto'} (total ${total}).`)
      const notCounted = () => notify('Ranking: os dois resultados não bateram. A partida não valeu pontos.')
      reportResult(session, {
        won,
        code: ended ? undefined : room.code,
        opp: oppNameRef.current,
        // Só o primeiro fim de cada partida conta no placar entre amigos.
        vs: ended ? undefined : oppAccRef.current,
        // Selado: sem os Líderes, para não entrar no meta nem no histórico contra cada Líder.
        leader: sealedGame ? '' : myLeaderId(),
        oppLeader: sealedGame ? '' : oppLeaderId(),
        deck: vsRef.current?.deckName ?? (mode === 'fisico' ? activeDeck?.name : '') ?? '',
        turns: turnRef.current?.turn ?? 0,
        ...gameTag(GAME),
        // Fim de uma melhor de 3: jogos que o perdedor da série venceu (para as ligas desse formato).
        ...(after.best === 3 && seriesDone(after) && !ended && { bo3: Math.min(...after.w) }),
      })
        .then(async (p) => {
          if (p.leagues?.length) notify(`Resultado registrado na liga: ${p.leagues.join(', ')}.`)
          if (p.groups?.length) notify(`Resultado registrado no grupo: ${p.groups.join(', ')}.`)
          if (!p.ranked) return
          if (p.ranked.state === 'counted') return counted(p.points)
          if (p.ranked.state === 'void') return notCounted()
          // O resultado do oponente costuma chegar logo em seguida.
          await new Promise((r) => setTimeout(r, 6000))
          const state = (await fetchPending(session)).mine.find((m) => m.id === p.ranked!.id)?.state
          if (state === 'counted') counted((await fetchProfile(session.user)).points)
          else if (state === 'void') notCounted()
          else notify(won ? `Ranking: os pontos entram quando ${rival} confirmar o resultado.` : 'Ranking: resultado enviado. O placar atualiza em instantes.')
        })
        .catch(() => {})
    }
    // Partida de torneio: manda o resultado para a chave sozinho.
    if (gameOver && room)
      reportFromRoom(room.code, gameOver.won, after)
        .then((t) => t && notify(after.best === 3 && !seriesDone(after) ? `Placar da melhor de 3 atualizado no torneio "${t.name}".` : `Resultado registrado no torneio "${t.name}".`))
        .catch(() => notify('Não consegui registrar o resultado no torneio. Marque na tela do torneio.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver])
  // Encerrar por conta própria: com cartas físicas o app não vê o golpe final, então quem perdeu avisa.
  const [confirmLoss, setConfirmLoss] = useState(false)
  /** O contador principal chegou ao fim: pergunta antes de encerrar. */
  const [askEnd, setAskEnd] = useState<'win' | 'loss' | null>(null)
  const lose = (reason: string, text: string) => {
    setConfirmLoss(false)
    setAskEnd(null)
    if (gameOver || ended) return
    setGameOver({ won: false, text })
    room?.send({ type: 'gameover', loser: me.name, reason })
    addLog('sistema', `Fim de jogo: ${reason}`)
  }
  const concede = () => lose(`${me.name} desistiu da partida.`, 'Você desistiu da partida.')
  /** Quem perdeu é que confirma: assim ninguém ganha ponto no ranking só por dizer que venceu. */
  const main = G.counters[0]
  const canConcede = !!turn && !ended && !gameOver && status === 'conectado'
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
    if (room) askOpp(`${c?.name ?? attacker.id} (${pw}${hasKw(attacker, effects.get(attacker.id), 'Double Attack') ? ', Double Attack' : ''}) está atacando ${target == null ? 'o seu Líder' : target === '?' ? 'a carta marcada no seu vídeo' : 'um Personagem seu'}. Faça bloqueio/counter e confirme quando resolver`)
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
    const ban = attackBan(s, a, kind, byId.get(t.id))
    if (ban) return notify(ban)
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
    // "When this Character becomes rested, …": atacar também descansa (o `act` abaixo abre esse efeito).
    const resting = reactionPrompts(s, [{ kind: 'rested', side: 'mine', uid: a.uid }], byId, effects, true, turn?.turn).length
    setPicking(null)
    act(mapCard(s, a.uid, (x) => ({ ...x, rested: true, ...(kind === 'char' ? { bt: turn?.turn } : {}) })), {
      text: `atacou ${kind === 'leader' ? 'o Líder' : attack.target.name} com ${attack.attackerName} (${attack.power}).`,
    })
    if (hasTag(a, ATK_COST)) {
      attack.waitFx = true
      pushPrompt(atkCostPrompt(a))
    }
    pushPrompt(wa)
    // O defensor espera eu resolver o que o ataque disparou ([When Attacking] e reações "when … attacks").
    const rx = fireRx(attackEvents(a, t, kind).atk)
    if (wa || rx || resting) attack.waitFx = true
    room?.send({ type: 'attack', attack })
    setBattle({ role: 'attacker', attack })
    atkFx.current = !!attack.waitFx
  }
  // Avisa o defensor quando os meus efeitos do ataque terminaram.
  const atkFx = useRef(false)
  useEffect(() => {
    if (!atkFx.current || prompts.length) return
    atkFx.current = false
    room?.send({ type: 'atkready' })
  }, [prompts.length, room])
  // O defensor bloqueou: confirmo quando os meus efeitos do bloqueio terminaram (o tabuleiro novo já foi, no efeito acima).
  const [oweBlock, setOweBlock] = useState<string | null>(null)
  useEffect(() => {
    if (!oweBlock || prompts.length) return
    setOweBlock(null)
    room?.send({ type: 'atkready', block: oweBlock })
  }, [oweBlock, prompts.length, room])
  // Voltei depois de uma queda no meio da batalha: destrava quem estava esperando.
  const promptsRef = useRef(prompts)
  promptsRef.current = prompts
  useEffect(() => {
    const b = battleRef.current
    if (status !== 'conectado' || !room || !b) return
    if (b.role === 'attacker') {
      if (!promptsRef.current.length) room.send({ type: 'atkready' })
    } else if (b.attack.waitBlock && b.attack.blocker) {
      const c = vsRef.current?.chars.find((x) => x.uid === b.attack.blocker)
      if (c) room.send({ type: 'block', uid: c.uid, id: c.id, attackerUid: b.attack.attackerUid })
      else setBattle({ ...b, attack: { ...b.attack, waitBlock: false } })
    }
  }, [status, room])
  /** Um bloqueador entrou no lugar do alvo: [On Block] e "when this Character battles …". */
  const onBlock = (c: VCard) => {
    pushPrompt(promptFor(c, 'onBlock', effects, turn?.turn))
    if (!battle) return
    fireRx(blockEvents({ uid: battle.attack.attackerUid, id: battle.attack.attackerId }, c).def)
    setBattle({ ...battle, attack: { ...battle.attack, blocker: c.uid, waitBlock: !!room && oppBlkRef.current } })
    room?.send({ type: 'block', uid: c.uid, id: c.id, attackerUid: battle.attack.attackerUid })
  }
  const resolveDefense = (next0: VState, result: BattleResult, trig0: VCard[]) => {
    const prev = vsRef.current
    const next = endBattle(settle(prev, next0, effects))
    const trig = trig0.filter((c) => next.hand.some((h) => h.uid === c.uid))
    act(next, { text: result.text })
    if (result.hit && battle?.attack.target.kind === 'leader') fireRx([{ kind: 'damage', side: 'mine' }], next)
    // Fim da batalha com um Personagem meu (o alvo ou quem bloqueou).
    const foe = result.blockerUid ?? (battle?.attack.target.kind === 'char' ? battle.attack.target.uid : null)
    const ob = oppBoardRef.current
    if (battle && foe && ob) {
      const at = [ob.leader, ...ob.chars].find((x) => x?.uid === battle.attack.attackerUid)
      fireRx(battleEndEvents(at, prev?.chars.find((x) => x.uid === foe), !next.chars.some((x) => x.uid === foe), at?.uid === ob.leader?.uid).def, next)
    }
    room?.send({ type: 'battle', result })
    setBattle(null)
    if (trig.length) setTriggers(trig)
    if (result.defeated) setGameOver({ won: false, text: 'Você perdeu: seu Líder foi atingido sem vidas.' })
  }

  // Nomes de cartas citados no registro viram links com zoom (cartas dos dois decks).
  const [oppIds, setOppIds] = useState<string[]>([])
  /** Carta que representa o deck do oponente (fora do One Piece; lá é o Líder, achado na lista). */
  const [oppLead, setOppLead] = useState<string | null>(null)
  const logNames = useMemo(() => {
    const m = new Map<string, string>()
    const add = (id: string | null | undefined) => {
      const c = id ? byId.get(id) : undefined
      if (c) m.set(c.name, c.id)
    }
    deckIds(activeDeck).forEach(add)
    oppIds.forEach(add)
    if (oppBoard) [oppBoard.leader, oppBoard.stage, ...oppBoard.chars, ...oppBoard.trash].forEach((c) => add(c?.id))
    recent.forEach((c) => add(c.id))
    return m
  }, [activeDeck, oppIds, oppBoard, recent, byId])

  // Relógio de xadrez (opcional): troca quem está correndo a cada turno.
  const [clock, setClock] = useState<ClockState>(CLOCK_OFF)
  const clockRef = useRef(clock)
  clockRef.current = clock
  const endedRef = useRef(ended)
  endedRef.current = ended
  const lastClockTurn = useRef<string>('')
  useEffect(() => {
    if (!room) return
    const key = ended ? 'fim' : turn ? `${turn.turn}:${turn.activeIsHost}` : ''
    if (key === lastClockTurn.current) return
    const passedByMe = !!turn && !ended && lastClockTurn.current !== '' && turn.activeIsHost !== room.isHost
    lastClockTurn.current = key
    const next = switchClock(clockRef.current, turn && !ended ? turn.activeIsHost : null)
    setClock(next)
    // Quem acabou de passar manda o tempo usado, para os dois relógios ficarem iguais.
    if (passedByMe && next.limitMin) sendClock(room, next)
  }, [turn, room, ended])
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
  /** Análise aberta no fim da partida. */
  const [review, setReview] = useState<Match | null>(null)
  /** Partida que acabou, para indicar aos destaques. */
  const [nominee, setNominee] = useState<Match | null>(null)
  /** Imagem da vitória para os stories. */
  const [story, setStory] = useState<Story | null>(null)
  const shareWin = () => matchRef.current && setStory(winStory(matchRef.current, byId))
  /** Partida por câmera que acabou, para o resumo. */
  const [camEnd, setCamEnd] = useState<Match | null>(null)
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
      m = { id: `${room.code}-${Date.now().toString(36)}`, at: Date.now(), upd: Date.now(), kind: 'online', ...gameTag(GAME), me: { name: me.name, deck: '' }, opp: { name: '', deck: '' }, result: null, turns: 0, frames: [], log: [] }
      matchLogId.current = 0
      localStorage.setItem(curKey, m.id)
    }
    // Linhas novas do registro.
    const fresh = matchLogId.current === Infinity ? [] : log.filter((e) => e.id > matchLogId.current)
    if (log.length) matchLogId.current = log[log.length - 1].id
    const mlog = fresh.length ? [...m.log, ...fresh.map((e) => ({ from: e.from, text: e.text, ...(e.said && { said: true }) }))] : m.log
    const frame = { t: turn.turn, a: vs ? toPublic(vs) : null, h: vs ? vs.hand.map((c) => c.id) : [], b: oppBoard, n: mlog.length, w: turn.activeIsHost === room.isHost ? ('a' as const) : ('b' as const), ...(vs && { x: { a: hiddenOf(vs) } }) }
    // Cartas físicas: vale a lista de quando a partida começou, mesmo que o deck seja editado no meio.
    const physList = m.me.list && m.me.deck === activeDeck?.name ? m.me.list : activeDeck ? listId(activeDeck) : undefined
    m = {
      ...m,
      turns: Math.max(m.turns, turn.turn),
      accs: session && oppAccRef.current ? [session.user, oppAccRef.current] : m.accs,
      me: { name: me.name, deck: vs?.deckName ?? activeDeck?.name ?? '', leader: myLeaderId() || m.me.leader, list: vs ? vs.list : physList },
      opp: { name: oppNameRef.current, deck: oppBoard?.deckName ?? m.opp.deck, leader: oppLeaderId() || m.opp.leader },
      sealed: vs?.sealed || oppBoard?.sealed ? 'online' : m.sealed,
      result: gameOver ? (gameOver.won ? 'win' : 'loss') : m.result,
      cam: mode === 'fisico' || !oppBoard ? true : m.cam,
      end: m.end ?? (gameOver ? { at: Date.now(), life: [me.life, oppRef.current?.life ?? 0], ...(seriesRef.current.best === 3 && { score: scoreFor(seriesRef.current, seat) }) } : undefined),
      frames: pushFrame(m.frames, frame),
      log: mlog,
    }
    matchRef.current = m
    if (gameOver && m.cam) setCamEnd(m)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const snap = m
    saveTimer.current = setTimeout(
      () => {
        saveTimer.current = null
        saveMatch(snap)
      },
      gameOver ? 0 : 1500,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, turn, vs, oppBoard, log, gameOver])
  // Depois do efeito acima: as fotos vão para a partida que ele abriu.
  const mySnap = useRef<Snap | null>(null)
  const oppSnap = useRef<Snap | null>(null)
  const hasCam = mode === 'fisico' || !oppBoard
  const moments = useMoments({ on: !!room && !!turn && hasCam, match: matchRef, turn: turn?.turn, life: me.life, oppLife: opp?.life, over: !!gameOver || ended, mine: mySnap, opp: oppSnap, allowMine: myPhotos, allowOpp: oppPhotos })
  const photoNote = !!room && status === 'conectado' && mode === 'fisico' && myPhotos
  useEffect(() => {
    if (photoNote) addLog('sistema', 'Os dois apps guardam fotos das mesas para o resumo do fim da partida. Para deixar a sua de fora, abra “Sala e opções”.')
  }, [photoNote, addLog])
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
  // [End of Your Turn]: ao passar, primeiro abrem os efeitos de fim de turno; o turno passa quando todos terminarem.
  const eotDone = useRef(-1)
  const [pendingEnd, setPendingEnd] = useState(-1)
  const endTurn = () => {
    const t = turnRef.current
    if (!t || !room) return
    setConfirmEnd(false)
    if (vsRef.current && eotDone.current !== t.turn) {
      eotDone.current = t.turn
      const found = endOfTurnPrompts(vsRef.current, effectsRef.current, t.turn)
      if (found.length) {
        setPrompts((l) => [...l, ...found])
        setPendingEnd(t.turn)
        return
      }
    }
    setPendingEnd(-1)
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
  useEffect(() => {
    if (pendingEnd < 0 || pendingEnd !== turn?.turn || prompts.length || battle || !myTurn) return
    endTurn()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEnd, turn?.turn, prompts.length, battle, myTurn])
  // O efeito da vez ainda faz sentido? Se a carta saiu do campo, os efeitos que dependem dela em campo somem da fila.
  useEffect(() => {
    const q = prompts[0]
    if (!q || !vs || !['endOfTurn', 'activateMain', 'whenAttacking', 'onBlock'].includes(q.timing)) return
    if ([vs.leader, vs.stage, ...vs.chars].some((c) => c?.uid === q.uid)) return
    setPrompts((l) => l.slice(1))
  }, [prompts, vs, room])
  // Uma janela de escolha por vez: a próxima só aparece quando a anterior termina.
  const front = frontOf([
    ['rep', repAsk],
    ['choose', chooseAsk],
    ['hand', handAsk],
    ['trigger', triggers.length ? triggers : null],
    ['fx', prompts[0]],
    ['battle', battle?.role === 'defender' ? battle : null],
  ])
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
    if (picker != null) return { text: picker === seat ? 'Você perdeu o jogo anterior: escolha quem começa.' : `${names[1]} perdeu o jogo anterior e escolhe quem começa.` }
    if (!turn && first == null) return { text: mode === 'virtual' && oppBoard ? 'Os dados rolam sozinhos: quem tirar o maior escolhe quem começa. Depois vem a mão inicial.' : 'Clique em "Jogar dados": quem tirar o maior escolhe quem começa. Depois vem a mão inicial.' }
    if (vs && !vs.started) return { text: vs.hand.length ? 'Veja sua mão: mantenha ou faça mulligan (uma vez só).' : 'Escolha o deck e clique em Embaralhar e comprar 5.' }
    if (!turn) return { text: diceWait ?? 'Começando…' }
    if (!myTurn) return { text: vs ? 'Turno do oponente. Quando ele atacar, a janela de defesa abre para você.' : 'Turno do oponente. Acompanhe pela câmera e use os marcadores se precisar.' }
    if (!vs) return { text: ONE_PIECE ? 'Seu turno. Os DON!! do turno já entraram. Use os marcadores para efeitos de poder.' : 'Seu turno. Use os marcadores para o que muda nas cartas da mesa.' }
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

  const openSafety = () => {
    if (!room || !opp) return
    const quick = lastQuick()
    setSafety({ name: opp.name, code: room.code, qid: quick?.code === room.code ? quick.qid : undefined, acc: oppAccRef.current || undefined })
  }
  const allowWatch = (on: boolean) => {
    if (room) room.allowSpectators = on
    setAllowSpec(on)
  }
  const leave = () => {
    // Grava já o que faltava: depois de sair, a partida pode ser apagada do histórico e não deve voltar.
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      if (matchRef.current) saveMatch(matchRef.current)
    }
    setSafety(null)
    setSeries(SINGLE)
    setReady({ me: false, opp: false })
    setGameOver(null)
    setEnded(false)
    setReq(null)
    setInTourney(false)
    setOnAir(false)
    setShowLive(false)
    setClock(CLOCK_OFF)
    if (room) localStorage.removeItem(gameKey(room.code))
    room?.close()
    setRoom(null)
    setOpenRoom(null)
    setRemote(null)
    setOpp(null)
    setOppLook(DEFAULT_LOOK)
    setOppPhotos(false)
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

  const deckDialog = showDecks && <DeckBuilder decks={decks} start={showDecks === 'new' ? null : typeof showDecks === 'object' ? Math.max(0, decks.indexOf(showDecks)) : undefined} presets={ONE_PIECE ? PRESET_DECKS : []} onSave={setDecks} onClose={closeDecks} account={accountBox} session={session} />

  msgCtx.current = { actRef, battleRef, byIdRef, cardsRef, effectsRef, fireRxRef, oppAccRef, oppBlkRef, oppBoardRef, oppNameRef, oppRef, reqMsgRef, revealRef, roomRef, seriesMsgRef, turnRef, vsRef, addLog, notify, setOweBlock, setAsks, setBattle, setBattleHidden, setChooseAsk, setClock, setDice, setEmote, setFirst, setGameOver, setHandAsk, setHandPop, setMyTokens, setOnAir, setOpp, setOppLook, setOppPhotos, setOppBoard, setOppIds, setOppLead, setOppTokens, setRepAsk, setTurn, setVerWarn, setOppVideo }
  const phoneDialog = phone.asking && phone.code && <PhoneCamDialog code={phone.code} status={phone.status} onClose={phone.hide} />
  const newVerEl = newVersion && <VersionWarning text={`Saiu uma versão nova do app. Seu app está numa versão mais antiga: recarregue para atualizar${room ? ' (a partida volta sozinha)' : ''}.`} onClose={() => setNewVersion(false)} />
  setErrorScreen(room ? 'partida online' : watching ? 'assistindo uma partida' : daily ? 'desafio do dia' : puzzle ? 'desafio entre amigos' : lessonPlay ? 'aula por líder' : guided ? 'partida guiada' : from ? 'partida a partir do replay' : tmatch ? 'partida de torneio' : train ? (train.setup.sealed ? 'modo selado' : 'treino de confronto') : solo ? 'prática solo' : showDecks ? 'montar deck' : 'início')
  if (!room && watching) {
    return (
      <>
        <SpectatorView code={watching} byId={byId} onExit={() => setWatching(null)} />
        <HoverPreview />
        {newVerEl}
      <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </>
    )
  }

  if (DIGITAL_ON && !room && daily) {
    const exit = () => {
      const url = new URL(location.href)
      url.searchParams.delete('desafio')
      history.replaceState(null, '', url)
      setDaily(false)
    }
    return (
      <>
        <DailyChallenge decks={playDecks} byId={byId} onOpenDecks={() => {}} onExit={exit} />
        <HoverPreview />
        {newVerEl}
        <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </>
    )
  }

  if (DIGITAL_ON && !room && puzzle) {
    return (
      <>
        <FriendPuzzle play={puzzle} decks={playDecks} byId={byId} onExit={() => setPuzzle(null)} />
        <HoverPreview />
        {newVerEl}
        <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </>
    )
  }

  if (DIGITAL_ON && !room && lessonPlay) {
    return (
      <>
        <LessonPuzzle play={lessonPlay} decks={playDecks} byId={byId} onExit={() => setLessonPlay(null)} />
        <HoverPreview />
        {newVerEl}
        <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </>
    )
  }

  if (DIGITAL_ON && !room && from) {
    return (
      <PlayFrom value={{ decks: playDecks, start: startFromReplay }}>
        <SoloPractice key={from.n} decks={playDecks} byId={byId} onOpenDecks={() => {}} onExit={() => setFrom(null)} from={{ start: from.start, onAgain: () => startFromReplay(from.start) }} />
        <HoverPreview />
        {newVerEl}
        <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </PlayFrom>
    )
  }

  if (DIGITAL_ON && !room && (solo || guided || tmatch || train)) {
    const exit = () => {
      if (tmatch) {
        // Volta para o torneio.
        const url = new URL(location.href)
        url.searchParams.set('torneio', tmatch.code)
        history.replaceState(null, '', url)
      }
      setTmatch(null)
      setSolo(false)
      setGuided(false)
      setTrain(null)
    }
    return (
      <PlayFrom value={tmatch ? null : { decks: playDecks, start: startFromReplay }}>
        <SoloPractice
          key={tmatch ? `t${tmatch.code}${tmatch.r}${tmatch.m}${tmatch.g ?? ''}` : train ? `treino${train.n}` : guided ? 'guiada' : 'solo'}
          decks={playDecks}
          byId={byId}
          onOpenDecks={() => setShowDecks(true)}
          onExit={exit}
          guided={
            guided && !tmatch
              ? {
                  onNormal: () => {
                    localStorage.setItem('mesa.soloBot', '1')
                    localStorage.setItem('mesa.botLevel', 'easy')
                    setGuided(false)
                    setSolo(true)
                  },
                }
              : undefined
          }
          train={train && !tmatch ? { setup: train.setup, resume: train.resume, onNext: () => startTrain(train.setup) } : undefined}
          match={
            tmatch
              ? {
                  bot: tmatch.bot,
                  botName: tmatch.botName,
                  myName: tmatch.myName,
                  best3: tmatch.g && { score: tmatch.g, first: tmatch.first, decks: tmatch.decks, onNext: (first, decks) => setTmatch((t) => t && { ...t, first, decks, g: t.after }) },
                  onResult: (won) => {
                    const { code, r, m, me, g } = tmatch
                    if (g) {
                      // Melhor de 3: placar meu × robô; na chave ele fica na ordem da mesa.
                      const after: [number, number] = won ? [g[0] + 1, g[1]] : [g[0], g[1] + 1]
                      setTmatch((t) => t && { ...t, after })
                      void updateRemote(code, (t) => reportGames(t, r, m, t.rounds[r]?.[m]?.a === me ? after : [after[1], after[0]])).catch(() => {})
                      return
                    }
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
        {newVerEl}
      <DragArrow />
        <FxLayer byId={byId} />
        <MobileNav />
      </PlayFrom>
    )
  }

  if (!room) {
    return (
      <PlayFrom value={{ decks: playDecks, start: startFromReplay }}>
      <Lobby
        name={name}
        setName={setName}
        cameras={cameras}
        cameraId={cameraId}
        setCameraId={chooseCamera}
        preview={local}
        camError={camError}
        onRetryCam={retryCamera}
        phone={phone}
        initialCode={params.get('sala') ?? ''}
        resume={(() => {
          const fromUrl = normalizeCode(params.get('sala') ?? '')
          const last = fromUrl ? null : latestGame()
          const c = fromUrl || last?.code || ''
          const g = fromUrl ? (loadGame(c, true) ?? loadGame(c, false)) : (last?.g ?? null)
          if (!g || !canResume(g) || (!DIGITAL_ON && g.vs)) return undefined
          const host = g.isHost
          return {
            text: g.over ? `Você tem uma melhor de 3 em andamento na sala ${c}.` : `Você tem uma partida em andamento na sala ${c}${g.turn ? ` (turno ${g.turn.turn})` : ''}.`,
            // Partida de outro jogo: troca o app para ele, já com a sala.
            onResume: () => (toGame(g.game) === GAME ? void startRoom(host, c) : setGame(toGame(g.game), { sala: c })),
            onDismiss: () => {
              // Fechar o aviso: a partida não é mais oferecida (fica marcada como encerrada).
              try {
                localStorage.setItem(gameKey(c), JSON.stringify({ ...g, over: true, series: undefined }))
              } catch {
                /* segue */
              }
              setResumeHidden((n) => n + 1)
            },
          }
        })()}
        onCreate={() => {
          setOpenRoom(false)
          void startRoom(true, newRoomCode())
        }}
        onCreateOpen={() => {
          setOpenRoom(true)
          void startRoom(true, newRoomCode())
        }}
        session={session}
        onCreateCode={async () => {
          if (!local && mode !== 'virtual') return null
          const c = newRoomCode()
          setOpenRoom(false)
          await startRoom(true, c)
          return c
        }}
        onJoin={(code) => void startRoom(false, code)}
        onHost={(code) => void startRoom(true, code)}
        onMeetup={(code, host) => {
          setOpenRoom(false)
          void startRoom(host, code, !host)
        }}
        mode={mode}
        setMode={setMode}
        decks={playDecks}
        deckIdx={deckIdx}
        setDeckIdx={setDeckIdx}
        onOpenDecks={(d) => setShowDecks(d ?? true)}
        onSaveDecks={setDecks}
        account={accountBox}
        onLook={() => setShowLook(true)}
        onShare={() => setShowShare(true)}
        onSolo={DIGITAL_ON ? () => setSolo(true) : undefined}
        onGuided={DIGITAL_ON ? () => setGuided(true) : undefined}
        onDaily={DIGITAL_ON ? () => setDaily(true) : undefined}
        onChallenges={DIGITAL_ON ? () => setChallenges('lista') : undefined}
        onLessons={DIGITAL_ON ? () => setLessons({}) : undefined}
        onTrain={DIGITAL_ON ? () => setShowTrain(true) : undefined}
        onSealed={DIGITAL_ON ? () => setShowSealed(true) : undefined}
        sealed={DIGITAL_ON && showSealed ? { run: sealedRun, onRun: setSealedRun, onPlay: startTrain, onClose: () => setShowSealed(false) } : undefined}
        onTourneyBot={DIGITAL_ON ? setTmatch : undefined}
        onHistory={() => setShowHistory(true)}
        onNotes={() => setShowNotes(true)}
        byId={byId}
        onWatch={(c) => setWatching(normalizeCode(c))}
      />
      {deckDialog}
      {phoneDialog}
      {showLook && <LookView session={session} name={name} onClose={() => setShowLook(false)} />}
      {showShare && session && <ShareProfile user={session.user} decks={allDecks} sync={sync} onDecks={setAllDecks} onClose={closeShare} />}
      {DIGITAL_ON && challenges && (
        <ChallengesView
          session={session}
          decks={playDecks}
          byId={byId}
          at={challenges}
          setAt={setChallenges}
          onPlay={setPuzzle}
          onClose={() => {
            setChallenges(null)
            const url = new URL(location.href)
            url.searchParams.delete('desafio')
            history.replaceState(null, '', url)
          }}
        />
      )}
      {DIGITAL_ON && lessons && (
        <LessonsView
          byId={byId}
          myLeader={playDecks[deckIdx]?.leader?.split('_')[0]}
          at={lessons}
          setAt={setLessons}
          onPlay={(p) => {
            // Ao sair da mesa, a janela volta nas situações deste Líder.
            setLessons({ leader: p.leader, tab: 'treino' })
            setLessonPlay(p)
          }}
          onTrain={(leader) => {
            setLessons(null)
            setShowTrain({ deck: playDecks.findIndex((d) => d.preset && d.leader === leader) })
          }}
          onClose={() => {
            setLessons(null)
            const url = new URL(location.href)
            url.searchParams.delete('aulas')
            history.replaceState(null, '', url)
          }}
        />
      )}
      {DIGITAL_ON && showTrain && <TrainView pick={typeof showTrain === 'object' ? showTrain.deck : undefined} decks={plainDecks} deckIdx={deckIdx} byId={byId} onStart={startTrain} onClose={() => setShowTrain(false)} />}
      {showNotes && <NotesDialog at={{ mine: playDecks[deckIdx]?.leader ?? undefined }} byId={byId} leaders={playDecks.flatMap((d) => d.leader ?? [])} onClose={() => setShowNotes(false)} />}
      {showHistory && <HistoryView byId={byId} session={session} onClose={() => setShowHistory(false)} />}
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
        {newVerEl}
      <DragArrow />
      {toast && <div className="toast">{toast}</div>}
      </PlayFrom>
    )
  }

  // Aberto como arquivo local, o link não serve para o oponente: compartilha só o código.
  const isFile = location.protocol === 'file:'
  const shareUrl = isFile ? room.code : `${location.origin}${location.pathname}?sala=${room.code}${gameQuery(GAME)}`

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
                disabled={!myTurn || status !== 'conectado' || confirmEnd || pendingEnd === turn.turn}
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
              ) : picker != null ? (
                <span>{picker === seat ? 'Você perdeu o jogo anterior: escolha quem começa.' : `${names[1]} perdeu o jogo anterior e escolhe quem começa.`}</span>
              ) : (
              <>
              <span>Quem começa?</span>
              {dice ? (
                <button onClick={() => setDice({ ...dice, hidden: false })} disabled={!dice.hidden}>
                  <Icon name="dice" size={16} /> Ver dados
                </button>
              ) : (
                <button
                  className="primary"
                  onClick={throwDice}
                  disabled={status !== 'conectado'}
                  title="Cada jogador rola um dado; quem tirar o maior escolhe quem começa"
                >
                  <Icon name="dice" size={16} /> Jogar dados
                </button>
              )}
              </>
              )}
            </>
          )}
    </>
  )
  const tokenBoxEl = () => (
    <TokenBox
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

  const copyRoom = (
    <button onClick={() => void navigator.clipboard.writeText(shareUrl).then(() => notify(isFile ? 'Código copiado.' : 'Link copiado.'))}>
      <Icon name="copy" size={17} /> {isFile ? 'Copiar código' : 'Copiar link'}
    </button>
  )
  const inviteBtn = (
    <button onClick={() => void shareInvite(shareUrl, room.code, isFile).then((r) => r === 'copied' && notify('Convite copiado: cole no WhatsApp ou onde quiser.'))} title="Mandar o convite da sala para um amigo">
      <Icon name="send" size={17} /> Convidar
    </button>
  )
  const waiting = status === 'aguardando'
  /** Anotações contra o Líder do oponente (no selado o deck é sorteado). */
  const noteAt = oppLeaderId() && !vs?.sealed && !oppBoard?.sealed ? { foe: oppLeaderId(), mine: myLeaderId() || undefined } : null
  const myTag = (
    <>
      <Avatar name={me.name} avatar={myAvatar(lookState)} size={22} />
      <span className="hh-name" translate="no">{me.name}</span>
    </>
  )

  const topContent = (
    <>
      <div className="mp-head">
        <strong className="brand-mini">Playmat <span>Live</span></strong>
        <span className={`status ${status}`}>
          {STATUS_TEXT[status]}
          {statusDetail ? `: ${statusDetail}` : ''}
        </span>
      </div>
      {!waiting && <SeriesScore series={series} seat={seat} names={names} />}
      {/* Deck virtual, antes do turno 1: quem começa fica aqui. Com câmera, turno e dados ficam numa janela que dá para mover. */}
      {!turnInHand && mode === 'virtual' && !waiting && <span className="turnbar">{turnInner}</span>}
      {!turnInHand && mode !== 'virtual' && !waiting && (
        <Movable id="partida-cam2" className="game-float">
          <span className="gf-title">Partida</span>
          <span className="turnbar">{turnInner}</span>
        </Movable>
      )}
      <div className="mp-tools">
        <button className={micOn ? 'mp-on' : 'mp-off'} onClick={() => setMicOn((m) => !m)} title={micOn ? 'Microfone ligado (clique para desligar)' : 'Microfone desligado (clique para ligar)'}>
          <Icon name={micOn ? 'mic' : 'micOff'} /> <span>{micOn ? 'Mic' : 'Mudo'}</span>
        </button>
        <SfxToggle />
        {status === 'conectado' && (
          <EmoteButton
            onSend={(text) => {
              room?.send({ type: 'emote', text })
              setEmote({ text, from: 'me', key: Date.now() })
              addLog('eu', text)
            }}
          />
        )}
        <RulesButton />
        <button onClick={() => setTut(true)} title="Passo a passo de como jogar">
          <Icon name="help" />
        </button>
        <button className="mp-panel" onClick={() => togglePanel('side')} title={panels.side ? 'Esconder o painel: mais espaço para a mesa' : 'Mostrar o painel lateral'}>
          <Icon name={panels.side ? 'panelHide' : 'panelShow'} />
        </button>
      </div>
      <details className="mp-more">
        <summary>
          <Icon name="gear" size={18} /> Sala e opções
        </summary>
        <div className="mp-more-body">
          <div className="room">
            <span>
              Sala <code>{room.code}</code>
            </span>
            {copyRoom}
            {inviteBtn}
          </div>
          {room.isHost && (
            <label className="small spec-allow" title="Quem tiver o código pode assistir pelo botão Assistir da tela inicial, sem jogar">
              <input type="checkbox" checked={allowSpec} onChange={(e) => allowWatch(e.target.checked)} /> {spectators ? `Deixar assistir (${spectators} assistindo)` : 'Deixar assistir com o código'}
            </label>
          )}
          <label className="small mp-cam">
            Câmera
            <select value={cameraId} onChange={(e) => chooseCamera(e.target.value)} title="Trocar câmera">
              {cameraId === PHONE_CAM && <option value={PHONE_CAM}>Celular</option>}
              {cameras.map((c) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <PhoneCamButton on={cameraId === PHONE_CAM} waiting={phone.on} onAsk={phone.ask} />
          {mode === 'fisico' && (
            <label className="small spec-allow" title={`${ONE_PIECE ? 'No começo, quando alguém perde Vida e no fim' : 'No começo, durante a partida e no fim'}. As fotos ficam só no seu aparelho e no do oponente`}>
              <input type="checkbox" checked={myPhotos} onChange={(e) => setMyPhotos(e.target.checked)} /> Fotos da minha mesa no resumo da partida
            </label>
          )}
          <ClockLimit clock={clock} onLimit={setClockLimit} />
          {canBest3 && series.best === 1 && !ended && !req && (
            <button onClick={askBest3} title="Vence quem ganhar 2 jogos. A partida atual vale como jogo 1.">
              <Icon name="trophy" size={17} /> Propor melhor de 3
            </button>
          )}
          <div className="mp-row">
            {DIGITAL_ON && (
              <button onClick={() => setMode(mode === 'virtual' ? 'fisico' : 'virtual')} title="Alternar entre cartas físicas (câmera) e deck virtual">
                <Icon name={mode === 'virtual' ? 'camera' : 'cards'} size={17} /> {mode === 'virtual' ? 'Usar cartas físicas' : 'Usar deck virtual'}
              </button>
            )}
            <button onClick={() => setShowDecks(true)} title="Meus decks">
              <Icon name="library" size={17} /> Decks
            </button>
            <button onClick={() => setShowLive(true)} title="Tela limpa para gravar ou transmitir a partida">
              <Icon name="live" size={17} /> Transmitir
            </button>
            {noteAt && <NoteButton at={noteAt} byId={byId} />}
            <FeedbackButton where={`partida ${room.code}`} compact />
            {opp && accountAvailable && (
              <button className="safety-open" onClick={openSafety} title={`Denunciar ou bloquear ${opp.name}`}>
                <Icon name="report" size={17} /> Denunciar
              </button>
            )}
          </div>
        </div>
      </details>
      <div className="mp-end">
        {ended && !gameOver && awaitsNext(series) && <NextGameButton series={series} names={names} ready={ready} onNext={askNext} disabled={status !== 'conectado'} />}
        {ended && !gameOver && !awaitsNext(series) && status === 'conectado' && !req && (
          <button className="primary" onClick={() => askReq('rematch')} title="Pedir ao oponente para jogar de novo, na mesma sala">
            <Icon name="repeat" size={17} /> Revanche
          </button>
        )}
        {canConcede && (
          <button onClick={() => setConfirmLoss(true)} title="Encerra a partida: o oponente vence e o resultado fica registrado">
            <Icon name="flag" size={17} /> Desistir
          </button>
        )}
        <button onClick={leave}>
          <Icon name="exit" size={17} /> Sair
        </button>
      </div>
      {askEnd && canConcede && createPortal(
        <span className="end-confirm floating" role="alertdialog">
          <span>
            {main.label} em {me.life}. {askEnd === 'win' ? 'Você venceu? O oponente confirma e a partida acaba.' : `Encerrar a partida? A vitória fica com ${opp?.name ?? 'seu oponente'}.`}
          </span>
          <span className="ec-btns">
            <button
              className="primary"
              onClick={() => {
                if (askEnd === 'loss') return lose(`${me.name} ficou com ${main.label} em ${me.life}.`, 'Você perdeu a partida.')
                setAskEnd(null)
                askReq('win')
              }}
            >
              {askEnd === 'win' ? 'Sim, venci' : 'Sim, perdi'}
            </button>
            <button onClick={() => setAskEnd(null)}>Continuar jogando</button>
          </span>
        </span>,
        document.body,
      )}
      {confirmLoss && !gameOver && createPortal(
        <span className="end-confirm floating" role="alertdialog">
          <span>Desistir da partida? A vitória fica com {opp?.name ?? 'seu oponente'}.</span>
          <span className="ec-btns">
            <button className="primary" onClick={concede}>
              Sim, desistir
            </button>
            <button onClick={() => setConfirmLoss(false)}>Continuar jogando</button>
          </span>
        </span>,
        document.body,
      )}
    </>
  )

  const oppHead = (
    <div className={`half-head ${oppBoard ? 'inline' : ''}`}>
      <h2>
        {opp && <OppAvatar name={opp.name} avatar={oppLook.avatar} acc={oppLook.acc} size={24} />}
        {opp ? <span className="hh-name" translate="no">{opp.name}</span> : waiting ? '' : 'Oponente'}
        {opp && series.best === 3 && <SeriesMini series={series} seat={seat} />}
        {onAir && <span className="on-air" title="A tela de transmissão está aberta: outras pessoas podem ver ou gravar esta partida">Ao vivo</span>}
      </h2>
      {opp && <ClockFace clock={clock} host={!room.isHost} />}
      {opp && !oppBoard && accountAvailable && (
        <button className="mini safety-open" onClick={openSafety} title={`Denunciar ou bloquear ${opp.name}`} aria-label="Denunciar ou bloquear">
          <Icon name="report" size={16} />
        </button>
      )}
      {opp && !oppBoard && <Counters state={opp} editable={false} />}
      <span className="spacer" />
      {!oppBoard && !waiting && (
        <span className="seg">
          {(
            [
              ['cam', 'Câmera', 'Só o vídeo do oponente'],
              ['overlay', 'Câmera com cartas digitais', 'As cartas reconhecidas aparecem nítidas por cima do vídeo'],
              ['digital', 'Tabuleiro digital', 'Só as cartas reconhecidas, num tabuleiro; o vídeo fica pequeno no canto'],
            ] as const
          ).filter(([k]) => HAS_PHOTOS || k !== 'overlay').map(([k, label, tip]) => (
            <button key={k} className={viewNow === k ? 'on' : ''} title={tip} onClick={() => chooseOppView(k)}>
              {label}
            </button>
          ))}
        </span>
      )}
    </div>
  )

  return (
    <div className={`table ${tokTool ? 'placing-cards' : ''}`}>
      {!panels.side && <header className="topbar">{topContent}</header>}

      <main className={`board2 ${panels.side ? '' : 'no-side'}`}>
        <RemoteAudio stream={remote} />
        <ClockAlarm
          clock={clock}
          isHost={room.isHost}
          onTimeout={(mine) => {
            const who = mine ? me.name : (opp?.name ?? 'Oponente')
            addLog('sistema', `Acabou o tempo de ${who}.`)
            if (mine) notify('Seu tempo acabou!')
          }}
        />
        <section className={`play ${turn ? (myTurn ? 'turn-mine' : 'turn-theirs') : ''}`}>
          <div className={`half opp-half ${oppBoard ? 'is-virtual' : 'is-cam'}`}>
            {!oppBoard && oppHead}
            {DIGITAL_ON && oppBoard ? (
              <OppBoardView
                head={oppHead}
                b={oppBoard}
                theirTurn={!!turn && !myTurn}
                look={oppLook}
                byId={byId}
                onFocus={focusCard}
                onTarget={picking ? chooseTarget : undefined}
                attackActive={!!picking && hasKw(picking, null, 'Ataca ativos')}
                onCardMenu={mode !== 'virtual' ? (c, kind) => setOppMenu({ c, kind }) : undefined}
              />
            ) : (
              <div ref={oppCamRef} className={`opp-cam view-${waiting ? 'cam' : viewNow}`}>
                {waiting && (
                  <div className="wait-card">
                    <h2>{openRoom ? 'Sua sala está aberta' : 'Chame seu oponente'}</h2>
                    <p className="muted">{openRoom ? 'Quem estiver no app pode entrar com um toque. Se preferir, mande o link ou este código.' : isFile ? 'Mande este código. A partida começa quando ele entrar.' : 'Mande o link ou este código. A partida começa quando ele entrar.'}</p>
                    <code className="wait-code">{room.code}</code>
                    <div className="wait-btns">
                      {copyRoom}
                      {inviteBtn}
                    </div>
                    {quickAvailable && openRoom !== null && (
                      <label className="wait-open">
                        <input type="checkbox" checked={openRoom} onChange={(e) => setOpenRoom(e.target.checked)} />
                        <span>
                          <b>Mostrar na lista de salas abertas</b>
                          <small>{!openRoom ? 'Agora só entra quem tem o código.' : listed ? 'Aparece para todos com o seu nome.' : listErr || 'Colocando a sala na lista…'}</small>
                        </span>
                      </label>
                    )}
                    {room.isHost && !inTourney && series.w[0] + series.w[1] === 0 && (
                      <label className="wait-open">
                        <input type="checkbox" checked={series.best === 3} onChange={(e) => setSeries(newSeries(series, e.target.checked ? 3 : 1))} />
                        <span>
                          <b>Jogar melhor de 3</b>
                          <small>{series.best === 3 ? 'Vence quem ganhar 2 jogos. O placar fica na tela.' : 'Agora é uma partida só.'}</small>
                        </span>
                      </label>
                    )}
                    {session && <FriendsPanel session={session} roomCode={room.code} mode={mode} byId={byId} />}
                    <span className="wait-dots small" role="status">
                      Aguardando o oponente entrar
                    </span>
                  </div>
                )}
                <VideoView
                  stream={remote}
                  muted
                  overlayCards={viewNow === 'overlay'}
                  label="Mesa do oponente"
                  placeholder={waiting ? ' ' : 'Aguardando vídeo do oponente'}
                  notice={status === 'conectado' ? <OppVideoNotice name={opp?.name ?? 'oponente'} video={oppVideo} stalled={stalled} /> : undefined}
                  controls
                  autoFrame
                  snapRef={oppSnap}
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
                  className={oppView === 'digital' && !waiting ? 'big pip' : 'big'}
                  onPick={(cropImg, teach) => {
                    teachRef.current = teach
                    teachMine.current = false
                    setCrop(cropImg)
                  }}
                  recognize
                  // O vídeo pode chegar antes do tabuleiro de quem joga com deck digital, e aí não há carta para reconhecer.
                  recognizeWait={3000}
                  onTracks={onOppTracks}
                  onCardClick={(c, cropImg, teach) => {
                    pickSeen(c, cropImg, teach, false)
                  }}
                />
                {oppView === 'digital' && !waiting && (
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
              <div className="half-head">
                <h2>{myTag}</h2>
                <ClockFace clock={clock} host={room.isHost} />
                <Counters state={me} editable onChange={updateMe} />
                {opp && <VoiceCounters state={me} onChange={updateMe} stream={local} />}
              </div>
              {cameraId === PHONE_CAM && <PhoneCamNote status={phone.status} onAsk={phone.ask} />}
              <VideoView
                stream={local}
                muted
                label="Sua mesa (como o oponente vê)"
                notice={status === 'conectado' && mySlow ? <MyVideoNotice cause={mySlow} /> : undefined}
                className="big"
                zones
                snapRef={mySnap}
                recognize
                recognizeKey="mesa.readMine"
                lightCheck={!turn}
                side="mine"
                onCardClick={(c, cropImg, teach) => pickSeen(c, cropImg, teach, true)}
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
          {DIGITAL_ON && mode === 'virtual' && (
            <div className={`half my-half ${vs ? '' : 'idle'}`}>
              {(picking || physAtk || battle?.role === 'attacker') && (
              <Movable id="avisos" className="float-stack">
              {physAtk && (
                <div className="battle-bar cam-atk">
                  <span>
                    <Icon name="sword" size={16} /> Atacar com <strong>{byId.get(physAtk.id)?.name}</strong> ({powerOf(physAtk, byId.get(physAtk.id), true)}): clique no vídeo do oponente, em cima da carta que você quer atacar (Líder ou Personagem).
                  </span>
                  <span className="row">
                    <span className="muted small">Sem vídeo?</span>
                    <button className="mini" onClick={() => physAttack(physAtk, null)}>
                      <Icon name="heart" size={16} /> Líder
                    </button>
                    <button className="mini" onClick={() => physAttack(physAtk, '')}>
                      <Icon name="user" size={16} /> Personagem
                    </button>
                    <button onClick={() => setPhysAtk(null)}>Cancelar</button>
                  </span>
                </div>
              )}
              {picking && (
                <div className="battle-bar">
                  <Icon name="sword" size={16} /> Escolha o alvo de <strong>{byId.get(picking.id)?.name}</strong>: toque ou solte no Líder do oponente ou num Personagem descansado.
                  <button onClick={() => setPicking(null)}>Cancelar</button>
                </div>
              )}
              {battle?.role === 'attacker' && (
                <div className="battle-bar">
                  <Icon name="clock" size={16} /> Aguardando a defesa de {opp?.name ?? 'oponente'} contra {battle.attack.attackerName} ({battle.attack.power})…
                  <button className="mini" onClick={() => setBattle(null)} title="Use se a conexão caiu durante a batalha">
                    Cancelar espera
                  </button>
                </div>
              )}

              </Movable>
              )}
              <Queued show={front === 'battle'}>
                {battle?.role === 'defender' && vs &&
                  (battleHidden ? (
                    <button className="battle-reopen primary" onClick={() => setBattleHidden(false)}>
                      <Icon name="sword" size={16} /> Defesa pendente: {battle.attack.attackerName} ({battle.attack.power}). Abrir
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
                      onBlockFx={onBlock}
                      onEvents={(next, text, list) => {
                        act(next, { text, public: true })
                        list.forEach(pushPrompt)
                      }}
                      busy={prompts.length > 0}
                      opp={boardView(oppBoard)}
                      attackerGone={!!oppBoard && ![oppBoard.leader, ...oppBoard.chars].some((c) => c?.uid === battle.attack.attackerUid)}
                      attacker={oppBoard ? ([oppBoard.leader, ...oppBoard.chars].find((c) => c?.uid === battle.attack.attackerUid) ?? null) : null}
                      waiting={
                        battle.attack.waitFx
                          ? `${opp?.name ?? 'O oponente'} ainda está usando o efeito [When Attacking] do atacante.`
                          : battle.attack.waitBlock
                            ? `${opp?.name ?? 'O oponente'} está resolvendo os efeitos do bloqueio.`
                            : null
                      }
                    />
                  ))}
              </Queued>
              <Queued show={front === 'fx'}>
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
                    onWin={(reason) => {
                      setGameOver({ won: true, text: `Você venceu: ${reason}` })
                      room?.send({ type: 'gameover', loser: oppNameRef.current || 'oponente', reason })
                      addLog('sistema', `Fim de jogo: ${me.name} venceu (${reason}).`)
                    }}
                    onRetarget={
                      battle?.role === 'defender'
                        ? (c) => setBattle((b) => (b ? { ...b, attack: { ...b.attack, target: { kind: vs?.leader?.uid === c.uid ? 'leader' : 'char', uid: c.uid, id: c.id, name: byId.get(c.id)?.name ?? '' } } } : b))
                        : undefined
                    }
                    onDone={() => {
                      setPrompts((l) => l.slice(1))
                    }}
                  />
                )}
              </Queued>
              <VirtualPlay
                strict={!!oppBoard}
                look={myLook}
                nameTag={
                  <>
                    <strong className="hand-name">{myTag}</strong>
                    <ClockFace clock={clock} host={room.isHost} />
                  </>
                }
                onActivate={(c) => pushPrompt(promptFor(c, ['activateMain', 'main', 'oppAttack'], effects, turn?.turn))}
                onEffect={(c) => pushPrompt(promptFor(c, ['activateMain', 'main', 'oppAttack'], effects, turn?.turn))}
                state={vsShown}
                act={act}
                reset={resetVs}
                onConcede={canConcede ? () => setConfirmLoss(true) : undefined}
                byId={byId}
                decks={tableDecks}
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
                startLock={room && !turn && first == null ? (status !== 'conectado' ? 'Esperando o oponente entrar na sala.' : picker != null ? (picker === seat ? 'Primeiro escolha quem começa.' : `${names[1]} escolhe quem começa.`) : 'Primeiro os dados decidem quem começa.') : undefined}
                handExtra={
                  turnInHand ? (
                    <div className="hand-extra">
                      <span className="turnbar hand-turn">{turnInner}</span>
                      <details className="tok-pop">
                        <summary title="Marcadores: poder, fichas e avisos nas cartas">
                          <Icon name="tag" size={17} /> <span>Marcadores</span>
                        </summary>
                        <div className="tok-pop-box">{tokenBoxEl()}</div>
                      </details>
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
            {guide && <div className={`guide ${guide.alert ? 'alert' : ''}`}>{guide.text}</div>}
            {!waiting && !turnInHand && (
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
                        teachMine.current = focusMine.current
                        setCrop(focusCrop)
                      }
                    : undefined
                }
              />
            </Fold>
            {oppBoard && remote && (
              <Fold title="Câmera do oponente" open={panels.oppCam} onToggle={() => togglePanel('oppCam')}>
                <VideoView stream={remote} muted label="" className="small" />
              </Fold>
            )}
            <Fold title="Registro e chat" open={panels.log} onToggle={() => togglePanel('log')} grow>
              <div className="panel log">
                <div className="log-list">
                  {[...log].reverse().map((e) => (
                    <div key={e.id} className={`log-item ${e.from} ${!e.said && isTurnLine(e.text) ? 'turn-line' : ''}`}>
                      <span className="who">
                        {e.from === 'eu' ? me.name : e.from === 'oponente' ? (opp?.name ?? 'Oponente') : '•'}
                      </span>{' '}
                      <LogText text={e.text} names={logNames} said={e.said} />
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
      {phoneDialog}
      <HoverPreview />
      <DragArrow />
      <FxLayer byId={byId} />
      <MobileNav />
      {tut && <Tutorial id="game" steps={DIGITAL_ON ? GAME_STEPS : CAM_STEPS} onClose={() => setTut(false)} />}
      <HandPopWindow cards={handPop} oppName={opp?.name ?? 'Oponente'} byId={byId} onClose={() => setHandPop([])} />
      {toast && <div className="toast">{toast}</div>}
      {safety && (
        <SafetyDialog
          target={safety}
          inGame
          onClose={() => setSafety(null)}
          onDone={(text, blocked) => {
            setSafety(null)
            if (blocked) leave()
            notify(text)
          }}
        />
      )}
      {showLive && <LiveDialog code={room.code} seat={room.isHost ? 'host' : 'guest'} allowed={room.isHost ? allowSpec : null} onAllow={() => allowWatch(true)} onClose={() => setShowLive(false)} />}
      <OppAskBox asks={asks} onDone={answerAsk} />
      <Queued show={front === 'trigger'}>
        {DIGITAL_ON && triggers.length > 0 && vs && (
          <CardChoice
            id="trigger"
            className="trigger"
            cardId={triggers[0].id}
            card={byId.get(triggers[0].id)}
            title={<><Icon name="spark" size={16} /> [Trigger] de {byId.get(triggers[0].id)?.name ?? triggers[0].id}</>}
            sub="Esta carta saiu da sua vida. Use o efeito ou guarde a carta na mão."
            text={effects.get(`trigger:${triggers[0].id}`)}
          >
            <button
              className="primary"
              onClick={() => {
                const t = triggers[0]
                const c = byId.get(t.id)
                act(noteEv(moveTo(vsRef.current!, t.uid, 'trash'), { op: 'trigger', by: 'mine', uid: t.uid, id: t.id }), { text: `ativou o [Trigger] de ${c?.name ?? t.id}.`, public: true })
                if (c) reveal(c, true)
                pushPrompt(promptFor(t, 'trigger', effects))
                setTriggers((l) => l.slice(1))
              }}
            >
              <Icon name="spark" size={16} /> Ativar o efeito
            </button>
            <button onClick={() => setTriggers((l) => l.slice(1))}><Icon name="hand" size={16} /> Deixar na mão</button>
          </CardChoice>
        )}
      </Queued>
      <Queued show={front === 'choose'}>
        {DIGITAL_ON && chooseAsk && vs && (
          <ChoicePrompt
            title="Escolha uma opção"
            src={chooseAsk.src}
            byId={byId}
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
      </Queued>
      <Queued show={front === 'hand'}>
        {DIGITAL_ON && handAsk && vs && (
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
      </Queued>
      <Queued show={front === 'rep'}>
        {DIGITAL_ON && repAsk && (
          <ReplacePrompt
            targetName={byId.get(vs?.chars.find((c) => c.uid === repAsk.uid)?.id ?? '')?.name ?? '?'}
            targetId={vs?.chars.find((c) => c.uid === repAsk.uid)?.id}
            byId={byId}
            how="Efeito do oponente"
            opts={repAsk.opts}
            mine={vs}
            opp={oppBoard}
            onPick={answerRep}
          />
        )}
      </Queued>
      {room && verWarn ? (
        <VersionWarning text={verWarn} onClose={() => setVerWarn(null)} />
      ) : (
        newVerEl
      )}
      {dice && !dice.hidden && !turn && first == null && (
        <DiceRoll
          rounds={dice.rounds}
          rollKey={dice.key}
          iAmHost={room.isHost}
          myName={me.name}
          oppName={opp?.name ?? 'Oponente'}
          waitMsg={null}
          onChoose={chooseFirst}
          onClose={() => setDice({ ...dice, hidden: true })}
        />
      )}
      {picker === seat && !gameOver && <FirstPick series={series} oppName={names[1]} onChoose={chooseFirst} />}
      {DIGITAL_ON && oppMenu && (
        <OppCardMenu
          key={oppMenu.c.uid}
          m={oppMenu}
          name={byId.get(oppMenu.c.id)?.name ?? oppMenu.c.id}
          atkWhy={!myTurn ? 'só no seu turno' : (turn?.turn ?? 0) <= 2 ? 'ninguém ataca no 1º turno de cada jogador' : battle ? 'já há uma batalha' : oppMenu.kind === 'stage' ? 'Estágio não é alvo' : oppMenu.kind === 'char' && !oppMenu.c.rested ? 'só Personagem descansado pode ser atacado' : null}
          onClose={() => setOppMenu(null)}
          onAttack={camAttack}
          onEffect={camEffect}
        />
      )}
      <EmoteBubble show={emote} />
      {noteAt && !ended && (turn?.turn ?? 0) < 3 && <NoteReminder key={noteAt.foe} at={noteAt} byId={byId} />}
      <ReqBar
        req={req}
        oppName={opp?.name ?? 'o oponente'}
        onAnswer={answerReq}
        onCancel={() => {
          if (req) room?.send({ type: 'req', kind: req.kind, op: 'cancel' })
          setReq(null)
        }}
      />
      <GameOverDialog result={gameOver} end={{ series, seat, names, ready, onNext: askNext, onBest3: canBest3 ? askBest3 : null }} canRematch={!!room && status === 'conectado'} waiting={req?.from === 'me'} onRematch={() => askReq('rematch')} onAnalyze={vs && oppBoard ? () => setReview(matchRef.current) : undefined} onShare={gameOver?.won ? shareWin : undefined} onNominate={vs && oppBoard && session && oppAccRef.current && oppAccRef.current !== session.user && (turn?.turn ?? 0) >= MIN_TURNS ? () => setNominee(matchRef.current) : undefined} note={noteAt && <NoteButton at={noteAt} byId={byId} />} summary={camEnd && hasCam ? <SummaryHead m={camEnd} byId={byId} /> : undefined} photos={camEnd && hasCam ? <SummaryPhotos moments={moments} names={names} /> : undefined} onClose={() => setGameOver(null)} />
      {story && <ShareStory story={story} moments={moments} onClose={() => setStory(null)} />}
      {review && <Replay m={review} byId={byId} analysis onClose={() => setReview(null)} />}
      {DIGITAL_ON && nominee && session && <NominateDialog m={nominee} session={session} byId={byId} onClose={() => setNominee(null)} />}
      {crop && <IdentifyDialog crop={crop} onChoose={chooseCard} onIgnore={ignoreCard} onClose={closeIdentify} />}
    </div>
  )
}

