import { useEffect, useState } from 'react'
import { visibleAchievements } from '../../../shared/goals'
import type { PlayerDeck, PlayerPage } from '../../../shared/player'
import { LangButton } from '../../i18n/LangButton'
import { pick, tr } from '../../i18n'
import { gameOfCard } from '../../../shared/games'
import { G, gameOf } from '../../games'
import { CardImg } from '../../shared/CardImg'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { HoverPreview } from '../../shared/HoverPreview'
import { PrivacyLink, TermsLink } from '../../shared/LegalLinks'
import { Logo } from '../../shared/Logo'
import { APP_NAME } from '../../shared/brand'
import { fetchPlayer, loadSession } from '../account/account'
import { loadCatalog, type Card } from '../decks/cards'
import { deckSize, deckToCode, loadDecks, saveDecks } from '../decks/decks'
import { copyName } from '../decks/newCards'
import { SafetyDialog } from '../online/PlayerSafety'
import { Avatar } from './Avatar'
import '../goals/goals.css'
import { DIGITAL_ON } from '../../shared/digital'
import './player.css'

const pct = (w: number, l: number) => (w + l ? Math.round((w / (w + l)) * 100) : 0)
const TOP_LEADERS = 6

/** Página pública de um jogador (/j/nome). Abre sem o resto do app, para quem recebeu o link. */
export function PlayerView({ user }: { user: string }) {
  const [p, setP] = useState<PlayerPage | null>(null)
  const [err, setErr] = useState('')
  const [byId, setById] = useState<Map<string, Card>>(new Map())
  const [deck, setDeck] = useState<PlayerDeck | null>(null)
  const [report, setReport] = useState(false)
  const [told, setTold] = useState('')
  const mine = loadSession()?.user === user
  useEffect(() => {
    let on = true
    fetchPlayer(user).then(
      (r) => {
        if (!on) return
        setP(r)
        document.title = tr(`${r.user} no Playmat Live`)
      },
      (e: Error) => on && setErr(e.message),
    )
    // Só para os nomes das cartas: sem ele a página mostra o código.
    loadCatalog().then((l) => on && setById(new Map(l.map((c) => [c.id, c]))), () => {})
    return () => void (on = false)
  }, [user])
  const name = (id: string) => byId.get(id)?.name ?? id
  const leaders = Object.entries(p?.leaders ?? {}).sort((a, b) => b[1].w + b[1].l - (a[1].w + a[1].l))
  const onlyLeaders = leaders.every(([id]) => gameOfCard(id) === 'onepiece')
  const hasMedal = (id: string) => !!p?.medals.includes(id)
  const medalList = visibleAchievements(hasMedal, DIGITAL_ON)
  const medals = medalList.filter((a) => hasMedal(a.id))
  const games = p ? p.wins + p.losses : 0

  return (
    <div className="pp">
      <header className="pp-top">
        <a className="pp-home" href="/" aria-label={APP_NAME}>
          <Logo size={40} />
          <span className="brand" translate="no">
            Playmat <span>Live</span>
          </span>
        </a>
        <LangButton />
      </header>

      {err && (
        <main className="panel pp-none">
          <h1>{err === 'Perfil não encontrado.' ? 'Não achamos esse jogador' : 'Não deu para abrir o perfil'}</h1>
          <p className="muted">{err === 'Perfil não encontrado.' ? 'Confira o link. A conta pode ter sido apagada.' : err}</p>
          <a className="pp-btn primary" href="/">
            Ir para o Playmat Live
          </a>
        </main>
      )}
      {!p && !err && <p className="lazy-wait">Carregando…</p>}
      {p && (
        <main>
          {mine && (
            <p className="pp-mine">
              <span>Este é o seu perfil, como os outros veem.</span>
              <a className="pp-btn" href="/?perfil">
                Escolher os decks
              </a>
            </p>
          )}
          <section className="pp-hero">
            <Avatar name={p.user} avatar={p.avatar} size={84} />
            <div>
              <h1 translate="no">{p.user}</h1>
              <p>{games === 1 ? `1 partida online, ${pct(p.wins, p.losses)}% de vitórias` : games ? `${games} partidas online, ${pct(p.wins, p.losses)}% de vitórias` : 'Ainda não terminou partidas online'}</p>
            </div>
            {leaders[0] && (
              <div className="pp-fav" data-card-id={leaders[0][0]}>
                <CardImg id={leaders[0][0]} alt={name(leaders[0][0])} card={byId.get(leaders[0][0])} />
                <small>{gameOf(leaders[0][0]).id === 'onepiece' ? 'Líder mais usado' : 'Carta mais usada'}</small>
              </div>
            )}
          </section>

          {games > 0 && (
            <section className="pp-nums" aria-label="Números">
              <Num n={p.wins} text={p.wins === 1 ? 'vitória online' : 'vitórias online'} />
              <Num n={p.points} text="pontos no ranking" />
              <Num n={`${p.rankedWins}–${p.rankedLosses}`} text="na partida rápida" />
              <Num n={p.season.points} text="pontos neste mês" />
            </section>
          )}

          <section>
            <h2>Decks</h2>
            {!p.decks.length && <p className="muted">Nenhum deck no perfil por enquanto.</p>}
            <div className="pp-decks">
              {p.decks.map((d, i) => (
                <button key={i} className="pp-deck" onClick={() => setDeck(d)}>
                  <span className="pp-art">{d.leader && <CardImg id={d.leader} alt="" />}</span>
                  <span>
                    <strong translate="no">{d.name}</strong>
                    {d.leader && <small>{gameOf(d.leader).lead.label}: {name(d.leader)}</small>}
                    <small>{deckSize(d)} cartas</small>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2>
              Conquistas{' '}
              <span className="muted small">
                {medals.length} de {medalList.length}
              </span>
            </h2>
            {!medals.length && <p className="muted">Nenhuma conquista ainda.</p>}
            <ul className="medals">
              {medals.map((a) => (
                <li key={a.id} className="got">
                  <span className="goal-ico">{a.icon}</span>
                  <span className="goal-text">
                    <strong>{a.name}</strong>
                    <small>{a.text}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {leaders.length > 0 && (
            <section>
              <h2>{onlyLeaders ? 'Líderes mais usados' : 'Cartas mais usadas'}</h2>
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>{onlyLeaders ? 'Líder' : 'Carta do deck'}</th>
                    <th>{pick('V', 'W')}</th>
                    <th>{pick('D', 'L')}</th>
                    <th>Vitórias</th>
                  </tr>
                </thead>
                <tbody>
                  {leaders.slice(0, TOP_LEADERS).map(([id, r]) => (
                    <tr key={id}>
                      <td data-card-id={id}>{name(id)}</td>
                      <td>{r.w}</td>
                      <td>{r.l}</td>
                      <td>
                        <span className="stats-bar">
                          <span style={{ width: `${pct(r.w, r.l)}%` }} className={pct(r.w, r.l) >= 50 ? 'good' : 'bad'} />
                        </span>{' '}
                        {pct(r.w, r.l)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {!mine && (
            <section className="pp-cta">
              <div>
                <strong>{`Jogue ${G.name} à distância`}</strong>
                <p>{DIGITAL_ON && G.id === 'onepiece' ? 'Com suas cartas físicas na câmera ou com deck virtual. Grátis, direto no navegador.' : 'Com suas cartas físicas na câmera. Grátis, direto no navegador.'}</p>
              </div>
              <a className="pp-btn primary" href="/">
                Jogar no Playmat Live
              </a>
            </section>
          )}
          {told && <p className="small" role="status">{told}</p>}
          {!mine && (
            <button className="link-btn pp-report" onClick={() => setReport(true)}>
              Denunciar ou bloquear este jogador
            </button>
          )}
        </main>
      )}

      <footer className="lp-foot">
        <nav className="lp-legal" aria-label="Páginas legais">
          <PrivacyLink />
          <TermsLink />
        </nav>
      </footer>
      {p && deck && <DeckDialog deck={deck} from={p.user} mine={mine} byId={byId} onClose={() => setDeck(null)} />}
      {report && (
        <SafetyDialog
          target={{ acc: user, name: user }}
          onClose={() => setReport(false)}
          onDone={(t) => {
            setReport(false)
            setTold(t)
          }}
        />
      )}
      <HoverPreview />
    </div>
  )
}

function Num({ n, text }: { n: number | string; text: string }) {
  return (
    <div>
      <b>{n}</b>
      <span>{text}</span>
    </div>
  )
}

const ORDER = ['Character', 'Event', 'Stage']

/** As cartas de um deck, com "copiar para os meus decks" e o código. */
function DeckDialog({ deck, from, mine, byId, onClose }: { deck: PlayerDeck; from: string; mine: boolean; byId: Map<string, Card>; onClose: () => void }) {
  const [saved, setSaved] = useState('')
  const rank = (id: string) => {
    const c = byId.get(id)
    return c ? Math.max(0, ORDER.indexOf(c.category)) * 100 + (c.cost ?? 0) : 0
  }
  const cards = Object.entries(deck.cards).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
  const save = () => {
    const mineNow = loadDecks()
    const name = copyName(deck.name, `de ${from}`, mineNow)
    // O app lê esta lista ao abrir e, com login, manda para a conta.
    saveDecks([{ name, leader: deck.leader, cards: deck.cards, ...(deck.game && { game: deck.game }), ...(deck.parts && { parts: deck.parts }), updated: Date.now() }, ...mineNow])
    localStorage.setItem('mesa.activeDeck', '0')
    setSaved(name)
  }
  return (
    <Dialog className="pp-dialog" icon="cards" title={<span translate="no">{deck.name}</span>} onClose={onClose}>
      <div className="row">
        {!mine && (
          <button className="primary" disabled={!!saved} onClick={save}>
            Copiar para os meus decks
          </button>
        )}
        <CopyButton className="" text={deckToCode(deck)} label="Copiar código do deck" />
      </div>
      {saved && (
        <p className="small" role="status">
          Deck guardado como “<span translate="no">{saved}</span>”. <a href="/">Abrir o Playmat Live</a>
        </p>
      )}
      <div className="pp-cards">
        {deck.leader && (
          <span className="pp-card lead" data-card-id={deck.leader}>
            <CardImg id={deck.leader} alt={byId.get(deck.leader)?.name ?? deck.leader} card={byId.get(deck.leader)} />
            <b>{gameOf(deck.leader).lead.label}</b>
          </span>
        )}
        {cards.map(([id, n]) => (
          <span key={id} className="pp-card" data-card-id={id}>
            <CardImg id={id} alt={byId.get(id)?.name ?? id} card={byId.get(id)} />
            <b>{n}×</b>
          </span>
        ))}
      </div>
    </Dialog>
  )
}
