/** Página que o celular abre pelo QR code: só a câmera, ligada no PC. Não é o app: não pede conta nem microfone. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { setErrorScreen } from '../account/errorReport'
import { Icon } from '../../shared/Icon'
import { Logo } from '../../shared/Logo'
import { useWakeLock } from '../../shared/wakeLock'
import { cameraErrorText, listCameras, openCamera, stopStream, type CamDevice } from './media'
import { PhoneCamSender, phoneCamCode, turned, type SenderStatus, type SenderWhy } from './phoneCam'
import './phoneCam.css'

const TURN_KEY = 'mesa.phonecam.turn'
const LENS_KEY = 'mesa.phonecam.lens'

const TEXT: Record<SenderStatus, string> = {
  procurando: 'Procurando o computador…',
  ligado: 'Ligado no computador',
  encerrado: 'O computador parou de usar esta câmera.',
  parado: 'Não achei o computador. Confira se o app está aberto nele.',
}

/** Só aparece depois de falhar: diz o que fazer. */
const WHY: Record<Exclude<SenderWhy, ''>, string> = {
  'sem-pc': 'O computador não está esperando este celular. Nele, clique em “Usar o celular como câmera” e leia o QR code que aparecer.',
  rede: 'Achei o computador, mas a rede não deixou os dois se ligarem. Use o mesmo Wi-Fi nos dois, sem VPN e sem rede de visitantes.',
}

export function PhoneCamView() {
  const [code] = useState(() => phoneCamCode())
  const [lens, setLens] = useState(() => localStorage.getItem(LENS_KEY) ?? '')
  const [lenses, setLenses] = useState<CamDevice[]>([])
  const [deg, setDeg] = useState(() => Number(localStorage.getItem(TURN_KEY)) || 0)
  const [raw, setRaw] = useState<MediaStream | null>(null)
  const [out, setOut] = useState<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<SenderStatus>('procurando')
  const [why, setWhy] = useState<SenderWhy>('')
  const [upright, setUpright] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const sender = useRef<PhoneCamSender | null>(null)
  const over = status === 'encerrado' || status === 'parado'
  useWakeLock(!over)

  useEffect(() => {
    setErrorScreen('celular como câmera')
    document.title = 'Playmat Live'
  }, [])

  // Câmera de trás (ou a lente escolhida), sem microfone. Desliga quando o PC encerra.
  useEffect(() => {
    if (over || !code) return
    let off = false
    let got: MediaStream | null = null
    openCamera(lens || undefined, false)
      .then((s) => {
        if (off) return stopStream(s)
        got = s
        setError('')
        setRaw(s)
        void listCameras().then((l) => !off && setLenses(l)).catch(() => {})
      })
      .catch((e: Error) => !off && setError(cameraErrorText(e)))
    return () => {
      off = true
      stopStream(got)
      setRaw(null)
    }
  }, [lens, attempt, over, code])

  // O aparelho desligou a câmera (ligação, outro app): abre de novo quando a página volta.
  useEffect(() => {
    const t = raw?.getVideoTracks()[0]
    if (!t) return
    const again = () => {
      if (document.visibilityState === 'visible' && t.readyState === 'ended') setAttempt((n) => n + 1)
    }
    t.addEventListener('ended', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      t.removeEventListener('ended', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [raw])

  useEffect(() => {
    if (!raw) return setOut(null)
    const t = turned(raw, deg)
    setOut(t.stream)
    return t.stop
  }, [raw, deg])

  // A ligação nasce com a primeira imagem e continua a mesma quando ela muda.
  useEffect(() => {
    if (video.current) video.current.srcObject = out
    if (!out || over) return
    if (sender.current) sender.current.setStream(out)
    else sender.current = new PhoneCamSender(code, out, (s, w) => {
        setStatus(s)
        setWhy(w)
      })
  }, [out, code, over])
  const hangUp = useCallback(() => {
    sender.current?.close()
    sender.current = null
  }, [])
  useEffect(() => {
    if (over) hangUp()
  }, [over, hangUp])
  useEffect(() => hangUp, [hangUp])

  const turn = () => {
    const n = (deg + 90) % 360
    localStorage.setItem(TURN_KEY, String(n))
    setDeg(n)
  }
  const size = () => {
    const v = video.current
    if (v?.videoWidth) setUpright(v.videoHeight > v.videoWidth)
  }

  if (!code)
    return (
      <div className="phc-page phc-over">
        <Logo />
        <p>Este link está incompleto. No computador, clique em “Usar o celular como câmera” e leia o QR code de novo.</p>
      </div>
    )
  if (over)
    return (
      <div className="phc-page phc-over">
        <Logo />
        <p>{TEXT[status]}</p>
        <button className="primary" onClick={() => setStatus('procurando')}>
          <Icon name="repeat" size={18} /> Ligar de novo
        </button>
        <p className="muted small">Se não ligar, leia o QR code que aparece no computador.</p>
      </div>
    )
  return (
    <div className="phc-page">
      <video ref={video} autoPlay muted playsInline onResize={size} onLoadedMetadata={size} />
      <div className={`phc-state ${status}`} role="status">
        <Icon name={status === 'ligado' ? 'check' : 'clock'} size={18} /> {TEXT[status]}
      </div>
      <div className="phc-foot">
        {error ? (
          <>
            <p className="error">{error}</p>
            <button onClick={() => setAttempt((n) => n + 1)}>
              <Icon name="repeat" size={18} /> Tentar de novo
            </button>
          </>
        ) : (
          <>
            <p>
              {why && status === 'procurando'
                ? WHY[why]
                : upright
                ? 'A imagem está em pé. Vire o celular de lado ou clique em “Girar” até o playmat ficar deitado.'
                : 'Encaixe o playmat inteiro na imagem, com o seu lado embaixo. Deixe esta tela aberta e, se puder, o celular na tomada.'}
            </p>
            <div className="phc-tools">
              <button onClick={turn}>
                <Icon name="refresh" size={18} /> Girar
              </button>
              {lenses.length > 1 && (
                <select
                  aria-label="Lente da câmera"
                  value={lens || (raw?.getVideoTracks()[0]?.getSettings().deviceId ?? '')}
                  onChange={(e) => {
                    localStorage.setItem(LENS_KEY, e.target.value)
                    setLens(e.target.value)
                  }}
                >
                  {lenses.map((c) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
