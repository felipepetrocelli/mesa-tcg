import { Icon, type IconName } from '../shared/Icon'

/** Atalho grande com ícone, título e uma linha de explicação. */
/** `badge`: quantas novidades esperam ali dentro (0 = nada). */
export function Tile({ icon, tone, title, text, hint, className = '', badge = 0, onClick }: { icon: IconName; tone: 'gold' | 'blue'; title: string; text: string; hint: string; className?: string; badge?: number; onClick: () => void }) {
  return (
    <button className={className} title={hint} onClick={onClick}>
      <span className={`lp-ico ${tone}`}>
        <Icon name={icon} size={22} />
      </span>
      <span>
        <strong>
          {title}
          {badge > 0 && <span className="lp-badge" title="Recados novos">{badge > 99 ? '99+' : badge}</span>}
        </strong>
        <small>{text}</small>
      </span>
    </button>
  )
}
