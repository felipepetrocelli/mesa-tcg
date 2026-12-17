/** Avisos do sistema (notificação do celular/PC) quando o app está em segundo plano:
 * sua vez, ataque, oponente entrou, partida rápida encontrada, rodada do torneio.
 * Só funciona com o app aberto (aba ou app instalado em segundo plano). */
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
  return Notification.permission === 'granted'
}
export const setNotif = (on: boolean) => localStorage.setItem(KEY, on ? '1' : '0')

export function bgNotify(text: string, tag = 'playmat') {
  if (!notifOn() || document.visibilityState === 'visible') return
  const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body: text, tag, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [120, 60, 120], renotify: true }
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
