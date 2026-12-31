import { G, gameOf, has, PLAYABLE } from '../../games'
import { GAME, ONE_PIECE } from '../../games/current'
import { Dialog } from '../../shared/Dialog'
import { Tabs } from '../../shared/Tabs'
import { LOCALE, pick } from '../../i18n'
import { useEffect, useState } from 'react'
import { Icon } from '../../shared/Icon'
import { ACHIEVEMENTS } from '../../../shared/goals'
import { loadCatalog, type Card } from '../decks/cards'
import { DailyRank } from '../game/DailyRank'
import { SafetyDialog } from '../online/PlayerSafety'
import type { Target } from '../online/safety'
import { Avatar, UserAvatar } from './Avatar'
import { Matchups } from './Matchups'
import { myAvatar, useMyLook } from './look'
import { accountAvailable, fetchPending, fetchProfile, fetchRanking, loadSession, type Champ, type PendingResults, type Profile, type RankRow } from '../account/account'
import { DIGITAL_ON } from '../../shared/digital'

/** O jogo escolhido tem ranking? */
const RANKED = has('ranking')
const fmt = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const pct = (w: number, l: number) => (w + l ? Math.round((w / (w + l)) * 100) : 0)
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** "2026-12" → "dezembro de 2026". */
const seasonName = (s: string) => (/^\d{4}-\d{2}$/.test(s) ? `${MESES[Number(s.slice(5)) - 1]} de ${s.slice(0, 4)}` : s)

