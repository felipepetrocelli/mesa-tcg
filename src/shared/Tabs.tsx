import { Icon, type IconName } from './Icon'

/** Abas padrão: a escolhida fica amarela em todas as telas. */
export function Tabs<T extends string>({ items, value, onChange, className = '' }: { items: readonly { id: T; label: string; icon?: IconName }[]; value: T; onChange: (id: T) => void; className?: string }) {
  return (
    <div className={`seg ${className}`}>
      {items.map((t) => (
        <button key={t.id} type="button" className={value === t.id ? 'on' : ''} aria-pressed={value === t.id} onClick={() => onChange(t.id)}>
          {t.icon && <Icon name={t.icon} size={16} />} {t.label}
        </button>
      ))}
    </div>
  )
}
