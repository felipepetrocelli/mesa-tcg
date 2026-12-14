export type CamDevice = { deviceId: string; label: string }

export async function listCameras(): Promise<CamDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Câmera ${i + 1}` }))
}

const videoConstraints = (deviceId?: string): MediaTrackConstraints => {
  const v: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
  if (deviceId) v.deviceId = { exact: deviceId }
  else v.facingMode = { ideal: 'environment' }
  return v
}

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true }

const retryable = (e: unknown) => {
  const n = (e as Error)?.name
  return n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'NotReadableError' || n === 'AbortError'
}

/**
 * Abre câmera (+ microfone se houver). Se algo não existir ou estiver ocupado,
 * tenta de novo com menos exigências: sem microfone, sem a câmera salva, com resolução padrão.
 */
export async function openCamera(deviceId?: string, withMic = true): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = []
  if (withMic) attempts.push({ video: videoConstraints(deviceId), audio: AUDIO })
  attempts.push({ video: videoConstraints(deviceId), audio: false })
  if (deviceId) {
    if (withMic) attempts.push({ video: videoConstraints(), audio: AUDIO })
    attempts.push({ video: videoConstraints(), audio: false })
  }
  attempts.push({ video: true, audio: false })
  let last: unknown
  for (const c of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(c)
    } catch (e) {
      last = e
      if (!retryable(e)) throw e
    }
  }
  throw last
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop())
}
