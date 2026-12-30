/** Janelas e barras da partida online que antes ficavam dentro do App. */
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useState, type ReactNode } from 'react'
import type { Card } from '../decks/cards'
import type { VAct } from '../game/effectRun'
import type { VCard } from '../game/virtual'
import { CardImg } from '../../shared/CardImg'
import { Movable } from '../../shared/Movable'
import { awaitsNext, type Seat, type Series } from '../../../shared/series'
import { scoreFor, SeriesScore } from './SeriesBar'
import { DIGITAL_ON } from '../../shared/digital'

/** Cartas que o oponente pegou do deck/lixo para a mão (ele mostra para você). */
export function HandPopWindow({ cards, oppName, byId, onClose }: { cards: { id: string; name: string; from: 'deck' | 'trash' }[]; oppName: string; byId: Map<string, Card>; onClose: () => void }) {
  if (!cards.length) return null
  return (
    <div className="hand-pop" onClick={onClose}>
      <div className="hand-pop-box" onClick={(e) => e.stopPropagation()}>
        <h3>
          {oppName} adicionou à mão{cards.every((c) => c.from === 'trash') ? ' (do lixo)' : cards.every((c) => c.from === 'deck') ? ' (do deck)' : ''}
        </h3>
        <div className="hand-pop-cards">
          {cards.map((c, i) => (
            <div key={i} className="hand-pop-card" data-card-id={c.id}>
              <CardImg id={c.id} alt={c.name} card={byId.get(c.id)} />
              <span>
                {c.name} <small className="muted">{c.from === 'trash' ? 'do lixo' : 'do deck'}</small>
              </span>
            </div>
          ))}
        </div>
        <button className="primary" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  )
}

/** Aviso de versões diferentes do app entre os dois jogadores. */
export function VersionWarning({ text, onClose }: { text: string | null; onClose: () => void }) {
  if (!text) return null
  return (
    <div className="ver-warn" role="alert">
      <span><Icon name="report" size={16} /> {text}</span>
      {/Seu app|versão nova/.test(text) && (
        <button className="mini primary" onClick={() => location.reload()}>
          Recarregar
        </button>
      )}
      <button className="mini" onClick={onClose} title="Fechar">
        <Icon name="close" size={18} />
      </button>
    </div>
  )
}

export type CamAttack = { name: string; power: number; da: boolean; banish: boolean; unblock: boolean }
export type OppMenuTarget = { c: VCard; kind: 'leader' | 'char' | 'stage' }

