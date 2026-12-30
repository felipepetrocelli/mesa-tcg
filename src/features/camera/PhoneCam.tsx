import { useEffect, useState } from 'react'
import { LANG } from '../../i18n'
import { CopyButton } from '../../shared/CopyButton'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useTouch } from '../../shared/usePhone'
import { PHONE_CAM_ON, phoneCamUrl, type PhoneStatus } from './phoneCam'
import './phoneCam.css'

/** QR code em SVG: um quadradinho por módulo, com a margem branca que o leitor precisa. */
function Qr({ text }: { text: string }) {
  const [d, setD] = useState<{ n: number; path: string } | null>(null)
  useEffect(() => {
    let off = false
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const q = qrcode(0, 'M')
      q.addData(text)
      q.make()
      const n = q.getModuleCount()
      let path = ''
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`
      if (!off) setD({ n: n + 8, path })
    })
    return () => {
      off = true
    }
  }, [text])
  return (
    <svg className="phc-qr" viewBox={`0 0 ${d?.n ?? 1} ${d?.n ?? 1}`} shapeRendering="crispEdges" role="img" aria-label="QR code da câmera">
      {d && <path d={d.path} />}
    </svg>
  )
}

/** Janela no PC: o QR code para abrir a câmera do celular. Fecha sozinha quando a imagem chega. */
export function PhoneCamDialog({ code, status, onClose }: { code: string; status: PhoneStatus; onClose: () => void }) {
  const url = phoneCamUrl(code, LANG)
  return (
    <Dialog className="phc-dialog" icon="camera" title="Usar o celular como câmera" onClose={onClose}>
      <div className="phc-ask">
        <Qr text={url} />
        <div>
          <ol>
            <li>Aponte a câmera do celular para o QR code e abra o link.</li>
            <li>No celular, permita o uso da câmera.</li>
            <li>Prenda o celular em cima do playmat, deitado e olhando para baixo.</li>
          </ol>
          <p className="phc-wait" role="status">
            <Icon name={status === 'rede' ? 'report' : 'clock'} size={16} />
            {status === 'achou'
              ? 'Achei o celular, ligando…'
              : status === 'rede'
                ? 'Achei o celular, mas a rede não deixou os dois se ligarem. Use o mesmo Wi-Fi nos dois, sem VPN e sem rede de visitantes.'
                : 'Esperando o celular…'}
          </p>
          <p className="muted small">Deixe os dois no mesmo Wi-Fi para a imagem ficar melhor. O microfone continua sendo o do computador.</p>
          <CopyButton text={url} label="Copiar o link" />
          <p className="muted small">O link é só para o seu celular: quem abre ele vira a sua câmera.</p>
        </div>
      </div>
    </Dialog>
  )
}

/** Botão que abre o QR code. Em tela de toque não aparece: ali a câmera já é a do próprio aparelho. */
export function PhoneCamButton({ on, waiting, onAsk }: { on: boolean; waiting: boolean; onAsk: () => void }) {
  const touch = useTouch()
  if (!PHONE_CAM_ON || touch || on) return null
  return (
    <button className="small-btn phc-btn" onClick={onAsk}>
      <Icon name="camera" size={16} /> {waiting ? 'Esperando o celular (ver QR code)' : 'Usar o celular como câmera'}
    </button>
  )
}

/** Aviso quando o celular escolhido como câmera não está mandando imagem. */
export function PhoneCamNote({ status, onAsk }: { status: PhoneStatus; onAsk: () => void }) {
  if (status === 'ligado') return null
  return (
    <div className="phc-note" role="status">
      <Icon name="report" size={16} />
      <span>
        {status === 'pausado'
          ? 'A imagem parou: no celular, volte para a página da câmera e deixe a tela ligada.'
          : 'O celular não está mandando imagem. Abra a página da câmera nele ou leia o QR code de novo.'}
      </span>
      {status !== 'pausado' && <button onClick={onAsk}>Ver QR code</button>}
    </div>
  )
}