/** Ranking da partida rápida e perfil (com login) com o histórico de partidas online. */
export function RankingView({ byId, start = 'rank', onShare, onClose }: { byId: Map<string, Card>; /** Aba em que abre. */ start?: 'rank' | 'me'; /** Abre a janela do perfil público. */ onShare?: () => void; onClose: () => void }) {
  const session = loadSession()
  const look = useMyLook()
  const [target, setTarget] = useState<Target | null>(null)
  const [told, setTold] = useState('')
  const [tab, setTab] = useState<'rank' | 'daily' | 'me'>(RANKED ? start : 'me')
  const [list, setList] = useState<RankRow[] | null>(null)
  const [mode, setMode] = useState<'season' | 'all'>('season')
  const [cur, setCur] = useState('')
  const [champs, setChamps] = useState<Champ[]>([])
  const [who, setWho] = useState<string | null>(null)
  const [prof, setProf] = useState<Profile | null>(null)
  const [mine, setMine] = useState<PendingResults['mine']>([])
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!accountAvailable) return
    setList(null)
    fetchRanking(mode === 'all' ? 'all' : undefined).then(
      (r) => {
        setList(r.list)
        setCur(r.current)
        setChamps(r.champions)
      },
      (e: Error) => setErr(e.message),
    )
  }, [mode])
  useEffect(() => setTold(''), [who, tab])
  const shown = tab === 'me' ? session?.user : who
  useEffect(() => {
    setProf(null)
    if (!shown || !accountAvailable) return
    fetchProfile(shown).then(setProf, () => setProf({ user: shown, points: 0, wins: 0, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] }))
  }, [shown])
  // Meu perfil: vitórias que ainda esperam o oponente confirmar.
  useEffect(() => {
    const s = loadSession()
    if (tab === 'me' && s && accountAvailable) fetchPending(s).then((r) => setMine(r.mine.filter((m) => m.state === 'open')), () => {})
  }, [tab])
  // No modo de cartas físicas a tela inicial ainda não baixou o catálogo.
  const [names, setNames] = useState(byId)
  useEffect(() => {
    if (byId.size) setNames(byId)
    else loadCatalog().then((l) => setNames(new Map(l.map((c) => [c.id, c]))), () => {})
  }, [byId])
  const name = (id: string) => (id ? (names.get(id)?.name ?? (gameOf(id) === G ? id : gameOf(id).short)) : '?')
  /** Pontos e temporada são de um jogo só: o escolhido. */
  const pts = prof && (ONE_PIECE ? { points: prof.points, rankedWins: prof.rankedWins, rankedLosses: prof.rankedLosses, season: prof.season, sPoints: prof.sPoints, sWins: prof.sWins, sLosses: prof.sLosses } : { points: 0, rankedWins: 0, rankedLosses: 0, ...prof.games?.[GAME] })
  const leads = Object.entries(prof?.leaders ?? {}).filter(([id]) => gameOf(id) === G)
  return (
    <Dialog
      className="history rank"
      icon="medal"
      title={DIGITAL_ON && tab === 'daily' ? 'Ranking do desafio do dia' : tab === 'rank' && !who ? 'Ranking da partida rápida' : 'Perfil'}
      onClose={onClose}
      actions={
        <Tabs
          value={tab}
          onChange={(id) => (setTab(id), id !== 'me' && setWho(null))}
          items={[
            ...(RANKED ? [{ id: 'rank' as const, label: 'Ranking', icon: 'medal' as const }] : []),
            ...(DIGITAL_ON ? [{ id: 'daily' as const, label: 'Desafio', icon: 'puzzle' as const }] : []),
            { id: 'me', label: 'Meu perfil', icon: 'user' },
          ]}
        />
      }
    >
        {DIGITAL_ON && tab === 'daily' && <DailyRank />}
        {!accountAvailable && tab !== 'daily' && <p className="muted">O ranking funciona no site publicado, com login.</p>}
        {err && <p className="tn-err">{err}</p>}
        {accountAvailable && tab === 'me' && !session && <div className="no-items">
            <Icon name="user" size={34} />
            <strong>Entre na sua conta para ter um perfil</strong>
            <p className="muted small">Partidas online com login entram no seu histórico, e as da Partida rápida contam pontos no ranking.</p>
          </div>}
        {accountAvailable && tab === 'rank' && !who && (
          <>
            <Tabs
              className="rank-mode"
              value={mode}
              onChange={setMode}
              items={[
                { id: 'season', label: `Temporada ${cur ? `(${seasonName(cur)})` : ''}`, icon: 'calendar' },
                { id: 'all', label: 'Geral', icon: 'globe' },
              ]}
            />
            <p className="muted small">
              {PLAYABLE.length > 1 && <>{`Ranking de ${G.short}. `}</>}Só a Partida rápida entre dois jogadores com login conta: vitória +3 pontos, derrota −1, quando os dois resultados batem. {mode === 'season' ? 'A temporada zera no dia 1º de cada mês; o top 3 vira campeão do mês.' : 'O geral soma tudo desde o começo.'} Clique num jogador para ver o perfil.
            </p>
            {list && !list.length && <div className="no-items">
                <Icon name="medal" size={34} />
                <strong>Ninguém no ranking ainda</strong>
                <p className="muted small">Jogue uma Partida rápida com login para aparecer aqui.</p>
              </div>}
            {list && list.length > 0 && (
              <table className="stats-table rank-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Jogador</th>
                    <th>Pontos</th>
                    <th>{pick('V', 'W')}</th>
                    <th>{pick('D', 'L')}</th>
                    <th>Vitórias</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r, i) => (
                    <tr key={r.user} className={r.user === session?.user ? 'me' : ''} onClick={() => setWho(r.user)}>
                      <td>{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</td>
                      <td>
                        <span className="rk-user"><UserAvatar user={r.user} size={26} /> {r.user}</span>
                      </td>
                      <td>
                        <b>{r.points}</b>
                      </td>
                      <td>{r.wins}</td>
                      <td>{r.losses}</td>
                      <td>{pct(r.wins, r.losses)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {!list && !err && <p className="muted">Carregando…</p>}
            {champs.length > 0 && (
              <>
                <h3>Campeões das temporadas</h3>
                <div className="champs">
                  {champs.map((c) => (
                    <div key={c.season} className="champ-row">
                      <span className="champ-season">{seasonName(c.season)}</span>
                      {c.top.map((r, i) => (
                        <span key={r.user} className="champ-user" onClick={() => setWho(r.user)}>
                          {['🥇', '🥈', '🥉'][i]} {r.user} <span className="muted small">({r.points})</span>
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {shown && (tab === 'me' || who) && (
          <div className="profile">
            {told && <p className="small" role="status">{told}</p>}
            {who && tab === 'rank' && (
              <button className="small-btn" onClick={() => setWho(null)}>
                <Icon name="back" size={15} /> Ranking
              </button>
            )}
            {!prof && <p className="muted">Carregando…</p>}
            {prof && pts && (
              <>
                <div className="prof-head">
                  {tab === 'me' ? <Avatar name={prof.user} avatar={myAvatar(look)} size={56} /> : <UserAvatar user={prof.user} size={56} />}
                  <div>
                    <strong>{prof.user}</strong>
                    <div className="muted small">
                      {prof.wins + prof.losses} partidas online · {pct(prof.wins, prof.losses)}% de vitórias
                    </div>
                  </div>
                  {tab === 'me' && onShare && (
                    <button className="small-btn prof-report" onClick={onShare} title="Um link com seus decks, conquistas e números">
                      <Icon name="link" size={16} /> Compartilhar
                    </button>
                  )}
                  {prof.user !== session?.user && (
                    <button className="small-btn prof-report" onClick={() => setTarget({ acc: prof.user, name: prof.user })} title={`Denunciar ou bloquear ${prof.user}`}>
                      <Icon name="report" size={16} /> Denunciar
                    </button>
                  )}
                </div>
                {PLAYABLE.length > 1 && RANKED && <p className="muted small">Ranking de {G.short}</p>}
                <div className="prof-stats">
                  {RANKED && <><span>
                    <b>{pts.points}</b>pontos no ranking
                  </span>
                  <span>
                    <b>
                      {pts.rankedWins}–{pts.rankedLosses}
                    </b>
                    na partida rápida
                  </span></>}
                  <span>
                    <b>
                      {prof.wins}–{prof.losses}
                    </b>
                    em todas online
                  </span>
                </div>
                {RANKED && (() => {
                  const live = pts.season && pts.season === cur
                  return (
                    <div className="prof-stats">
                      <span>
                        <b>{live ? (pts.sPoints ?? 0) : 0}</b>pontos na temporada
                      </span>
                      <span>
                        <b>
                          {live ? (pts.sWins ?? 0) : 0}–{live ? (pts.sLosses ?? 0) : 0}
                        </b>
                        na temporada ({seasonName(cur || pts.season || '')})
                      </span>
                    </div>
                  )
                })()}
                {!!prof.medals?.length && (
                  <>
                    <h3>Conquistas</h3>
                    <div className="prof-medals">
                      {ACHIEVEMENTS.filter((a) => prof.medals!.includes(a.id)).map((a) => (
                        <span key={a.id} title={a.text}>
                          {a.icon} {a.name}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {leads.length > 0 && has('matchups') && (
                  <>
                    <h3>{ONE_PIECE ? 'Por líder' : 'Por carta do deck'}</h3>
                    <table className="stats-table">
                      <thead>
                        <tr>
                          <th>{ONE_PIECE ? 'Líder' : 'Carta do deck'}</th>
                          <th>{pick('V', 'W')}</th>
                          <th>{pick('D', 'L')}</th>
                          <th>Vitórias</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leads
                          .sort((a, b) => b[1].w + b[1].l - (a[1].w + a[1].l))
                          .map(([id, r]) => (
                            <tr key={id}>
                              <td data-card-id={id}>{name(id)}</td>
                              <td>{r.w}</td>
                              <td>{r.l}</td>
                              <td>{pct(r.w, r.l)}%</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </>
                )}
                {tab === 'me' && session && has('matchups') && <Matchups session={session} />}
                {tab === 'me' && mine.length > 0 && (
                  <>
                    <h3>Esperando confirmação</h3>
                    {mine.map((m) => (
                      <p key={m.id} className="muted small">
                        Partida rápida contra <b>{m.opp}</b> ({fmt(m.at)}): os pontos entram quando o resultado dos dois bater, em até 7 dias.
                      </p>
                    ))}
                  </>
                )}
                <h3>Últimas partidas</h3>
                {!prof.recent.length && <p className="muted">Nenhuma partida online com login ainda.</p>}
                <div className="hist-list">
                  {prof.recent.map((m, i) => (
                    <div key={i} className={`hist-item ${m.won ? 'win' : 'loss'}`}>
                      <span className="hist-res">{m.won ? 'Vitória' : 'Derrota'}</span>
                      <span>
                        {name(m.leader)} × {name(m.oppLeader)} {m.opp ? <span className="muted">contra {m.opp}</span> : null}
                      </span>
                      <span className="muted small">
                        {m.quick ? 'rápida · ' : ''}
                        {m.turns ? `${m.turns} turnos · ` : ''}
                        {fmt(m.at)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {target && (
          <SafetyDialog
            target={target}
            onClose={() => setTarget(null)}
            onDone={(t) => {
              setTarget(null)
              setTold(t)
            }}
          />
        )}
    </Dialog>
  )
}
