import { useMemo, useState } from 'react'
import { metaOf } from '../../data/metaLists'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { BOT_LEVEL_NAME, type BotLevel } from './bot'
import type { Match } from './history'
import { startFrom, turnPoints, type FromStart, type SideKnown } from './playFrom'

const meta = (leader: string) => metaOf(leader).flatMap(({ id, n }) => Array<string>(n).fill(id))

/** Escolha do turno e do nível, com o que é igual à partida e o que o app completou. */
export function PlayFromDialog({ m, at, decks, byId, onStart, onClose }: { m: Match; /** Quadro que está na tela do replay. */ at: number; decks: Deck[]; byId: Map<string, Card>; onStart: (s: FromStart) => void; onClose: () => void }) {
  const points = useMemo(() => turnPoints(m), [m])
  const here = m.frames[at]?.t ?? 0
  const [k, setK] = useState(() => Math.max(0, points.findLastIndex((p) => p.t <= here)))
  const [level, setLevel] = useState<BotLevel>(m.level ?? 'normal')
  const [remix, setRemix] = useState(false)
  const p = points[k]
  const f = m.frames[p.i]
  const { start, known } = useMemo(() => startFrom(m, p, level, { decks, meta, byId }, remix), [m, p, level, decks, byId, remix])
  const [me, foe] = known
  const exact = me.deck === 'exact' && foe.deck === 'exact'
  const row = (name: string, b: NonNullable<typeof f.a>) => (
    <tr>
      <th translate="no">{name}</th>
      <td>{b.lifeCount}</td>
      <td>{b.handCount}</td>
      <td>{b.chars.length}</td>
      <td>{b.donActive + b.donRested + [b.leader, ...b.chars].reduce((n, c) => n + (c?.don ?? 0), 0)}</td>
    </tr>
  )
  return (
    <Dialog className="pf-dialog" icon="robot" title="Jogar a partir de um turno" onClose={onClose}>
      {m.kind === 'robo' && !m.watched ? (
        <p>A partida volta ao começo do turno escolhido, e você continua dali contra o robô.</p>
      ) : (
        <p>
          Você fica no lugar de <strong translate="no">{m.me.name}</strong>, e o robô joga por <strong translate="no">{m.opp.name}</strong>.
        </p>
      )}
      <label className="pf-field">
        <span>Começar no</span>
        <select value={k} onChange={(e) => setK(Number(e.target.value))}>
          {points.map((x, i) => (
            <option key={x.t} value={i}>
              {x.who === 'a' ? `Turno ${x.t} (seu)` : `Turno ${x.t} (do robô)`}
            </option>
          ))}
        </select>
      </label>
      <table className="pf-table">
        <thead>
          <tr>
            <td />
            <th>Vidas</th>
            <th>Mão</th>
            <th>Campo</th>
            <th>DON!!</th>
          </tr>
        </thead>
        <tbody>
          {row(m.me.name, f.a!)}
          {row(m.opp.name, f.b!)}
        </tbody>
      </table>
      <label className="pf-field">
        <span>Nível do robô</span>
        <select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
          {(Object.keys(BOT_LEVEL_NAME) as BotLevel[]).map((l) => (
            <option key={l} value={l}>
              {BOT_LEVEL_NAME[l]}
            </option>
          ))}
        </select>
      </label>
      <div className="pf-known">
        {exact ? (
          <>
            <p className="pf-same">
              <Icon name="check" size={16} /> <span>Tudo igual à partida: mesa, mãos, vidas e decks.</span>
            </p>
            <label className="row small">
              <input type="checkbox" checked={remix} onChange={(e) => setRemix(e.target.checked)} /> Embaralhar os decks, para as próximas compras serem outras
            </label>
          </>
        ) : (
          <>
            <p className="pf-same">
              <Icon name="check" size={16} /> <span>Igual à partida: a mesa, o lixo, os DON!! e o número de cartas de cada um.</span>
            </p>
            <p className="pf-made">
              <Icon name="shuffle" size={16} /> <span>O replay não mostra as cartas escondidas. O app completou:</span>
            </p>
            <ul>
              {me.hand < me.of && <li>Sua mão: cartas do seu deck.</li>}
              {me.deck !== 'exact' && <li>{mineText(me)}</li>}
              {foe.deck !== 'exact' && <li>{foeHand(foe)}</li>}
              {foe.deck !== 'exact' && <li>{foeDeck(foe)}</li>}
            </ul>
          </>
        )}
      </div>
      <p className="muted small">É um treino: não conta nas estatísticas nem nas missões e não fica no histórico.</p>
      <button className="primary" onClick={() => onStart(start)}>
        <Icon name="play" size={16} /> Jogar daqui
      </button>
    </Dialog>
  )
}

const mineText = (k: SideKnown) =>
  k.deck === 'list'
    ? 'Suas vidas e seu deck: a lista que você jogou, embaralhada de novo.'
    : k.deck === 'name'
      ? 'Suas vidas e seu deck: a lista atual desse deck, embaralhada.'
      : 'Suas vidas e seu deck: uma lista comum desse Líder, com as cartas que apareceram na partida.'
const foeHand = (k: SideKnown) =>
  !k.of
    ? 'Mão do robô: vazia, como na partida.'
    : k.later === k.of
      ? 'Mão do robô: as cartas que apareceram logo depois na partida.'
      : k.later
        ? `Mão do robô: ${k.later} de ${k.of} são cartas que apareceram logo depois na partida; as outras são sorteadas do deck.`
        : 'Mão do robô: sorteada do deck.'
const foeDeck = (k: SideKnown) => (k.deck === 'guess' ? 'Vidas e deck do robô: uma lista comum desse Líder, com as cartas que apareceram na partida.' : 'Vidas e deck do robô: a lista do deck com o mesmo nome, embaralhada.')
