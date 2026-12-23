/** App instalável (PWA): manifesto + service worker simples. Só no site (https); no arquivo local não há como instalar. */
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIP | null = null
const subs = new Set<() => void>()

export function registerPwa() {
  if (typeof window === 'undefined' || location.protocol !== 'https:') return
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
    // Na primeira visita os arquivos baixaram antes de o service worker existir: ele guarda agora, e a próxima abertura já é rápida.
    const warm = async () => {
      const reg = await navigator.serviceWorker.ready
      const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(`${location.origin}/assets/`))
      reg.active?.postMessage({ type: 'warm', urls: [...new Set(urls)] })
    }
    window.addEventListener('load', () => setTimeout(() => void warm(), 3000))
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BIP
    subs.forEach((f) => f())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    subs.forEach((f) => f())
  })
}

/** Dá para mostrar o botão "Instalar"? (Chrome/Edge/Android.) */
export const canInstall = () => !!deferred
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
export const isIOS = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) // o iPad se apresenta como Mac
export function onInstallChange(f: () => void) {
  subs.add(f)
  return () => void subs.delete(f)
}
export async function promptInstall() {
  if (!deferred) return false
  await deferred.prompt()
  const r = await deferred.userChoice
  deferred = null
  subs.forEach((f) => f())
  return r.outcome === 'accepted'
}
