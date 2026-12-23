import '../league/league.css'
import './group.css'
import { useCallback, useEffect, useState } from 'react'
import { canAddTourney, GROUP_PER_PAIR, groupTable, isStaff, type Group, type GroupInfo, type GroupInside, type GroupSummary, type GroupTourney } from '../../../shared/group'
import { LOSS_POINTS, WIN_POINTS } from '../../../shared/league'
import { LOCALE, pick, tr } from '../../i18n'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { accountAvailable, call, type Session } from '../account/account'
import type { Card } from '../decks/cards'
import { UserAvatar } from '../profile/Avatar'
import { champion, type Tourney } from '../tourney/tourney'
import { loadRemote } from '../tourney/tourneyStore'
import type { TourneyGroup } from '../tourney/TourneyView'
import { GroupChat } from './GroupChat'

const fmt = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
const monthName = (s: string) => {
  const m = new Date(`${s}-15T12:00:00`).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })
  return m[0].toUpperCase() + m.slice(1)
}
/** O aviso fica no alto da janela: aparece mesmo para quem rolou até o fim da lista. */
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })
const EMPTY: GroupInfo = { kind: 'grupo', name: '', about: '', place: '', link: '' }

/** Pergunta antes de uma ação que muda a página de todo mundo. */
type Ask = { text: string; yes: string; run: () => Promise<unknown> }
type Shown = { group: Group; admin: boolean }
type Tab = 'ranking' | 'recados' | 'torneios' | 'membros'

type Props = {
  session: Session | null
  initialCode: string
  byId?: Map<string, Card>
  /** O torneio está aberto por cima: ao fechar, a lista se atualiza. */
  covered: boolean
  /** Abre um torneio pelo código, ou ('' com `group`) a criação de um torneio do grupo. */
  onTourney: (code: string, group?: TourneyGroup, staff?: boolean) => void
  onClose: () => void
}

