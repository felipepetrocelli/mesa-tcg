import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useEffect, useState } from 'react'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import type { GameRules } from '../../games/types'
import onePieceRules, { keywordsIn } from '../../data/rules'

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Explicação curta das palavras-chave de uma carta (vai embaixo do texto do efeito). Só One Piece: elas saem dos colchetes do texto em inglês. */
export function KeywordHelp({ text }: { text: string | null | undefined }) {
  const ks = ONE_PIECE ? keywordsIn(text) : []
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

/** Guia de regras do jogo escolhido, em português: resumo do jogo + palavras-chave, com busca. */
export function RulesView({ onClose }: { onClose: () => void }) {
  const [rules, setRules] = useState<GameRules | null>(ONE_PIECE ? onePieceRules : null)
  const [failed, setFailed] = useState(!ONE_PIECE && !G.rules)
  useEffect(() => {
    if (ONE_PIECE || !G.rules) return
    let live = true
    G.rules().then((m) => live && setRules(m.default), () => live && setFailed(true))
    return () => void (live = false)
  }, [])
  const [q, setQ] = useState('')
  const f = plain(q.trim())
  const hit = (s: string) => !f || plain(s).includes(f)
  const sections = (rules?.sections ?? []).map((r) => ({ ...r, items: r.items.filter((i) => hit(i) || hit(r.title)) })).filter((r) => r.items.length)
  const kws = (rules?.keywords ?? []).filter((k) => hit(k.name) || hit(k.text) || hit(k.key))
  return (
    <Dialog className="rules-view" icon="book" title={`Regras do ${G.name}`} onClose={onClose}>
        <input className="rv-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={rules?.search ?? 'Buscar'} autoFocus={matchMedia('(pointer: fine)').matches} />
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
          {rules && !sections.length && !kws.length && <p className="muted">Nada encontrado.</p>}
          {!rules && <p className="muted">{failed ? 'Não consegui abrir o guia de regras. Confira a internet e tente de novo.' : 'Carregando…'}</p>}
          {rules && <p className="muted small">{rules.note}</p>}
        </div>
    </Dialog>
  )
}

/** Botão que abre o guia de regras (barra da partida e do treino). */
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
