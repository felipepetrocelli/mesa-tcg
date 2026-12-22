import { useCallback, useEffect, useState } from 'react'
import { LOCALE } from '../../i18n'
import { BASE, call } from './account'

type Row = { id: string; user: string; at: number; photo?: string | null }

/** Fotos de perfil: aprovar ou recusar as novas e tirar do ar uma já aprovada. */
export function AdminPhotos({ token }: { token: string }) {
  const [list, setList] = useState<{ pending: Row[]; ok: Row[] } | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => call<{ pending: Row[]; ok: Row[] }>('/api/admin/photos', { token }).then(setList, (e: Error) => setErr(e.message)), [token])
  useEffect(() => void load(), [load])
  const decide = async (id: string, ok: boolean) => {
    setBusy(true)
    setErr('')
    try {
      await call('/api/admin/photos', { method: 'PUT', token, body: JSON.stringify({ id, ok }) })
    } catch (e) {
      setErr((e as Error).message)
    }
    await load()
    setBusy(false)
  }
  if (!list) return err ? <p className="fb-err">{err}</p> : <p>Carregando…</p>
  const when = (r: Row) => new Date(r.at).toLocaleString(LOCALE)
  return (
    <div className="fb-inbox">
      {err && <p className="fb-err">{err}</p>}
      <strong>Esperando conferência ({list.pending.length})</strong>
      <p className="small muted">A foto só aparece para os outros jogadores depois de aprovada. Recusar apaga a imagem.</p>
      {!list.pending.length && <p className="muted">Nenhuma foto esperando.</p>}
      <div className="ph-grid">
        {list.pending.map((r) => (
          <div key={r.id} className="ph-item">
            {r.photo ? <img src={r.photo} alt={`Foto de ${r.user}`} /> : <span className="muted small">Imagem não encontrada</span>}
            <b>{r.user}</b>
            <span className="muted small">{when(r)}</span>
            <span className="row">
              <button className="primary" disabled={busy || !r.photo} onClick={() => void decide(r.id, true)}>
                Aprovar
              </button>
              <button disabled={busy} onClick={() => void decide(r.id, false)}>
                Recusar
              </button>
            </span>
          </div>
        ))}
      </div>
      {list.ok.length > 0 && (
        <>
          <strong>No ar ({list.ok.length})</strong>
          <div className="ph-grid">
            {list.ok.map((r) => (
              <div key={r.id} className="ph-item">
                <img src={`${BASE ?? ''}/api/photo?id=${encodeURIComponent(r.id)}`} alt={`Foto de ${r.user}`} loading="lazy" />
                <b>{r.user}</b>
                <span className="muted small">{when(r)}</span>
                <button disabled={busy} onClick={() => void decide(r.id, false)}>
                  Tirar do ar
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
