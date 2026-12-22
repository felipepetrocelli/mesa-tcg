import { useSyncExternalStore } from 'react'
import { cardTextPt } from '../features/decks/cardText'
import { LANG } from '../i18n'

/** Idioma do texto das cartas (não muda o resto do app). A escolha vale para todas as cartas e fica no navegador. */
export type CardLang = 'pt' | 'en'
const KEY = 'mesa.cardLang'

/** Sem escolha feita, o texto das cartas acompanha o idioma do app. */
const read = (): CardLang => {
  const saved = localStorage.getItem(KEY)
  return saved === 'pt' || saved === 'en' ? saved : LANG
}
let lang: CardLang = read()
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function setCardLang(l: CardLang) {
  lang = l
  localStorage.setItem(KEY, l)
  emit()
}
// Outra aba aberta trocou o idioma.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return
  lang = read()
  emit()
})

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
export const useCardLang = () => useSyncExternalStore(subscribe, () => lang)

/** Função que devolve o texto da carta no idioma escolhido. */
export function useCardText(): (en: string) => string {
  return useCardLang() === 'pt' ? cardTextPt : same
}
const same = (s: string) => s

// Desenhadas porque o Windows mostra o emoji de bandeira como letras.
const BR = (
  <svg viewBox="0 0 28 20" aria-hidden="true">
    <rect width="28" height="20" fill="#009b3a" />
    <path d="M14 2.4 25.4 10 14 17.6 2.6 10Z" fill="#fedf00" />
    <circle cx="14" cy="10" r="4.5" fill="#002776" />
    <path d="M9.7 9a11 11 0 0 1 8.6 2.5" fill="none" stroke="#fff" strokeWidth="1" />
  </svg>
)
const US = (
  <svg viewBox="0 0 28 20" aria-hidden="true">
    <rect width="28" height="20" fill="#fff" />
    {[0, 2, 4, 6, 8, 10, 12].map((i) => (
      <rect key={i} y={(i * 20) / 13} width="28" height={20 / 13} fill="#b22234" />
    ))}
    <rect width="12" height={(7 * 20) / 13} fill="#3c3b6e" />
    {[2, 5.4, 8.8].flatMap((y) => [2, 4.7, 7.3, 10].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r=".7" fill="#fff" />))}
  </svg>
)

/** Bandeiras do Brasil e dos EUA: em que idioma o texto das cartas aparece. */
export function CardLangFlags() {
  const cur = useCardLang()
  return (
    <span className="lang-flags" role="group" aria-label="Idioma do texto da carta">
      {(['pt', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          className={cur === l ? 'on' : ''}
          aria-pressed={cur === l}
          aria-label={l === 'pt' ? 'Português' : 'Inglês'}
          title={l === 'pt' ? 'Texto das cartas em português' : 'Texto das cartas em inglês'}
          onClick={() => setCardLang(l)}
        >
          {l === 'pt' ? BR : US}
        </button>
      ))}
    </span>
  )
}
