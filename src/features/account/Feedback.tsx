import { LOCALE } from '../../i18n'
import { Icon } from '../../shared/Icon'
import { useEffect, useState } from 'react'
import { REASONS, suspendedUntil, type Reason, type SuspensionRow } from '../../../shared/reports'
import { BASE, call, loadSession } from './account'
import { loadCatalog } from '../decks/cards'
import { AdminDatabase } from './AdminDatabase'
import { AdminPhotos } from './AdminPhotos'
import { AdminReset } from './AdminReset'
import { AdminSuspensions, fetchSuspensions, SuspendForm } from './AdminSuspensions'

type Row = {
  id: string
  at: number
  kind: 'bug' | 'ideia' | 'denuncia'
  text: string
  contact: string
  info: string
  user: string | null
  done: boolean
  reported?: string | null
  report?: { reason: Reason; name: string; code: string; verified: boolean; browser?: string | null } | null
}

/** Denúncia na caixa do admin: quem, por quê, se o servidor confirmou o encontro e se a conta já está suspensa. */
function ReportInfo({ r, total, suspended }: { r: Row; total: number; suspended?: SuspensionRow }) {
  if (!r.report) return null
  return (
    <div className="fb-report">
      <b>{REASONS[r.report.reason] ?? r.report.reason}</b>
      <span>
        Denunciado: <b>{r.report.name}</b> {r.reported ? `(conta ${r.reported})` : '(sem conta)'}
        {total > 1 && <b className="fb-many"> · {total} denúncias contra essa conta</b>}
      </span>
      <span className="muted">
        {r.report.verified ? '✓ Partida confirmada pelo servidor' : '⚠ Não confirmado: sala por código, o nome veio do app dos jogadores'}
        {r.report.code && ` · sala ${r.report.code}`}
      </span>
      {suspended && <b className="fb-many">⛔ Conta suspensa {suspendedUntil(suspended.until)}</b>}
    </div>
  )
}

/** Dados técnicos enviados junto, para ajudar a reproduzir o bug. */
function autoInfo(where: string) {
  const ua = navigator.userAgent
  return `${where} · ${innerWidth}×${innerHeight} · ${location.protocol === 'file:' ? 'arquivo' : 'site'} · ${ua}`.slice(0, 600)
}

