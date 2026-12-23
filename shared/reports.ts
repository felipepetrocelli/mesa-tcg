/** Motivos de denúncia. Os ids ficam salvos: não mude nem reaproveite. */
export const REASONS = {
  camera: 'Mostrou algo impróprio na câmera',
  ofensa: 'Ofendeu, ameaçou ou discriminou',
  assedio: 'Assédio ou conteúdo sexual',
  foto: 'Foto de perfil imprópria',
  trapaca: 'Trapaceou',
  spam: 'Propaganda, golpe ou recados repetidos',
  outro: 'Outro motivo',
} as const
export type Reason = keyof typeof REASONS
/** Motivos que fazem sentido em cada lugar. */
export const CHAT_REASONS: Reason[] = ['ofensa', 'assedio', 'spam', 'outro']
export const PLAYER_REASONS = (Object.keys(REASONS) as Reason[]).filter((r) => r !== 'spam')

/** Recado de grupo denunciado, copiado para a denúncia: continua lá mesmo se o autor apagar. */
export type ReportedMessage = { id: number; text: string; at: number; group: string; groupName: string }

/** Jogador bloqueado: pela conta e, se veio da partida rápida, também pelo navegador (`browser` = resumo do número dele). */
export type Block = { id: string; user: string | null; browser: string | null; name: string; at: number }

/** Como a fila reconhece uma pessoa: "u:<conta>" e "n:<navegador>". */
export const playerKeys = (p: { user: string | null; browser: string | null }) => [p.user && `u:${p.user}`, p.browser && `n:${p.browser}`].filter((k): k is string => !!k)

/** Suspensão que vale agora para quem pergunta. `until` nulo = sem prazo. `account`: pela conta (senão, pelo navegador). */
export type Suspension = { reason: string; until: number | null; account: boolean }
/** Linha da lista do admin. `browsers` = quantos navegadores estão suspensos junto. */
export type SuspensionRow = { id: string; user: string | null; name: string; reason: string; at: number; until: number | null; browsers: number }
/** Duração em dias; 0 = sem prazo. */
export const SUSPEND_DAYS = [1, 7, 30, 0] as const

const day = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
export const suspendedUntil = (until: number | null) => (until ? `até ${day(until)}` : 'sem prazo para acabar')
/** Mensagem para quem foi suspenso. */
export const suspendedText = (s: Suspension) =>
  s.account ? `Sua conta está suspensa ${suspendedUntil(s.until)}. Motivo: ${s.reason}.` : `Este navegador está suspenso ${suspendedUntil(s.until)}. Motivo: ${s.reason}.`
