/** Motivos de denúncia. Os ids ficam salvos: não mude nem reaproveite. */
export const REASONS = {
  camera: 'Mostrou algo impróprio na câmera',
  ofensa: 'Ofendeu, ameaçou ou discriminou',
  assedio: 'Assédio ou conteúdo sexual',
  foto: 'Foto de perfil imprópria',
  trapaca: 'Trapaceou',
  outro: 'Outro motivo',
} as const
export type Reason = keyof typeof REASONS

/** Jogador bloqueado: pela conta e, se veio da partida rápida, também pelo navegador (`browser` = resumo do número dele). */
export type Block = { id: string; user: string | null; browser: string | null; name: string; at: number }

/** Como a fila reconhece uma pessoa: "u:<conta>" e "n:<navegador>". */
export const playerKeys = (p: { user: string | null; browser: string | null }) => [p.user && `u:${p.user}`, p.browser && `n:${p.browser}`].filter((k): k is string => !!k)
