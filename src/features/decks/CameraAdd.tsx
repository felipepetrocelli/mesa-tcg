import { useCallback, useEffect, useRef, useState } from 'react'
import { cardTag, type Card } from './cards'
import type { Cards } from './collection'
import { addRows, batchSize, batchTotals, emptyBatch, fixCard, freshCards, readTable, setRow, takeTable, type OnTable } from './cameraBatch'
import { IdentifyDialog } from '../camera/IdentifyDialog'
import { cameraErrorText, listCameras, openCamera, stopStream, type CamDevice } from '../camera/media'
import type { Tracked } from '../camera/useRecognition'
import { VideoView, type Teach } from '../camera/VideoView'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import './camera-add.css'

type Props = {
  owned: Cards
  byId: Map<string, Card>
  onChange: (cards: Cards) => void
  onClose: () => void
}

/** Somar cartas físicas à coleção: a câmera lê a mesa, o jogador confere a lista e só então ela entra. */
export function CameraAdd({ owned, byId, onChange, onClose }: Props) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [cams, setCams] = useState<CamDevice[]>([])
  // Começa na câmera escolhida para as partidas.
  const [cam, setCam] = useState(() => localStorage.getItem('mesa.cam') ?? '')
  const [tries, setTries] = useState(0)
  const [table, setTable] = useState<OnTable[]>([])
  const [batch, setBatch] = useState(emptyBatch)
  const [fix, setFix] = useState<{ crop: string; teach: Teach; card: Card | null } | null>(null)
  const [done, setDone] = useState<{ n: number; before: Cards } | null>(null)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    let off = false
    let mine: MediaStream | null = null
    setErr(null)
    openCamera(cam || undefined, false)
      .then(async (s) => {
        if (off) return stopStream(s)
        mine = s
        setStream(s)
        const all = await listCameras()
        if (!off) setCams(all)
      })
      .catch((e: Error) => !off && setErr(cameraErrorText(e)))
    return () => {
      off = true
      stopStream(mine)
      setStream(null)
    }
  }, [cam, tries])

  const last = useRef<Tracked[] | null>(null)
  const onTracks = useCallback((tracks: Tracked[]) => {
    if (last.current === tracks) return
    last.current = tracks
    const now = tracks.flatMap((t) => (t.card ? [{ id: t.card.id, sure: t.confident }] : []))
    setTable(now)
    setBatch((b) => readTable(b, now))
  }, [])

  const fresh = freshCards(batch, table)
  const size = batchSize(batch)
  const used = stream?.getVideoTracks()[0]?.getSettings().deviceId ?? cam

  const take = (again = false) => {
    setDone(null)
    setLeaving(false)
    setBatch(takeTable(batch, table, again))
  }
  const save = () => {
    setLeaving(false)
    setDone({ n: size, before: Object.fromEntries(batch.rows.map((r) => [r.base, owned[r.base] ?? 0])) })
    onChange(batchTotals(batch, owned))
    // As cartas continuam na mesa: seguem marcadas como já anotadas.
    setBatch({ ...batch, rows: [] })
  }
  const close = () => (size && !leaving ? setLeaving(true) : onClose())

  return (
    <Dialog className="cam-add" icon="camera" title="Somar pela câmera" onClose={close} stay>
      <div className="ca-body">
        <div className="ca-cam">
          {err ? (
            <div className="ca-err">
              <p className="error">{err}</p>
              <button onClick={() => setTries(tries + 1)}>Tentar de novo</button>
            </div>
          ) : (
            <VideoView
              stream={stream}
              muted
              label="Sua câmera"
              placeholder="Abrindo a câmera…"
              controls
              recognize
              solo
              side="mine"
              onTracks={onTracks}
              onPick={(crop, teach) => setFix({ crop, teach, card: null })}
              onCardClick={(card, crop, teach) => setFix({ crop, teach, card })}
            />
          )}
          {cams.length > 1 && (
            <label className="ca-pick">
              Câmera
              <select value={used} onChange={(e) => setCam(e.target.value)}>
                {cams.map((c) => (
                  <option key={c.deviceId} value={c.deviceId}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="primary ca-take" disabled={!fresh.length} onClick={() => take()}>
            <Icon name="plus" size={18} />{' '}
            {fresh.length ? (fresh.length === 1 ? 'Anotar 1 carta da mesa' : `Anotar ${fresh.length} cartas da mesa`) : table.length ? 'Cartas da mesa já anotadas' : 'Procurando cartas…'}
          </button>
          {!fresh.length && table.length > 0 ? (
            <p className="muted small ca-tip">
              Troque as cartas da mesa e anote as próximas.{' '}
              <button className="link-btn" onClick={() => take(true)}>
                São outras cópias? Anotar de novo
              </button>
            </p>
          ) : (
            <p className="muted small ca-tip">Espalhe as cartas viradas para cima, sem uma cobrir a outra. Numa mesa lisa, sem desenho, o app lê melhor. Leu errado ou não leu? Clique na carta, no vídeo.</p>
          )}
        </div>
        <div className="ca-list">
          <h3>Cartas anotadas{size ? ` (${size})` : ''}</h3>
          {done && (
            <div className="undo-bar" role="status">
              <span>{done.n === 1 ? '1 carta somada à sua coleção.' : `${done.n} cartas somadas à sua coleção.`}</span>
              <button
                onClick={() => {
                  onChange(done.before)
                  setDone(null)
                }}
              >
                Desfazer
              </button>
            </div>
          )}
          {batch.rows.length ? (
            <ul>
              {batch.rows.map((r) => {
                const name = byId.get(r.base)?.name ?? r.base
                return (
                  <li key={r.base} data-card-id={r.id}>
                    <CardImg id={r.id} alt="" card={byId.get(r.id)} />
                    <span className="ca-name">
                      <strong>{name}</strong>
                      <small className="muted">
                        {cardTag(r.base, byId.get(r.base))} · {owned[r.base] ? `você já tem ${owned[r.base]}` : 'nova na coleção'}
                      </small>
                      {r.check && <small className="ca-check">Confira: leitura sem certeza</small>}
                    </span>
                    <span className="col-ctl">
                      <button aria-label={`Tirar 1 ${name}`} onClick={() => setBatch(setRow(batch, r.base, r.n - 1))}>
                        −
                      </button>
                      <b>{r.n}</b>
                      <button aria-label={`Pôr mais 1 ${name}`} onClick={() => setBatch(setRow(batch, r.base, r.n + 1))}>
                        +
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            !done && <p className="muted small">Nada entra na coleção sem você conferir: anote as cartas da mesa, veja a lista aqui e some tudo no fim.</p>
          )}
          {leaving && size > 0 ? (
            <div className="ca-leave" role="alert">
              <p>Você ainda não somou as cartas anotadas.</p>
              <button
                className="primary"
                onClick={() => {
                  save()
                  onClose()
                }}
              >
                Somar e fechar
              </button>
              <button onClick={onClose}>Fechar sem somar</button>
              <button onClick={() => setLeaving(false)}>Continuar</button>
            </div>
          ) : (
            size > 0 && (
              <button className="primary ca-save" onClick={save}>
                {size === 1 ? 'Somar 1 carta à coleção' : `Somar ${size} cartas à coleção`}
              </button>
            )
          )}
        </div>
      </div>
      {fix && (
        <IdentifyDialog
          crop={fix.crop}
          onClose={() => setFix(null)}
          onIgnore={() => {
            fix.teach(null)
            if (fix.card) setBatch((b) => fixCard(b, fix.card!.id, null))
            setFix(null)
          }}
          onChoose={(c) => {
            // Sem contorno no lugar clicado, a câmera não vai achar a carta sozinha: ela entra direto na lista.
            const found = fix.teach(c)
            setBatch((b) => (fix.card ? fixCard(b, fix.card.id, c.id) : found ? b : addRows(b, [{ id: c.id, sure: true }])))
            setDone(null)
            setFix(null)
          }}
        />
      )}
    </Dialog>
  )
}
