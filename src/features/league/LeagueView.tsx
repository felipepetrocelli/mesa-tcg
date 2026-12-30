import { GAME_NAMES, gameTag, toGame, type GameId } from '../../../shared/games'
import { G, PLAYABLE } from '../../games'
import { GAME, setGame } from '../../games/current'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import './league.css'
import { useCallback, useEffect, useState } from 'react'
import { LEAGUE_PER_PAIR, LEAGUE_WEEKS, leagueTable, LOSS_POINTS, pairGames, WIN_POINTS, type League, type LeagueSummary } from '../../../shared/league'
import { accountAvailable, call, type Session } from '../account/account'
import type { Card } from '../decks/cards'
import { LOCALE, pick, tr } from '../../i18n'

const DAY = 86400_000
const fmt = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
function endText(ends: number) {
  const left = ends - Date.now()
  if (left <= 0) return `Terminou em ${new Date(ends).toLocaleDateString(LOCALE)}`
  return left < DAY ? 'Termina em menos de 1 dia' : `Termina em ${plural(Math.ceil(left / DAY), 'dia', 'dias')}`
}
/** O jogo da liga, quando não é o que está aberto no app. */
const gameNote = (g?: GameId) => (toGame(g) === GAME ? '' : ` · ${GAME_NAMES[toGame(g)]}`)
const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

/** Pergunta antes de uma ação que muda a tabela de todo mundo. */
type Ask = { text: string; yes: string; run: () => Promise<unknown>; /** Segunda resposta possível. */ alt?: { yes: string; run: () => Promise<unknown> } }