/** Jogador da câmera contra deck digital: menu numa carta do oponente (atacar ou aplicar efeito de carta física). */
export function OppCardMenu({ m, name, atkWhy, onClose, onAttack, onEffect }: { m: OppMenuTarget; name: string; atkWhy: string | null; onClose: () => void; onAttack: (a: CamAttack) => void; onEffect: (a: VAct, text: string) => void }) {
  const [atk, setAtk] = useState<CamAttack & { open: boolean }>({ name: '', power: 5000, da: false, banish: false, unblock: false, open: false })
  const nm = name
  const u = [m.c.uid]
  return (
    <Movable id="menu-oponente" className="effect-queue opp-menu">
      <div className="eq-head">
        <strong>{nm}</strong>
        <span className="muted small">carta do oponente (deck digital)</span>
        <button className="va-x" onClick={onClose}><Icon name="close" size={16} /></button>
      </div>
      {!atkWhy ? (
        atk.open ? (
          <div className="eq-choose">
            <label className="small">Sua carta que ataca <input value={atk.name} placeholder="ex.: Líder, Zoro" onChange={(e) => setAtk({ ...atk, name: e.target.value })} /></label>
            <label className="small">Poder do ataque <input type="number" step={1000} value={atk.power} onChange={(e) => setAtk({ ...atk, power: Number(e.target.value) || 0 })} /></label>
            <div className="row small">
              <label><input type="checkbox" checked={atk.da} onChange={(e) => setAtk({ ...atk, da: e.target.checked })} /> Double Attack</label>
              <label><input type="checkbox" checked={atk.banish} onChange={(e) => setAtk({ ...atk, banish: e.target.checked })} /> Banish</label>
              <label><input type="checkbox" checked={atk.unblock} onChange={(e) => setAtk({ ...atk, unblock: e.target.checked })} /> Unblockable</label>
            </div>
            <div className="row">
              <button className="primary attack-btn" onClick={() => onAttack(atk)}><Icon name="sword" size={16} /> Declarar ataque</button>
              <button onClick={() => setAtk({ ...atk, open: false })}>Voltar</button>
            </div>
          </div>
        ) : (
          <button className="attack-btn" onClick={() => setAtk({ ...atk, open: true })}><Icon name="sword" size={16} /> Atacar esta carta</button>
        )
      ) : (
        <span className="muted small">Ataque: {atkWhy}.</span>
      )}
      <div className="small muted">Efeitos das suas cartas físicas nesta carta:</div>
      <div className="eq-actions">
        {m.kind === 'char' && <button onClick={() => onEffect({ op: 'ko', uids: u }, `KO em ${nm}`)}>KO</button>}
        {m.kind !== 'stage' && !m.c.rested && <button onClick={() => onEffect({ op: 'rest', uids: u }, `descansou ${nm}`)}>Descansar</button>}
        {m.kind === 'char' && <button onClick={() => onEffect({ op: 'bounce', uids: u }, `devolveu ${nm} para a mão do oponente`)}>Voltar para a mão</button>}
        {m.kind === 'char' && <button onClick={() => onEffect({ op: 'bottom', uids: u }, `mandou ${nm} para o fundo do deck`)}>Fundo do deck</button>}
        {m.kind !== 'stage' && [-3000, -2000, -1000, 1000].map((v) => (
          <button key={v} className="mini" onClick={() => onEffect({ op: 'power', uids: u, value: v }, `${v > 0 ? '+' : '−'}${Math.abs(v)} de poder em ${nm}`)}>{v > 0 ? '+' : '−'}{Math.abs(v)}</button>
        ))}
        {m.kind === 'char' && <button onClick={() => onEffect({ op: 'label', uids: u, label: 'Não ataca' }, `${nm} não pode atacar`)}>Não ataca</button>}
        {m.kind !== 'stage' && <button onClick={() => onEffect({ op: 'label', uids: u, label: 'Efeito negado' }, `negou o efeito de ${nm}`)}>Negar efeito</button>}
      </div>
      <div className="eq-actions">
        <button onClick={() => onEffect({ op: 'lifeTrash' }, 'mandou 1 vida do oponente para o lixo')}>1 vida dele → lixo</button>
        <button onClick={() => onEffect({ op: 'lifeToHand' }, 'causou 1 de dano (vida para a mão)')}>Causar 1 dano</button>
      </div>
    </Movable>
  )
}

export type GameReq = { kind: keyof typeof REQ_NAME; from: 'me' | 'opp'; text?: string }
export const REQ_NAME = { rematch: 'revanche (jogar de novo)', undo: 'desfazer a última ação', bo3: 'uma melhor de 3', win: 'para confirmar que venceu a partida' } as const

/** Pedido de revanche ou de desfazer: quem pediu espera, o outro aceita ou recusa. */
export function ReqBar({ req, oppName, onAnswer, onCancel }: { req: GameReq | null; oppName: string; onAnswer: (yes: boolean) => void; onCancel: () => void }) {
  if (!req) return null
  return (
    <div className={`req-bar ${req.from}`}>
      {req.from === 'opp' ? (
        <>
          <span>
            <Icon name="hand" size={16} /> <strong>{oppName}</strong> pediu {REQ_NAME[req.kind]}
            {req.text ? <span className="muted small"> ({req.text})</span> : null}.
          </span>
          <button className="primary" onClick={() => onAnswer(true)}>
            Aceitar
          </button>
          <button onClick={() => onAnswer(false)}>Recusar</button>
        </>
      ) : (
        <>
          <span><Icon name="clock" size={16} /> Pedido enviado: {REQ_NAME[req.kind]}. Aguardando {oppName}…</span>
          <button onClick={onCancel}>Cancelar</button>
        </>
      )}
    </div>
  )
}

