import { G } from '../../games'
import { GAME, ONE_PIECE } from '../../games/current'
import { useEffect, useMemo, useState } from 'react'
import { gamesOf, MIN_GAMES, rankMeta, rateOf, summarizeMeta, worstFoes, type LeaderMeta, type MetaPeriod, type MetaRow } from '../../../shared/meta'
import { pick } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { accountAvailable, call } from '../account/account'
import { cardTag, loadCatalog, type Card } from '../decks/cards'
import { colorPt } from '../decks/cardText'
import { DIGITAL_ON } from '../../shared/digital'
import './meta.css'

const pct = (r: { wins: number; losses: number }) => Math.round(rateOf(r) * 100)
const PERIODS: { id: MetaPeriod; label: string }[] = [
  { id: '30', label: '30 dias' },
  { id: '90', label: '90 dias' },
  { id: 'all', label: 'Desde o começo' },
]

function Bar({ rate }: { rate: number }) {
  return (
    <span className="stats-bar" aria-hidden="true">
      <span style={{ width: `${rate}%` }} className={rate >= 50 ? 'good' : 'bad'} />
    </span>
  )
}

/** Meta do app: os Líderes que mais vencem nas partidas online daqui e contra quais eles perdem. */
export function MetaView({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState<MetaPeriod>('30')
  const [rows, setRows] = useState<MetaRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    if (!accountAvailable) return
    let on = true
    setRows(null)
    setErr(null)
    call<{ rows: MetaRow[] }>(`/api/meta?days=${period}&game=${GAME}`).then(
      (r) => on && setRows(r.rows),
      (e: Error) => on && setErr(e.message),
    )
    return () => void (on = false)
  }, [period])
  // No modo de cartas físicas a tela inicial ainda não baixou o catálogo.
  const [byId, setById] = useState(new Map<string, Card>())
  useEffect(() => void loadCatalog().then((all) => setById(new Map(all.map((c) => [c.id, c]))), () => {}), [])
  const { ranked, few } = useMemo(() => rankMeta(summarizeMeta(rows ?? [])), [rows])
  const total = rows?.reduce((n, r) => n + r[2], 0) ?? 0
  const name = (id: string) => byId.get(id)?.name ?? id
  const item = (l: LeaderMeta, pos?: number) => {
    const card = byId.get(l.id)
    const worst = worstFoes(l)
    const rate = pct(l)
    return (
      <li key={l.id} className={open === l.id ? 'open' : ''}>
        <button className="mt-row" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
          {pos && <b className="mt-pos">{pos}</b>}
          <span className="mt-img" data-card-id={l.id}>
            <CardImg id={l.id} alt="" card={card} />
          </span>
          <span className="mt-who">
            <strong translate="no">{name(l.id)}</strong>
            <span className="muted small">
              {card && (
                <>
                  <span translate="no">{cardTag(l.id, card)}</span> · {ONE_PIECE ? card.colors.map(colorPt).join('/') : card.category}
                </>
              )}
            </span>
          </span>
          <span className="mt-rate">
            {gamesOf(l) > 0 && (
              <span>
                <Bar rate={rate} /> <b>{rate}%</b>
              </span>
            )}
            <span className="muted small">
              {gamesOf(l) + l.mirror} {gamesOf(l) + l.mirror === 1 ? 'partida' : 'partidas'}
            </span>
          </span>
          <Icon name="next" size={16} />
        </button>
        {worst.length > 0 && open !== l.id && (
          <p className="mt-worst small">
            <span className="muted">Perde mais para:</span>{' '}
            {worst.map((f) => (
              <span key={f.id} className="mt-foe" data-card-id={f.id}>
                <span translate="no">{name(f.id)}</span> <b>{pct(f)}%</b>
              </span>
            ))}
          </p>
        )}
        {open === l.id && (
          <div className="mt-more">
            {l.foes.length > 0 && (
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Contra</th>
                    <th>{pick('V', 'W')}</th>
                    <th>{pick('D', 'L')}</th>
                    <th>Vitórias</th>
                  </tr>
                </thead>
                <tbody>
                  {l.foes.map((f) => (
                    <tr key={f.id}>
                      <td data-card-id={f.id}>
                        <span translate="no">{name(f.id)}</span> {byId.has(f.id) && <span className="muted small" translate="no">{cardTag(f.id, byId.get(f.id))}</span>}
                      </td>
                      <td>{f.wins}</td>
                      <td>{f.losses}</td>
                      <td className="mt-cell">
                        <Bar rate={pct(f)} /> {pct(f)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {l.mirror > 0 && <p className="muted small">Partidas contra {ONE_PIECE ? 'o mesmo Líder' : 'o mesmo deck'}: {l.mirror}. Elas não entram na taxa de vitória.</p>}
          </div>
        )}
      </li>
    )
  }
  return (
    <Dialog className="meta" icon="trend" title="Meta do app" onClose={onClose} actions={<Tabs value={period} onChange={(p) => (setPeriod(p), setOpen(null))} items={PERIODS} />}>
      {!accountAvailable && <p className="muted">O meta do app funciona no site publicado.</p>}
      {err && <p className="error">{err}</p>}
      {accountAvailable && !rows && !err && <p className="muted">Carregando…</p>}
      {rows && (
        <>
          <p className="muted small">
            {!ONE_PIECE
              ? `Quanto cada deck de ${G.short} vence nas partidas online do app, pela carta que representa o deck. Contam as partidas entre dois jogadores com login, quando quem perdeu envia o resultado.`
              : DIGITAL_ON
              ? 'Quanto cada Líder vence nas partidas online do app. Contam as partidas entre dois jogadores com login, quando quem perdeu envia o resultado. Partidas contra o robô não entram.'
              : 'Quanto cada Líder vence nas partidas online do app. Contam as partidas entre dois jogadores com login, quando quem perdeu envia o resultado.'}
          </p>
          {total === 0 ? (
            <div className="no-items">
              <Icon name="trend" size={34} />
              <strong>Ainda não há partidas para mostrar</strong>
              <p className="muted small">Entre na sua conta e jogue online contra outro jogador com login: cada partida terminada aparece aqui.</p>
            </div>
          ) : (
            <>
              {ranked.length > 0 && (
                <>
                  <h3>Os que mais vencem</h3>
                  <ol className="mt-list">{ranked.map((l, i) => item(l, i + 1))}</ol>
                </>
              )}
              {few.length > 0 && (
                <>
                  <h3>Ainda com poucas partidas</h3>
                  <p className="muted small">Com menos de {MIN_GAMES} partidas a taxa muda muito de um jogo para o outro, então {ONE_PIECE ? 'estes Líderes' : 'estes decks'} ficam sem posição.</p>
                  <ul className="mt-list">{few.map((l) => item(l))}</ul>
                </>
              )}
              <p className="muted small">Clique em um {ONE_PIECE ? 'Líder' : 'deck'} para ver a taxa contra cada adversário.</p>
            </>
          )}
        </>
      )}
    </Dialog>
  )
}
