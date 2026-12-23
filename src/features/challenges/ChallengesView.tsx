import { useEffect, useState } from 'react'
import { CHALLENGE_CODE, type Challenge, type ChallengePlay, type ChallengeResult, type ChallengeSummary } from '../../../shared/challenge'
import { tr } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { accountAvailable, call, type Session } from '../account/account'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { LEVEL_NAME, type Level } from '../game/daily'
import { UserAvatar } from '../profile/Avatar'
import { ChallengeEditor } from './ChallengeEditor'
import { challengeUrl, getChallenge, listChallenges, removeChallenge, sendChallenge, settled } from './challenges'
import { isEmpty, loadDraft } from './draft'
import type { PuzzlePlay } from './FriendPuzzle'
import '../game/daily.css'
import './challenges.css'

/** Onde a janela está: a lista, a montagem ou um desafio (código). */
export type ChallengesAt = 'lista' | 'montar' | (string & {})

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
function playText(p: ChallengePlay): string {
  if (p.solved) return `Resolveu em ${plural(p.tries, 'tentativa', 'tentativas')}${p.hint ? ', com dica' : ''}`
  if (p.seen) return 'Viu a solução'
  return p.tries ? `Tentando (${plural(p.tries, 'tentativa', 'tentativas')})` : 'Ainda não jogou'
}
function myText(p: ChallengePlay): string {
  if (p.solved) return `Você resolveu em ${plural(p.tries, 'tentativa', 'tentativas')}${p.hint ? ', com dica' : ''}`
  if (p.seen) return 'Você viu a solução'
  return p.tries ? `Você já tentou ${plural(p.tries, 'vez', 'vezes')}` : 'Você ainda não jogou'
}
const Level = ({ n }: { n: number }) => <span className={`dy-level l${n}`}>{LEVEL_NAME[n as Level]}</span>