/** Melhor de 3 no fim da partida. `ready`: quem já pediu o próximo jogo; `onBest3`: propor (nulo onde não dá). */
export type SeriesEnd = { series: Series; seat: Seat; names: [string, string]; ready: { me: boolean; opp: boolean }; onNext: () => void; onBest3: (() => void) | null }

/** Botão do próximo jogo da melhor de 3 (começa quando os dois clicam). */
export function NextGameButton({ series, names, ready, onNext, disabled }: Pick<SeriesEnd, 'series' | 'names' | 'ready' | 'onNext'> & { disabled?: boolean }) {
  return (
    <button className="primary" disabled={disabled || ready.me} onClick={onNext}>
      <Icon name="next" size={16} /> {ready.me ? `Esperando ${names[1]}…` : `Jogar o jogo ${series.game + 1}`}
    </button>
  )
}

/** Fim da partida: vitória ou derrota, com revanche ou o próximo jogo da melhor de 3. */
export function GameOverDialog({ result, end, canRematch, waiting, onRematch, onAnalyze, onShare, onNominate, note, summary, photos, onClose }: { result: { won: boolean; text: string } | null; end: SeriesEnd; canRematch: boolean; waiting: boolean; onRematch: () => void; onAnalyze?: () => void; onShare?: () => void; /** Indicar para os destaques da semana. */ onNominate?: () => void; /** Botão das anotações contra o Líder que enfrentei. */ note?: ReactNode; /** Partida por câmera: Líderes, placar e duração, e as fotos embaixo dos botões. */ summary?: ReactNode; photos?: ReactNode; onClose: () => void }) {
  if (!result) return null
  const { series } = end
  const three = series.best === 3
  const next = awaitsNext(series)
  const [a, b] = scoreFor(series, end.seat)
  const title = !three ? (result.won ? 'Vitória!' : 'Derrota') : next ? (result.won ? `Você venceu o jogo ${series.game}` : `Você perdeu o jogo ${series.game}`) : a > b ? 'Você venceu a melhor de 3!' : 'Você perdeu a melhor de 3'
  return (
    <Dialog className={`gameover ${result.won ? 'won' : 'lost'} ${summary ? 'with-sum' : ''}`} icon={result.won ? 'trophy' : 'flag'} title={title} onClose={onClose}>
        <p>{result.text}</p>
        <SeriesScore series={series} seat={end.seat} names={end.names} />
        {summary}
        {next && <p className="muted small">{end.ready.opp ? `${end.names[1]} já está pronto. ` : ''}{result.won ? `${end.names[1]} escolhe quem começa o próximo jogo.` : 'Você escolhe quem começa o próximo jogo.'}</p>}
        <div className="row" style={{ justifyContent: 'center' }}>
          {next && <NextGameButton {...end} disabled={!canRematch} />}
          {canRematch && !next && (
            <button className="primary" disabled={waiting} onClick={onRematch}>
              <Icon name="repeat" size={16} /> {waiting ? 'Aguardando o oponente…' : 'Revanche'}
            </button>
          )}
          {canRematch && !next && end.onBest3 && (
            <button disabled={waiting} onClick={end.onBest3} title={three ? 'Começa outra série, do zero' : 'A partida que acabou vale como jogo 1'}>
              <Icon name="trophy" size={16} /> {three ? 'Outra melhor de 3' : 'Continuar em melhor de 3'}
            </button>
          )}
          {onShare && <button onClick={onShare}><Icon name="image" size={16} /> Compartilhar vitória</button>}
          {onAnalyze && <button onClick={onAnalyze}><Icon name="trend" size={16} /> Analisar partida</button>}
          {DIGITAL_ON && onNominate && <button onClick={onNominate}><Icon name="star" size={16} /> Indicar para os destaques</button>}
          {note}
        </div>
        {photos}
    </Dialog>
  )
}
