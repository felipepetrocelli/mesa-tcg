import './highlights.css'
import { useCallback, useEffect, useState } from 'react'
import type { Highlight } from '../../../shared/highlights'
import { LOCALE } from '../../i18n'
import type { Session } from '../account/account'
import type { Card } from '../decks/cards'
import type { Match } from '../game/history'
import { Icon } from '../../shared/Icon'
import { Replay } from '../../app/lazy'
import { useCards } from './useCards'
import { answerHighlight, fetchHighlightReplay, fetchPendingHighlights, highlightsAvailable } from './highlights'

const when = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Pedidos de oponentes para mostrar uma partida nossa nos destaques (tela inicial e tela dos destaques). */
export function HighlightAsks({ session, byId: loaded, onAnswer }: { session: Session | null; byId?: Map<string, Card>; onAnswer?: () => void }) {
  const [asks, setAsks] = useState<Highlight[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [watch, setWatch] = useState<Match | null>(null)
  const byId = useCards(loaded, !!watch)
  const load = useCallback(() => (session ? fetchPendingHighlights(session).then((r) => setAsks(r.ask), () => {}) : undefined), [session])
  useEffect(() => {
    setAsks([])
    if (!session || !highlightsAvailable) return
    void load()
    const again = () => void load()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [session, load])
  if (!session || (!asks.length && !msg)) return null
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setMsg(null)
    await fn().catch((e: Error) => {
      setMsg(e.message)
      void load()
    })
    setBusy(false)
  }
  const answer = (h: Highlight, ok: boolean) =>
    run(async () => {
      await answerHighlight(session, h.id, ok)
      setMsg(ok ? 'Partida autorizada: ela já está nos destaques.' : 'Certo: essa partida não vai aparecer nos destaques.')
      setAsks((l) => l.filter((x) => x.id !== h.id))
      onAnswer?.()
    })
  return (
    <>
      {asks.map((h) => (
        <div key={h.id} className="resume-bar pending-result hl-pending">
          <span>
            <Icon name="star" size={16} /> <b translate="no">{h.player}</b> quer mostrar a partida de vocês de {when(h.at)} nos destaques. Você autoriza?
            <br />
            <span className="muted small">Qualquer pessoa vai poder assistir ao replay, com o nome das duas contas e dos decks. Não aparecem a sua mão, o chat, o vídeo nem a voz.</span>
          </span>
          <span className="pending-btns">
            <button className="primary" disabled={busy} onClick={() => void answer(h, true)}>
              Autorizar
            </button>
            <button disabled={busy} onClick={() => void run(async () => setWatch(await fetchHighlightReplay(session, h.id)))}>
              Ver antes
            </button>
            <button disabled={busy} onClick={() => void answer(h, false)}>
              Não autorizar
            </button>
          </span>
        </div>
      ))}
      {msg && (
        <div className="resume-bar small">
          <span>{msg}</span>
          <button className="mini" title="Fechar o aviso" aria-label="Fechar o aviso" onClick={() => setMsg(null)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {watch && <Replay m={watch} byId={byId} shared fromStart onClose={() => setWatch(null)} />}
    </>
  )
}
