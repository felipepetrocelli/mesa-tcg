/** Avisos do sistema (notificação do celular/PC) quando o app está em segundo plano:
 * sua vez, ataque, oponente entrou, partida rápida encontrada, rodada do torneio.
 * Só funciona com o app aberto (aba ou app instalado em segundo plano). */
import { tr } from '../../i18n'

const KEY = 'mesa.notif'

export const notifSupported = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext
export const notifOn = () => notifSupported() && Notification.permission === 'granted' && localStorage.getItem(KEY) !== '0'

/** Pede a permissão (precisa vir de um clique). Não pergunta de novo se a pessoa já negou ou desligou. */
export async function askNotif(force = false) {
  if (!notifSupported()) return false
  if (!force && localStorage.getItem(KEY) === '0') return false
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      /* navegador antigo */
    }
  }
  if (Notification.permission === 'granted' && force) localStorage.setItem(KEY, '1')
  if (Notification.permission === 'granted') void syncPush()
  return Notification.permission === 'granted'
}
export const setNotif = (on: boolean) => {
  localStorage.setItem(KEY, on ? '1' : '0')
  // Desligou: tira este aparelho do servidor (não recebe mais avisos com o app fechado).
  if (!on && 'serviceWorker' in navigator)
    void navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription().then((sub) => sub?.unsubscribe()))
}

export function bgNotify(text: string, tag = 'playmat') {
  if (!notifOn() || document.visibilityState === 'visible') return
  const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body: tr(text), tag, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [120, 60, 120], renotify: true }
  const title = 'Playmat Live'
  const reg = 'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration() : Promise.resolve(undefined)
  void reg
    .then((r) => {
      if (r) return r.showNotification(title, opts)
      new Notification(title, opts)
    })
    .catch(() => {
      try {
        new Notification(title, opts)
      } catch {
        /* sem aviso */
      }
    })
}

/** Aviso com o app fechado (Web Push): registra este aparelho no servidor, ligado ao navegador e à conta (se tiver login). */
export async function syncPush() {
  try {
    const { BASE, loadSession } = await import('./account')
    const { clientId } = await import('../tourney/tourney')
    if (BASE === null || !notifOn() || !('serviceWorker' in navigator) || !('PushManager' in window)) return false
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      const r = await fetch(`${BASE}/api/push/key`)
      const { key } = (await r.json()) as { key: string }
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4))
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) })
    }
    const s = loadSession()
    await fetch(`${BASE}/api/push/sub`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(s ? { authorization: `Bearer ${s.token}` } : {}) },
      body: JSON.stringify({ endpoint: sub.endpoint, cid: clientId() }),
    })
    return true
  } catch {
    return false
  }
}
