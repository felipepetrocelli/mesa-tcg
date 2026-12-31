import { SMOOTH } from '../shared/motion'
import { LangButton } from '../i18n/LangButton'
import '../features/game/guided.css'
import './lobby.css'
import cardBack from '../assets/look/back-padrao.svg'
import { CardImg } from '../shared/CardImg'
import { Icon } from '../shared/Icon'
import { usePhone } from '../shared/usePhone'
import { HomeNav, type HomeTab } from './HomeNav'
import { DeckShelf } from './DeckShelf'
import { StartHere, useNewcomer } from './StartHere'
import { Tile } from './Tile'
import { markNews, newsDue, readNews, unseenNews, type NewsGo } from './news'
import { NewsView } from './NewsView'
import { FriendsPanel } from '../features/online/FriendsPanel'
import { BlockedPanel } from '../features/online/PlayerSafety'
import { GoalsPanel } from '../features/goals/Goals'
import { readDaily, streakOf } from '../features/game/daily'
import { refreshDaily } from '../features/game/dailySync'
import { RulesView } from '../features/game/RulesView'
import type { Meetup } from '../../shared/meetups'
import { accountAvailable, call, socialLoginError, type Session } from '../features/account/account'
import type { GroupSummary } from '../../shared/group'
import { askNotif, bgNotify, notifOn, notifSupported, setNotif } from '../features/account/bgNotify'
import { CameraWizard, CAMWIZ_KEY } from '../features/camera/CameraWizard'
import { hit } from '../features/account/usage'
import { FeedbackButton } from '../features/account/Feedback'
import { DeckOptions } from '../features/decks/DeckOptions'
import { PrivacyLink, TermsLink } from '../shared/LegalLinks'
import { DIGITAL_ON } from '../shared/digital'
import { Logo } from '../shared/Logo'
import { APP_NAME } from '../shared/brand'
import { GAME_NAMES, toGame } from '../../shared/games'
import { G, has, PLAYABLE } from '../games'
import { GAME, ONE_PIECE, setGame, takeHomeTab } from '../games/current'
import { GamePick } from './GamePick'
import { LOBBY_STEPS, Tutorial, tutSeen } from './Tutorial'
import { Avatar } from '../features/profile/Avatar'
import { myAvatar, useMyLook } from '../features/profile/look'
import { useEffect, useRef, useState } from 'react'
import { findOpponent, quickAvailable } from '../features/online/matchmaking'
import { canInstall, isIOS, isStandalone, onInstallChange, promptInstall } from '../features/account/pwa'
import type React from 'react'
import { deckSize, isMine, type Deck } from '../features/decks/decks'
import type { CamDevice } from '../features/camera/media'
import { PHONE_CAM, type PhoneStatus } from '../features/camera/phoneCam'
import { PhoneCamButton, PhoneCamNote } from '../features/camera/PhoneCam'
import { normalizeCode } from '../features/online/room'
import { OpenRooms } from '../features/online/OpenRooms'
import { AgendaPanel, MeetupBar } from '../features/online/Agenda'
import { useMeetups } from '../features/online/meetups'
import { VideoView } from '../features/camera/VideoView'
import { PendingResults } from '../features/profile/PendingResults'
import { HighlightAsks } from '../features/highlights/HighlightAsks'
import { NewSetBar } from '../features/decks/NewSetBar'
import { CollectionView, HighlightsView, MeetupDialog, MetaView, NewCardsView, GroupView, LeagueView, SealedView, TourneyView, RankingView } from './lazy'
import type { SealedProps } from '../features/sealed/SealedView'
import type { TourneyGroup } from '../features/tourney/TourneyView'

type Props = {
  /** Lista de amigos (precisa de login). */
  session?: Session | null
  /** Cria a sala e devolve o código (para chamar um amigo). */
  onCreateCode?: () => Promise<string | null>
  name: string
  setName: (n: string) => void
  cameras: CamDevice[]
  cameraId: string
  setCameraId: (id: string) => void
  preview: MediaStream | null
  camError: string | null
  /** Procura a câmera de novo. */
  onRetryCam: () => void
  /** Celular como câmera. */
  phone: { on: boolean; status: PhoneStatus; ask: () => void }
  initialCode: string
  onCreate: () => void
  /** Cria a sala já aparecendo na lista de salas abertas. */
  onCreateOpen?: () => void
  onJoin: (code: string) => void
  /** Partida rápida: cria a sala com o código combinado pela fila. */
  onHost?: (code: string) => void
  /** Partida marcada com um amigo: quem marcou cria a sala, o outro espera ele chegar. */
  onMeetup?: (code: string, host: boolean) => void
  /** Assistir a uma partida (espectador). */
  onWatch?: (code: string) => void
  mode: 'fisico' | 'virtual'
  setMode: (m: 'fisico' | 'virtual') => void
  decks: Deck[]
  deckIdx: number
  setDeckIdx: (i: number) => void
  /** Abre o montador: num deck, num deck novo ('new') ou no primeiro. */
  onOpenDecks: (deck?: Deck | 'new') => void
  /** Guarda os decks do jogador (trocas sugeridas de uma coleção nova). */
  onSaveDecks: (decks: Deck[]) => void
  account?: React.ReactNode
  /** Abre a janela de personalizar (tapete, verso e figura). */
  onLook?: () => void
  /** Abre a janela do perfil público. */
  onShare?: () => void
  /** Partida salva neste navegador para a sala do link. */
  resume?: { text: string; onResume: () => void; onDismiss?: () => void }
  /** Abre a prática solo (você joga pelos dois lados). */
  onSolo?: () => void
  /** Primeira partida guiada, para quem nunca jogou. */
  onGuided?: () => void
  /** Desafio do dia. */
  onDaily?: () => void
  /** Desafios montados pelos jogadores. */
  onChallenges?: () => void
  /** Aulas por líder. */
  onLessons?: () => void
  /** Treinar um confronto: vários jogos contra um deck do robô, com a taxa de vitória. */
  onTrain?: () => void
  /** Modo selado: a janela, quando aberta, e o botão que a abre. */
  sealed?: SealedProps
  onSealed?: () => void
  onHistory?: () => void
  /** Anotações por confronto. */
  onNotes?: () => void
  /** Partida do torneio contra um robô. */
  onTourneyBot?: (m: import('../features/tourney/TourneyView').BotMatch) => void
  /** Cartas (para os nomes dos líderes no perfil). */
  byId?: Map<string, import('../features/decks/cards').Card>
}

