import { useEffect, useState } from 'react'
import type { Card } from '../lib/cards'
import { accountAvailable, fetchProfile, fetchRanking, loadSession, type Profile, type RankRow } from '../lib/account'

const fmt = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const pct = (w: number, l: number) => (w + l ? Math.round((w / (w + l)) * 100) : 0)

/** Ranking da partida rápida e perfil (com login) com o histórico de partidas online. */
export function RankingView({ byId, onClose }: { byId: Map<string, Card>; onClose: () => void }) {
  const session = loadSession()
  const [tab, setTab] = useState<'rank' | 'me'>('rank')
  const [list, setList] = useState<RankRow[] | null>(null)
  const [who, setWho] = useState<string | null>(null)
  const [prof, setProf] = useState<Profile | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!accountAvailable) return
    fetchRanking().then(setList, (e: Error) => setErr(e.message))
  }, [])
  const shown = tab === 'me' ? session?.user : who
  useEffect(() => {
    setProf(null)
    if (!shown || !accountAvailable) return
    fetchProfile(shown).then(setProf, () => setProf({ user: shown, points: 0, wins: 0, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] }))
  }, [shown])
  const name = (id: string) => (id ? (byId.get(id)?.name ?? id) : '?')
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog history rank" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>🏅 {tab === 'rank' && !who ? 'Ranking da partida rápida' : 'Perfil'}</strong>
          <div className="seg">
            <button className={tab === 'rank' ? 'on' : ''} onClick={() => (setTab('rank'), setWho(null))}>
              🏅 Ranking
            </button>
            <button className={tab === 'me' ? 'on' : ''} onClick={() => setTab('me')}>
              👤 Meu perfil
            </button>
          </div>
          <button onClick={onClose}>Fechar</button>
        </div>
        {!accountAvailable && <p className="muted">O ranking funciona no site publicado, com login.</p>}
        {err && <p className="tn-err">{err}</p>}
        {accountAvailable && tab === 'me' && !session && <p className="muted">Entre na sua conta (na tela inicial) para ter um perfil. Partidas online com login entram no seu histórico, e as da ⚡ Partida rápida contam pontos no ranking.</p>}
        {accountAvailable && tab === 'rank' && !who && (
          <>
            <p className="muted small">Só a ⚡ Partida rápida conta, para quem está com login: vitória +3 pontos, derrota −1. Clique num jogador para ver o perfil.</p>
            {list && !list.length && <p className="muted">Ninguém no ranking ainda. Jogue uma Partida rápida com login para aparecer aqui.</p>}
            {list && list.length > 0 && (
              <table className="stats-table rank-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Jogador</th>
                    <th>Pontos</th>
                    <th>V</th>
                    <th>D</th>
                    <th>Vitórias</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r, i) => (
                    <tr key={r.user} className={r.user === session?.user ? 'me' : ''} onClick={() => setWho(r.user)}>
                      <td>{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</td>
                      <td>{r.user}</td>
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
          </>
        )}
        {shown && (tab === 'me' || who) && (
          <div className="profile">
            {who && tab === 'rank' && (
              <button className="small-btn" onClick={() => setWho(null)}>
                ← Ranking
              </button>
            )}
            {!prof && <p className="muted">Carregando…</p>}
            {prof && (
              <>
                <div className="prof-head">
                  <span className="prof-avatar">{prof.user.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{prof.user}</strong>
                    <div className="muted small">
                      {prof.wins + prof.losses} partidas online · {pct(prof.wins, prof.losses)}% de vitórias
                    </div>
                  </div>
                </div>
                <div className="prof-stats">
                  <span>
                    <b>{prof.points}</b>pontos no ranking
                  </span>
                  <span>
                    <b>
                      {prof.rankedWins}–{prof.rankedLosses}
                    </b>
                    na partida rápida
                  </span>
                  <span>
                    <b>
                      {prof.wins}–{prof.losses}
                    </b>
                    em todas online
                  </span>
                </div>
                <h3>Últimas partidas</h3>
                {!prof.recent.length && <p className="muted">Nenhuma partida online com login ainda.</p>}
                <div className="hist-list">
                  {prof.recent.map((m, i) => (
                    <div key={i} className={`hist-item ${m.won ? 'win' : 'loss'}`}>
                      <span className="hist-res">{m.won ? '🏆 Vitória' : 'Derrota'}</span>
                      <span>
                        {name(m.leader)} × {name(m.oppLeader)} {m.opp ? <span className="muted">contra {m.opp}</span> : null}
                      </span>
                      <span className="muted small">
                        {m.quick ? '⚡ rápida · ' : ''}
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
      </div>
    </div>
  )
}
