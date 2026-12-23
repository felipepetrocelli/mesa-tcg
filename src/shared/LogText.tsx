import { useMemo } from 'react'
import { tr } from '../i18n'

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Linha que abre um turno: vira um título no registro. */
export const isTurnLine = (text: string) => /^(começou o turno \d+|Turno \d+)\b/.test(text)

/** said: mensagem escrita por um jogador, que não se traduz.
 *  Texto do registro com os nomes de cartas destacados: passar o mouse mostra a carta com zoom. */
export function LogText({ text: raw, names, said }: { text: string; names: Map<string, string>; said?: boolean }) {
  // Traduz a frase inteira antes de separar os nomes das cartas.
  const text = said ? raw : tr(raw)
  const re = useMemo(() => {
    const list = [...names.keys()].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length)
    return list.length ? new RegExp(`(${list.map(esc).join('|')})`, 'g') : null
  }, [names])
  if (said) return <span translate="no">{text}</span>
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
