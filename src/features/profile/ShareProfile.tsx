import { useState } from 'react'
import { PAGE_DECKS, playerPath } from '../../../shared/player'
import { tr } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { BASE } from '../account/account'
import { deckSize, type Deck } from '../decks/decks'
import './player.css'

type Props = { user: string; decks: Deck[]; sync: 'idle' | 'saving' | 'saved' | 'error'; onDecks: (d: Deck[]) => void; onClose: () => void }

/** Meu perfil público: o link para mandar e quais decks aparecem nele. */
export function ShareProfile({ user, decks, sync, onDecks, onClose }: Props) {
  const [msg, setMsg] = useState('')
  const url = `${BASE || location.origin}${playerPath(user)}`
  const shown = decks.filter((d) => d.page).length
  // +1 ms: a escolha vale nos outros aparelhos sem mudar a ordem dos decks.
  const toggle = (i: number, page: boolean) => onDecks(decks.map((d, k) => (k === i ? { ...d, page, updated: d.updated + 1 } : d)))
  const share = () =>
    navigator.share({ title: 'Playmat Live', text: tr('Veja meu perfil no Playmat Live'), url }).catch((e: Error) => {
      // Fechar o menu sem escolher nada não é erro.
      if (e.name !== 'AbortError') setMsg('Não deu para abrir o menu de compartilhar. Copie o link.')
    })
  return (
    <Dialog className="pp-share" icon="link" title="Meu perfil público" onClose={onClose}>
      <p>Mande este link para os amigos. Ele abre sem login e mostra seus números, suas conquistas e os decks que você escolher.</p>
      <div className="pp-link">
        <code translate="no">{url.replace(/^https?:\/\//, '')}</code>
        <CopyButton text={url} label="Copiar link" />
      </div>
      <div className="row">
        {'share' in navigator && (
          <button className="primary" onClick={() => void share()}>
            Compartilhar
          </button>
        )}
        <a className="pp-btn" href={url} target="_blank" rel="noopener">
          <Icon name="eye" size={17} /> Ver como os outros veem
        </a>
      </div>
      {msg && <p className="error small" role="status">{msg}</p>}
      <h3>Decks no perfil</h3>
      {decks.length ? (
        <>
          <p className="muted small">Qualquer pessoa com o link pode ver e copiar os decks marcados. Se você mudar um deles depois, a página mostra a versão nova.</p>
          <ul className="pp-pick">
            {decks.map((d, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={!!d.page} disabled={!d.page && shown >= PAGE_DECKS} onChange={(e) => toggle(i, e.target.checked)} />
                  <span className="pp-thumb">{d.leader && <CardImg key={d.leader} id={d.leader} alt="" />}</span>
                  <span>
                    <strong translate="no">{d.name}</strong>
                    <small className="muted">{deckSize(d)} cartas</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="muted small" role="status">
            {sync === 'saving' ? 'Salvando…' : sync === 'error' ? 'Não consegui salvar na conta. Confira a internet e tente de novo.' : shown >= PAGE_DECKS ? `O perfil mostra até ${PAGE_DECKS} decks.` : shown ? 'Escolha salva.' : 'Nenhum deck aparece no perfil por enquanto.'}
          </p>
        </>
      ) : (
        <p className="muted small">Você ainda não tem decks. Monte um em “Meus decks” e volte aqui para mostrar no perfil.</p>
      )}
    </Dialog>
  )
}