/** Liga entre amigos: criar, entrar, ver a tabela e registrar derrotas de partidas sem o app. */
export function LeagueView({ session, initialCode, byId, onClose }: { session: Session | null; initialCode: string; byId?: Map<string, Card>; onClose: () => void }) {
  const [list, setList] = useState<LeagueSummary[] | null>(null)
  const [league, setLeague] = useState<League | null>(null)
  const [code, setCode] = useState(cleanCode(initialCode))
  const [name, setName] = useState('')
  const [weeks, setWeeks] = useState(4)
  const [perPair, setPerPair] = useState(3)
  const [bestOf, setBestOf] = useState<1 | 3>(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [friends, setFriends] = useState<string[]>([])

  const api = useCallback(
    <T,>(path: string, method = 'GET', data?: unknown) => call<T>(`/api/leagues${path}`, { method, token: session?.token, body: data === undefined ? undefined : JSON.stringify(data) }),
    [session],
  )
  /** Roda um pedido por vez e mostra o erro na janela. */
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setErr(null)
    setMsg(null)
    setAsk(null)
    await fn().catch((e: Error) => setErr(e.message))
    setBusy(false)
  }
  const loadList = useCallback(() => api<{ leagues: LeagueSummary[] }>('').then((r) => setList(r.leagues)), [api])
  useEffect(() => {
    if (!session || !accountAvailable) return
    loadList().catch((e: Error) => setErr(e.message))
    call<{ friends: { user: string }[] }>('/api/friends', { token: session.token }).then((r) => setFriends(r.friends.map((f) => f.user)), () => {})
    // Link de convite de uma liga em que já estou: abre direto nela.
    const c = cleanCode(initialCode)
    if (c) api<{ league: League }>(`/${c}`).then((r) => setLeague(r.league), () => {})
  }, [session, api, loadList, initialCode])

  const show = (p: Promise<{ league: League }>) => p.then((r) => setLeague(r.league))
  const back = () => {
    setLeague(null)
    setCode('')
    return loadList()
  }
  const close = () => {
    const url = new URL(location.href)
    if (url.searchParams.has('liga')) {
      url.searchParams.delete('liga')
      history.replaceState(null, '', url)
    }
    onClose()
  }

  return (
    <Dialog className="league" icon="calendar" title={league ? league.name : 'Liga entre amigos'} onClose={close}>
        {err && <p className="tn-err" role="alert">{err}</p>}
        {msg && <p className="small">{msg}</p>}
        {ask && (
          <div className="lg-ask">
            <span>{ask.text}</span>
            <button className="primary" disabled={busy} onClick={() => void run(ask.run)}>
              {ask.yes}
            </button>
            {ask.alt && (
              <button className="primary" disabled={busy} onClick={() => void run(ask.alt!.run)}>
                {ask.alt.yes}
              </button>
            )}
            <button onClick={() => setAsk(null)}>Cancelar</button>
          </div>
        )}
        {!accountAvailable ? (
          <p className="muted">A liga funciona no site publicado, com login.</p>
        ) : !session ? (
          <p className="muted">Entre na sua conta, na tela inicial, para criar uma liga ou entrar em uma{code ? `. Depois, use o código ${code}` : ''}.</p>
        ) : league ? (
          <>
          {toGame(league.game) !== GAME && (
            <p className="lg-ask">
              <span>Esta liga é de {GAME_NAMES[toGame(league.game)]}: só contam partidas desse jogo.</span>
              <button className="primary" onClick={() => setGame(toGame(league.game), { liga: league.code })}>Mudar para {GAME_NAMES[toGame(league.game)]}</button>
            </p>
          )}
          <LeagueTable
            l={league}
            me={session.user}
            byId={byId}
            busy={busy}
            friends={friends}
            onBack={() => void run(back)}
            onRefresh={() => void run(() => show(api(`/${league.code}`)))}
            onInvite={(to) =>
              void run(async () => {
                const r = await api<{ sent: number }>(`/${league.code}/invite`, 'POST', { to })
                setMsg(r.sent ? `Convite enviado para ${to}.` : `${to} não tem avisos ligados neste momento. Mande o link da liga.`)
              })
            }
            onMsg={setMsg}
            onLoss={(to) => {
              const send = (bo3?: 0 | 1) => () => show(api(`/${league.code}/loss`, 'POST', { to, bo3 }))
              if (league.bestOf === 3)
                return setAsk({ text: `Qual foi o placar da melhor de 3 que você perdeu para ${to}? Use só para séries que não terminaram pelo app.`, yes: 'Perdi por 2 × 1', run: send(1), alt: { yes: 'Perdi por 2 × 0', run: send(0) } })
              setAsk({ text: `Confirmar que você perdeu uma partida para ${to}? Use só para partidas que não terminaram pelo app.`, yes: 'Sim, perdi', run: send() })
            }}
            onRemoveGame={(g) => setAsk({ text: `Tirar da tabela a vitória de ${g.winner} contra ${g.loser}?`, yes: 'Tirar partida', run: () => show(api(`/${league.code}/games/${g.id}`, 'DELETE')) })}
            onKick={(u) =>
              setAsk({ text: `Tirar ${u} da liga? As partidas de ${u} saem da tabela de todos.`, yes: 'Tirar da liga', run: () => api(`/${league.code}/members?u=${encodeURIComponent(u)}`, 'DELETE').then(() => show(api(`/${league.code}`))) })
            }
            onLeave={() => setAsk({ text: 'Sair da liga? Suas partidas saem da tabela de todos.', yes: 'Sair da liga', run: () => api(`/${league.code}/members`, 'DELETE').then(back) })}
            onDelete={() => setAsk({ text: `Apagar a liga "${league.name}" para todos? Não dá para desfazer.`, yes: 'Apagar liga', run: () => api(`/${league.code}`, 'DELETE').then(back) })}
          />
          </>
        ) : (
          <>
            {list && list.length > 0 && (
              <>
                <h3>Minhas ligas</h3>
                <ul className="lg-list">
                  {list.map((x) => (
                    <li key={x.code}>
                      <button disabled={busy} onClick={() => void run(() => show(api(`/${x.code}`)))}>
                        <strong>{x.name}</strong>
                        <span className="muted small">
                          {plural(x.members, 'participante', 'participantes')} · {endText(x.ends)}{gameNote(x.game)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="lg-start">
              <form
                className="panel"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(() => show(api('', 'POST', { name, weeks, perPair, bestOf, ...gameTag(GAME) })))
                }}
              >
                <h3>Criar uma liga</h3>
                {PLAYABLE.length > 1 && <p className="muted small">Só contam partidas de {G.short}, o jogo que você escolheu na tela inicial.</p>}
                <label>
                  Nome da liga
                  <input value={name} maxLength={40} placeholder="Ex.: Liga de janeiro" onChange={(e) => setName(e.target.value)} />
                </label>
                <label>
                  Duração
                  <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
                    {LEAGUE_WEEKS.map((w) => (
                      <option key={w} value={w}>
                        {w} semanas
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Cada confronto
                  <select value={bestOf} onChange={(e) => setBestOf(Number(e.target.value) as 1 | 3)}>
                    <option value={1}>Partida única</option>
                    <option value={3}>Melhor de 3</option>
                  </select>
                </label>
                <label>
                  {bestOf === 3 ? 'Séries que contam entre cada dupla' : 'Partidas que contam entre cada dupla'}
                  <select value={perPair} onChange={(e) => setPerPair(Number(e.target.value))}>
                    {LEAGUE_PER_PAIR.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                {bestOf === 3 && <p className="muted small">Só conta a melhor de 3 terminada: na sala, marquem “Jogar melhor de 3” ou proponham durante a partida.</p>}
                <button className="primary" disabled={busy || !name.trim()}>
                  Criar liga
                </button>
              </form>
              <form
                className="panel"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(() => show(api(`/${code}/join`, 'POST')))
                }}
              >
                <h3>Entrar com código</h3>
                <label>
                  Código da liga
                  <input value={code} placeholder="6 letras ou números" onChange={(e) => setCode(cleanCode(e.target.value))} />
                </label>
                <button className={initialCode ? 'primary' : ''} disabled={busy || code.length !== 6}>
                  Entrar na liga
                </button>
              </form>
            </div>
            <p className="muted small">
              Cada um joga quando puder até o fim do prazo. Vitória vale {WIN_POINTS} pontos e derrota vale {LOSS_POINTS}. As partidas online entre participantes com login entram sozinhas na tabela.
            </p>
          </>
        )}
    </Dialog>
  )
}

function LeagueTable({
  l,
  me,
  byId,
  busy,
  friends,
  onBack,
  onRefresh,
  onInvite,
  onMsg,
  onLoss,
  onRemoveGame,
  onKick,
  onLeave,
  onDelete,
}: {
  l: League
  me: string
  byId?: Map<string, Card>
  busy: boolean
  friends: string[]
  onBack: () => void
  onRefresh: () => void
  onInvite: (to: string) => void
  onMsg: (m: string) => void
  onLoss: (to: string) => void
  onRemoveGame: (g: League['games'][number]) => void
  onKick: (user: string) => void
  onLeave: () => void
  onDelete: () => void
}) {
  const over = l.ends <= Date.now()
  const three = l.bestOf === 3
  const rows = leagueTable(l)
  const champs = rows.filter((r) => r.pos === 1 && r.wins > 0).map((r) => r.user)
  const owner = l.owner === me
  const toInvite = friends.filter((f) => !l.members.includes(f))
  const leader = (id: string) => byId?.get(id)?.name ?? id
  const share = async () => {
    const url = new URL(location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('liga', l.code)
    const text = tr(`Entre na liga "${l.name}" no Playmat Live`)
    // Celular: abre o compartilhar do aparelho. Se a pessoa fechar, não copia nada.
    if (navigator.share) return void (await navigator.share({ title: 'Playmat Live', text, url: url.toString() }).catch(() => {}))
    await navigator.clipboard.writeText(`${text}: ${url}`).then(
      () => onMsg('Link copiado.'),
      () => onMsg(`Mande este link: ${url}`),
    )
  }
  return (
    <>
      <div className="lg-meta">
        <button className="small-btn" disabled={busy} onClick={onBack}>
          <Icon name="back" size={15} /> Minhas ligas
        </button>
        <span className="lg-chip">{endText(l.ends)}</span>
        <span className="lg-chip">Até {three ? plural(l.perPair, 'série', 'séries') : plural(l.perPair, 'partida', 'partidas')} por dupla</span>
        {three && <span className="lg-chip">Melhor de 3</span>}
        <button className="small-btn" disabled={busy} onClick={onRefresh}>
          Atualizar
        </button>
      </div>
      {over && champs.length > 0 && (
        <div className="lg-champ">
          <Icon name="trophy" size={18} /> {champs.length > 1 ? 'Empate no primeiro lugar' : 'Quem venceu a liga'}: <strong>{champs.join(', ')}</strong>
        </div>
      )}
      {!over && (
        <div className="lg-invite">
          <button className="primary" onClick={() => void share()}>
            Convidar por link
          </button>
          <span className="small">
            Código: <code>{l.code}</code>
          </span>
          {toInvite.length > 0 && (
            <select value="" disabled={busy} aria-label="Convidar um amigo da lista" onChange={(e) => onInvite(e.target.value)}>
              <option value="">Avisar um amigo da lista…</option>
              {toInvite.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          )}
        </div>
      )}
      <table className="stats-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Jogador</th>
            <th>Pontos</th>
            <th title="Vitórias">{pick('V', 'W')}</th>
            <th title="Derrotas">{pick('D', 'L')}</th>
            <th>Contra você</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const played = pairGames(l, me, r.user)
            return (
              <tr key={r.user} className={r.user === me ? 'me' : ''}>
                <td>{r.pos}</td>
                <td className="lg-user">
                  {r.user}
                  {r.user === l.owner && <span className="muted small"> (cuida da liga)</span>}
                </td>
                <td>
                  <b>{r.points}</b>
                </td>
                <td>{r.wins}</td>
                <td>{r.losses}</td>
                <td>{r.user === me ? '' : `${played} de ${l.perPair}`}</td>
                <td>
                  {r.user !== me && !over && played < l.perPair && (
                    <button className="mini" disabled={busy} title={`Registrar que você perdeu para ${r.user} numa partida fora do app`} onClick={() => onLoss(r.user)}>
                      Perdi
                    </button>
                  )}{' '}
                  {owner && r.user !== me && (
                    <button className="mini" disabled={busy} title={`Tirar ${r.user} da liga`} aria-label={`Tirar ${r.user} da liga`} onClick={() => onKick(r.user)}>
                      <Icon name="close" size={15} />
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!over && (
        <p className="muted small">
          {three && <span>Só conta a melhor de 3 terminada: na sala, marquem “Jogar melhor de 3” ou proponham durante a partida. </span>}
          Partidas online pelo app, com os dois na conta, entram sozinhas. Jogou pessoalmente? Quem perdeu toca em “Perdi” na linha de quem venceu. Vitória vale {WIN_POINTS} pontos e derrota vale {LOSS_POINTS}. No empate, conta mais vitórias e depois o confronto direto.
        </p>
      )}
      <h3>Últimas partidas</h3>
      {!l.games.length && <p className="muted small">Nenhuma partida ainda.</p>}
      <ul className="lg-games">
        {l.games.map((g) => (
          <li key={g.id}>
            <span className="small">
              <b>{g.winner}</b> {pick('venceu', 'beat')} {g.loser}{g.loserWins != null && <b> 2 × {g.loserWins}</b>}
              <span className="muted">
                {(g.leader || g.oppLeader) && ` · ${leader(g.oppLeader) || 'cartas físicas'} × ${leader(g.leader) || 'cartas físicas'}`}
                {g.turns > 0 && ` · ${plural(g.turns, 'turno', 'turnos')}`}
                {g.manual && ' · fora do app'} · {fmt(g.at)}
              </span>
            </span>
            {(owner || g.winner === me) && (
              <button className="mini" disabled={busy} title="Registrada por engano? Tirar da tabela" aria-label="Tirar esta partida da tabela" onClick={() => onRemoveGame(g)}>
                <Icon name="close" size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="lg-foot">
        <button className="small-btn" disabled={busy} onClick={onLeave}>
          Sair da liga
        </button>
        {owner && (
          <button className="small-btn" disabled={busy} onClick={onDelete}>
            Apagar liga
          </button>
        )}
      </div>
    </>
  )
}
