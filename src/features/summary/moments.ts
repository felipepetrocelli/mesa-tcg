/** Momentos principais da partida por câmera: quais fotos ficam no resumo. Sem tela e sem navegador. */
/** Mudança do contador principal (Vida, Prêmios, pontos) de um jogador. */
export type LifeDrop = { who: 'me' | 'opp'; from: number; to: number }
export type Moment = {
  at: number
  /** Turno da partida em que a foto foi tirada. */
  turn: number
  /** Começo, vida perdida, virada de turno (só completa o resumo) ou fim. */
  kind: 'start' | 'life' | 'turn' | 'end'
  life?: LifeDrop[]
  /** Fotos da minha mesa e da mesa do oponente. */
  mine?: Blob
  opp?: Blob
}

export const MAX_MOMENTS = 8
/** Quem clica duas vezes no contador perdeu 2 de Vida (ou pegou 2 prêmios) no mesmo golpe. */
const SAME_HIT = 6000

/** Junta uma mudança de Vida. `add`: é um momento novo, que precisa de foto. `up`: jogo de pontos, onde o que conta é subir. */
export function addLife(list: Moment[], d: LifeDrop, at: number, turn: number, up = false): { list: Moment[]; add: Moment | null } {
  const counts = (x: LifeDrop) => (up ? x.to > x.from : x.to < x.from)
  const last = list.at(-1)
  if (last?.kind === 'life' && last.turn === turn && at - last.at < SAME_HIT) {
    const old = last.life!.find((x) => x.who === d.who)
    const life = (old ? last.life!.map((x) => (x === old ? { ...x, to: d.to } : x)) : [...last.life!, d]).filter(counts)
    // Clique errado, desfeito na hora: não houve dano.
    return { list: life.length ? [...list.slice(0, -1), { ...last, life }] : list.slice(0, -1), add: null }
  }
  if (!counts(d)) return { list, add: null }
  const add: Moment = { at, turn, kind: 'life', life: [d] }
  return { list: [...list, add], add }
}

const lost = (m: Moment) => (m.life ?? []).reduce((n, d) => n + Math.abs(d.from - d.to), 0)

/** Passou do limite: saem as viradas de turno e, depois, os danos menores. Entre iguais, o que está mais perto de outra foto. */
export function trim(list: Moment[], max = MAX_MOMENTS): Moment[] {
  let out = list
  while (out.length > max) {
    let worst = -1
    let score = Infinity
    out.forEach((m, i) => {
      if (m.kind === 'start' || m.kind === 'end') return
      const gap = Math.min(m.at - (out[i - 1]?.at ?? -Infinity), (out[i + 1]?.at ?? Infinity) - m.at)
      // O intervalo só desempata: fica sempre abaixo de 1.
      const s = (m.kind === 'turn' ? 0 : lost(m)) + Math.min(gap, 1e9) / 1e10
      if (s < score) [worst, score] = [i, s]
    })
    if (worst < 0) break
    out = out.filter((_, i) => i !== worst)
  }
  return out
}

/** Fotos que podem ir para os stories: só as da minha mesa. O oponente aceitou o resumo nos dois aparelhos, não uma imagem pública. */
export const myShots = (list: Moment[]): Moment[] => list.filter((m) => m.mine).map((m) => ({ ...m, opp: undefined }))

/** A foto sugerida: o último golpe meu; sem ele, o fim; sem fim, a mais recente. `mine`: de quem é o contador que o meu golpe muda (a Vida do oponente ou os meus prêmios e pontos). */
export const bestShot = (list: Moment[], mine: LifeDrop['who'] = 'opp'): Moment | undefined =>
  list.findLast((m) => m.life?.some((d) => d.who === mine)) ?? list.findLast((m) => m.kind === 'end') ?? list.at(-1)

/** Duração para o jogador: "48 min", "1 h 05 min". */
export function duration(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return 'menos de 1 min'
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}
