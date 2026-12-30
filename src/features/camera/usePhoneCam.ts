import { useCallback, useEffect, useRef, useState } from 'react'
import { newPhoneCode, PhoneCamHost, savedPhone, savePhone, type PhoneStatus } from './phoneCam'

/** O celular como câmera, no lado do PC: enquanto `on`, o PC fica esperando ou recebendo a imagem. */
export function usePhoneCam(onVideo: (t: MediaStreamTrack) => void) {
  const [saved] = useState(savedPhone)
  const [code, setCode] = useState(saved?.code ?? null)
  /** Esperando ou recebendo a imagem do celular. */
  const [on, setOn] = useState(!!saved && saved.state !== 'desligado')
  const [status, setStatus] = useState<PhoneStatus>('esperando')
  /** Janela com o QR code aberta. */
  const [asking, setAsking] = useState(false)
  const video = useRef(onVideo)
  video.current = onVideo

  useEffect(() => {
    if (!code || !on) return
    setStatus('esperando')
    const host = new PhoneCamHost(code, {
      onVideo: (t) => {
        savePhone({ code, state: 'ligado' })
        setAsking(false)
        video.current(t)
      },
      onStatus: setStatus,
    })
    return () => host.close()
  }, [code, on])

  const ask = useCallback(() => {
    const c = code ?? newPhoneCode()
    if (!on) savePhone({ code: c, state: 'esperando' })
    setCode(c)
    setOn(true)
    setAsking(true)
  }, [code, on])
  /** Parou de usar o celular (escolheu outra câmera). O código continua o mesmo, para o “Ligar de novo” do celular valer. */
  const stop = useCallback(() => {
    if (code) savePhone({ code, state: 'desligado' })
    setAsking(false)
    setOn(false)
  }, [code])
  return { code, on, status, asking, ask, stop, hide: useCallback(() => setAsking(false), []) }
}
