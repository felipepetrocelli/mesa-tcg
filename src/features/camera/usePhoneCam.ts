import { useCallback, useEffect, useRef, useState } from 'react'
import { newPhoneCode, PhoneCamHost, savedPhone, savePhone, type PhoneStatus } from './phoneCam'

/** O celular como câmera, no lado do PC: enquanto houver `code`, o PC fica esperando ou recebendo a imagem. */
export function usePhoneCam(onVideo: (t: MediaStreamTrack) => void) {
  const [code, setCode] = useState(savedPhone)
  const [status, setStatus] = useState<PhoneStatus>('esperando')
  /** Janela com o QR code aberta. */
  const [asking, setAsking] = useState(false)
  const video = useRef(onVideo)
  video.current = onVideo

  useEffect(() => {
    if (!code) return
    setStatus('esperando')
    const host = new PhoneCamHost(code, {
      onVideo: (t) => {
        savePhone(code)
        setAsking(false)
        video.current(t)
      },
      onStatus: setStatus,
    })
    return () => host.close()
  }, [code])

  const ask = useCallback(() => {
    setCode((c) => c ?? newPhoneCode())
    setAsking(true)
  }, [])
  /** Parou de usar o celular (escolheu outra câmera). O próximo QR code é novo. */
  const stop = useCallback(() => {
    savePhone(null)
    setAsking(false)
    setCode(null)
  }, [])
  return { code, status, asking, ask, stop, hide: useCallback(() => setAsking(false), []) }
}
