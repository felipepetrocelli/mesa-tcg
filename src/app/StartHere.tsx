import { useState } from 'react'
import { loadHistory } from '../features/game/history'
import { Icon } from '../shared/Icon'
import { Tile } from './Tile'

const KEY = 'mesa.startHere'

/** Quem nunca jogou neste aparelho: sem partida nem guiada feita. `maybe`: sem conta e sem deck próprio. */
export function useNewcomer(maybe: boolean): [boolean, () => void] {
  const [off, setOff] = useState(() => localStorage.getItem(KEY) === '0' || localStorage.getItem('mesa.guided') === '1' || loadHistory().length > 0)
  return [
    !off && maybe,
    () => {
      localStorage.setItem(KEY, '0')
      setOff(true)
    },
  ]
}

/** Topo da tela inicial na primeira visita: os caminhos que funcionam sem montar deck nem câmera. */
export function StartHere({ onGuided, onBot, onOnline, onDismiss }: { onGuided?: () => void; onBot?: () => void; onOnline: () => void; onDismiss: () => void }) {
  return (
    <section className="panel lp-start">
      <div className="lp-head">
        <h2>Comece por aqui</h2>
        <button className="lp-start-x" onClick={onDismiss}>
          Já sei jogar
        </button>
      </div>
      <div className="lp-tiles">
        {onGuided && <Tile icon="learn" tone="gold" className="lp-guided new" title="Primeira partida guiada" text="Aprenda jogando, com dicas em cada passo" hint="Uma partida curta contra o robô, com dicas a cada jogada" onClick={onGuided} />}
        {onBot && <Tile icon="robot" tone="gold" title="Partida com deck pronto" text="Escolha um deck pronto e enfrente o robô" hint="Partida completa contra o computador, sem montar deck" onClick={onBot} />}
        <Tile icon="friends" tone="gold" title="Online com deck pronto" text="Jogue na tela com outra pessoa, sem câmera" hint="Escolhe o modo Deck virtual e um deck pronto para você" onClick={onOnline} />
      </div>
      <p className="muted small">
        <Icon name="camera" size={16} /> Tem as cartas físicas? Escolha “Cartas físicas” abaixo e monte a lista do seu deck.
      </p>
    </section>
  )
}
