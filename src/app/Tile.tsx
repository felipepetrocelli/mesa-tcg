import { Icon, type IconName } from '../shared/Icon'

/** Atalho grande com ícone, título e uma linha de explicação. */
export function Tile({ icon, tone, title, text, hint, className = '', onClick }: { icon: IconName; tone: 'gold' | 'blue'; title: string; text: string; hint: string; className?: string; onClick: () => void }) {
  return (
    <button className={className} title={hint} onClick={onClick}>
      <span className={`lp-ico ${tone}`}>
        <Icon name={icon} size={22} />
      </span>
      <span>
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
    </button>
  )
}
