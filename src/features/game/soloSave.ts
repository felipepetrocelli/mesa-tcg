/** Partida contra o robô ou solo guardada neste navegador, para voltar depois de fechar a aba. */
import type { Snap } from './SoloPractice'
import type { TrainSetup } from './training'

/** Prática solo e "Contra o robô" (não vale para torneio nem robô × robô). */
export const SOLO_SAVE = 'mesa.solo.save'
/** Treino de confronto: guardado à parte, para um não apagar o outro. */
export const TRAIN_SAVE = 'mesa.train.save'

/** Partida do modo selado contra o robô. */
export const SEALED_SAVE = 'mesa.sealed.save'
export const trainKey = (s?: TrainSetup) => (s?.sealed ? SEALED_SAVE : TRAIN_SAVE)

export type SoloSave = { at: number; g: Snap; bot: boolean; train?: TrainSetup }

export function loadSolo(key: string): SoloSave | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as SoloSave | null
    if (!v || !v.g || v.g.turn < 1 || v.g.winner != null || Date.now() - v.at > 3 * 24 * 3600_000) return null
    return v
  } catch {
    return null
  }
}
