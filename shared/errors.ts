/** Aviso automático de erro: o que vale a pena mandar e como juntar repetidos. Usado pelo site e pelo servidor. */
export type ErrorLike = { name?: string; message: string; stack?: string }

/** O que o app manda. Sem conta, nome nem código de sala: só o necessário para achar o defeito. */
export type ErrorReport = {
  message: string
  stack: string
  /** Tela aberta ("treino", "partida online"…). */
  screen: string
  browser: string
  /** Hora da compilação (ms) e commit da versão que falhou. */
  build: string
  commit: string
  /** A tela caiu (true) ou algo falhou sem fechar o app (false). */
  crash: boolean
}

/** Como o admin vê: um por defeito, com quantas vezes foi avisado. */
export type ErrorRow = Omit<ErrorReport, 'build'> & { id: string; first: number; at: number; times: number; done: boolean }

export const ERROR_ID = 'err:'

/** Arquivo do app em que o erro aconteceu, sem o código que muda a cada versão: "/assets/SoloPractice-Bx12_a.js" vira "SoloPractice". */
const fileOf = (stack: string) => stack.match(/\/assets\/([\w.-]+?)-[\w-]{8}\.js/)?.[1] ?? ''

/** Dois erros com a mesma chave são o mesmo defeito, mesmo em versões diferentes do app. */
export const errorKey = (message: string, stack: string) =>
  `${message.replace(/\b(https?|blob):\S+/g, 'URL').replace(/\d+/g, '#').trim().slice(0, 200)}|${fileOf(stack)}`

/** Uma parte do app não baixou: saiu versão nova (o arquivo antigo não existe mais) ou a internet caiu. Recarregar resolve. */
export const isOldChunk = (e: ErrorLike) =>
  /dynamically imported module|importing a module script failed|unable to preload css|not a valid JavaScript MIME type/i.test(e.message)

/** Falhas que não são defeito do app: internet, permissão da câmera, som bloqueado, extensão ou tradutor do navegador. */
export function isNoise(e: ErrorLike, origin: string) {
  if (isOldChunk(e)) return true
  if (['AbortError', 'NotAllowedError', 'NotReadableError', 'OverconstrainedError'].includes(e.name ?? '')) return true
  if (/failed to fetch|load failed|networkerror|network request failed|sem conexão com o servidor|resizeobserver loop|^script error/i.test(e.message)) return true
  const stack = e.stack ?? ''
  return /(chrome|moz|safari(-web)?)-extension:/.test(stack) || !stack.includes(origin)
}
