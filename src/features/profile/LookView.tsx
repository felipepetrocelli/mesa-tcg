import { useEffect, useRef, useState } from 'react'
import { AVATARS, BACKS, MATS, type AvatarId, type BackId, type MatId } from '../../../shared/look'
import { accountAvailable, type Session } from '../account/account'
import { PrivacyLink, TermsLink } from '../../shared/LegalLinks'
import { Avatar } from './Avatar'
import { changeLook, cropPhoto, removePhoto, sendPhoto, useMyLook } from './look'
import { AVATAR_NAMES, BACK_NAMES, MAT_NAMES } from './lookArt'

/** Personalizar: tapete, verso das cartas e figura ou foto do perfil. Vale na hora. */
export function LookView({ session, name, onClose }: { session: Session | null; name: string; onClose: () => void }) {
  const me = useMyLook()
  const { look, status, photo } = me
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setErr(null)
    try {
      await f()
      return true
    } catch (e) {
      setErr((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  const choose = (part: { mat?: MatId; back?: BackId; avatar?: AvatarId }) =>
    void changeLook(part, session).then(
      () => setErr(null),
      () => setErr('Mudou neste aparelho, mas não consegui salvar na conta. Tentamos de novo quando você abrir o app.'),
    )
  const open = (f: File | undefined) => {
    if (!f) return
    setErr(null)
    const url = URL.createObjectURL(f)
    const i = new Image()
    i.onload = () => (i.naturalWidth ? setImg(i) : setErr('Não consegui abrir essa imagem. Tente outra foto.'))
    i.onerror = () => {
      URL.revokeObjectURL(url)
      setErr('Não consegui abrir essa imagem. Tente outra foto.')
    }
    i.src = url
  }
  useEffect(() => () => void (img && URL.revokeObjectURL(img.src)), [img])

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog lk-dialog" role="dialog" aria-label="Personalizar" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>Personalizar</strong>
          <button onClick={onClose}>Fechar</button>
        </div>
        <p className="muted small">
          {session
            ? 'O oponente e quem assiste também veem o que você escolher. Fica salvo na sua conta.'
            : 'O oponente e quem assiste também veem o que você escolher. Fica salvo neste navegador; entre na sua conta para levar para outros aparelhos.'}
        </p>
        {err && <div className="error" role="alert">{err}</div>}

        <section>
          <h3>Tapete</h3>
          <div className="lk-grid" role="radiogroup" aria-label="Tapete">
            {(['', ...MATS] as const).map((id) => (
              <button key={id} className="lk-opt" role="radio" aria-checked={look.mat === id} onClick={() => choose({ mat: id })}>
                <span className="lk-mat" data-mat={id || undefined} />
                {MAT_NAMES[id]}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Verso das cartas</h3>
          <div className="lk-grid backs" role="radiogroup" aria-label="Verso das cartas">
            {(['', ...BACKS] as const).map((id) => (
              <button key={id} className="lk-opt" role="radio" aria-checked={look.back === id} onClick={() => choose({ back: id })}>
                <span className="lk-back" data-back={id || undefined} />
                {BACK_NAMES[id]}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Figura do perfil</h3>
          <div className="lk-grid avas" role="radiogroup" aria-label="Figura do perfil">
            <button className="lk-opt" role="radio" aria-checked={look.avatar === ''} aria-label="Inicial do nome" title="Inicial do nome" onClick={() => choose({ avatar: '' })}>
              <Avatar name={name} avatar="" size={48} />
            </button>
            {photo && (
              <button className="lk-opt" role="radio" aria-checked={look.avatar === 'foto'} aria-label="Minha foto" title="Minha foto" onClick={() => choose({ avatar: 'foto' })}>
                <Avatar name={name} avatar={photo} size={48} />
              </button>
            )}
            {AVATARS.map((id) => (
              <button key={id} className="lk-opt" role="radio" aria-checked={look.avatar === id} aria-label={AVATAR_NAMES[id]} title={AVATAR_NAMES[id]} onClick={() => choose({ avatar: id })}>
                <Avatar name={name} avatar={id} size={48} />
              </button>
            ))}
          </div>

          {!accountAvailable ? null : !session ? (
            <p className="muted small lk-photo">Para usar uma foto sua, entre na sua conta na tela inicial.</p>
          ) : img ? (
            <Crop
              img={img}
              busy={busy}
              onCancel={() => setImg(null)}
              onDone={(data) => void run(() => sendPhoto(data, session)).then((ok) => ok && setImg(null))}
            />
          ) : (
            <div className="lk-photo">
              {photo && <Avatar name={name} avatar={photo} size={72} />}
              <div>
                {status === 'pending' && <p className="lk-status wait small" role="status">Sua foto está esperando a nossa conferência. Até lá, só você vê a foto; os outros veem a inicial do seu nome.</p>}
                {status === 'refused' && <p className="lk-status no small" role="status">Sua foto não foi aceita e foi apagada. Escolha outra que siga os <TermsLink>termos de uso</TermsLink>.</p>}
                {status === 'ok' && <p className="small" role="status">Sua foto foi aprovada e aparece para os outros jogadores.</p>}
                <p className="muted small">
                  A foto é pública: qualquer jogador pode ver. Conferimos cada uma antes de aparecer. Use uma imagem que você pode usar, sem nudez, ofensas nem o rosto de outra pessoa sem autorização. Veja a <PrivacyLink>política de privacidade</PrivacyLink>.
                </p>
                <div className="row">
                  <button disabled={busy} onClick={() => file.current?.click()}>
                    {photo ? 'Trocar foto' : 'Enviar uma foto'}
                  </button>
                  {photo && (
                    <button disabled={busy} onClick={() => void run(() => removePhoto(session))}>
                      Apagar foto
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              open(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </section>
      </div>
    </div>
  )
}

const BOX = 220
/** Escolhe o pedaço da foto: arrastar move, a barra aproxima. */
function Crop({ img, busy, onCancel, onDone }: { img: HTMLImageElement; busy: boolean; onCancel: () => void; onDone: (data: string) => void }) {
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  const [zoom, setZoom] = useState(1)
  /** Centro do recorte, em pixels da foto. */
  const [center, setCenter] = useState({ x: w / 2, y: h / 2 })
  const side = Math.min(w, h) / zoom
  const clamp = (v: number, max: number) => Math.min(max - side / 2, Math.max(side / 2, v))
  const [cx, cy] = [clamp(center.x, w), clamp(center.y, h)]
  const k = BOX / side
  const move = (dx: number, dy: number) => setCenter({ x: clamp(cx + dx, w), y: clamp(cy + dy, h) })
  return (
    <div className="lk-photo lk-crop">
      <div
        className="lk-crop-box"
        tabIndex={0}
        role="img"
        aria-label="Prévia da foto. Arraste ou use as setas para enquadrar"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => e.buttons && move(-e.movementX / k, -e.movementY / k)}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
          if (!d) return
          e.preventDefault()
          move((d[0] * side) / 20, (d[1] * side) / 20)
        }}
      >
        <img src={img.src} alt="" draggable={false} style={{ width: w * k, height: h * k, left: BOX / 2 - cx * k, top: BOX / 2 - cy * k }} />
      </div>
      <label className="small">
        Aproximar
        <input type="range" min={1} max={4} step={0.02} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
      </label>
      <span className="muted small">Arraste a foto para enquadrar.</span>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => onDone(cropPhoto(img, cx - side / 2, cy - side / 2, side))}>
          {busy ? 'Enviando…' : 'Usar esta foto'}
        </button>
        <button disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
