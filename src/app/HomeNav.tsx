import { Icon, type IconName } from '../shared/Icon'

export type HomeTab = 'jogar' | 'treinar' | 'competir' | 'decks'
const TABS: { id: HomeTab; label: string; icon: IconName }[] = [
  { id: 'jogar', label: 'Jogar', icon: 'play' },
  { id: 'treinar', label: 'Treinar', icon: 'target' },
  { id: 'competir', label: 'Competir', icon: 'trophy' },
  { id: 'decks', label: 'Decks', icon: 'cards' },
]

/** Celular: barra fixa embaixo que troca a parte da tela inicial. `busy`: procurando oponente em "Jogar". */
export function HomeNav({ tab, onTab, busy }: { tab: HomeTab; onTab: (t: HomeTab) => void; busy?: boolean }) {
  return (
    <nav className="home-nav" aria-label="Partes da tela inicial">
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab(t.id)}>
          <Icon name={t.icon} size={22} />
          {t.label}
          {busy && t.id === 'jogar' && <i className="home-nav-dot" />}
        </button>
      ))}
    </nav>
  )
}
