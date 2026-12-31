import { useState } from 'react'
import { PLAYABLE } from '../games'
import { GAME, keepHomeTab, setGame, takeGameNote } from '../games/current'
import { Icon } from '../shared/Icon'
import './gamePick.css'

/** Escolha do jogo, no topo da tela inicial. Trocar recarrega o app, então fica parada enquanto procura oponente. */
export function GamePick({ busy, tab }: { busy: boolean; tab: string }) {
  const [note, setNote] = useState(takeGameNote)
  const list = PLAYABLE.some((g) => g.id === GAME) ? PLAYABLE : []
  return (
    <>
      {note && (
        <div className="resume-bar small game-note" role="status">
          <span>{note}</span>
          <button className="mini" title="Fechar o aviso" aria-label="Fechar o aviso" onClick={() => setNote('')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {list.length > 1 && (
        <section className="game-pick" role="group" aria-label="Qual jogo você vai jogar?">
          <span className="gp-title">Seu jogo</span>
          {list.map((g) => (
            <button key={g.id} className={g.id === GAME ? 'on' : ''} aria-pressed={g.id === GAME} disabled={busy} onClick={() => g.id !== GAME && (keepHomeTab(tab), setGame(g.id))}>
              <span translate="no">{g.short}</span>
            </button>
          ))}
        </section>
      )}
    </>
  )
}