/** Ao sair de uma partida ou trocar de jogo, a tela inicial volta na mesma parte. No celular, erro no login com Google abre onde fica a conta. */
let lastTab: HomeTab = (takeHomeTab() as HomeTab) || (socialLoginError && matchMedia('(max-width: 760px)').matches ? 'perfil' : 'jogar')
/** Só o build antigo, com o jogo digital, mostra tudo numa página só no computador. */
const ONE_PAGE = DIGITAL_ON
/** As novidades só abrem sozinhas ao abrir o app, não na volta de uma partida. */
let newsAsked = false

export function Lobby(p: Props) {
  const [code, setCode] = useState(p.initialCode)
  /** Cartas físicas: o deck escolhido vai para o oponente e guia o reconhecimento, então é obrigatório. */
  const needDeck = p.mode !== 'virtual' && (!p.decks[p.deckIdx] || !isMine(p.decks[p.deckIdx]))
  const ready = (!!p.preview || p.mode === 'virtual') && p.name.trim().length > 0 && !needDeck
  const notReady =
    p.mode === 'virtual'
      ? 'Digite seu nome para continuar.'
      : [!p.preview && 'libere a câmera', !p.name.trim() && 'digite seu nome', needDeck && 'escolha um deck montado por você'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) + ' para continuar.'
  const [tut, setTut] = useState(() => !tutSeen('lobby'))
  const [camWiz, setCamWiz] = useState(false)
  // Primeira vez com cartas físicas e câmera liberada: abre o assistente (depois do tutorial).
  useEffect(() => {
    if (p.mode === 'fisico' && p.preview && !tut && !localStorage.getItem(CAMWIZ_KEY)) setCamWiz(true)
  }, [p.mode, p.preview, tut])
  // Novidades: abrem sozinhas para quem já conhece o app e não veio fazer outra coisa (link, partida em andamento, câmera).
  const [fresh, setFresh] = useState(() => unseenNews(readNews()).map((n) => n.id))
  const [news, setNews] = useState(false)
  const openNews = () => {
    markNews()
    setNews(true)
  }
  useEffect(() => {
    if (newsAsked) return
    newsAsked = true
    if (tut) {
      // Primeira visita: tudo é novo, então nada é novidade.
      markNews()
      setFresh([])
    } else if (!p.resume && !location.search && !(p.mode === 'fisico' && !localStorage.getItem(CAMWIZ_KEY)) && newsDue(readNews(), Date.now())) openNews()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Uma parte por vez: no celular, trocada na barra de baixo; no PC, nas abas do topo.
  const phone = usePhone()
  const tabbed = phone || !ONE_PAGE
  const look = useMyLook()
  const [tab, setTab_] = useState<HomeTab>(lastTab)
  const setTab = (t: HomeTab) => {
    lastTab = t
    setTab_(t)
  }
  const show = (t: HomeTab) => !tabbed || tab === t
  const [newcomer, knowsHow] = useNewcomer(!p.session && !p.decks.some(isMine))
  const agenda = useMeetups(p.session ?? null)
  /** Janela de marcar partida: com quem, ou a partida que muda de horário. */
  const [meet, setMeet] = useState<{ to?: string; move?: Meetup } | null>(null)
  const [meetMsg, setMeetMsg] = useState('')
  const enterMeetup = (m: Meetup) => {
    const g = toGame(m.game)
    if (g !== GAME) return setGame(g, {}, `Mudei para ${GAME_NAMES[g]}, o jogo que vocês combinaram. Confira o deck e entre de novo.`)
    if (DIGITAL_ON && p.mode !== m.mode) {
      // Cada modo pede coisas diferentes (câmera, deck): troca e deixa a pessoa conferir antes de entrar.
      p.setMode(m.mode)
      setTab('jogar')
      return setMeetMsg(m.mode === 'fisico' ? 'Mudei para cartas físicas, como vocês combinaram. Confira a câmera e o deck e entre de novo.' : 'Mudei para deck virtual, como vocês combinaram. Confira o deck e entre de novo.')
    }
    if (!ready) {
      setTab('jogar')
      return setMeetMsg(notReady)
    }
    setMeetMsg('')
    void askNotif()
    void agenda.enter(m).then((r) => {
      if (!r) return
      hit(r.host ? 'room' : 'join', ux())
      p.onMeetup?.(r.code, r.host)
    })
  }
  const [rank, setRank] = useState<'rank' | 'me' | null>(null)
  const [collection, setCollection] = useState(false)
  /** Cartas novas: a coleção aberta ('' = a mais nova). */
  const [newSet, setNewSet] = useState<string | null>(null)
  const [tourney, setTourney] = useState<string | null>(() => new URLSearchParams(location.search).get('torneio'))
  const [league, setLeague] = useState<string | null>(() => new URLSearchParams(location.search).get('liga'))
  const [group, setGroup] = useState<string | null>(() => new URLSearchParams(location.search).get('grupo'))
  /** Recados novos nos grupos da conta: confere ao abrir a tela e ao fechar a janela dos grupos. */
  const [groupNews, setGroupNews] = useState(0)
  const groupOpen = group !== null
  const token = p.session?.token
  useEffect(() => {
    if (!accountAvailable || groupOpen) return
    let gone = false
    const get = token ? call<{ groups: GroupSummary[] }>('/api/groups', { token }).then((r) => r.groups ?? []) : Promise.resolve([])
    get.then((l) => !gone && setGroupNews(l.reduce((n, x) => n + x.unread, 0)), () => {})
    return () => {
      gone = true
    }
  }, [token, groupOpen])
  /** Criando um torneio pela página do grupo. */
  const [tourneyGroup, setTourneyGroup] = useState<TourneyGroup>()
  const [tourneyStaff, setTourneyStaff] = useState(false)
  const closeTourney = () => {
    setTourney(null)
    setTourneyGroup(undefined)
    setTourneyStaff(false)
  }
  const [highlights, setHighlights] = useState(() => DIGITAL_ON && new URLSearchParams(location.search).has('destaques'))
  const [meta, setMeta] = useState(false)
  const [installable, setInstallable] = useState(canInstall)
  const [iosTip, setIosTip] = useState(false)
  // Desafio do dia: traz da conta o que foi resolvido em outro aparelho e redesenha o atalho.
  const [, setDailyN] = useState(0)
  useEffect(() => void (DIGITAL_ON && refreshDaily().then(() => setDailyN((n) => n + 1))), [p.session?.user])
  useEffect(() => onInstallChange(() => setInstallable(canInstall())), [])
  const [rules, setRules] = useState(false)
  const [quick, setQuick] = useState<{ waiting: number; found?: string; ranked?: boolean; cancel: () => void } | null>(null)
  const [quickErr, setQuickErr] = useState('')
  const quickRef = useRef<(() => void) | null>(null)
  useEffect(() => () => quickRef.current?.(), [])
  const ux = () => ({ leader: p.decks[p.deckIdx]?.leader, mode: p.mode === 'virtual' ? 'virtual' : 'fisico' })
  const startQuick = () => {
    hit('quick', ux())
    void askNotif()
    const q = findOpponent(p.name.trim(), p.mode, (w) => setQuick((cur) => (cur ? { ...cur, waiting: w } : cur)), p.session?.token)
    quickRef.current = q.cancel
    setQuickErr('')
    setQuick({ waiting: 0, cancel: q.cancel })
    q.done
      .then((m) => {
        quickRef.current = null
        setQuick((cur) => (cur ? { ...cur, found: m.opp, ranked: m.ranked, cancel: () => {} } : cur))
        bgNotify(`Oponente encontrado: ${m.opp}. Abrindo a sala…`, 'sala')
        if (m.role === 'host') p.onHost?.(m.code)
        else setTimeout(() => p.onJoin(m.code), 3000)
      })
      .catch((e: Error) => {
        setQuick(null)
        if (e.message !== 'cancelado') setQuickErr(e.message)
      })
  }
  const showIos = !installable && isIOS() && !isStandalone() && location.protocol === 'https:'

  const solo = (bot: '0' | '1') => {
    localStorage.setItem('mesa.soloBot', bot)
    p.onSolo?.()
  }

  const camera = (
    <div className="lp-cam-body">
      <div>
      <p className="muted small">Aponte de cima para o playmat, até ele preencher a imagem, com boa luz e sem reflexo nos sleeves.</p>
      <div className="lp-cam-ctl">
        <label>
          Câmera
          <select value={p.cameraId} onChange={(e) => p.setCameraId(e.target.value)}>
            {p.cameraId === PHONE_CAM ? <option value={PHONE_CAM}>Celular</option> : p.cameras.length === 0 && <option value="">Padrão</option>}
            {p.cameras.map((c) => (
              <option key={c.deviceId} value={c.deviceId}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <button className="small-btn camwiz-open" onClick={() => setCamWiz(true)} disabled={!p.preview}>
          Assistente de câmera
        </button>
      </div>
      <PhoneCamButton on={p.cameraId === PHONE_CAM} waiting={p.phone.on} onAsk={p.phone.ask} />
      {p.cameraId === PHONE_CAM && <PhoneCamNote status={p.phone.status} onAsk={p.phone.ask} />}
      {p.camError && p.mode === 'fisico' && (
        <>
          <div className="error">{p.camError}</div>
          <button className="small-btn" onClick={p.onRetryCam}>
            <Icon name="repeat" size={16} /> Tentar de novo
          </button>
        </>
      )}
      {p.camError && p.mode === 'virtual' && <p className="muted small">Sem câmera: você entra só com voz e o tabuleiro virtual.</p>}
      </div>
      <VideoView stream={p.preview} muted label="Prévia" placeholder={p.cameraId === PHONE_CAM ? 'Esperando a imagem do celular…' : p.camError ? 'Sem imagem da câmera' : 'Permita o acesso à câmera'} zones lightCheck={p.mode === 'fisico' && !camWiz} />
    </div>
  )

  /** Primeira visita: modo e deck que já funcionam, e a tela desce até "Jogar online". */
  const readyMade = () => {
    p.setMode('virtual')
    if (!p.decks[p.deckIdx]) p.setDeckIdx(p.decks.findIndex((d) => d.preset))
    knowsHow()
    setTimeout(() => {
      if (!p.name.trim()) document.getElementById('lp-name')?.focus()
      else document.querySelector('.lp-online')?.scrollIntoView({ block: 'start' })
    })
  }

  /** Mostra uma parte da tela inicial (no celular, troca a aba antes). */
  const reveal = (t: HomeTab, sel: string) => {
    setTab(t)
    setTimeout(() => document.querySelector(sel)?.scrollIntoView({ block: 'start', behavior: SMOOTH }))
  }
  const newsGo: Record<NewsGo, (() => void) | undefined> = {
    online: () => reveal('jogar', '.lp-online'),
    missoes: () => reveal('competir', '.lp-goals'),
    robo: p.onSolo && (() => { hit('bot', ux()); solo('1') }),
    treino: p.onTrain,
    jogo: PLAYABLE.length > 1 ? () => reveal('jogar', '.game-pick') : undefined,
    desafio: p.onDaily,
    visual: p.onLook,
    decks: () => reveal('decks', '.lp-decks'),
    colecao: () => setCollection(true),
    cartas: () => setNewSet(''),
    meta: has('meta') ? () => setMeta(true) : undefined,
    destaques: DIGITAL_ON && p.byId ? (() => setHighlights(true)) : undefined,
    liga: has('ranking') ? () => setLeague('') : undefined,
    historico: p.onHistory,
    anotacoes: p.onNotes,
    desafiar: p.onChallenges,
    aulas: p.onLessons,
    selado: p.onSealed,
    // Os três precisam de conta: sem login, os do perfil não têm botão e a agenda mostra a parte online.
    confrontos: p.session && p.byId && has('matchups') ? () => setRank('me') : undefined,
    perfil: p.session ? p.onShare : undefined,
    agenda: () => reveal('jogar', p.session ? '.mt-panel' : '.lp-friends'),
    grupos: () => setGroup(''),
  }

  const virtual = p.mode === 'virtual'
  const deck = p.decks[p.deckIdx] as Deck | undefined
  /** Contra desconhecidos o deck selado não vale: o outro estaria com um deck comum de 50 cartas. */
  const sealedDeck = !!deck?.sealed
  const leader = deck?.leader ? p.byId?.get(deck.leader) : undefined
  const mineCount = p.decks.filter(isMine).length
  // Com deck virtual a câmera é opcional e vai para o fim; com cartas físicas ela é o último passo da preparação.
  const cameraPanel = (
    <details className="panel lp-cam">
      <summary>
        <h2>
          <Icon name="camera" /> Sua câmera (opcional)
        </h2>
      </summary>
      {camera}
    </details>
  )
  const nav = tabbed && (
    <HomeNav
      tab={tab}
      busy={!!quick}
      news={groupNews > 0}
      fresh={phone && fresh.length > 0}
      top={!phone}
      onTab={(t) => {
        setTab(t)
        window.scrollTo({ top: 0 })
      }}
    />
  )
  /** Ajuda: no alto da página no PC; no celular, na parte "Perfil". */
  const help = (
    <div className="hero-btns">
      <button className="tut-open" onClick={() => setTut(true)}>
        <Icon name="help" size={17} /> Como jogar
      </button>
      <button className="tut-open" onClick={() => setRules(true)}>
        <Icon name="book" size={17} /> Regras
      </button>
      <button className="tut-open news-open" onClick={openNews} title={fresh.length ? 'Há novidades que você ainda não viu' : 'O que mudou no app'}>
        <Icon name="gift" size={17} /> Novidades
        {fresh.length > 0 && <i className="news-dot" />}
      </button>
      <FeedbackButton where="lobby" />
      <LangButton />
    </div>
  )

  return (
    <div className={`lobby${phone ? ' has-nav' : ''}`}>
      <header className="hero">
        <div className="hero-top">
          <Logo size={phone ? 44 : 60} />
          <div className="hero-text">
            <h1 className="brand">
              Playmat <span>Live</span>
            </h1>
            {!phone && <p>Jogue {G.name} à distância com as suas cartas físicas.</p>}
          </div>
          {!phone && help}
          {(installable || showIos) && (
            <button className="install-btn" onClick={() => (installable ? void promptInstall() : setIosTip((v) => !v))} title="Instale o Playmat Live como app no celular ou no computador">
              <Icon name="install" size={17} /> {phone ? 'Instalar' : 'Instalar app'}
            </button>
          )}
          {phone && p.account && tab !== 'perfil' && accountAvailable && (
            <button className="hero-me" onClick={() => reveal('perfil', '.lp-account')} title="Sua conta">
              {p.session ? <Avatar name={p.session.user} avatar={myAvatar(look)} size={34} /> : <><Icon name="user" size={18} /> Conta</>}
            </button>
          )}
        </div>
        {!phone && (nav || p.account) && (
          <div className="hero-bar">
            {nav}
            {p.account && <section className="lp-account">{p.account}</section>}
          </div>
        )}
      </header>
      <GamePick busy={!!quick} tab={tab} />
      {iosTip && <div className="resume-bar small">No iPhone/iPad: no Safari, toque em Compartilhar (□↑, ou dentro do botão ⋯) e depois em “Adicionar à Tela de Início”. Abra o app pelo ícone novo, entre na sua conta de novo e toque em “Ligar avisos”.</div>}
      {tut && <Tutorial id="lobby" steps={LOBBY_STEPS} onStep={(s) => s.tab && setTab(s.tab)} onClose={() => setTut(false)} />}
      {rules && <RulesView onClose={() => setRules(false)} />}
      {news && (
        <NewsView
          fresh={fresh}
          go={newsGo}
          onClose={() => {
            setNews(false)
            setFresh([])
          }}
        />
      )}

      {p.resume && (
        <div className="resume-bar">
          <span>{p.resume.text}</span>
          <button className="primary" disabled={!ready} onClick={p.resume.onResume}>
            Voltar à partida
          </button>
          {p.resume.onDismiss && (
            <button className="mini" title="Fechar o aviso (a partida não aparece mais aqui)" aria-label="Fechar o aviso" onClick={p.resume.onDismiss}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      )}
      <MeetupBar agenda={agenda} msg={meetMsg} onEnter={enterMeetup} onMove={(m) => setMeet({ move: m })} />
      <PendingResults session={p.session ?? null} />
      {DIGITAL_ON && !highlights && <HighlightAsks session={p.session ?? null} byId={p.byId} />}
      {(show('jogar') || show('decks')) && <NewSetBar onOpen={setNewSet} />}
      {newcomer && show('jogar') && <StartHere onGuided={p.onGuided} onBot={p.onSolo && (() => { hit('bot', ux()); solo('1') })} onOnline={readyMade} onDecks={() => p.onOpenDecks('new')} onHelp={() => setTut(true)} onDismiss={knowsHow} />}
      {show('jogar') && <div className="lobby-grid">
        <section className="panel lp-prep">
          <h2>
            <b className="lp-n">1</b> <label htmlFor="lp-name">Seu nome</label>
          </h2>
          <input id="lp-name" value={p.name} maxLength={24} placeholder="Ex.: Felipe" onChange={(e) => p.setName(e.target.value)} />

          {DIGITAL_ON && (
            <>
              <h2>
                <b className="lp-n">2</b> Como você vai jogar?
              </h2>
              <div className="mode-pick">
                <label className={virtual ? '' : 'on'}>
                  <input type="radio" name="lp-mode" checked={!virtual} onChange={() => p.setMode('fisico')} />
                  <span className="lp-ico gold">
                    <Icon name="camera" size={22} />
                  </span>
                  <span className="mp-text">
                    <strong>Cartas físicas</strong>
                    <span className="muted small">Câmera apontada para o seu playmat.</span>
                  </span>
                </label>
                <label className={virtual ? 'on' : ''}>
                  <input type="radio" name="lp-mode" checked={virtual} onChange={() => p.setMode('virtual')} />
                  <span className="lp-ico gold">
                    <Icon name="cards" size={22} />
                  </span>
                  <span className="mp-text">
                    <strong>Deck virtual</strong>
                    <span className="muted small">Jogue na tela. Câmera opcional; conversem por voz.</span>
                  </span>
                </label>
              </div>
            </>
          )}

          <h2>
            <b className="lp-n">{DIGITAL_ON ? 3 : 2}</b> Seu deck
          </h2>
          <div className="lp-deck">
            <div className="lp-leader" data-card-id={deck?.leader ?? undefined}>
              {deck?.leader ? <CardImg key={deck.leader} id={deck.leader} alt={leader?.name ?? deck.name} card={leader} /> : <img src={cardBack} alt="" />}
            </div>
            <div className="lp-deck-main">
              <select aria-label="Deck" value={deck ? p.deckIdx : -1} onChange={(e) => p.setDeckIdx(Number(e.target.value))}>
                <option value={-1}>Nenhum</option>
                <DeckOptions decks={p.decks} />
              </select>
              <p className="muted small lp-deck-sub">
                {!deck
                  ? mineCount
                    ? 'Escolha na lista o deck que está na sua mesa.'
                    : 'Monte ou importe a lista do deck que está na sua mesa.'
                  : [leader && `${G.lead.label}: ${leader.name}`, `${deckSize(deck)} cartas`, virtual && 'você joga com ele na tela'].filter(Boolean).join(' · ')}
              </p>
              <div className="lp-deck-btns">
                {mineCount || !tabbed ? (
                  <button onClick={() => (tabbed ? reveal('decks', '.lp-decks') : p.onOpenDecks())}>
                    <Icon name="cards" size={17} /> Meus decks ({mineCount})
                  </button>
                ) : (
                  <button className="primary" onClick={() => p.onOpenDecks('new')}>
                    <Icon name="plus" size={17} /> Montar meu deck
                  </button>
                )}
              </div>
            </div>
          </div>
          {!virtual && deck && (
            <p className={`small lp-deckinfo${needDeck ? ' need' : ''}`}>
              {needDeck ? (
                <>Este deck não foi montado por você. Abra no montador, ajuste para as suas cartas e salve como seu.</>
              ) : (
                <>Confira se é este o deck que está na mesa: a câmera do oponente procura primeiro as cartas desta lista.</>
              )}
            </p>
          )}

          {!virtual && (
            <div className="lp-cam">
              <h2>
                <b className="lp-n">{DIGITAL_ON ? 4 : 3}</b> Sua câmera
              </h2>
              {camera}
            </div>
          )}
        </section>

        <div className="lp-col">
        <section className="panel lp-online">
          <div className="lp-head">
            <h2>Jogar online</h2>
            <NotifToggle onInstall={showIos ? () => setIosTip(true) : undefined} />
          </div>
          <button className="primary lp-cta" disabled={!ready} onClick={() => { hit('room', ux()); void askNotif(); p.onCreate() }}>
            <Icon name="plus" size={26} />
            <span>
              <strong>Criar sala</strong>
              <small>Mande o código ou o link para um amigo</small>
            </span>
          </button>
          {quickAvailable && p.onHost && !quick && (
            <button className="quick-btn lp-cta" disabled={!ready || sealedDeck} onClick={startQuick} title={DIGITAL_ON ? 'Achar alguém para jogar agora, no mesmo modo (cartas físicas ou deck virtual)' : 'Achar alguém para jogar agora'}>
              <Icon name="bolt" size={26} />
              <span>
                <strong>Partida rápida</strong>
                <small>{has('ranking') ? 'Ache alguém para jogar agora e some pontos no ranking' : 'Ache alguém para jogar agora'}</small>
              </span>
            </button>
          )}
          {quickErr && <div className="error">{quickErr}</div>}
          {quick && (
            <div className="quick-box">
              {quick.found ? (
                <span>Oponente encontrado: <b>{quick.found}</b>. {!has('ranking') ? '' : quick.ranked ? 'Vale pontos no ranking.' : 'Sem pontos no ranking: os dois precisam estar com login.'} Abrindo a sala…</span>
              ) : (
                <>
                  <span className="quick-spin"><Icon name="search" size={18} /></span>
                  <span>
                    {DIGITAL_ON ? `Procurando oponente (${p.mode === 'virtual' ? 'deck virtual' : 'cartas físicas'})…` : 'Procurando oponente…'}
                    {quick.waiting > 1 ? ` ${quick.waiting - 1} outra(s) pessoa(s) na fila.` : quick.waiting < 0 ? ' Sem conexão, tentando de novo.' : ''}
                  </span>
                  <button
                    onClick={() => {
                      quick.cancel()
                      setQuick(null)
                    }}
                  >
                    Cancelar
                  </button>
                </>
              )}
            </div>
          )}
          {!ready && <p className="small lp-hint">{notReady}</p>}
          {ready && sealedDeck && <p className="small lp-hint">Você está com o deck selado: crie uma sala e mande o código a um amigo que também abriu os boosters dele. Partida rápida e salas abertas são só para decks de 50 cartas.</p>}
          {quickAvailable && p.onCreateOpen && (
            <OpenRooms
              name={p.name}
              mode={p.mode}
              setMode={p.setMode}
              session={p.session ?? null}
              disabled={!ready || !!quick || sealedDeck}
              onOpen={() => {
                hit('room', ux())
                void askNotif()
                p.onCreateOpen!()
              }}
              onJoin={(c) => {
                hit('join', ux())
                p.onJoin(c)
              }}
            />
          )}
          <div className="or">ou use o código que seu amigo mandou</div>
          <div className="join">
            <input value={code} placeholder="Código da sala" maxLength={8} onChange={(e) => setCode(normalizeCode(e.target.value))} />
            <button disabled={!ready || code.length < 4} onClick={() => { hit('join', ux()); p.onJoin(code) }}>
              Entrar
            </button>
            {p.onWatch && (
              <button disabled={code.length < 4} onClick={() => p.onWatch?.(code)} title="Só assistir a partida dessa sala, sem jogar">
                <Icon name="eye" size={17} /> Assistir
              </button>
            )}
          </div>
        </section>
        <section className="panel lp-friends">
          <h2>Com os amigos</h2>
          <div className="lp-social">
            {p.session && <AgendaPanel agenda={agenda} onNew={() => setMeet({})} onMove={(m) => setMeet({ move: m })} onEnter={enterMeetup} />}
            <FriendsPanel onSchedule={(to) => setMeet({ to })} byId={p.byId} session={p.session ?? null} mode={p.mode} disabled={!ready} onInvite={p.onCreateCode} open={new URLSearchParams(location.search).has('amigos')} />
          </div>
        </section>
        </div>
      </div>}

      {show('competir') && <GoalsPanel session={p.session ?? null} />}

      {show('decks') && (
        <>
          <DeckShelf decks={p.decks} deckIdx={p.deckIdx} byId={p.byId} onUse={p.setDeckIdx} onOpen={p.onOpenDecks} />
          <section className="panel lp-cards">
            <h2>Minhas cartas</h2>
            <div className="lp-tiles">
              <Tile icon="library" tone="gold" title="Minha coleção" text="Marque as cartas que você tem e veja o que falta" hint="Marque as cartas que você tem e veja o que falta para montar um deck" onClick={() => setCollection(true)} />
              <Tile icon="spark" tone="gold" title="Cartas novas" text="A coleção mais nova e trocas para os seus decks" hint="Veja as cartas da coleção mais nova e o que trocar nos seus decks" onClick={() => setNewSet('')} />
            </div>
          </section>
        </>
      )}

      <div className="lobby-grid">
        {DIGITAL_ON && p.onSolo && show('treinar') && (
          <section className="panel lp-train">
            <h2>Treinar</h2>
            <div className="lp-tiles">
              {p.onGuided && !(newcomer && !phone) && (
                <Tile
                  icon="learn"
                  tone="gold"
                  className={`lp-guided ${localStorage.getItem('mesa.guided') === '1' ? '' : 'new'}`}
                  title="Primeira partida guiada"
                  text="Nunca jogou? Aprenda jogando, com dicas em cada passo"
                  hint="Uma partida curta contra o robô, com dicas a cada jogada"
                  onClick={p.onGuided}
                />
              )}
              {p.onLessons && <Tile icon="book" tone="gold" title="Aulas por líder" text="Como jogar com cada Líder, com situações para treinar" hint="O plano de jogo de cada Líder, as cartas principais e situações para treinar" onClick={p.onLessons} />}
              {p.onDaily && <Tile icon="puzzle" tone="gold" title="Desafio do dia" text={dailyText()} hint="Uma mesa pronta, igual para todos: ache a jogada que vence neste turno" onClick={p.onDaily} />}
              <Tile icon="robot" tone="gold" title="Contra o robô" text="Partida completa contra o computador" hint="Jogue contra um robô que joga cartas, usa efeitos, ataca e defende sozinho" onClick={() => { hit('bot', ux()); solo('1') }} />
              {p.onTrain && <Tile icon="target" tone="gold" title="Treinar um confronto" text="Várias partidas contra o mesmo deck e a sua taxa de vitória" hint="Escolha o seu deck e o deck do robô, jogue várias partidas e veja quantas você vence" onClick={p.onTrain} />}
              {p.onSealed && <Tile icon="gift" tone="gold" title="Modo selado" text="Abra 6 boosters, monte um deck com o que sair e jogue" hint="Boosters virtuais, de graça: monte um deck de 40 cartas só com o que sair" onClick={p.onSealed} />}
              <Tile icon="swap" tone="gold" title="Prática solo" text="Você joga pelos dois lados e pode voltar jogadas" hint="Jogue pelos dois lados para testar decks e linhas de jogo, com voltar jogadas" onClick={() => { hit('solo', ux()); solo('0') }} />
            </div>
          </section>
        )}
        {show('competir') && <section className="panel lp-more">
          <h2>Jogar em grupo</h2>
          <div className="lp-tiles">
            <Tile icon="trophy" tone="blue" title="Torneio entre amigos" text="Suíço, todos contra todos ou mata-mata" hint="Monte um torneio com seus amigos: rodadas, resultados e classificação" onClick={() => setTourney('')} />
            {has('ranking') && <Tile icon="calendar" tone="blue" title="Liga entre amigos" text="Tabela que dura semanas; joguem quando der" hint="Um grupo de amigos com tabela própria, que dura semanas" onClick={() => setLeague('')} />}
            <Tile icon="friends" tone="blue" title="Grupos e lojas" text="Página com membros, recados, ranking do mês e torneios" badge={groupNews} hint="Crie a página do seu grupo ou da sua loja, ou entre em uma com o código" onClick={() => setGroup('')} />
            {DIGITAL_ON && p.onChallenges && <Tile icon="puzzle" tone="blue" title="Desafios entre amigos" text="Monte uma jogada e veja quem descobre" hint="Monte uma situação de jogo em que dá para vencer e desafie os amigos a resolver" onClick={p.onChallenges} />}
          </div>
        </section>}
      </div>
      {show('competir') && (has('ranking') || has('meta')) && (
        <section className="panel lp-more">
          <h2>Quem está vencendo</h2>
          <div className="lp-tiles">
            {has('ranking') && p.byId && <Tile icon="medal" tone="blue" title="Ranking" text={DIGITAL_ON ? 'Pontos da partida rápida e do desafio do dia' : 'Pontos da partida rápida, por mês e geral'} hint="Quem tem mais pontos na partida rápida" onClick={() => setRank('rank')} />}
            {has('meta') && <Tile icon="trend" tone="blue" title="Meta do app" text={ONE_PIECE ? 'Líderes que mais vencem aqui e contra quem perdem' : 'Decks que mais vencem aqui e contra quem perdem'} hint={ONE_PIECE ? 'Taxa de vitória de cada Líder nas partidas online do app' : 'Taxa de vitória de cada deck nas partidas online do app'} onClick={() => setMeta(true)} />}
            {DIGITAL_ON && p.byId && <Tile icon="star" tone="blue" title="Partidas em destaque" text="Assista às melhores da semana e vote" hint="Replays autorizados pelos dois jogadores" onClick={() => setHighlights(true)} />}
          </div>
        </section>
      )}

      {show('perfil') && (
        <>
          {phone && p.account && <section className="panel lp-account">{p.account}</section>}
          <section className="panel lp-me">
            <h2>Suas partidas</h2>
            <div className="lp-tiles">
              {p.byId && <Tile icon="user" tone="gold" title="Meu perfil" text={has('ranking') ? 'Seus pontos, conquistas e partidas online' : 'Suas conquistas e partidas online'} hint="O seu perfil" onClick={() => setRank('me')} />}
              {p.onHistory && <Tile icon="history" tone="gold" title="Histórico" text={ONE_PIECE ? 'Reveja partidas e veja estatísticas por deck e líder' : 'Reveja partidas e veja estatísticas por deck'} hint={DIGITAL_ON ? 'Reveja suas partidas jogada a jogada' : 'Reveja suas partidas'} onClick={p.onHistory} />}
              {p.onNotes && <Tile icon="pencil" tone="gold" title="Anotações por confronto" text={ONE_PIECE ? 'O que funcionou contra cada Líder, para rever antes de jogar' : 'O que funcionou contra cada deck, para rever antes de jogar'} hint={ONE_PIECE ? 'Escreva o que funcionou contra cada Líder e reveja antes da partida' : 'Escreva o que funcionou contra cada deck e reveja antes da partida'} onClick={p.onNotes} />}
              {p.onLook && <Tile icon="palette" tone="gold" title="Personalizar" text="Tapete, verso das cartas e figura do perfil" hint="Escolha o tapete, o verso das cartas e a figura do perfil" onClick={p.onLook} />}
            </div>
          </section>
          {phone && (
            <section className="panel lp-help">
              <h2>Ajuda</h2>
              {help}
            </section>
          )}
          {accountAvailable && <div className="lp-safety"><BlockedPanel session={p.session ?? null} /></div>}
        </>
      )}

      {DIGITAL_ON && virtual && show('jogar') && cameraPanel}
      {phone && nav}

      {meet && p.session && <MeetupDialog session={p.session} to={meet.to} move={meet.move} mode={p.mode} onDone={agenda.reload} onClose={() => setMeet(null)} />}
      {camWiz && <CameraWizard stream={p.preview} onClose={() => setCamWiz(false)} />}
      {DIGITAL_ON && p.sealed && (
        <SealedView
          {...p.sealed}
          onFriend={() => {
            p.setMode('virtual')
            p.setDeckIdx(p.decks.findIndex((d) => d.sealed))
            p.sealed!.onClose()
            reveal('jogar', '.lp-online')
          }}
        />
      )}
      {collection && <CollectionView decks={p.decks} session={p.session ?? null} onClose={() => setCollection(false)} />}
      {newSet !== null && (
        <NewCardsView initialSet={newSet} decks={p.decks.filter(isMine)} deckIdx={p.deckIdx} onSave={p.onSaveDecks} onClose={() => setNewSet(null)} />
      )}
      {rank && p.byId && <RankingView byId={p.byId} start={rank} onShare={p.onShare} onClose={() => setRank(null)} />}
      {meta && <MetaView onClose={() => setMeta(false)} />}
      {DIGITAL_ON && highlights && p.byId && (
        <HighlightsView
          session={p.session ?? null}
          byId={p.byId}
          onClose={() => {
            setHighlights(false)
            const url = new URL(location.href)
            url.searchParams.delete('destaques')
            history.replaceState(null, '', url)
          }}
        />
      )}
      {league !== null && <LeagueView session={p.session ?? null} initialCode={league} byId={p.byId} onClose={() => setLeague(null)} />}
      {group !== null && (
        <GroupView
          session={p.session ?? null}
          initialCode={group}
          byId={p.byId}
          covered={tourney !== null}
          onTourney={(code, g, staff) => {
            setTourneyGroup(g)
            setTourneyStaff(!!staff)
            setTourney(code)
          }}
          onClose={() => setGroup(null)}
        />
      )}
      {tourney !== null && (
        <TourneyView
          myName={p.name}
          initialCode={tourney}
          group={tourneyGroup}
          staff={tourneyStaff}
          user={p.session?.user}
          ready={ready}
          notReadyText={notReady.replace(' para continuar.', ' na tela inicial.')}
          onPlay={(room, host) => {
            setTourney(null)
            hit('tourney', ux())
            if (host) (p.onHost ?? (() => p.onCreate()))(room)
            else p.onJoin(room)
          }}
          onClose={closeTourney}
          onName={p.setName}
          onWatch={
            p.onWatch &&
            ((room, code) => {
              // Ao sair de assistir, volta para o torneio.
              setTourney(null)
              const url = new URL(location.href)
              url.searchParams.set('torneio', code)
              history.replaceState(null, '', url)
              p.onWatch!(room)
            })
          }
          onPlayBot={
            p.onTourneyBot &&
            ((m) => {
              setTourney(null)
              p.onTourneyBot!(m)
            })
          }
        />
      )}

      <footer className="lp-foot">
        {G.legal ? <span translate="no">{G.legal}</span> : <span>{APP_NAME} é um projeto de fãs, grátis e sem ligação com {G.owner}. {G.name}, seus nomes e suas cartas pertencem aos seus donos.</span>}
        <nav className="lp-legal" aria-label="Páginas legais">
          <PrivacyLink />
          <TermsLink />
        </nav>
      </footer>
    </div>
  )
}

function dailyText() {
  const l = readDaily()
  const streak = streakOf(l)
  if (l.solved) return `Resolvido hoje${streak > 1 ? `, ${streak} dias seguidos` : ''}. Amanhã tem outro`
  return streak ? `Ache a jogada que vence e chegue a ${streak + 1} dias seguidos` : 'Ache a jogada que vence neste turno, igual para todos'
}

/** Liga/desliga os avisos do sistema (sua vez, ataque, oponente entrou…) quando o app está em segundo plano. */
function NotifToggle({ onInstall }: { onInstall?: () => void }) {
  const [on, setOn] = useState(notifOn())
  // iPhone: o Safari só libera avisos no app instalado na Tela de Início.
  if (!notifSupported())
    return onInstall ? (
      <button className="notif-toggle" onClick={() => (onInstall(), window.scrollTo({ top: 0, behavior: SMOOTH }))}>
        <Icon name="bellOff" size={16} /> Avisos: instale o app
      </button>
    ) : null
  const denied = Notification.permission === 'denied'
  return (
    <button
      className={`notif-toggle ${on && !denied ? 'active' : ''}`}
      aria-pressed={on && !denied}
      title={denied ? 'Os avisos estão bloqueados no navegador: libere nas configurações do site.' : 'Aviso no celular/PC quando for sua vez, quando atacarem você ou quando o oponente entrar (com o app aberto em segundo plano).'}
      disabled={denied}
      onClick={async () => {
        if (on) {
          setNotif(false)
          setOn(false)
        } else setOn(await askNotif(true))
      }}
    >
      <Icon name={on && !denied ? 'bell' : 'bellOff'} size={16} /> {denied ? 'Avisos bloqueados' : on ? 'Avisos ligados' : 'Ligar avisos'}
    </button>
  )
}
