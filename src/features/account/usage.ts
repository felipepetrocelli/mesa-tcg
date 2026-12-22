import { BASE, loadSession } from './account'
import { clientId } from '../tourney/tourney'

/** Conta o uso do app para o painel do admin (um número aleatório deste navegador e, com login, a conta). */
export function hit(ev: 'visit' | 'online' | 'room' | 'join' | 'quick' | 'solo' | 'bot' | 'tourney', extra: { leader?: string | null; mode?: string } = {}) {
  // Navegador controlado por programa (testes automáticos) não é jogador.
  if (BASE === null || navigator.webdriver) return
  try {
    void fetch(`${BASE}/api/stats/hit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(loadSession() ? { authorization: `Bearer ${loadSession()!.token}` } : {}) },
      body: JSON.stringify({ cid: clientId(), ev, leader: extra.leader ?? undefined, mode: extra.mode }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* sem rede */
  }
}

let started = false
/** Visita + "online agora" (a cada 4 minutos enquanto a aba está aberta). */
export function startUsage() {
  if (started) return
  started = true
  hit('visit')
  setInterval(() => {
    if (document.visibilityState === 'visible') hit('online')
  }, 4 * 60_000)
}
