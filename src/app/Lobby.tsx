import '../features/game/guided.css'
import { FriendsPanel } from '../features/online/FriendsPanel'
import { GoalsPanel } from '../features/goals/Goals'
import { RulesView } from '../features/game/RulesView'
import type { Session } from '../features/account/account'
import { askNotif, bgNotify, notifOn, notifSupported, setNotif } from '../features/account/bgNotify'
import { CameraWizard, CAMWIZ_KEY } from '../features/camera/CameraWizard'
import { hit } from '../features/account/usage'
import { FeedbackButton } from '../features/account/Feedback'
import { DeckOptions } from '../features/decks/DeckOptions'
import { PrivacyLink, TermsLink } from '../shared/LegalLinks'
import { Logo } from '../shared/Logo'
import { APP_NAME, TAGLINE } from '../shared/brand'
import { LOBBY_STEPS, Tutorial, tutSeen } from './Tutorial'
import { useEffect, useRef, useState } from 'react'
import { findOpponent, quickAvailable } from '../features/online/matchmaking'
import { canInstall, isIOS, isStandalone, onInstallChange, promptInstall } from '../features/account/pwa'
import type React from 'react'
import type { Deck } from '../features/decks/decks'
import type { CamDevice } from '../features/camera/media'
import { normalizeCode } from '../features/online/room'
import { VideoView } from '../features/camera/VideoView'
import { CollectionView, LeagueView, TourneyView, RankingView } from './lazy'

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
  initialCode: string
  onCreate: () => void
  onJoin: (code: string) => void
  /** Partida rápida: cria a sala com o código combinado pela fila. */
  onHost?: (code: string) => void
  /** Assistir a uma partida (espectador). */
  onWatch?: (code: string) => void
  mode: 'fisico' | 'virtual'
  setMode: (m: 'fisico' | 'virtual') => void
  decks: Deck[]
  deckIdx: number
  setDeckIdx: (i: number) => void
  onOpenDecks: () => void
  account?: React.ReactNode
  /** Partida salva neste navegador para a sala do link. */
  resume?: { text: string; onResume: () => void; onDismiss?: () => void }
  /** Abre a prática solo (você joga pelos dois lados). */
  onSolo?: () => void
  /** Primeira partida guiada, para quem nunca jogou. */
  onGuided?: () => void
  onHistory?: () => void
  /** Partida do torneio contra um robô. */
  onTourneyBot?: (m: import('../features/tourney/TourneyView').BotMatch) => void
  /** Cartas (para os nomes dos líderes no perfil). */
  byId?: Map<string, import('../features/decks/cards').Card>
}

