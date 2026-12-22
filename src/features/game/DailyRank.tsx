import { useEffect, useState } from 'react'
import { dailyNumber, type DailyRanking, type DailyRankRow } from '../../../shared/daily'
import { accountAvailable, loadSession } from '../account/account'
import { UserAvatar } from '../profile/Avatar'
import type { DailyLog } from './daily'
import { fetchDailyRank } from './dailySync'
import './daily.css'

const MEDAL = ['🥇', '🥈', '🥉']

/** Ranking do desafio do dia: menos tentativas primeiro, entre amigos ou geral, de hoje ou de ontem. */
export function DailyRank() {
  const user = loadSession()?.user
  const [today] = useState(() => dailyNumber(Date.now()))
  const [friends, setFriends] = useState(!!user)
  const [n, setN] = useState(today)
  const [r, setR] = useState<DailyRanking | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!accountAvailable) return
    let on = true
    setR(null)
    setErr(null)
    fetchDailyRank(n, friends).then(
      (x) => on && setR(x),
      (e: Error) => on && setErr(e.message),
    )
    return () => void (on = false)
  }, [n, friends])
  if (!accountAvailable) return <p className="muted">O ranking funciona no site publicado, com login.</p>
  const row = (x: DailyRankRow) => (
    <tr key={x.user} className={x.user === user ? 'me' : ''}>
      <td>{MEDAL[x.pos - 1] ?? x.pos}</td>
      <td>
        <span className="rk-user" translate="no">
          <UserAvatar user={x.user} size={26} /> {x.user}
        </span>
      </td>
      <td>
        <b>{x.tries}</b>
      </td>
      <td>{x.hint ? '💡 Sim' : 'Não'}</td>
    </tr>
  )
  return (
    <div className="dy-rank">
      <div className="row">
        {user && (
          <div className="seg">
            <button className={friends ? 'on' : ''} onClick={() => setFriends(true)}>
              Amigos
            </button>
            <button className={friends ? '' : 'on'} onClick={() => setFriends(false)}>
              Geral
            </button>
          </div>
        )}
        {today > 1 && (
          <div className="seg">
            <button className={n === today ? 'on' : ''} onClick={() => setN(today)}>
              Hoje
            </button>
            <button className={n === today ? '' : 'on'} onClick={() => setN(today - 1)}>
              Ontem
            </button>
          </div>
        )}
      </div>
      {err && <p className="error small">{err}</p>}
      {!r && !err && <p className="muted small">Carregando…</p>}
      {r && !r.list.length && <p className="muted small">{friends ? 'Nenhum amigo resolveu este desafio ainda.' : 'Ninguém resolveu este desafio ainda.'}</p>}
      {r && r.list.length > 0 && (
        <table className="stats-table rank-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Jogador</th>
              <th>Tentativas</th>
              <th>Dica</th>
            </tr>
          </thead>
          <tbody>
            {r.list.map(row)}
            {r.me && !r.list.some((x) => x.user === r.me!.user) && row(r.me)}
          </tbody>
        </table>
      )}
      <p className="muted small">
        Menos tentativas ficam na frente, e quem usou dica vem depois de quem não usou. Empatados dividem a posição. Só entra quem joga com login e não viu a solução.
      </p>
    </div>
  )
}

/** Por que esta vitória não entrou no ranking (com login, só depois que o servidor responde). */
export function RankNote({ log }: { log: DailyLog }) {
  if (!accountAvailable || !log.solved || (loadSession() && log.ranked !== false)) return null
  return (
    <p className="muted small">
      {loadSession() ? 'Esta vitória não entrou no ranking: ela precisa ser jogada com login e com internet, do começo ao fim.' : 'Entre na sua conta antes de jogar para guardar a sequência e entrar no ranking.'}
    </p>
  )
}
