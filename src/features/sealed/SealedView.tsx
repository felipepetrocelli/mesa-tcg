import { useEffect, useMemo, useState } from 'react'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { loadCatalog, loadPackNames, loadPackTexts, type Card } from '../decks/cards'
import { BOT_LEVEL_NAME, type BotLevel } from '../game/bot'
import { SEALED_SIZE, validateDeck } from '../game/rules'
import { loadSolo, SEALED_SAVE } from '../game/soloSave'
import { summarize, type TrainSetup } from '../game/training'
import { TrainScore } from '../game/TrainScore'
import { sealedRows } from '../game/trainSync'
import { autoBuild, boosterSets, buildFoe, leadersFor, newRun, PACK_SIZE, PACKS, poolOf, runDeck, toDeck, type SealedRun } from './sealed'
import './sealed.css'

export type SealedProps = { run: SealedRun | null; onRun: (r: SealedRun | null) => void; onPlay: (s: TrainSetup, resume?: boolean) => void; onClose: () => void }
type Props = SealedProps & { /** Escolhe o deck selado na tela inicial, para jogar em sala. */ onFriend: () => void }

const COLORS: [string, string][] = [
  ['Red', 'Vermelho'],
  ['Green', 'Verde'],
  ['Blue', 'Azul'],
  ['Purple', 'Roxo'],
  ['Black', 'Preto'],
  ['Yellow', 'Amarelo'],
]
/** Raridades que ganham destaque ao abrir. */
const SHINE: Record<string, [string, string]> = { Leader: ['leader', 'Líder'], SuperRare: ['sr', 'Super rara'], SecretRare: ['sec', 'Secreta'] }
const shine = (c?: Card) => (c && c.id !== c.baseId ? ['alt', 'Arte alternativa'] : c && SHINE[c.rarity])
const LEVEL = 'mesa.sealed.level'

