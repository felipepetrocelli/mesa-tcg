export type CamDevice = { deviceId: string; label: string }

export async function listCameras(): Promise<CamDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Câmera ${i + 1}` }))
}

export async function openCamera(deviceId?: string, withMic = true): Promise<MediaStream> {
  const video: MediaTrackConstraints = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
  }
  if (deviceId) video.deviceId = { exact: deviceId }
  else video.facingMode = { ideal: 'environment' }
  return navigator.mediaDevices.getUserMedia({
    video,
    audio: withMic ? { echoCancellation: true, noiseSuppression: true } : false,
  })
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop())
}
