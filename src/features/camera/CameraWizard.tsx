import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useEffect, useRef, useState } from 'react'
import { VideoView } from './VideoView'
import { setEmptyMat, type Tracked } from './useRecognition'
import { zoneAt } from './zones'

export const CAMWIZ_KEY = 'mesa.camwiz'

type Light = { mean: number; glare: number; dark: number }

/** Mede a luz da câmera: brilho médio, pontos estourados (reflexo) e áreas escuras. */
function useLight(video: React.RefObject<HTMLVideoElement | null>) {
  const [light, setLight] = useState<Light | null>(null)
  useEffect(() => {
    const cv = document.createElement('canvas')
    cv.width = 160
    cv.height = 90
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    const t = setInterval(() => {
      const v = video.current
      if (!v || !ctx || !v.videoWidth) return
      ctx.drawImage(v, 0, 0, cv.width, cv.height)
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data
      let sum = 0
      let glare = 0
      let dark = 0
      const n = d.length / 4
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
        sum += y
        if (y > 245) glare++
        if (y < 35) dark++
      }
      setLight({ mean: sum / n, glare: glare / n, dark: dark / n })
    }, 800)
    return () => clearInterval(t)
  }, [video])
  return light
}

const STEPS = ['Posição', 'Luz', 'Playmat', 'Teste'] as const

