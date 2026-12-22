import { Icon } from '../../shared/Icon'
import { LOCALE } from '../../i18n'
import { useEffect, useState } from 'react'
import { accountAvailable, answerResult, fetchPending, type PendingAsk, type Session } from '../account/account'

const when = (t: number) => new Date(t).toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Tela inicial: partidas rápidas em que o oponente disse que venceu e o meu resultado não chegou (fechei a página, caiu a internet). */
export function PendingResults({ session }: { session: Session | null }) {
  const [asks, setAsks] = useState<PendingAsk[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    setAsks([])
    if (!session || !accountAvailable) return
    let off = false
    const load = () => void fetchPending(session).then((r) => !off && setAsks(r.ask), () => {})
    load()
    window.addEventListener('focus', load)
    return () => {
      off = true
      window.removeEventListener('focus', load)
    }
  }, [session])
  if (!session || (!asks.length && !msg)) return null
  const answer = async (a: PendingAsk, lost: boolean) => {
    setBusy(true)
    try {
      await answerResult(session, a.id, lost)
      setMsg(lost ? 'Resultado confirmado. Obrigado por jogar limpo!' : 'Certo: essa partida não vai valer pontos no ranking.')
      setAsks((l) => l.filter((x) => x.id !== a.id))
    } catch (e) {
      setMsg((e as Error).message)
      void fetchPending(session).then((r) => setAsks(r.ask), () => {})
    }
    setBusy(false)
  }
  return (
    <>
      {asks.map((a) => (
        <div key={a.id} className="resume-bar pending-result">
          <span>
            <Icon name="medal" size={16} /> <b>{a.opp}</b> disse que venceu a partida rápida de {when(a.at)}. Você perdeu essa partida?
            <br />
            <span className="muted small">Sem a sua resposta, ela não vale pontos no ranking para ninguém.</span>
          </span>
          <span className="pending-btns">
            <button className="primary" disabled={busy} onClick={() => void answer(a, true)}>
              Sim, perdi
            </button>
            <button disabled={busy} onClick={() => void answer(a, false)}>
              Não perdi
            </button>
          </span>
        </div>
      ))}
      {msg && (
        <div className="resume-bar small">
          <span>{msg}</span>
          <button className="mini" title="Fechar o aviso" onClick={() => setMsg(null)}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
    </>
  )
}
