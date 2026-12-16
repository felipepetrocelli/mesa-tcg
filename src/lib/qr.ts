
/** Lê o QR code de uma imagem (ex.: a imagem de compartilhar deck do OPlayTCG). */
export async function readQrFromImage(file: Blob): Promise<string | null> {
  const { default: jsQR } = await import('jsqr')
  const bmp = await createImageBitmap(file)
  try {
    // Tenta no tamanho original e reduzido (QR pequeno em imagem grande, ou o contrário).
    for (const scale of [1, 0.5, 2]) {
      const w = Math.round(bmp.width * scale)
      const h = Math.round(bmp.height * scale)
      if (w > 4000 || h > 4000 || w < 100) continue
      const cv = document.createElement('canvas')
      cv.width = w
      cv.height = h
      const g = cv.getContext('2d', { willReadFrequently: true })!
      g.drawImage(bmp, 0, 0, w, h)
      const d = g.getImageData(0, 0, w, h)
      const r = jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' })
      if (r?.data) return r.data
    }
    return null
  } finally {
    bmp.close()
  }
}