/** Passo a passo da câmera na primeira vez: posição, luz, playmat ilustrado e um teste de reconhecimento. */
export function CameraWizard({ stream, onClose }: { stream: MediaStream | null; onClose: () => void }) {
  const [step, setStep] = useState(0)
  const hidden = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    if (hidden.current) hidden.current.srcObject = stream
  }, [stream])
  const light = useLight(hidden)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const t = setInterval(() => {
      const v = hidden.current
      if (v?.videoWidth) setSize({ w: v.videoWidth, h: v.videoHeight })
    }, 1000)
    return () => clearInterval(t)
  }, [])
  const [matShot, setMatShot] = useState(false)
  const [found, setFound] = useState<{ name: string; zone: string | null }[]>([])
  const finish = () => {
    localStorage.setItem(CAMWIZ_KEY, '1')
    onClose()
  }

  const lightMsg = !light
    ? { ok: false, text: 'Medindo…' }
    : light.mean < 70
      ? { ok: false, text: 'Está escuro. Acenda uma luz acima da mesa.' }
      : light.glare > 0.04
        ? { ok: false, text: 'Tem reflexo forte (pontos estourados). Mude a luz de lugar ou incline um pouco a câmera; sleeves brilhantes refletem mais.' }
        : light.mean > 210
          ? { ok: false, text: 'Claro demais: a imagem está estourada. Diminua a luz ou afaste a lâmpada.' }
          : { ok: true, text: 'Boa luz!' }
  // Celular em pé: a imagem sai em pé e as zonas não batem com o playmat.
  const upright = !!size && size.h > size.w
  const resOk = size ? Math.max(size.w, size.h) >= 1280 : false

  return (
    <Dialog className="camwiz" icon="camera" title="Assistente de câmera" onClose={finish} stay>
        <div className="camwiz-steps">
          {STEPS.map((s, i) => (
            <button key={s} className={i === step ? 'on' : i < step ? 'done' : ''} onClick={() => setStep(i)}>
              {i < step ? <Icon name="check" size={14} /> : `${i + 1}.`} {s}
            </button>
          ))}
        </div>
        <video ref={hidden} autoPlay muted playsInline className="camwiz-hidden" />
        <div className="camwiz-body">
          <div className="camwiz-video">
            {!stream ? (
              <p className="error">Permita o acesso à câmera para continuar.</p>
            ) : step === 3 ? (
              <VideoView
                stream={stream}
                muted
                label="Teste"
                zones
                recognize
                side="mine"
                onTracks={(tracks: Tracked[], sz) =>
                  setFound(
                    tracks
                      .filter((t) => t.card)
                      .map((t) => ({ name: t.card!.name, zone: zoneAt((t.quad[0].x + t.quad[2].x) / 2 / sz.w, (t.quad[0].y + t.quad[2].y) / 2 / sz.h) })),
                  )
                }
              />
            ) : (
              <VideoView stream={stream} muted label="Prévia" zones />
            )}
          </div>
          <div className="camwiz-text">
            {step === 0 && (
              <>
                <h3>1. Posição da câmera</h3>
                <ul>
                  <li>Coloque a câmera <b>em cima</b> do playmat, olhando reto para baixo (um suporte ou braço articulado ajuda).</li>
                  <li>O playmat deve <b>preencher a imagem</b>, com o seu lado (líder, área de DON!!) na parte de baixo.</li>
                  <li>As linhas tracejadas mostram onde fica cada zona. Elas devem cair mais ou menos em cima das zonas do seu playmat.</li>
                </ul>
                {upright && (
                  <p className="camwiz-warn">
                    A imagem está em pé. Vire o celular de lado para o playmat caber inteiro. Se ela não girar, desligue o bloqueio de rotação do celular.
                  </p>
                )}
                <p className={resOk ? 'camwiz-ok' : 'camwiz-warn'}>
                  {size ? `Resolução: ${size.w}×${size.h}. ` : 'Resolução: medindo… '}
                  {size && (resOk ? 'Ótima para reconhecer as cartas.' : 'Baixa: se a câmera tiver opção HD (720p ou 1080p), escolha ela acima.')}
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <h3>2. Luz</h3>
                <p>Luz forte e espalhada é o melhor. Evite uma lâmpada refletindo direto nas cartas.</p>
                <p className={lightMsg.ok ? 'camwiz-ok' : 'camwiz-warn'}>
                  <Icon name={lightMsg.ok ? 'check' : 'report'} size={16} /> {lightMsg.text}
                </p>
                {light && (
                  <p className="small muted">
                    Brilho {Math.round(light.mean)} de 255 · reflexo {(light.glare * 100).toFixed(1)}% · áreas escuras {(light.dark * 100).toFixed(0)}%
                  </p>
                )}
              </>
            )}
            {step === 2 && (
              <>
                <h3>3. Seu playmat tem desenho?</h3>
                <p>
                  Em playmat <b>liso</b>, pode pular este passo. Em playmat <b>ilustrado</b>, tire uma foto dele <b>vazio</b> (sem cartas): o app compara com essa foto
                  para achar as cartas em cima do desenho.
                </p>
                <button
                  className="primary"
                  disabled={!stream}
                  onClick={() => {
                    if (hidden.current) void setEmptyMat(hidden.current, 'mine').then(() => setMatShot(true))
                  }}
                >
                  <Icon name="camera" size={17} /> Tirar foto do playmat vazio
                </button>
                {matShot && <p className="camwiz-ok">Foto guardada. Pode colocar as cartas.</p>}
              </>
            )}
            {step === 3 && (
              <>
                <h3>4. Teste com cartas</h3>
                <p>Coloque o seu líder e uma ou duas cartas na área de Personagens. Em alguns segundos elas aparecem aqui:</p>
                {found.length ? (
                  <ul className="camwiz-found">
                    {found.map((f, i) => (
                      <li key={i}>
                        <Icon name="check" size={16} /> {f.name}
                        {f.zone ? <span className="muted small"> · zona {f.zone === 'characters' ? 'Personagens' : f.zone === 'leader' ? 'Líder' : f.zone}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="camwiz-warn">Procurando cartas…</p>
                )}
                <p className="small muted">
                  Se errar uma carta durante a partida, clique nela e escolha a certa: o app aprende. Na partida, o reconhecimento fica bem melhor porque usa a lista do seu
                  deck.
                </p>
              </>
            )}
          </div>
        </div>
        <div className="row camwiz-nav">
          <button disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Voltar
          </button>
          <span className="spacer" />
          {step < STEPS.length - 1 ? (
            <button className="primary" onClick={() => setStep((s) => s + 1)}>
              Próximo
            </button>
          ) : (
            <button className="primary" onClick={finish}>
              Pronto!
            </button>
          )}
        </div>
    </Dialog>
  )
}
