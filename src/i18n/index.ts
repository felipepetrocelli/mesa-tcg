import { touchWords } from './touch'
import { makeTranslator, type Translator } from './tr'

export type Lang = 'pt' | 'en'
const KEY = 'mesa.lang'

/** Escolha da pessoa; sem escolha, quem já jogava aqui ou tem português no navegador fica em português. */
function detect(): Lang {
  // Tela de transmissão: o idioma vem no link, porque o navegador do OBS não tem a escolha da pessoa.
  const inUrl = new URLSearchParams(globalThis.location?.search ?? '').get('lang')
  if (inUrl === 'pt' || inUrl === 'en') return inUrl
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'pt' || saved === 'en') return saved
    if (localStorage.getItem('mesa.name')) return 'pt'
  } catch {
    /* sem armazenamento */
  }
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || 'pt']
  return langs.some((l) => /^pt\b/i.test(l)) ? 'pt' : 'en'
}

export const LANG: Lang = detect()
export const EN = LANG === 'en'
/** Para datas e horas. */
export const LOCALE = EN ? (/^en\b/i.test(navigator.language) ? navigator.language : 'en-US') : 'pt-BR'

/** Tela de toque, sem mouse: "clique" vira "toque" (touch.ts). */
export const TOUCH = !!globalThis.matchMedia?.('(hover: none)').matches

let translator: Translator = (t) => t
/** Texto que não passa pelo JSX (aviso do sistema, compartilhar, título da aba, desenho em canvas). */
export const tr = (text: string) => (TOUCH ? touchWords(translator(text), EN) : translator(text))
/** Quando a mesma palavra em português pede traduções diferentes ("Entrar" na sala ou na conta). */
export const pick = (pt: string, en: string) => (EN ? en : pt)

/** Troca o idioma e recarrega (só aparece fora da partida). */
export function setLang(l: Lang) {
  localStorage.setItem(KEY, l)
  const url = new URL(location.href)
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang')
    location.assign(url)
  } else location.reload()
}

/** Antes da primeira tela. Se o dicionário não baixar, o app abre em português. */
export async function startLang() {
  // O service worker não lê o localStorage: guarda o idioma onde ele alcança, para os avisos com o app fechado.
  if ('caches' in window) void caches.open('playmat-live-lang').then((c) => c.put('/lang', new Response(LANG))).catch(() => {})
  if (!EN) return
  try {
    translator = makeTranslator((await import('./en/index.ts')).default)
  } catch {
    return
  }
  document.documentElement.lang = 'en'
  const ask = window.confirm.bind(window)
  window.confirm = (m) => ask(tr(m ?? ''))
}
