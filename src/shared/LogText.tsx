import { useMemo } from 'react'

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Texto do registro com os nomes de cartas destacados: passar o mouse mostra a carta com zoom. */
export function LogText({ text, names }: { text: string; names: Map<string, string> }) {
  const re = useMemo(() => {
    const list = [...names.keys()].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length)
    return list.length ? new RegExp(`(${list.map(esc).join('|')})`, 'g') : null
  }, [names])
  if (!re) return <>{text}</>
  const parts = text.split(re)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="log-card" data-card-id={names.get(p)}>
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  )
}
