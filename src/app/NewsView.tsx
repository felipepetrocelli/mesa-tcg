import { useState } from 'react'
import { Dialog } from '../shared/Dialog'
import { Icon } from '../shared/Icon'
import { NEWS, SHORT, type NewsGo } from './news'
import './news.css'

/** Novidades do app: as que a pessoa ainda não viu vêm primeiro e com a marca "Novo". */
export function NewsView({ fresh, go, onClose }: { fresh: string[]; go: Record<NewsGo, (() => void) | undefined>; onClose: () => void }) {
  const [all, setAll] = useState(false)
  const isNew = (id: string) => fresh.includes(id)
  const list = [...NEWS.filter((n) => isNew(n.id)), ...NEWS.filter((n) => !isNew(n.id))]
  return (
    <Dialog title="Novidades do app" icon="gift" className="news" onClose={onClose}>
      <ul className="news-list">
        {(all ? list : list.slice(0, SHORT)).map((n) => {
          const open = n.go && go[n.go]
          return (
            <li key={n.id}>
              <span className="lp-ico gold">
                <Icon name={n.icon} size={22} />
              </span>
              <span className="news-text">
                <strong>
                  {n.title}
                  {isNew(n.id) && <span className="news-tag">Novo</span>}
                </strong>
                <span className="muted small">{n.text}</span>
              </span>
              {open && (
                <button
                  aria-label={`Abrir: ${n.title}`}
                  onClick={() => {
                    onClose()
                    open()
                  }}
                >
                  Abrir
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <div className="news-foot">
        {!all && list.length > SHORT && <button onClick={() => setAll(true)}>{`Ver todas (${list.length})`}</button>}
        <button className="primary" onClick={onClose}>
          Entendi
        </button>
      </div>
    </Dialog>
  )
}