/** Modo selado: abrir os boosters, montar o deck com o que saiu e jogar. */
export function SealedView({ run, onRun, onPlay, onClose, onFriend }: Props) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState('')
  /** Booster aberto agora, na tela. */
  const [look, setLook] = useState<number | null>(null)
  const [tab, setTab] = useState<'leader' | 'pool' | 'deck'>(() => (run?.leader ? 'pool' : 'leader'))
  const [color, setColor] = useState('')
  const [sort, setSort] = useState<'cost' | 'rarity' | 'counter'>('cost')
  const [others, setOthers] = useState(false)
  const [busy, setBusy] = useState(false)
  const [level, setLevel] = useState<BotLevel>(() => {
    const l = localStorage.getItem(LEVEL)
    return l && l in BOT_LEVEL_NAME ? (l as BotLevel) : 'normal'
  })
  const [saved] = useState(() => loadSolo(SEALED_SAVE))

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e: Error) => setErr(`Não consegui baixar a lista de cartas (${e.message}).`))
    void loadPackNames().then(setNames)
  }, [])
  const sets = useMemo(() => boosterSets(all ?? []), [all])
  const byId = useMemo(() => new Map((all ?? []).map((c) => [c.id, c])), [all])
  const pool = useMemo(() => poolOf(run?.packs ?? [], byId), [run?.packs, byId])
  const leaders = useMemo(() => (all && run ? leadersFor(all, run.packId) : []), [all, run?.packId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [rows] = useState(() => (run ? sealedRows(run.id) : []))

  const start = () => {
    const set = sets.find((s) => s.packId === pick) ?? sets[0]
    if (!set) return
    localStorage.removeItem(SEALED_SAVE)
    setLook(null)
    setTab('leader')
    onRun(newRun(set, Date.now()))
  }
  const restart = () => {
    if (confirm('Abrir boosters novos? As cartas, o deck e o placar deste selado se perdem.')) onRun(null)
  }

  const cardTile = (id: string, foot: React.ReactNode, onClick?: () => void, cls = '', hint = '') => {
    const c = byId.get(id)
    const s = shine(c)
    const img = <CardImg id={id} alt={c?.name ?? id} card={c} />
    return (
      <div key={id} className={`sl-card ${s ? s[0] : ''} ${cls}`} data-card-id={id}>
        {onClick ? (
          <button className="sl-img" onClick={onClick} aria-label={hint}>
            {img}
          </button>
        ) : (
          <span className="sl-img">{img}</span>
        )}
        {foot}
      </div>
    )
  }

  const frame = (body: React.ReactNode, actions?: React.ReactNode) => (
    <Dialog className="sealed" icon="gift" title={run ? `Modo selado · ${run.label}` : 'Modo selado'} actions={actions} onClose={onClose}>
      {err && <p className="error small">{err}</p>}
      {body}
    </Dialog>
  )

  // 1. Escolher a coleção.
  if (!run)
    return frame(
      <>
        <p>Abra {PACKS} boosters virtuais, monte um deck de {SEALED_SIZE} cartas só com o que sair e jogue com ele. É de graça e você pode repetir quando quiser.</p>
        <ul className="sl-rules">
          <li>Vale misturar cartas de todas as cores, sem limite de cópias.</li>
          <li>O Líder não precisa sair nos boosters: escolha qualquer um.</li>
          <li>O robô também abre {PACKS} boosters da mesma coleção.</li>
        </ul>
        {!all && !err && <p className="muted small">Carregando cartas…</p>}
        {sets.length > 0 && (
          <div className="sl-start">
            <label>
              Coleção
              <select value={pick || sets[0].packId} onChange={(e) => setPick(e.target.value)}>
                {sets.map((s) => (
                  <option key={s.packId} value={s.packId}>
                    {[s.label, names[s.packId]].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary" onClick={start}>
              Pegar meus {PACKS} boosters
            </button>
          </div>
        )}
        <p className="muted small">As chances de cada raridade são aproximadas: a Bandai não publica as oficiais.</p>
      </>,
    )
  if (!all) return frame(!err && <p className="muted small">Carregando cartas…</p>)

  // 2. Abrir os boosters, um por vez.
  if (run.opened < PACKS || look !== null) {
    const open = (n: number) => {
      onRun({ ...run, opened: n })
      setLook(n - 1)
    }
    const left = PACKS - run.opened
    return frame(
      <>
        <div className="sl-row">
          <span className="sl-count">{`Boosters abertos: ${run.opened} de ${PACKS}`}</span>
          <span className="spacer" />
          {left > 0 && look !== null && (
            <button className="primary" onClick={() => open(run.opened + 1)}>
              Abrir o próximo
            </button>
          )}
          {left > 1 && (
            <button
              onClick={() => {
                onRun({ ...run, opened: PACKS })
                setLook(null)
              }}
            >
              Abrir todos de uma vez
            </button>
          )}
          {!left && (
            <button className="primary" onClick={() => setLook(null)}>
              Montar o deck
            </button>
          )}
        </div>
        {look === null ? (
          <button className="sl-pack" onClick={() => open(run.opened + 1)}>
            <i aria-hidden="true" />
            <strong translate="no">{run.label}</strong>
            {names[run.packId] && <span translate="no">{names[run.packId]}</span>}
            <em>{`${PACK_SIZE} cartas`}</em>
            <b>Clique para abrir</b>
          </button>
        ) : (
          <div className="sl-grid open" key={look}>
            {run.packs[look].map((id) => {
              const s = shine(byId.get(id))
              return cardTile(id, <span className="sl-tag">{s ? s[1] : ' '}</span>)
            })}
          </div>
        )}
      </>,
    )
  }

  // 3. Montar o deck e jogar.
  const size = Object.values(run.cards).reduce((a, b) => a + b, 0)
  const leader = run.leader ? byId.get(run.leader) : undefined
  const problems = validateDeck(toDeck(run, ''), byId)
  const change = (id: string, by: number) => {
    const n = Math.min(pool.get(id) ?? 0, Math.max(0, (run.cards[id] ?? 0) + by))
    const cards = { ...run.cards, [id]: n }
    if (!n) delete cards[id]
    onRun({ ...run, cards })
  }
  /** O texto das cartas diz quais efeitos pedem outro Líder. Sem internet, monta sem ele. */
  const withTexts = (then: () => void) => {
    setBusy(true)
    void loadPackTexts(run.packId, all.filter((c) => c.packId === run.packId))
      .catch(() => {})
      .then(() => {
        setBusy(false)
        then()
      })
  }
  const build = () => {
    if (!leader || (size > 0 && !confirm('Trocar as cartas que você já escolheu?'))) return
    withTexts(() => onRun({ ...run, cards: autoBuild(pool, leader, byId).cards }))
  }
  const play = () =>
    withTexts(() => {
      const mine = runDeck(run)
      if (!mine) return
      // Coleção com poucos Líderes (EB): o robô escolhe entre todos.
      const own = leaders.filter((l) => l.packId === run.packId)
      const foe = run.foe ?? buildFoe(run.foePacks, own.length >= 4 ? own : leaders, byId)
      if (!run.foe) onRun({ ...run, foe })
      localStorage.setItem(LEVEL, level)
      onPlay({ mine, foe: toDeck(foe, `Robô, selado ${run.label}`), level, start: 'alt', sealed: run.id })
    })

  const rank = ['SecretRare', 'SuperRare', 'Rare', 'Uncommon', 'Common']
  const tiles = [...pool.keys()]
    .map((id) => byId.get(id)!)
    .filter((c) => (!color || c.colors.includes(color)) && (tab !== 'deck' || run.cards[c.id]))
    .sort((a, b) => (sort === 'rarity' ? rank.indexOf(a.rarity) - rank.indexOf(b.rarity) : sort === 'counter' ? (b.counter ?? 0) - (a.counter ?? 0) : 0) || (a.cost ?? 0) - (b.cost ?? 0) || a.id.localeCompare(b.id))
  const inDeck = Object.entries(run.cards).flatMap(([id, n]) => (byId.has(id) ? [[byId.get(id)!, n] as const] : []))
  const sum = (f: (c: Card) => boolean) => inDeck.reduce((t, [c, n]) => t + (f(c) ? n : 0), 0)
  const drawn = new Set(run.packs.flat().map((id) => id.split('_')[0]))
  const leaderTile = (l: Card) =>
    cardTile(
      l.id,
      <span className="sl-tag">{run.leader === l.id ? 'Escolhido' : drawn.has(l.id) ? 'Saiu para você' : ' '}</span>,
      () => {
        onRun({ ...run, leader: l.id })
        if (!run.leader) setTab('pool')
      },
      run.leader === l.id ? 'in' : '',
      `Escolher ${l.name}`,
    )

  return frame(
    <>
      {saved?.train?.sealed === run.id && (
        <div className="resume-bar small">
          <span>Partida em andamento: turno {saved.g.turn}. Começar outra descarta esta.</span>
          <button className="primary mini" onClick={() => onPlay(saved.train!, true)}>
            Continuar
          </button>
        </div>
      )}
      <div className="sl-row">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'leader', label: 'Líder' },
            { id: 'pool', label: 'Suas cartas' },
            { id: 'deck', label: `Deck (${size}/${SEALED_SIZE})` },
          ]}
        />
        <span className="spacer" />
        <button disabled={!leader || busy} title={leader ? 'Escolhe 40 cartas por você; depois é só ajustar' : 'Escolha um Líder primeiro'} onClick={build}>
          <Icon name="spark" size={17} /> Montar para mim
        </button>
      </div>
      {tab === 'leader' ? (
        <>
          <p className="muted small">Escolha qualquer Líder. O efeito dele vale normalmente, mas a cor não limita o deck.</p>
          <div className="sl-grid sl-scroll">
            {leaders.filter((l) => others || l.packId === run.packId).map(leaderTile)}
            {!others && (
              <button className="sl-more" onClick={() => setOthers(true)}>
                Ver Líderes das outras coleções
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="db-frow">
            {COLORS.map(([c, label]) => (
              <button key={c} className={`chip color ${color === c ? 'on' : ''}`} aria-pressed={color === c} onClick={() => setColor(color === c ? '' : c)}>
                <i className={`dot c-${c.toLowerCase()}`} />
                {label}
              </button>
            ))}
            <select value={sort} aria-label="Ordem" onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="cost">Por custo</option>
              <option value="counter">Por counter</option>
              <option value="rarity">Por raridade</option>
            </select>
          </div>
          <p className="muted small">
            {`Personagens: ${sum((c) => c.category === 'Character')} · Eventos: ${sum((c) => c.category === 'Event')} · Estágios: ${sum((c) => c.category === 'Stage')} · Com counter: ${sum((c) => (c.counter ?? 0) > 0)}`}
          </p>
          <div className="sl-grid sl-scroll">
            {tiles.map((c) => {
              const n = run.cards[c.id] ?? 0, max = pool.get(c.id)!
              return cardTile(
                c.id,
                <span className="col-ctl">
                  <button aria-label={`Tirar 1 ${c.name}`} disabled={!n} onClick={() => change(c.id, -1)}>
                    −
                  </button>
                  <b>
                    {n}/{max}
                  </b>
                  <button aria-label={`Pôr mais 1 ${c.name}`} disabled={n >= max} onClick={() => change(c.id, 1)}>
                    +
                  </button>
                </span>,
                () => change(c.id, n < max ? 1 : -n),
                n ? 'in' : '',
                n < max ? `Pôr mais 1 ${c.name}` : `Tirar todas: ${c.name}`,
              )
            })}
            {!tiles.length && <p className="muted small sl-more">{tab === 'deck' && !size ? 'O deck está vazio. Clique nas cartas em “Suas cartas”.' : 'Nenhuma carta com esses filtros.'}</p>}
          </div>
        </>
      )}
      <div className="sl-foot">
        {rows.length > 0 && <TrainScore sum={summarize(rows)} compact />}
        {problems.length > 0 && <p className="small sl-bad">{problems[0]}</p>}
        <div className="sl-row">
          <button className="primary" disabled={problems.length > 0 || busy} onClick={play}>
            <Icon name="robot" size={17} /> Jogar contra o robô
          </button>
          <select value={level} aria-label="Nível do robô" onChange={(e) => setLevel(e.target.value as BotLevel)}>
            {(Object.keys(BOT_LEVEL_NAME) as BotLevel[]).map((k) => (
              <option key={k} value={k}>
                {BOT_LEVEL_NAME[k]}
              </option>
            ))}
          </select>
          <button disabled={problems.length > 0} onClick={onFriend} title="Combinem a coleção: cada um abre os seus boosters e escolhe o deck selado na sala">
            <Icon name="friends" size={17} /> Jogar com um amigo
          </button>
          <span className="spacer" />
          <button onClick={restart}>Abrir boosters novos</button>
        </div>
      </div>
    </>,
  )
}
