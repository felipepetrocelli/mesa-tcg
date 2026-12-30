import { useEffect, useState, type RefObject } from 'react'
import { checkLight, LIGHT_H, LIGHT_W, type LightKind, type LightProblem } from './light'

const EVERY = 1500
/** Medidas seguidas para mostrar (a mão passando também faz sombra) e para tirar o aviso. */
const SHOW_AFTER = 3
const HIDE_AFTER = 2

const SKIP_KEY = 'mesa.lightSkip'
const skipped = (): string[] => (sessionStorage.getItem(SKIP_KEY) ?? '').split(',')
/** O jogador mandou ignorar: não avisa mais desse problema até ele fechar o app. */
export const skipLight = (k: LightKind) => sessionStorage.setItem(SKIP_KEY, [...skipped(), k].filter(Boolean).join(','))

/** Mede a luz do vídeo de tempos em tempos. `undefined`: ainda medindo; `null`: a luz está boa. */
export function useLight(video: RefObject<HTMLVideoElement | null>, on: boolean): LightProblem | null | undefined {
  const [light, setLight] = useState<LightProblem | null | undefined>(undefined)
  useEffect(() => {
    if (!on) return
    const cv = document.createElement('canvas')
    cv.width = LIGHT_W
    cv.height = LIGHT_H
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    ctx.imageSmoothingQuality = 'high'
    let kind: LightKind | null = null
    let times = 0
    const t = setInterval(() => {
      const v = video.current
      if (!v?.videoWidth || v.paused || document.hidden) return
      ctx.drawImage(v, 0, 0, LIGHT_W, LIGHT_H)
      const now = checkLight(ctx.getImageData(0, 0, LIGHT_W, LIGHT_H)).find((p) => !skipped().includes(p.kind)) ?? null
      times = (now?.kind ?? null) === kind ? times + 1 : 1
      kind = now?.kind ?? null
      if (times >= (now ? SHOW_AFTER : HIDE_AFTER)) setLight(now)
    }, EVERY)
    return () => {
      clearInterval(t)
      setLight(undefined)
    }
  }, [video, on])
  return light
}
