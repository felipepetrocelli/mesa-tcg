import { useEffect } from 'react'

/**
 * Não deixa a tela do celular apagar enquanto `active` (partida aberta): com a tela apagada a câmera e a conexão param.
 * O sistema solta a trava quando o app sai da frente, então ela é pedida de novo na volta.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let asking = false
    let stopped = false
    const ask = async () => {
      if (asking || (lock && !lock.released) || document.visibilityState !== 'visible') return
      asking = true
      try {
        const got = await navigator.wakeLock.request('screen')
        if (stopped) void got.release()
        else lock = got
      } catch {
        /* bateria fraca ou navegador sem permissão: a tela segue o tempo normal do aparelho */
      } finally {
        asking = false
      }
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release()
    }
  }, [active])
}