/** Desafios entre amigos: montar uma mesa, mandar e ver quem resolveu. */
export function ChallengesView({ session, decks, byId, at, setAt, onPlay, onClose }: { session: Session | null; decks: Deck[]; byId: Map<string, Card>; at: ChallengesAt; setAt: (at: ChallengesAt) => void; onPlay: (p: PuzzlePlay) => void; onClose: () => void }) {
  const [list, setList] = useState<ChallengeSummary[] | null>(null)
  const [c, setC] = useState<Challenge | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ask, setAsk] = useState(false)
  const code = CHALLENGE_CODE.test(at) ? at : null
  const open = code && c?.code === code ? c : null

  useEffect(() => {
    if (!accountAvailable || at === 'montar') return
    let on = true
    setErr(null)
    const fail = (e: Error) => on && setErr(e.message)
    // O resultado da partida que acabou de terminar chega antes do placar.
    if (code) void settled().then(() => getChallenge(code)).then((x) => on && setC(x), fail)
    else if (session) listChallenges().then((x) => on && setList(x), fail)
    return () => void (on = false)
  }, [at, code, session])

  const go = (to: ChallengesAt) => {
    setMsg(null)
    setErr(null)
    setAsk(false)
    setAt(to)
  }
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    setMsg(null)
    await f().catch((e: Error) => setErr(e.message))
    setBusy(false)
  }
  const share = async (x: Challenge) => {
    const url = challengeUrl(x.code)
    const text = `${tr('Montei uma jogada de One Piece Card Game. Você acha como vencer neste turno?')} "${x.title}"`
    // Celular: abre o compartilhar do aparelho. Se a pessoa fechar, não copia nada.
    if (navigator.share) return void (await navigator.share({ title: 'Playmat Live', text, url }).catch(() => {}))
    await navigator.clipboard.writeText(`${text}: ${url}`).then(
      () => setMsg('Link copiado.'),
      () => setMsg(`Mande este link: ${url}`),
    )
  }

  const title = at === 'montar' ? 'Montar um desafio' : open ? <span translate="no">{open.title}</span> : 'Desafios entre amigos'
  const loading = <p className="muted small">Carregando…</p>
  return (
    <Dialog className={`ch-dialog${at === 'montar' ? ' wide' : ''}`} icon="puzzle" title={title} onClose={onClose} stay={at === 'montar'}>
      {err && <p className="tn-err" role="alert">{err}</p>}
      {msg && <p className="small" role="status">{msg}</p>}
      {at === 'montar' ? (
        byId.size ? (
          <ChallengeEditor
            session={session}
            decks={decks}
            byId={byId}
            onTest={(board, name) => onPlay({ board, title: name, author: session?.user ?? '' })}
            onCreated={(x) => {
              setC(x)
              go(x.code)
              setMsg('Desafio criado! Agora mande para os amigos.')
            }}
            onBack={() => go('lista')}
          />
        ) : (
          <p className="muted small">Baixando as cartas…</p>
        )
      ) : code ? (
        <>
          <div className="row">
            <button className="small-btn" onClick={() => go('lista')}>
              <Icon name="back" size={15} /> Desafios
            </button>
          </div>
          {!open && !err && loading}
          {open && (
            <Details
              c={open}
              session={session}
              byId={byId}
              busy={busy}
              onPlay={() => onPlay({ board: open.board, title: open.title, author: open.author, code: open.code })}
              onShare={() => void share(open)}
              onSend={(to) =>
                run(async () => {
                  const r = await sendChallenge(open.code, to)
                  setC(r.challenge)
                  setMsg(!r.added ? 'Ninguém novo recebeu: só dá para mandar para amigos.' : `Mandado para ${plural(r.added, 'amigo', 'amigos')}.${r.pushed < r.added ? ' Quem não tem avisos ligados só vê ao abrir “Desafios entre amigos”: mande também o link.' : ''}`)
                })
              }
            />
          )}
          {open && (open.author === session?.user || open.me) && (
            <div className="row ch-foot">
              {ask ? (
                <>
                  <span className="small">{open.author === session?.user ? 'Apagar este desafio para todos? Não dá para desfazer.' : 'Tirar da sua lista? Suas tentativas saem do placar.'}</span>
                  <button className="primary" disabled={busy} onClick={() => void run(async () => (await removeChallenge(open.code), setC(null), go('lista')))}>
                    {open.author === session?.user ? 'Apagar desafio' : 'Tirar da lista'}
                  </button>
                  <button onClick={() => setAsk(false)}>Cancelar</button>
                </>
              ) : (
                <button className="small-btn" onClick={() => setAsk(true)}>
                  <Icon name="trash" size={15} /> {open.author === session?.user ? 'Apagar desafio' : 'Tirar da lista'}
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted small">Monte uma situação de jogo em que dá para vencer no turno e veja quem descobre a jogada, e em quantas tentativas.</p>
          <button className="primary" onClick={() => go('montar')}>
            <Icon name="plus" size={16} /> {isEmpty(loadDraft()) ? 'Montar um desafio' : 'Continuar montando'}
          </button>
          {!accountAvailable ? (
            <p className="muted small">Mandar e receber desafios funciona no site publicado, com login.</p>
          ) : !session ? (
            <p className="muted small">Entre na sua conta, na tela inicial, para mandar desafios e ver os que você recebeu.</p>
          ) : !list ? (
            !err && loading
          ) : (
            <Lists list={list} me={session.user} byId={byId} onOpen={go} />
          )}
        </>
      )}
    </Dialog>
  )
}

function Lists({ list, me, byId, onOpen }: { list: ChallengeSummary[]; me: string; byId: Map<string, Card>; onOpen: (code: string) => void }) {
  const mine = list.filter((x) => x.author === me)
  const got = list.filter((x) => x.author !== me)
  const todo = got.filter((x) => !x.me?.solved && !x.me?.seen)
  const done = got.filter((x) => x.me?.solved || x.me?.seen)
  const block = (title: string, l: ChallengeSummary[]) =>
    l.length > 0 && (
      <>
        <h3>{title}</h3>
        <ul className="ch-list">
          {l.map((x) => (
            <li key={x.code}>
              <button onClick={() => onOpen(x.code)}>
                <Leaders ids={x.leaders} byId={byId} />
                <span className="ch-line">
                  <strong translate="no">{x.title}</strong>
                  <span className="muted small">
                    {x.author === me ? (x.total ? `Resolvido por ${x.solved} de ${x.total}` : 'Ainda não mandado') : <>De {x.author}{x.me && ` · ${myText(x.me)}`}</>}
                  </span>
                </span>
                <Level n={x.level} />
              </button>
            </li>
          ))}
        </ul>
      </>
    )
  return (
    <>
      {block('Para você resolver', todo)}
      {block('Criados por você', mine)}
      {block('Já terminados', done)}
      {!list.length && <p className="muted small">Nenhum desafio ainda. Os que seus amigos mandarem aparecem aqui.</p>}
    </>
  )
}

const Leaders = ({ ids, byId }: { ids: string[]; byId: Map<string, Card> }) => (
  <span className="ch-leaders">
    {ids.map((l, i) => {
      const id = l.replace('*', '')
      return <CardImg key={i} id={id} alt={byId.get(id)?.name ?? id} card={byId.get(id)} />
    })}
  </span>
)

function Details({ c, session, byId, busy, onPlay, onShare, onSend }: { c: Challenge; session: Session | null; byId: Map<string, Card>; busy: boolean; onPlay: () => void; onShare: () => void; onSend: (to: string[]) => Promise<void> }) {
  const me = session?.user
  const mine = c.author === me
  const [friends, setFriends] = useState<string[] | null>(null)
  const [off, setOff] = useState<string[]>([])
  useEffect(() => {
    if (!mine || !session) return
    let on = true
    call<{ friends: { user: string }[] }>('/api/friends', { token: session.token }).then((r) => on && setFriends(r.friends.map((f) => f.user)), () => {})
    return () => void (on = false)
  }, [mine, session])
  const left = (friends ?? []).filter((f) => !c.results?.some((r) => r.user === f))
  const to = left.filter((f) => !off.includes(f))
  return (
    <>
      <div className="ch-top">
        <Leaders ids={[c.board.me.leader, c.board.opp.leader]} byId={byId} />
        <div className="ch-line">
          <Level n={c.board.level} />
          <span className="small">{mine ? 'Criado por você' : <>Criado por {c.author}</>}</span>
          {c.me && <span className="muted small">{myText(c.me)}</span>}
        </div>
      </div>
      <div className="row">
        <button className={mine ? '' : 'primary'} disabled={!byId.size} onClick={onPlay}>
          <Icon name="play" size={16} /> {mine ? 'Jogar' : c.me?.solved ? 'Jogar de novo' : 'Resolver'}
        </button>
        <button className={mine && !left.length ? 'primary' : ''} onClick={onShare}>
          <Icon name="link" size={16} /> Mandar o link
        </button>
      </div>
      {!me && <p className="muted small">Sem entrar na conta você joga, mas {c.author} não vê o seu resultado.</p>}
      {mine && left.length > 0 && (
        <section className="panel ch-send">
          <h3>Mandar para os amigos</h3>
          <div className="ch-friends">
            {left.map((f) => (
              <label key={f} translate="no">
                <input type="checkbox" checked={!off.includes(f)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== f) : [...off, f])} />
                <UserAvatar user={f} size={26} /> {f}
              </label>
            ))}
          </div>
          <button className="primary" disabled={busy || !to.length} onClick={() => void onSend(to)}>
            <Icon name="send" size={16} /> Mandar{to.length ? ` (${to.length})` : ''}
          </button>
        </section>
      )}
      {mine && friends?.length === 0 && <p className="muted small">Você ainda não tem amigos na lista. Adicione em “Jogar online”, ou mande o link.</p>}
      {c.results && c.results.length > 0 && <Board rows={c.results} me={me} />}
      {c.results && !c.results.length && mine && <p className="muted small">O placar aparece aqui quando alguém receber ou jogar.</p>}
    </>
  )
}

const Board = ({ rows, me }: { rows: ChallengeResult[]; me?: string }) => (
  <table className="stats-table">
    <thead>
      <tr>
        <th>Jogador</th>
        <th>Resultado</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((r) => (
        <tr key={r.user} className={r.user === me ? 'me' : ''}>
          <td>
            <span className="rk-user" translate="no">
              <UserAvatar user={r.user} size={26} /> {r.user}
            </span>
          </td>
          <td>
            {r.solved && <Icon name="check" size={16} />} {playText(r)}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
)
