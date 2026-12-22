import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import { KEYWORDS, RULES, keywordsIn } from '../../data/rules'

/** Explicação curta das palavras-chave de uma carta (vai embaixo do texto do efeito). */
export function KeywordHelp({ text }: { text: string | null | undefined }) {
  const ks = keywordsIn(text)
  if (!ks.length) return null
  return (
    <div className="kw-help">
      {ks.map((k) => (
        <p key={k.key} className="small">
          <b>{k.name}:</b> {k.text}
        </p>
      ))}
    </div>
  )
}

/** Guia de regras em português: resumo do jogo + palavras-chave, com busca. */
export function RulesView({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const f = q.trim().toLowerCase()
  const hit = (s: string) => !f || s.toLowerCase().includes(f)
  const sections = RULES.map((r) => ({ ...r, items: r.items.filter((i) => hit(i) || hit(r.title)) })).filter((r) => r.items.length)
  const kws = KEYWORDS.filter((k) => hit(k.name) || hit(k.text) || hit(k.key))
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog rules-view" onClick={(e) => e.stopPropagation()}>
        <div className="row rv-head">
          <h2>📖 Regras do One Piece Card Game</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        <input className="rv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar (ex.: blocker, counter, vida, DON)" autoFocus />
        <div className="rv-body">
          {sections.map((r) => (
            <section key={r.title}>
              <h3>{r.title}</h3>
              <ul>
                {r.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </section>
          ))}
          {kws.length > 0 && (
            <section>
              <h3>Palavras-chave das cartas</h3>
              <dl>
                {kws.map((k) => (
                  <div key={k.key} className="rv-kw">
                    <dt>{k.name}</dt>
                    <dd>{k.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {!sections.length && !kws.length && <p className="muted">Nada encontrado.</p>}
          <p className="muted small">Resumo feito para jogar no app. Na dúvida, vale a regra oficial da Bandai.</p>
        </div>
      </div>
    </div>
  )
}

/** Botão 📖 que abre o guia de regras (barra da partida e do treino). */
export function RulesButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} title="Regras e palavras-chave do jogo">
        <Icon name="book" />
      </button>
      {open && <RulesView onClose={() => setOpen(false)} />}
    </>
  )
}