/** Botão "💬 Bugs e sugestões": qualquer jogador manda; quem cuida do app (admin) também lê as recebidas. */
export function FeedbackButton({ where, compact }: { where: string; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [photos, setPhotos] = useState(0)
  const news = unread + photos
  // Admin: número de mensagens novas e de fotos para conferir no botão (confere ao abrir a tela e a cada 5 minutos).
  useEffect(() => {
    const session = loadSession()
    if (!session || BASE === null || open) return
    const check = () =>
      call<{ unread: number; photos?: number }>('/api/feedback/unread', { token: session.token })
        .then((r) => {
          setUnread(r.unread)
          setPhotos(r.photos ?? 0)
        })
        .catch(() => {})
    void check()
    const t = setInterval(check, 5 * 60_000)
    return () => clearInterval(t)
  }, [open])
  return (
    <>
      <button className="fb-open" onClick={() => setOpen(true)} title={unread ? `${unread} mensagem(ns) nova(s) de jogadores` : photos ? 'Fotos de perfil para conferir' : 'Achou um bug ou tem uma ideia? Conte para a gente'}>
        {compact ? <Icon name="chat" /> : <><Icon name="chat" size={17} /> Bugs e sugestões</>}
        {news > 0 && <span className="fb-badge">{news > 99 ? '99+' : news}</span>}
      </button>
      {open && <FeedbackDialog where={where} onClose={() => setOpen(false)} start={unread ? 'inbox' : photos ? 'photos' : 'send'} />}
    </>
  )
}

type Tab = 'send' | 'inbox' | 'photos' | 'usage' | 'reset' | 'db' | 'suspended'

function FeedbackDialog({ where, onClose, start }: { where: string; onClose: () => void; start: Tab }) {
  const session = loadSession()
  const [tab, setTab] = useState<Tab>(start)
  const [admin, setAdmin] = useState(false)
  const [kind, setKind] = useState<'bug' | 'ideia'>('bug')
  const [text, setText] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!session || BASE === null) return
    call<{ admin?: boolean }>('/api/me', { token: session.token })
      .then((r) => {
        setAdmin(!!r.admin)
        if (!r.admin) setTab('send')
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await call('/api/feedback', {
        method: 'POST',
        token: session?.token,
        body: JSON.stringify({ kind, text, contact, info: autoInfo(where) }),
      })
      setText('')
      setMsg({ ok: true, text: 'Recebido, obrigado! Vamos olhar com carinho.' })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog fb-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>💬 Bugs e sugestões</strong>
          <button onClick={onClose} title="Fechar">
            ✕
          </button>
        </div>
        {admin && (
          <div className="fb-tabs">
            <button className={tab === 'send' ? 'primary' : ''} onClick={() => setTab('send')}>
              ✍ Escrever
            </button>
            <button className={tab === 'inbox' ? 'primary' : ''} onClick={() => setTab('inbox')}>
              📬 Recebidas
            </button>
            <button className={tab === 'suspended' ? 'primary' : ''} onClick={() => setTab('suspended')}>
              ⛔ Suspensos
            </button>
            <button className={tab === 'photos' ? 'primary' : ''} onClick={() => setTab('photos')}>
              🖼 Fotos
            </button>
            <button className={tab === 'usage' ? 'primary' : ''} onClick={() => setTab('usage')}>
              📈 Uso do app
            </button>
            <button className={tab === 'reset' ? 'primary' : ''} onClick={() => setTab('reset')}>
              🔑 Senhas
            </button>
            <button className={tab === 'db' ? 'primary' : ''} onClick={() => setTab('db')}>
              🗄 Banco de dados
            </button>
          </div>
        )}
        {tab === 'db' && admin && session ? (
          <AdminDatabase token={session.token} />
        ) : tab === 'suspended' && admin && session ? (
          <AdminSuspensions token={session.token} />
        ) : tab === 'photos' && admin && session ? (
          <AdminPhotos token={session.token} />
        ) : tab === 'reset' && admin && session ? (
          <AdminReset token={session.token} />
        ) : tab === 'usage' && admin && session ? (
          <Usage token={session.token} />
        ) : tab === 'inbox' && admin && session ? (
          <Inbox token={session.token} />
        ) : BASE === null ? (
          <p>Para mandar, abra o site publicado (o envio não funciona no arquivo baixado).</p>
        ) : (
          <>
            <div className="fb-kind">
              <label>
                <input type="radio" checked={kind === 'bug'} onChange={() => setKind('bug')} /> 🐞 Bug (algo deu errado)
              </label>
              <label>
                <input type="radio" checked={kind === 'ideia'} onChange={() => setKind('ideia')} /> 💡 Melhoria ou ideia
              </label>
            </div>
            <textarea
              className="fb-text"
              rows={6}
              maxLength={3000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={kind === 'bug' ? 'O que aconteceu? O que você fez antes? Qual carta ou tela?' : 'O que você gostaria de ver no Playmat Live?'}
            />
            <input
              className="fb-contact"
              maxLength={120}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Contato para resposta (opcional): Discord, Instagram, e-mail…"
            />
            <p className="small muted">
              {session ? `Enviado como ${session.user}. ` : ''}Junto vão a tela atual, o tamanho da janela e o navegador, para ajudar a achar o problema.
            </p>
            {msg && <p className={msg.ok ? 'fb-ok' : 'fb-err'}>{msg.text}</p>}
            <div className="row">
              <button className="primary fb-send" disabled={busy || text.trim().length < 5} onClick={() => void send()}>
                {busy ? 'Enviando…' : 'Enviar'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Inbox({ token }: { token: string }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const [suspended, setSuspended] = useState<SuspensionRow[]>([])
  /** Denúncia com o formulário de suspender aberto. */
  const [suspending, setSuspending] = useState<string | null>(null)

  const load = () =>
    call<{ list: Row[] }>('/api/feedback', { token })
      .then((r) => setRows(r.list))
      .catch((e: Error) => setErr(e.message))
  useEffect(() => {
    void load()
    fetchSuspensions(token)
      .then(setSuspended)
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const update = async (id: string, change: { done?: boolean; remove?: boolean }) => {
    try {
      await call('/api/feedback', { method: 'PUT', token, body: JSON.stringify({ id, ...change }) })
      setRows((rs) => (rs ?? []).flatMap((r) => (r.id !== id ? [r] : change.remove ? [] : [{ ...r, done: !!change.done }])))
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  if (err) return <p className="fb-err">{err}</p>
  if (!rows) return <p>Carregando…</p>
  const shown = rows.filter((r) => filter === 'all' || !r.done)
  return (
    <div className="fb-inbox">
      <div className="row small">
        <span>
          {rows.filter((r) => !r.done).length} em aberto · {rows.length} no total
        </span>
        <span className="spacer" />
        <label>
          <input type="checkbox" checked={filter === 'all'} onChange={(e) => setFilter(e.target.checked ? 'all' : 'open')} /> mostrar resolvidas
        </label>
        <button onClick={() => void load()}>↻</button>
      </div>
      {shown.length === 0 && <p className="muted">Nada por aqui.</p>}
      {shown.map((r) => (
        <div key={r.id} className={`fb-row${r.done ? ' done' : ''}`}>
          <div className="fb-meta">
            <b>{r.kind === 'denuncia' ? '🚩 Denúncia' : r.kind === 'bug' ? '🐞 Bug' : '💡 Ideia'}</b> · {new Date(r.at).toLocaleString(LOCALE)} · {r.user ?? 'sem conta'}
            {r.contact && <> · contato: {r.contact}</>}
          </div>
          <ReportInfo r={r} total={r.reported ? rows.filter((x) => x.reported === r.reported).length : 0} suspended={suspended.find((s) => s.user && s.user === r.reported)} />
          {r.text && <div className="fb-body">{r.text}</div>}
          {r.info && (
            <details className="small muted">
              <summary>detalhes técnicos</summary>
              {r.info}
            </details>
          )}
          {suspending === r.id && r.report && (
            <SuspendForm
              token={token}
              report={r.id}
              name={r.reported ?? r.report.name}
              initialReason={r.report.reason === 'outro' ? '' : REASONS[r.report.reason]}
              onCancel={() => setSuspending(null)}
              onDone={(list) => {
                setSuspended(list)
                setSuspending(null)
                setRows((rs) => (rs ?? []).map((x) => (x.id === r.id ? { ...x, done: true } : x)))
              }}
            />
          )}
          <div className="row">
            {r.report && (r.reported || r.report.browser) && suspending !== r.id && <button onClick={() => setSuspending(r.id)}>⛔ Suspender</button>}
            <button onClick={() => void update(r.id, { done: !r.done })}>{r.done ? '↩ Reabrir' : '✓ Resolvido'}</button>
            <button onClick={() => void update(r.id, { remove: true })}>🗑 Apagar</button>
          </div>
        </div>
      ))}
    </div>
  )
}

type DayStats = { users: number; ev: Record<string, number>; leaders: Record<string, number>; modes: Record<string, number> }

type UsageData = { online: number; days: { day: string; s: DayStats }[]; unique: { week: number; month: number } }

/** Painel do admin: visitas, partidas por tipo, líderes mais jogados e quem está online. */
function Usage({ token }: { token: string }) {
  const [data, setData] = useState<UsageData | null>(null)
  const [err, setErr] = useState('')
  const [names, setNames] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    call<UsageData>('/api/stats', { token })
      .then(setData)
      .catch((e: Error) => setErr(e.message))
    loadCatalog()
      .then((all) => setNames(new Map(all.map((c) => [c.id, c.name]))))
      .catch(() => {})
  }, [token])
  if (err) return <p className="fb-err">{err}</p>
  if (!data) return <p>Carregando…</p>
  const sum = (f: (s: DayStats) => number, n = 30) => data.days.slice(0, n).reduce((t, d) => t + f(d.s), 0)
  const games = (s: DayStats) => (s.ev.room ?? 0) + (s.ev.join ?? 0) + (s.ev.quick ?? 0)
  const leaders = new Map<string, number>()
  for (const d of data.days) for (const [k, v] of Object.entries(d.s.leaders)) leaders.set(k, (leaders.get(k) ?? 0) + v)
  const top = [...leaders].sort((a, b) => b[1] - a[1]).slice(0, 10)
  const fis = sum((s) => s.modes.fisico ?? 0)
  const vir = sum((s) => s.modes.virtual ?? 0)
  return (
    <div className="fb-inbox usage">
      <div className="usage-tiles">
        <div><b>{data.online}</b><span>online agora</span></div>
        <div><b>{data.unique.week}</b><span>jogadores únicos (7 dias)</span></div>
        <div><b>{sum(games, 7)}</b><span>salas online (7 dias)</span></div>
        <div><b>{sum((s) => (s.ev.bot ?? 0) + (s.ev.solo ?? 0), 7)}</b><span>treinos (7 dias)</span></div>
      </div>
      <p className="small muted">
        Últimos 30 dias: {data.unique.month} jogadores únicos · cartas físicas {fis} × deck virtual {vir}. Cada pessoa conta uma vez, mesmo em dois aparelhos com a mesma conta. Sem login, conta por navegador.
      </p>
      <table className="usage-table">
        <thead>
          <tr><th>Dia</th><th>Jogadores</th><th>Visitas</th><th>Salas online</th><th>Rápida</th><th>Robô</th><th>Solo</th><th>Torneio</th></tr>
        </thead>
        <tbody>
          {data.days.map(({ day, s }) => (
            <tr key={day}>
              <td>{day.split('-').reverse().slice(0, 2).join('/')}</td>
              <td>{s.users}</td>
              <td>{s.ev.visit ?? 0}</td>
              <td>{(s.ev.room ?? 0) + (s.ev.join ?? 0)}</td>
              <td>{s.ev.quick ?? 0}</td>
              <td>{s.ev.bot ?? 0}</td>
              <td>{s.ev.solo ?? 0}</td>
              <td>{s.ev.tourney ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!data.days.length && <p className="muted">Ainda sem dados. Os números começam a aparecer a partir de agora.</p>}
      {top.length > 0 && (
        <>
          <strong className="small">Líderes mais usados (30 dias)</strong>
          <ol className="usage-leaders">
            {top.map(([id, n]) => (
              <li key={id}>
                {names.get(id) ?? id} <span className="muted">({id})</span> · {n}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
