import './highlights.css'
import { useState } from 'react'
import type { Session } from '../account/account'
import type { Card } from '../decks/cards'
import type { Match } from '../game/history'
import { nominate } from './highlights'

/** Confirma a indicação: diz o que fica público antes de mandar. */
export function NominateDialog({ m, session, byId, onClose, onDone }: { m: Match; session: Session; byId: Map<string, Card>; onClose: () => void; onDone?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const vs = m.accs?.[1] ?? m.opp.name
  const send = async () => {
    setBusy(true)
    try {
      const state = await nominate(session, m, byId)
      setMsg({ ok: true, text: state === 'shown' ? 'Pronto! Vocês dois autorizaram: a partida já está nos destaques.' : `Pedido enviado. A partida só aparece nos destaques quando ${vs} autorizar, em até 7 dias.` })
      onDone?.()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
    setBusy(false)
  }
  return (
    <div className="overlay hl-over" onClick={onClose}>
      <div className="dialog hl-ask" role="dialog" aria-label="Indicar para os destaques" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>⭐ Indicar para os destaques</strong>
        </div>
        {msg ? (
          <p role="status" className={msg.ok ? '' : 'tn-err'}>
            {msg.text}
          </p>
        ) : (
          <>
            <p>
              Qualquer pessoa vai poder assistir ao replay da sua partida contra <b translate="no">{vs}</b>, se vocês dois autorizarem.
            </p>
            <p className="small">
              <b>Aparece:</b> o nome das duas contas e dos decks, os tabuleiros, o registro das jogadas e as cartas da sua mão.
            </p>
            <p className="small">
              <b>Não aparece:</b> chat, vídeo e voz.
            </p>
            <p className="muted small">Você e o oponente podem tirar a partida dos destaques quando quiserem.</p>
          </>
        )}
        <div className="row hl-btns">
          {!msg?.ok && (
            <button className="primary" disabled={busy} onClick={() => void send()}>
              {busy ? 'Enviando…' : msg ? 'Tentar de novo' : 'Autorizar e pedir ao oponente'}
            </button>
          )}
          <button onClick={onClose}>{msg?.ok ? 'Fechar' : 'Cancelar'}</button>
        </div>
      </div>
    </div>
  )
}
