import type { Puzzle } from '../../../shared/daily'

/** Texto da aula de um Líder. `pt.ts` e `en.ts` têm sempre os mesmos Líderes, na mesma forma (tests/unit/lessons.test.ts confere). */
export type Lesson = {
  /** O jeito do deck em poucas palavras. */
  style: string
  /** Quanto é difícil de jogar: 1 a 3. */
  hard: 1 | 2 | 3
  /** O que o efeito do Líder faz e por que ele vence. */
  idea: string
  /** Começo, meio e fim da partida. */
  plan: [string, string, string]
  /** Cartas do deck pronto e para que servem. */
  keys: [id: string, why: string][]
  care: string[]
  /** Por que a resposta é essa: mão inicial, jogada do turno e as duas mesas para vencer. */
  why: { hand: string; turn: string; win: [string, string] }
}

/** Uma jogada: "play ID" (jogar da mão), "act ID" (efeito), "atk ID>L" (atacar o Líder) ou "atk ID>ID". `win` = parte das partidas simuladas em que ela venceu. */
export type TurnOption = { mv: string; win: number }
/** As situações de um Líder (lessonDrills.json, montado com scripts/lesson-boards.ts). */
export type Drills = {
  hand: { first: boolean; cards: string[]; keep: number; swap: number }
  turn: { board: Puzzle; opts: TurnOption[] }
  win: [Puzzle, Puzzle]
}
