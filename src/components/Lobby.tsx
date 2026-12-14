import { useState } from 'react'
import type { CamDevice } from '../lib/media'
import { normalizeCode } from '../lib/room'
import { VideoView } from './VideoView'

type Props = {
  name: string
  setName: (n: string) => void
  cameras: CamDevice[]
  cameraId: string
  setCameraId: (id: string) => void
  preview: MediaStream | null
  camError: string | null
  initialCode: string
  onCreate: () => void
  onJoin: (code: string) => void
}

export function Lobby(p: Props) {
  const [code, setCode] = useState(p.initialCode)
  const ready = !!p.preview && p.name.trim().length > 0

  return (
    <div className="lobby">
      <header>
        <h1>Mesa TCG</h1>
        <p>Jogue com suas cartas físicas pela câmera. Começando por One Piece Card Game.</p>
      </header>

      <div className="lobby-grid">
        <section className="panel">
          <h2>1. Sua câmera</h2>
          <p className="muted">Aponte a câmera de cima para o seu playmat, com boa luz e sem reflexo nos sleeves. Você fica embaixo da imagem.</p>
          <label>
            Câmera
            <select value={p.cameraId} onChange={(e) => p.setCameraId(e.target.value)}>
              {p.cameras.length === 0 && <option value="">Padrão</option>}
              {p.cameras.map((c) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {p.camError && <div className="error">{p.camError}</div>}
          <VideoView stream={p.preview} muted label="Prévia" placeholder="Permita o acesso à câmera" zones />
          <p className="muted small">
            Encaixe a câmera para que o playmat preencha a imagem e coloque cada carta na zona indicada. Isso monta o tabuleiro virtual que o
            oponente vê.
          </p>
        </section>

        <section className="panel">
          <h2>2. Seu nome</h2>
          <input value={p.name} maxLength={24} placeholder="Ex.: Felipe" onChange={(e) => p.setName(e.target.value)} />

          <h2>3. Jogar</h2>
          <button className="primary" disabled={!ready} onClick={p.onCreate}>
            Criar sala
          </button>
          <div className="or">ou entre com um código</div>
          <div className="join">
            <input
              value={code}
              placeholder="Código da sala"
              maxLength={8}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
            />
            <button disabled={!ready || code.length < 4} onClick={() => p.onJoin(code)}>
              Entrar
            </button>
          </div>
          {!ready && <p className="muted small">Libere a câmera e digite seu nome para continuar.</p>}
        </section>
      </div>
    </div>
  )
}
