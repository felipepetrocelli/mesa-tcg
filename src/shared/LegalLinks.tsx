import { BASE } from '../features/account/account'
import { SITE_URL } from './brand'

/** No arquivo baixado as páginas não existem ao lado do app: abre as do site publicado. */
const base = BASE === null ? SITE_URL : ''

/** Links para as páginas public/privacidade.html e public/termos.html (abrem em outra aba, sem sair da partida). */
export const PrivacyLink = ({ children = 'Privacidade' }: { children?: string }) => (
  <a href={`${base}/privacidade`} target="_blank" rel="noopener">
    {children}
  </a>
)
export const TermsLink = ({ children = 'Termos de uso' }: { children?: string }) => (
  <a href={`${base}/termos`} target="_blank" rel="noopener">
    {children}
  </a>
)