/** Grupos e lojas: criar, entrar e a página do grupo com ranking, recados, torneios e membros. */
export function GroupView({ session, initialCode, byId, covered, onTourney, onClose }: Props) {
  const [list, setList] = useState<GroupSummary[] | null>(null)
  const [cur, setCur] = useState<Shown | null>(null)
  const [tab, setTab] = useState<Tab>('ranking')
  const [code, setCode] = useState(cleanCode(initialCode))
  const [form, setForm] = useState<'new' | 'edit' | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [friends, setFriends] = useState<string[]>([])

  const api = useCallback(
    <T,>(path: string, method = 'GET', data?: unknown) => call<T>(`/api/groups${path}`, { method, token: session?.token, body: data === undefined ? undefined : JSON.stringify(data) }),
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
  const loadList = useCallback(async () => {
    if (session) setList((await api<{ groups: GroupSummary[] }>('')).groups)
  }, [api, session])
  const show = (p: Promise<Shown>) =>
    p.then((r) => {
      setCur(r)
      setForm(null)
    })
  useEffect(() => {
    if (!accountAvailable) return
    // Link de convite: mostra a apresentação do grupo, mesmo sem conta.
    const c = cleanCode(initialCode)
    if (c.length === 6) api<Shown>(`/${c}`).then(setCur, (e: Error) => setErr(e.message))
    if (!session) return
    loadList().catch((e: Error) => setErr(e.message))
    call<{ friends: { user: string }[] }>('/api/friends', { token: session.token }).then((r) => setFriends(r.friends.map((f) => f.user)), () => {})
  }, [session, api, loadList, initialCode])

  const g = cur?.group
  const unread = list?.find((x) => x.code === g?.code)?.unread ?? 0
  const readAll = () => setList((l) => l?.map((x) => (x.code === g?.code && x.unread ? { ...x, unread: 0 } : x)) ?? null)
  /** Mudança na página aberta, mantendo o mês escolhido no ranking. */
  const change = (path: string, method: string, data?: unknown) => show(api(`/${g!.code}${path}?season=${g!.inside?.season ?? ''}`, method, data))
  const back = () => {
    setCur(null)
    setForm(null)
    setCode('')
    setTab('ranking')
    return loadList()
  }
  const close = () => {
    const url = new URL(location.href)
    if (url.searchParams.has('grupo')) {
      url.searchParams.delete('grupo')
      history.replaceState(null, '', url)
    }
    onClose()
  }
  const share = async () => {
    if (!g) return
    const url = new URL(location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('grupo', g.code)
    const text = tr(`Entre no grupo "${g.name}" no Playmat Live`)
    // Celular: abre o compartilhar do aparelho. Se a pessoa fechar, não copia nada.
    if (navigator.share) return void (await navigator.share({ title: 'Playmat Live', text, url: url.toString() }).catch(() => {}))
    await navigator.clipboard.writeText(`${text}: ${url}`).then(
      () => setMsg('Link copiado.'),
      () => setMsg(`Mande este link: ${url}`),
    )
  }
  /** O torneio foi criado na janela dele: entra na lista do grupo e os membros são avisados, uma parte por vez. */
  const addTourney = (x: Group): TourneyGroup => ({
    name: x.name,
    add: async (t, starts) => {
      setCur(await api<Shown>(`/${x.code}/tourneys`, 'POST', { code: t, starts }))
      void (async () => {
        for (let page = 0, more = true; more && page < 20; page++) more = (await api<{ more: boolean }>(`/${x.code}/tourneys/${t}/notify?page=${page}`, 'POST')).more
      })().catch(() => {})
    },
  })
  const report = (x: Group) =>
    call('/api/feedback', { method: 'POST', token: session?.token, body: JSON.stringify({ kind: 'bug', text: `Denúncia de grupo: "${x.name}" (código ${x.code})` }) }).then(() => setMsg('Denúncia enviada. Quem cuida do app vai olhar.'))

  return (
    <Dialog className="league group" icon="friends" title={g ? <span translate="no">{g.name}</span> : 'Grupos e lojas'} onClose={close}>
      {err && <p ref={reveal} className="tn-err" role="alert">{err}</p>}
      {msg && <p ref={reveal} className="small" role="status">{msg}</p>}
      {ask && (
        <div ref={reveal} className="lg-ask">
          <span>{ask.text}</span>
          <button className="primary" disabled={busy} onClick={() => void run(ask.run)}>
            {ask.yes}
          </button>
          <button onClick={() => setAsk(null)}>Cancelar</button>
        </div>
      )}
      {!accountAvailable ? (
        <p className="muted">Os grupos funcionam no site publicado, com login.</p>
      ) : form ? (
        <InfoForm
          start={form === 'edit' && g ? g : EMPTY}
          isNew={form === 'new'}
          busy={busy}
          onSave={(info) => void run(() => form === 'edit' && g ? change('', 'PUT', info) : show(api('', 'POST', info)))}
          onCancel={() => setForm(null)}
        />
      ) : g ? (
        <>
          <div className="lg-meta">
            <button className="small-btn" disabled={busy} onClick={() => void run(back)}>
              <Icon name="back" size={15} /> Meus grupos
            </button>
            {g.inside && (
              <button className="small-btn" disabled={busy} onClick={() => void run(() => change('', 'GET'))}>
                <Icon name="refresh" size={15} /> Atualizar
              </button>
            )}
            {isStaff(g.me) && (
              <button className="small-btn" disabled={busy} onClick={() => setForm('edit')}>
                <Icon name="pencil" size={15} /> Editar página
              </button>
            )}
          </div>
          <Presentation g={g} />
          {g.inside ? (
            <>
              <div className="lg-invite">
                <button className={g.members === 1 ? 'primary' : ''} onClick={() => void share()}>
                  <Icon name="link" size={16} /> Convidar por link
                </button>
                <span className="small">
                  Código: <code>{g.code}</code>
                </span>
                <InviteFriend
                  friends={friends.filter((f) => !g.inside!.people.some((p) => p.user === f) && !g.inside!.out.includes(f))}
                  busy={busy}
                  onInvite={(to) =>
                    void run(async () => {
                      const r = await api<{ sent: number }>(`/${g.code}/invite`, 'POST', { to })
                      setMsg(r.sent ? `Convite enviado para ${to}.` : `${to} não tem avisos ligados neste momento. Mande o link do grupo.`)
                    })
                  }
                />
              </div>
              <Tabs
                items={[
                  { id: 'ranking', label: 'Ranking', icon: 'medal' },
                  { id: 'recados', label: unread ? `Recados (${unread > 99 ? '99+' : unread})` : 'Recados', icon: 'chat' },
                  { id: 'torneios', label: 'Torneios', icon: 'trophy' },
                  { id: 'membros', label: 'Membros', icon: 'friends' },
                ]}
                value={tab}
                onChange={setTab}
              />
              {tab === 'ranking' && (
                <Ranking
                  g={g.inside}
                  me={session!.user}
                  staff={isStaff(g.me)}
                  byId={byId}
                  busy={busy}
                  onSeason={(s) => void run(() => show(api(`/${g.code}?season=${s}`)))}
                  onLoss={(to) => setAsk({ text: `Confirmar que você perdeu uma partida para ${to}? Use só para partidas que não terminaram pelo app.`, yes: 'Sim, perdi', run: () => change('/loss', 'POST', { to }) })}
                  onRemoveGame={(x) => setAsk({ text: `Tirar do ranking a vitória de ${x.winner} contra ${x.loser}?`, yes: 'Tirar partida', run: () => change(`/games/${x.id}`, 'DELETE') })}
                />
              )}
              {tab === 'recados' && <GroupChat key={g.code} code={g.code} me={session!.user} staff={isStaff(g.me)} paused={covered} api={api} onSeen={readAll} />}
              {tab === 'torneios' && (
                <Tourneys
                  g={g}
                  me={session!.user}
                  covered={covered}
                  busy={busy}
                  onOpen={(t) => onTourney(t, undefined, isStaff(g.me))}
                  onCreate={() => onTourney('', addTourney(g))}
                  onRemove={(t) => setAsk({ text: `Tirar o torneio "${t.name}" da página? Ele continua existindo pelo código ${t.code}.`, yes: 'Tirar da página', run: () => change(`/tourneys/${t.code}`, 'DELETE') })}
                />
              )}
              {tab === 'membros' && (
                <Members
                  g={g}
                  me={session!.user}
                  busy={busy}
                  onRole={(user, role) => {
                    const go = () => change('/role', 'POST', { user, role })
                    if (role === 'fora') setAsk({ text: `Tirar ${user} do grupo? As partidas e os recados de ${user} saem da página e a pessoa não consegue voltar pelo código.`, yes: 'Tirar do grupo', run: go })
                    else if (role === 'ajudante') setAsk({ text: `Tornar ${user} ajudante? Ajudantes editam a página, marcam torneios, apagam recados e tiram membros.`, yes: 'Tornar ajudante', run: go })
                    else void run(go)
                  }}
                />
              )}
              <div className="lg-foot">
                <button className="small-btn" disabled={busy} onClick={() => setAsk({ text: 'Sair do grupo? Suas partidas e seus recados saem dele.', yes: 'Sair do grupo', run: () => api(`/${g.code}/leave`, 'POST').then(back) })}>
                  Sair do grupo
                </button>
                {g.me !== 'dono' && (
                  <button className="small-btn" disabled={busy} onClick={() => setAsk({ text: 'Denunciar este grupo para quem cuida do app?', yes: 'Denunciar', run: () => report(g) })}>
                    <Icon name="report" size={15} /> Denunciar grupo
                  </button>
                )}
              </div>
            </>
          ) : !session ? (
            <p className="gr-empty">Para entrar no grupo, feche esta janela, entre na sua conta ou crie uma na tela inicial e abra o link de novo.</p>
          ) : g.me === 'fora' ? (
            <p className="gr-empty">Você foi tirado deste grupo. Só quem cuida dele pode deixar você voltar.</p>
          ) : (
            <>
              <div className="gr-row">
                <button className="primary" disabled={busy} onClick={() => void run(() => show(api(`/${g.code}/join`, 'POST')))}>
                  Entrar no grupo
                </button>
                <button className="small-btn" disabled={busy} onClick={() => setAsk({ text: 'Denunciar este grupo para quem cuida do app?', yes: 'Denunciar', run: () => report(g) })}>
                  <Icon name="report" size={15} /> Denunciar grupo
                </button>
              </div>
              <p className="muted small">Os membros veem o seu nome de conta e as suas partidas contra eles.</p>
            </>
          )}
          {(g.me === 'dono' || cur.admin) && (
            <div className="gr-row">
              <button className="small-btn" disabled={busy} onClick={() => setAsk({ text: `Apagar o grupo "${g.name}" para todos? Não dá para desfazer.`, yes: 'Apagar grupo', run: () => api(`/${g.code}`, 'DELETE').then(back) })}>
                <Icon name="trash" size={15} /> Apagar grupo
              </button>
            </div>
          )}
        </>
      ) : !session ? (
        <p className="muted">Entre na sua conta, na tela inicial, para criar um grupo ou entrar em um.</p>
      ) : (
        <>
          {list && list.length > 0 && (
            <>
              <h3>Meus grupos</h3>
              <ul className="lg-list">
                {list.map((x) => (
                  <li key={x.code}>
                    <button disabled={busy} onClick={() => void run(() => show(api(`/${x.code}`)))}>
                      <strong translate="no">{x.name}</strong>
                      <span className="muted small">
                        {x.kind === 'loja' ? 'Loja' : 'Grupo de amigos'} · {plural(x.members, 'membro', 'membros')}
                      </span>
                      {x.unread > 0 && (
                        <span className="gr-unread" title="Recados novos" aria-label={plural(x.unread, 'recado novo', 'recados novos')}>
                          {x.unread > 99 ? '99+' : x.unread}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="lg-start">
            <section className="panel">
              <h3>Criar uma página</h3>
              <p className="muted small">Para o seu grupo de amigos ou para a sua loja: os membros entram pelo link, as partidas entre eles viram um ranking do mês e os torneios ficam num lugar só.</p>
              <button className={initialCode ? '' : 'primary'} disabled={busy} onClick={() => setForm('new')}>
                Criar grupo ou loja
              </button>
            </section>
            <form
              className="panel"
              onSubmit={(e) => {
                e.preventDefault()
                void run(() => show(api(`/${code}`)))
              }}
            >
              <h3>Entrar com código</h3>
              <label>
                Código do grupo
                <input value={code} placeholder="6 letras ou números" onChange={(e) => setCode(cleanCode(e.target.value))} />
              </label>
              <button disabled={busy || code.length !== 6}>Ver grupo</button>
            </form>
          </div>
        </>
      )}
    </Dialog>
  )
}

function Presentation({ g }: { g: Group }) {
  return (
    <div className="gr-card">
      {g.about && (
        <p className="gr-about" translate="no">
          {g.about}
        </p>
      )}
      <div className="gr-facts small">
        <span className="lg-chip">{g.kind === 'loja' ? 'Loja' : 'Grupo de amigos'}</span>
        <span>
          <Icon name="friends" size={16} /> {plural(g.members, 'membro', 'membros')}
        </span>
        {g.place && (
          <span>
            <Icon name="home" size={16} /> <span translate="no">{g.place}</span>
          </span>
        )}
        {g.link && (
          <a href={g.link} target="_blank" rel="noopener noreferrer nofollow" translate="no">
            <Icon name="link" size={16} /> {g.link.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
          </a>
        )}
      </div>
    </div>
  )
}

function InviteFriend({ friends, busy, onInvite }: { friends: string[]; busy: boolean; onInvite: (to: string) => void }) {
  if (!friends.length) return null
  return (
    <select value="" disabled={busy} aria-label="Convidar um amigo da lista" onChange={(e) => onInvite(e.target.value)}>
      <option value="">Avisar um amigo da lista…</option>
      {friends.map((f) => (
        <option key={f}>{f}</option>
      ))}
    </select>
  )
}

function InfoForm({ start, isNew, busy, onSave, onCancel }: { start: GroupInfo; isNew: boolean; busy: boolean; onSave: (i: GroupInfo) => void; onCancel: () => void }) {
  const [i, setI] = useState<GroupInfo>({ kind: start.kind, name: start.name, about: start.about, place: start.place, link: start.link })
  const set = (x: Partial<GroupInfo>) => setI((cur) => ({ ...cur, ...x }))
  return (
    <form
      className="gr-form"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(i)
      }}
    >
      <Tabs
        items={[
          { id: 'grupo', label: 'Grupo de amigos', icon: 'friends' },
          { id: 'loja', label: 'Loja', icon: 'home' },
        ]}
        value={i.kind}
        onChange={(kind) => set({ kind })}
      />
      <p className="muted small">{i.kind === 'loja' ? 'Só você e os ajudantes marcam torneios.' : 'Qualquer membro pode marcar torneios.'}</p>
      <label>
        Nome
        <input value={i.name} maxLength={40} placeholder={i.kind === 'loja' ? 'Ex.: Loja do Porto' : 'Ex.: Bando de sexta'} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label>
        Descrição (opcional)
        <textarea value={i.about} maxLength={400} rows={3} placeholder="Ex.: jogamos toda sexta às 19h" onChange={(e) => set({ about: e.target.value })} />
      </label>
      <label>
        Cidade ou endereço (opcional)
        <input value={i.place} maxLength={80} onChange={(e) => set({ place: e.target.value })} />
      </label>
      <label>
        Link (opcional)
        <input value={i.link} maxLength={200} inputMode="url" placeholder="Ex.: instagram.com/sualoja" onChange={(e) => set({ link: e.target.value })} />
      </label>
      <p className="muted small">Quem tiver o link ou o código vê estas informações. O ranking, os recados, os torneios e a lista de membros são só para quem entrar.</p>
      <div className="gr-row">
        <button className="primary" disabled={busy || !i.name.trim()}>
          {isNew ? 'Criar página' : 'Salvar'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

type RankingProps = {
  g: GroupInside
  me: string
  staff: boolean
  byId?: Map<string, Card>
  busy: boolean
  onSeason: (s: string) => void
  onLoss: (to: string) => void
  onRemoveGame: (x: GroupInside['games'][number]) => void
}
function Ranking({ g, me, staff, byId, busy, onSeason, onLoss, onRemoveGame }: RankingProps) {
  const rows = groupTable(g)
  const seasons = g.season === 'all' || g.seasons.includes(g.season) ? g.seasons : [g.season, ...g.seasons]
  const leader = (id: string) => byId?.get(id)?.name ?? (id || 'cartas físicas')
  const others = g.people.filter((p) => p.user !== me)
  return (
    <>
      <div className="gr-row">
        <select value={g.season} disabled={busy} aria-label="Período do ranking" onChange={(e) => onSeason(e.target.value)}>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {monthName(s)}
            </option>
          ))}
          <option value="all">Últimos 12 meses</option>
        </select>
        {others.length > 0 && (
          <select value="" disabled={busy} aria-label="Registrar uma derrota numa partida fora do app" onChange={(e) => onLoss(e.target.value)}>
            <option value="">Perdi fora do app para…</option>
            {others.map((p) => (
              <option key={p.user}>{p.user}</option>
            ))}
          </select>
        )}
      </div>
      {rows.length ? (
        <table className="stats-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Jogador</th>
              <th>Pontos</th>
              <th title="Vitórias">{pick('V', 'W')}</th>
              <th title="Derrotas">{pick('D', 'L')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user} className={r.user === me ? 'me' : ''}>
                <td>{r.pos}</td>
                <td className="lg-user" translate="no">
                  {r.user}
                </td>
                <td>
                  <b>{r.points}</b>
                </td>
                <td>{r.wins}</td>
                <td>{r.losses}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="gr-empty">Nenhuma partida entre membros neste período.</p>
      )}
      <p className="muted small">
        Partidas online entre membros, com os dois na conta, entram sozinhas, inclusive as de torneio. Jogou pessoalmente? Quem perdeu registra acima. Vitória vale {WIN_POINTS} pontos e derrota vale {LOSS_POINTS}. Contam até {GROUP_PER_PAIR} partidas por dupla em cada mês.
      </p>
      {g.games.length > 0 && (
        <>
          <h3>Últimas partidas</h3>
          <ul className="lg-games">
            {g.games.map((x) => (
              <li key={x.id}>
                <span className="small">
                  <b>{x.winner}</b> {pick('venceu', 'beat')} {x.loser}
                  <span className="muted">
                    {(x.leader || x.oppLeader) && ` · ${leader(x.oppLeader)} × ${leader(x.leader)}`}
                    {x.turns > 0 && ` · ${plural(x.turns, 'turno', 'turnos')}`}
                    {x.manual && ' · fora do app'} · {fmt(x.at)}
                  </span>
                </span>
                {(staff || x.winner === me) && (
                  <button className="mini" disabled={busy} title="Registrada por engano? Tirar do ranking" aria-label="Tirar esta partida do ranking" onClick={() => onRemoveGame(x)}>
                    <Icon name="close" size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

/** Em que pé está o torneio, numa linha. */
function tourneyState(t: Tourney, starts: number | null) {
  const champ = champion(t)
  if (champ !== null) return `1º lugar: ${t.players[champ]}`
  if (t.status === 'lobby') return `${starts ? `Começa em ${fmt(starts)}` : 'Esperando jogadores'} · ${plural(t.players.length, 'inscrito', 'inscritos')}`
  return `Rodada ${t.rounds.length} de ${t.maxRounds} · ${plural(t.players.length, 'jogador', 'jogadores')}`
}

type TourneysProps = { g: Group; me: string; covered: boolean; busy: boolean; onOpen: (code: string) => void; onCreate: () => void; onRemove: (t: GroupTourney) => void }
function Tourneys({ g, me, covered, busy, onOpen, onCreate, onRemove }: TourneysProps) {
  const [live, setLive] = useState<Record<string, Tourney | 'erro'>>({})
  const list = g.inside!.tourneys
  const codes = list.map((t) => t.code).join()
  useEffect(() => {
    if (covered || !codes) return
    let gone = false
    for (const c of codes.split(','))
      loadRemote(c).then(
        (r) => !gone && setLive((x) => ({ ...x, [c]: r.data })),
        () => !gone && setLive((x) => ({ ...x, [c]: x[c] ?? 'erro' })),
      )
    return () => {
      gone = true
    }
  }, [codes, covered])
  return (
    <>
      {canAddTourney(g) && (
        <button className="primary" disabled={busy} onClick={onCreate}>
          <Icon name="plus" size={16} /> Criar torneio
        </button>
      )}
      {!list.length && <p className="gr-empty">{canAddTourney(g) ? 'Nenhum torneio ainda.' : 'Nenhum torneio ainda. Quem cuida do grupo marca os torneios.'}</p>}
      <ul className="gr-list">
        {list.map((t) => {
          const x = live[t.code]
          return (
            <li key={t.code}>
              <span className="gr-main">
                <strong translate="no">{t.name}</strong>
                <span className="muted small">{x === undefined ? 'Carregando…' : x === 'erro' ? 'Não consegui carregar este torneio.' : tourneyState(x, t.starts)}</span>
              </span>
              <button disabled={busy} onClick={() => onOpen(t.code)}>
                {x !== undefined && x !== 'erro' && x.status === 'lobby' ? 'Participar' : 'Abrir'}
              </button>
              {(isStaff(g.me) || t.by === me) && (
                <button className="mini" disabled={busy} title="Tirar da página" aria-label={`Tirar o torneio ${t.name} da página`} onClick={() => onRemove(t)}>
                  <Icon name="close" size={15} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Members({ g, me, busy, onRole }: { g: Group; me: string; busy: boolean; onRole: (user: string, role: 'ajudante' | 'membro' | 'fora' | null) => void }) {
  const { people, out } = g.inside!
  return (
    <>
      <ul className="gr-list">
        {people.map((p) => (
          <li key={p.user}>
            <span className="gr-main">
              <span className="gr-who">
                <UserAvatar user={p.user} />
                <b translate="no">{p.user}</b>
                {p.role !== 'membro' && <span className="lg-chip">{p.role === 'dono' ? pick('Dono da página', 'Page owner') : 'Ajudante'}</span>}
              </span>
            </span>
            {g.me === 'dono' && p.user !== me && (
              <button className="small-btn" disabled={busy} onClick={() => onRole(p.user, p.role === 'ajudante' ? 'membro' : 'ajudante')}>
                {p.role === 'ajudante' ? 'Deixar de ser ajudante' : 'Tornar ajudante'}
              </button>
            )}
            {p.user !== me && (g.me === 'dono' || (g.me === 'ajudante' && p.role === 'membro')) && (
              <button className="mini" disabled={busy} title={`Tirar ${p.user} do grupo`} aria-label={`Tirar ${p.user} do grupo`} onClick={() => onRole(p.user, 'fora')}>
                <Icon name="close" size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {out.length > 0 && (
        <>
          <h3>Tirados do grupo</h3>
          <ul className="gr-list">
            {out.map((u) => (
              <li key={u}>
                <span className="gr-main" translate="no">
                  {u}
                </span>
                <button className="small-btn" disabled={busy} onClick={() => onRole(u, null)}>
                  Deixar voltar
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
