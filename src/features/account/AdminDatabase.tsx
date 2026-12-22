import { useCallback, useEffect, useState } from 'react'
import { call } from './account'

type Step = { phase: string; cursor?: string }
type Status = {
  configured: boolean
  mode: 'kv' | 'copying' | 'supabase' | 'copying2' | 'supabase2'
  /** Por onde a próxima cópia começa. */
  first: string
  /** Milissegundos até a cópia poder começar. */
  wait: number
  summary: Record<'accounts' | 'decks' | 'friendships' | 'feedback' | 'goals' | 'collections' | 'versus' | 'fixes', number> | null
}
const PHASES: Record<string, string> = {
  accounts: 'Copiando contas, perfis e decks…',
  social: 'Copiando amigos e decks recebidos…',
  seasons: 'Copiando rankings…',
  feedback: 'Copiando bugs e sugestões…',
  finish: 'Conferindo e ligando o Supabase…',
  goals: 'Copiando conquistas e missões…',
  collections: 'Copiando coleções…',
  versus: 'Copiando placares entre amigos…',
  learned: 'Copiando correções de cartas…',
  finish2: 'Conferindo e ligando o Supabase…',
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Admin: leva os dados dos jogadores do banco antigo (KV da Cloudflare) para o Supabase. */
export function AdminDatabase({ token }: { token: string }) {
  const [st, setSt] = useState<Status | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  const post = useCallback(<T,>(body: unknown) => call<T>('/api/admin/db', { method: 'POST', token, body: JSON.stringify(body) }), [token])
  const load = useCallback(() => call<Status>('/api/admin/db', { token }).then(setSt, (e: Error) => setErr(e.message)), [token])
  useEffect(() => void load(), [load])

  const act = async (work: () => Promise<void>) => {
    setErr('')
    setBusy('Um momento…')
    try {
      await work()
    } catch (e) {
      setErr((e as Error).message)
    }
    await load()
    setBusy('')
  }
  const copy = () =>
    act(async () => {
      const s = await post<Status>({ action: 'start' })
      setSt(s)
      for (let left = Math.ceil(s.wait / 1000) + 1; s.wait > 0 && left > 0; left--) {
        setBusy(`Esperando as últimas gravações terminarem: ${left} s`)
        await sleep(1000)
      }
      let step: Step | null = { phase: s.first }
      while (step) {
        setBusy(PHASES[step.phase] ?? 'Copiando…')
        step = (await post<{ next: Step | null }>({ action: 'run', step })).next
      }
    })

  const second = st?.mode === 'supabase' || st?.mode === 'copying2'
  const stopped = st?.mode === 'copying' || st?.mode === 'copying2'
  if (!st) return <p className="small">{err || 'Carregando…'}</p>
  return (
    <div className="fb-inbox">
      {st.mode === 'supabase2' ? (
        <p className="small">
          <b>Tudo certo: todos os dados dos jogadores estão no Supabase.</b>
          {st.summary && ` Contas: ${st.summary.accounts}. Decks: ${st.summary.decks}. Amizades: ${st.summary.friendships}. Mensagens: ${st.summary.feedback}. Conquistas: ${st.summary.goals}. Coleções: ${st.summary.collections}. Placares: ${st.summary.versus}. Correções de cartas: ${st.summary.fixes}.`}
        </p>
      ) : !st.configured ? (
        <p className="small">Falta colocar a chave do Supabase na Cloudflare (SUPABASE_SECRET_KEY). Enquanto isso, o site continua no banco antigo.</p>
      ) : (
        <>
          {second ? (
            <p className="small">
              Contas, decks, amigos e rankings já estão no Supabase. Falta copiar conquistas, missões, coleções, placares entre amigos e correções de cartas. Leva uns 2 minutos. Nesse tempo{' '}
              <b>esses dados não podem ser salvos</b>, então escolha uma hora sem partidas. Deixe esta tela aberta até o fim.
            </p>
          ) : (
            <p className="small">
              Copia as contas, decks, amigos e rankings para o Supabase e passa a usar ele. Leva uns 2 minutos. Nesse tempo <b>ninguém consegue criar conta, salvar deck nem somar pontos</b>, então
              escolha uma hora sem partidas. Deixe esta tela aberta até o fim.
            </p>
          )}
          {stopped && !busy && <p className="fb-err">A cópia parou no meio. Comece de novo ou cancele para o site voltar ao normal. Nada foi perdido.</p>}
          <div className="row">
            <button className="primary" disabled={!!busy} onClick={() => void copy()}>
              {stopped ? 'Copiar de novo' : second ? 'Copiar o que falta' : 'Copiar para o Supabase'}
            </button>
            {stopped && !busy && <button onClick={() => void act(async () => void (await post({ action: 'cancel' })))}>Cancelar</button>}
          </div>
        </>
      )}
      {busy && (
        <p className="small" role="status">
          {busy}
        </p>
      )}
      {err && <p className="fb-err">{err}</p>}
    </div>
  )
}
