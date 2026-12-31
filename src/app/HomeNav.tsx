import { DIGITAL_ON } from '../shared/digital'
import { Icon, type IconName } from '../shared/Icon'

export type HomeTab = 'jogar' | 'treinar' | 'decks' | 'competir' | 'perfil'
const TABS: { id: HomeTab; label: string; icon: IconName }[] = [
  { id: 'jogar', label: 'Jogar', icon: 'play' },
  { id: 'treinar', label: 'Treinar', icon: 'target' },
  { id: 'decks', label: 'Decks', icon: 'cards' },
  { id: 'competir', label: 'Competir', icon: 'trophy' },
  { id: 'perfil', label: 'Perfil', icon: 'user' },
]

/** Troca a parte da tela inicial: barra fixa embaixo no celular; abas no topo no PC (`top`). `fresh`: novidade do app não vista, em "Perfil". `busy`: procurando oponente em "Jogar". `news`: há recado novo de grupo em "Competir". */
export function HomeNav({ tab, onTab, busy, news, fresh, top }: { tab: HomeTab; onTab: (t: HomeTab) => void; busy?: boolean; news?: boolean; fresh?: boolean; top?: boolean }) {
  return (
    <nav className={`home-nav${top ? ' top' : ''}`} aria-label="Partes da tela inicial">
      {TABS.filter((t) => DIGITAL_ON || t.id !== 'treinar').map((t) => (
        <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
          <Icon name={t.icon} size={top ? 19 : 22} />
          {t.label}
          {busy && t.id === 'jogar' && <i className="home-nav-dot" />}
          {news && t.id === 'competir' && <i className="home-nav-dot news" role="img" aria-label="Recados novos" />}
          {fresh && t.id === 'perfil' && <i className="home-nav-dot fresh" role="img" aria-label="Novidades do app" />}
        </button>
      ))}
    </nav>
  )
}