export function Lobby(p: Props) {
  const [code, setCode] = useState(p.initialCode)
  /** Cartas físicas: o deck escolhido vai para o oponente e guia o reconhecimento, então é obrigatório. */
  const needDeck = p.mode !== 'virtual' && (!p.decks[p.deckIdx] || !!p.decks[p.deckIdx].preset)
  const ready = (!!p.preview || p.mode === 'virtual') && p.name.trim().length > 0 && !needDeck
  const notReady =
    p.mode === 'virtual'
      ? 'Digite seu nome para continuar.'
      : [!p.preview && 'libere a câmera', !p.name.trim() && 'digite seu nome', needDeck && 'escolha um deck montado por você (passo 3)'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) + ' para continuar.'
  const [tut, setTut] = useState(() => !tutSeen('lobby'))
  const [camWiz, setCamWiz] = useState(false)
  // Primeira vez com cartas físicas e câmera liberada: abre o assistente (depois do tutorial).
  useEffect(() => {
    if (p.mode === 'fisico' && p.preview && !tut && !localStorage.getItem(CAMWIZ_KEY)) setCamWiz(true)
  }, [p.mode, p.preview, tut])
  const [rank, setRank] = useState(false)
  const [collection, setCollection] = useState(false)
  const [tourney, setTourney] = useState<string | null>(() => new URLSearchParams(location.search).get('torneio'))
  const [league, setLeague] = useState<string | null>(() => new URLSearchParams(location.search).get('liga'))
  const [installable, setInstallable] = useState(canInstall)
  const [iosTip, setIosTip] = useState(false)
  useEffect(() => onInstallChange(() => setInstallable(canInstall())), [])
  const [rules, setRules] = useState(false)
  const [quick, setQuick] = useState<{ waiting: number; found?: string; cancel: () => void } | null>(null)
  const quickRef = useRef<(() => void) | null>(null)
  useEffect(() => () => quickRef.current?.(), [])
  const ux = () => ({ leader: p.decks[p.deckIdx]?.leader, mode: p.mode === 'virtual' ? 'virtual' : 'fisico' })
  const startQuick = () => {
    hit('quick', ux())
    void askNotif()
    const q = findOpponent(p.name.trim(), p.mode, (w) => setQuick((cur) => (cur ? { ...cur, waiting: w } : cur)))
    quickRef.current = q.cancel
    setQuick({ waiting: 0, cancel: q.cancel })
    q.done
      .then((m) => {
        quickRef.current = null
        // Partida rápida conta para o ranking (quem tem login).
        sessionStorage.setItem('mesa.quick', normalizeCode(m.code))
        setQuick((cur) => (cur ? { ...cur, found: m.opp, cancel: () => {} } : cur))
        bgNotify(`Oponente encontrado: ${m.opp}. Abrindo a sala…`, 'sala')
        if (m.role === 'host') p.onHost?.(m.code)
        else setTimeout(() => p.onJoin(m.code), 3000)
      })
      .catch(() => setQuick(null))
  }
  const showIos = !installable && isIOS() && !isStandalone() && location.protocol === 'https:'

  const solo = (bot: '0' | '1') => {
    localStorage.setItem('mesa.soloBot', bot)
    p.onSolo?.()
  }

  const camera = (
    <div className="lp-cam-body">
      <div>
      <p className="muted small">Aponte a câmera de cima para o seu playmat, com boa luz e sem reflexo nos sleeves.</p>
      <label>
        Câmera
        <select value={p.cameraId} onChange={(e) => p.setCameraId(e.target.value)}>
          {p.cameras.length === 0 && <option value="">Padrão</option>}
          {p.cameras.map((c) => (
            <option key={c.deviceId} value={c.deviceId}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {p.camError && p.mode === 'fisico' && <div className="error">{p.camError}</div>}
      {p.camError && p.mode === 'virtual' && <p className="muted small">Sem câmera: você entra só com voz e o tabuleiro virtual.</p>}
      <p className="muted small">
        Encaixe a câmera para que o playmat preencha a imagem e coloque cada carta na zona indicada. Isso monta o tabuleiro virtual que o oponente
        vê.
      </p>
      <button className="small-btn camwiz-open" onClick={() => setCamWiz(true)} disabled={!p.preview}>
        🧭 Assistente de câmera
      </button>
      </div>
      <VideoView stream={p.preview} muted label="Prévia" placeholder="Permita o acesso à câmera" zones />
    </div>
  )

  return (
    <div className="lobby">
      <header className="hero">
        <Logo size={72} />
        <div className="hero-text">
          <h1 className="brand">
            Playmat <span>Live</span>
          </h1>
          <p>{TAGLINE}</p>
        </div>
        <div className="hero-btns">
          {installable && (
            <button className="install-btn" onClick={() => void promptInstall()} title="Instale o Playmat Live como app no celular ou no computador">
              📲 Instalar app
            </button>
          )}
          {showIos && (
            <button className="install-btn" onClick={() => setIosTip((v) => !v)}>
              📲 Instalar app
            </button>
          )}
          <button className="tut-open" onClick={() => setTut(true)}>
            ❓ Como jogar
          </button>
          <button className="tut-open" onClick={() => setRules(true)}>
            📖 Regras
          </button>
          <FeedbackButton where="lobby" />
        </div>
      </header>
      {p.account && <section className="panel lp-account">{p.account}</section>}
      {iosTip && <div className="resume-bar small">No iPhone/iPad: toque em Compartilhar (□↑) no Safari e depois em “Adicionar à Tela de Início”.</div>}
      {tut && <Tutorial id="lobby" steps={LOBBY_STEPS} onClose={() => setTut(false)} />}
      {rules && <RulesView onClose={() => setRules(false)} />}

      {p.resume && (
        <div className="resume-bar">
          <span>{p.resume.text}</span>
          <button className="primary" disabled={!ready} onClick={p.resume.onResume}>
            ↩ Voltar à partida
          </button>
          {p.resume.onDismiss && (
            <button className="mini" title="Fechar o aviso (a partida não aparece mais aqui)" onClick={p.resume.onDismiss}>
              ✕
            </button>
          )}
        </div>
      )}
      <GoalsPanel session={p.session ?? null} />
      <div className="lobby-grid">
        <section className="panel lp-prep">
          <h2>
            <b className="lp-n">1</b> Seu nome
          </h2>
          <input value={p.name} maxLength={24} placeholder="Ex.: Felipe" onChange={(e) => p.setName(e.target.value)} />

          <h2>
            <b className="lp-n">2</b> Como você vai jogar?
          </h2>
          <div className="mode-pick">
            <label className={p.mode === 'fisico' ? 'on' : ''}>
              <input type="radio" checked={p.mode === 'fisico'} onChange={() => p.setMode('fisico')} />
              <span className="mp-ico">📷</span>
              <strong>Cartas físicas</strong>
              <span className="muted small">Câmera apontada para o seu playmat.</span>
            </label>
            <label className={p.mode === 'virtual' ? 'on' : ''}>
              <input type="radio" checked={p.mode === 'virtual'} onChange={() => p.setMode('virtual')} />
              <span className="mp-ico">🃏</span>
              <strong>Deck virtual</strong>
              <span className="muted small">Jogue na tela. Câmera opcional; conversem por voz.</span>
            </label>
          </div>

          <h2>
            <b className="lp-n">3</b> Seu deck
          </h2>
          <div className="row lp-deck">
            <select value={p.decks[p.deckIdx] ? p.deckIdx : -1} onChange={(e) => p.setDeckIdx(Number(e.target.value))}>
              <option value={-1}>Nenhum</option>
              <DeckOptions decks={p.decks} />
            </select>
            <button onClick={p.onOpenDecks}>🃏 Meus decks ({p.decks.filter((d) => !d.preset).length})</button>
            <button onClick={() => setCollection(true)} title="Marque as cartas que você tem e veja o que falta para montar um deck">
              📚 Minha coleção
            </button>
          </div>
          {p.mode === 'virtual' ? (
            <p className="muted small">Você joga com esse deck na tela.</p>
          ) : (
            <p className={`small lp-deckinfo${needDeck ? ' need' : ''}`}>
              {needDeck && (
                <>
                  <b>⚠ Obrigatório:</b> monte em “🃏 Meus decks” o deck físico que você vai usar e selecione aqui. Decks prontos não valem para cartas físicas (dá para abrir um pronto no “Meus decks”, ajustar e salvar como seu).
                  <br />
                </>
              )}
              📷 O reconhecimento das cartas pela câmera funciona muito melhor com o deck certo: o oponente recebe a sua lista e a câmera dele procura primeiro essas cartas. Com o deck errado, ela pode errar ou não reconhecer.
            </p>
          )}
        </section>

        <div className="lp-col">
          <section className="panel lp-online">
            <h2>🌐 Jogar online</h2>
            <div className="lp-social">
              <NotifToggle />
              <FriendsPanel byId={p.byId} session={p.session ?? null} mode={p.mode} disabled={!ready} onInvite={p.onCreateCode} open={new URLSearchParams(location.search).has('amigos')} />
            </div>
            <button className="primary" disabled={!ready} onClick={() => { hit('room', ux()); void askNotif(); p.onCreate() }}>
              Criar sala
            </button>
            {quickAvailable && p.onHost && !quick && (
              <button className="quick-btn" disabled={!ready} onClick={startQuick} title="Achar alguém para jogar agora, no mesmo modo (cartas físicas ou deck virtual)">
                ⚡ Partida rápida
              </button>
            )}
            {quick && (
              <div className="quick-box">
                {quick.found ? (
                  <span>✅ Oponente encontrado: <b>{quick.found}</b>. Abrindo a sala…</span>
                ) : (
                  <>
                    <span className="quick-spin">🔎</span>
                    <span>
                      Procurando oponente ({p.mode === 'virtual' ? 'deck virtual' : 'cartas físicas'})…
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
            <div className="or">ou use o código que seu amigo mandou</div>
            <div className="join">
              <input value={code} placeholder="Código da sala" maxLength={8} onChange={(e) => setCode(normalizeCode(e.target.value))} />
              <button disabled={!ready || code.length < 4} onClick={() => { hit('join', ux()); p.onJoin(code) }}>
                Entrar
              </button>
              {p.onWatch && (
                <button disabled={code.length < 4} onClick={() => p.onWatch?.(code)} title="Só assistir a partida dessa sala, sem jogar">
                  👁 Assistir
                </button>
              )}
            </div>
            {!ready && (
              <p className="muted small lp-hint">
                {notReady}
              </p>
            )}
          </section>

          {(p.onSolo || p.onHistory) && (
            <section className="panel lp-train">
              <h2>🎯 Treinar</h2>
              <div className="lp-tiles">
                {p.onGuided && (
                  <button className={`lp-guided ${localStorage.getItem('mesa.guided') === '1' ? '' : 'new'}`} onClick={p.onGuided} title="Uma partida curta contra o robô, com dicas a cada jogada">
                    <span>
                      <strong>🎓 Primeira partida guiada</strong>
                      <small>Nunca jogou One Piece TCG? Aprenda jogando, com dicas em cada passo</small>
                    </span>
                  </button>
                )}
                {p.onSolo && (
                  <button onClick={() => { hit('bot', ux()); solo('1') }} title="Jogue contra um robô que joga cartas, usa efeitos, ataca e defende sozinho">
                    <span>
                      <strong>🤖 Contra o robô</strong>
                      <small>Partida completa contra o computador</small>
                    </span>
                  </button>
                )}
                {p.onSolo && (
                  <button onClick={() => { hit('solo', ux()); solo('0') }} title="Jogue pelos dois lados para testar decks e linhas de jogo, com voltar jogadas">
                    <span>
                      <strong>🧪 Prática solo</strong>
                      <small>Você joga pelos dois lados</small>
                    </span>
                  </button>
                )}
                <button onClick={() => setTourney('')} title="Monte um torneio com seus amigos: rodadas, resultados e classificação">
                  <span>
                    <strong>🏆 Torneio entre amigos</strong>
                    <small>Suíço, todos contra todos ou mata-mata</small>
                  </span>
                </button>
                <button onClick={() => setLeague('')} title="Um grupo de amigos com tabela própria, que dura semanas">
                  <span>
                    <strong>📅 Liga entre amigos</strong>
                    <small>Tabela que dura semanas; joguem quando der</small>
                  </span>
                </button>
                {p.byId && (
                  <button onClick={() => setRank(true)} title="Ranking da partida rápida e o seu perfil">
                    <span>
                      <strong>🏅 Ranking e perfil</strong>
                      <small>Pontos da partida rápida e suas partidas online</small>
                    </span>
                  </button>
                )}
                {p.onHistory && (
                  <button onClick={p.onHistory} title="Reveja suas partidas jogada a jogada">
                    <span>
                      <strong>📜 Histórico</strong>
                      <small>Reveja partidas e veja estatísticas por deck e líder</small>
                    </span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      <details className="panel lp-cam" open={p.mode === 'fisico'} key={p.mode}>
        <summary>
          <h2>📷 Sua câmera{p.mode === 'virtual' ? ' (opcional)' : ''}</h2>
        </summary>
        {camera}
      </details>


      {camWiz && <CameraWizard stream={p.preview} onClose={() => setCamWiz(false)} />}
      {collection && <CollectionView decks={p.decks} session={p.session ?? null} onClose={() => setCollection(false)} />}
      {rank && p.byId && <RankingView byId={p.byId} onClose={() => setRank(false)} />}
      {league !== null && <LeagueView session={p.session ?? null} initialCode={league} byId={p.byId} onClose={() => setLeague(null)} />}
      {tourney !== null && (
        <TourneyView
          myName={p.name}
          initialCode={tourney}
          ready={ready}
          notReadyText={notReady.replace(' para continuar.', ' na tela inicial.')}
          onPlay={(room, host) => {
            setTourney(null)
            hit('tourney', ux())
            if (host) (p.onHost ?? (() => p.onCreate()))(room)
            else p.onJoin(room)
          }}
          onClose={() => setTourney(null)}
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
        {APP_NAME} é um projeto de fãs, sem ligação com a Bandai. One Piece Card Game e suas cartas pertencem aos seus donos.
        <nav className="lp-legal" aria-label="Páginas legais">
          <PrivacyLink />
          <TermsLink />
        </nav>
      </footer>
    </div>
  )
}

/** Liga/desliga os avisos do sistema (sua vez, ataque, oponente entrou…) quando o app está em segundo plano. */
function NotifToggle() {
  const [on, setOn] = useState(notifOn())
  if (!notifSupported()) return null
  const denied = Notification.permission === 'denied'
  return (
    <button
      className={`mini notif-toggle ${on ? 'on' : ''}`}
      title={denied ? 'Os avisos estão bloqueados no navegador: libere nas configurações do site.' : 'Aviso no celular/PC quando for sua vez, quando atacarem você ou quando o oponente entrar (com o app aberto em segundo plano).'}
      disabled={denied}
      onClick={async () => {
        if (on) {
          setNotif(false)
          setOn(false)
        } else setOn(await askNotif(true))
      }}
    >
      {denied ? '🔕 Avisos bloqueados' : on ? '🔔 Avisos ligados' : '🔕 Ligar avisos'}
    </button>
  )
}
