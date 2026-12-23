/** Janela "Transmitir": monta o link da tela limpa, para o OBS ou para outra janela. */
import { useState } from 'react'
import { LANG } from '../../i18n'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useCompact } from '../../shared/usePhone'
import { liveUrl, type Who } from './options'
import './liveDialog.css'

type Props = {
  code: string
  /** Meu lugar na partida; `null` para quem só assiste. */
  seat: Who | null
  /** "Deixar assistir" está ligado? `null` quando não sou eu quem decide. */
  allowed: boolean | null
  onAllow?: () => void
  onClose: () => void
}

export function LiveDialog({ code, seat, allowed, onAllow, onClose }: Props) {
  const phone = useCompact()
  const [voice, setVoice] = useState(false)
  const [names, setNames] = useState(true)
  const [sfx, setSfx] = useState(false)
  const [copied, setCopied] = useState<'ok' | 'no' | null>(null)
  const them: Who[] = seat === 'host' ? ['guest'] : seat === 'guest' ? ['host'] : ['host', 'guest']
  const url = liveUrl(location.href.split(/[?#]/)[0], { code, bottom: seat ?? 'host', voice: voice ? them : [], names, sfx }, LANG)
  const copy = () => {
    setCopied(null)
    navigator.clipboard.writeText(url).then(
      () => setCopied('ok'),
      () => setCopied('no'),
    )
  }
  const opt = (on: boolean, set: (v: boolean) => void, title: string, text: string) => (
    <label className="live-opt">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          set(e.target.checked)
          setCopied(null)
        }}
      />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
    </label>
  )
  return (
    <Dialog title="Transmitir a partida" icon="live" className="live-dialog" onClose={onClose}>
      <p>Uma tela só com a partida, para gravar ou transmitir. Ela não mostra as mãos, o chat nem o código da sala.</p>
      {allowed === false && (
        <div className="live-off">
          <span>A opção “Deixar assistir” está desligada, e a tela de transmissão precisa dela.</span>
          <button onClick={onAllow}>Ligar</button>
        </div>
      )}
      <div className="live-opts">
        {opt(voice, setVoice, seat ? 'Voz do oponente' : 'Voz dos jogadores', seat ? 'A sua voz fica por conta do microfone do programa de gravação.' : 'Sai junto com a imagem.')}
        {opt(names, setNames, 'Mostrar os nomes', 'Desligado, aparece Jogador 1 e Jogador 2.')}
        {opt(sfx, setSfx, 'Sons do jogo', 'Ligue só se o som do computador não estiver sendo gravado, para não sair em dobro.')}
      </div>
      <h3>No OBS</h3>
      <ol className="live-steps">
        <li>Copie o link{phone ? ' e mande para o computador que vai transmitir' : ''}.</li>
        <li>No OBS, em Fontes, adicione “Navegador” e cole o link.</li>
        <li>Coloque largura 1920 e altura 1080.</li>
      </ol>
      <div className="live-btns">
        <button className="primary" onClick={copy}>
          <Icon name="copy" size={17} /> Copiar link
        </button>
        {!phone && (
          <button onClick={() => window.open(url, 'playmat-live', 'popup,width=1280,height=720')} title="Para gravar a tela sem o OBS ou mostrar em outro monitor">
            <Icon name="full" size={17} /> Abrir em outra janela
          </button>
        )}
        <span role="status">{copied === 'ok' ? 'Link copiado.' : copied === 'no' ? 'O navegador não deixou copiar. Copie o link abaixo.' : ''}</span>
      </div>
      {copied === 'no' && <input className="live-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link da transmissão" />}
      <p className="muted small">Os dois jogadores são avisados quando a transmissão começa. Não mostre esse link no vídeo: quem tem o link consegue assistir direto no app.</p>
    </Dialog>
  )
}
