import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CHAT_MAX, type ChatMessage, type ChatPage } from '../../../shared/group'
import { LOCALE } from '../../i18n'
import { Icon } from '../../shared/Icon'
import { useTouch } from '../../shared/usePhone'
import { SafetyDialog } from '../online/PlayerSafety'
import type { Target } from '../online/safety'
import { UserAvatar } from '../profile/Avatar'

/** Espera entre as buscas de recados novos: cresce enquanto ninguém escreve, para não gastar o limite do servidor. */
const POLL_MIN = 6_000
const POLL_MAX = 60_000

/** Recado que a pessoa começou e não mandou, por grupo: trocar de aba não apaga. */
const drafts: Record<string, string> = {}

const when = (t: number) => {
  const d = new Date(t)
  const today = d.toDateString() === new Date().toDateString()
  return d.toLocaleString(LOCALE, today ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

type Props = {
  code: string
  me: string
  /** Cuida do grupo: apaga recado de qualquer pessoa. */
  staff: boolean
  /** Outra janela por cima: para de buscar recados. */
  paused: boolean
  api: <T>(path: string, method?: string, data?: unknown) => Promise<T>
  /** Os recados foram lidos: o contador do grupo volta a zero. */
  onSeen: () => void
}

/** Recados entre os membros do grupo. */
export function GroupChat({ code, me, staff, paused, api, onSeen }: Props) {
  const [chat, setChat] = useState<ChatPage | null>(null)
  const [text, setText] = useState(drafts[code] ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [removing, setRemoving] = useState<number | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const touch = useTouch()
  const box = useRef<HTMLDivElement>(null)
  /** Muda a cada ação da pessoa: uma busca que começou antes dela é descartada. */
  const turn = useRef(0)
  /** Altura da lista antes de entrarem recados antigos no alto. */
  const before = useRef<number | null>(null)
  const atEnd = useRef(true)
  const path = `/${code}/chat`

  /** Junta os últimos recados com os antigos já abertos. Devolve se chegou algo novo. */
  const lastId = useRef(0)
  const merge = useCallback((p: ChatPage) => {
    const first = p.messages[0]?.id
    setChat((cur) => {
      const old = p.more && cur ? cur.messages.filter((m) => m.id < first) : []
      return { messages: [...old, ...p.messages], more: old.length ? cur!.more : p.more }
    })
    const last = p.messages.at(-1)?.id ?? 0
    const fresh = last > lastId.current
    lastId.current = last
    return fresh
  }, [])

  const seen = useRef(onSeen)
  useEffect(() => {
    seen.current = onSeen
  })
  const load = useCallback(async () => {
    const mine = turn.current
    const p = await api<ChatPage>(path)
    if (mine !== turn.current) return false
    setErr('')
    seen.current()
    return merge(p)
  }, [api, path, merge])

  useEffect(() => {
    if (paused) return
    let timer = 0
    let gone = false
    let wait = POLL_MIN
    const tick = async () => {
      clearTimeout(timer)
      if (document.hidden) return
      const fresh = await load().catch((e: Error) => {
        if (!gone) setErr(e.message)
        return false
      })
      if (gone) return
      wait = fresh ? POLL_MIN : Math.min(wait * 1.4, POLL_MAX)
      clearTimeout(timer)
      timer = window.setTimeout(() => void tick(), wait)
    }
    // Voltou para a aba do navegador ou começou a escrever: busca logo.
    const wake = () => {
      wait = POLL_MIN
      void tick()
    }
    void tick()
    document.addEventListener('visibilitychange', wake)
    return () => {
      gone = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [load, paused])

  // Recado novo desce a lista só para quem já estava no fim; ao abrir os antigos, a leitura fica no mesmo lugar.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (before.current !== null) el.scrollTop += el.scrollHeight - before.current
    else if (atEnd.current) el.scrollTop = el.scrollHeight
    before.current = null
  }, [chat])

  const act = async (fn: () => Promise<void>) => {
    turn.current++
    setBusy(true)
    setErr('')
    setMsg('')
    await fn().catch((e: Error) => setErr(e.message))
    turn.current++
    setBusy(false)
  }
  const write = (t: string) => {
    drafts[code] = t
    setText(t)
  }
  const send = () => {
    if (busy || !text.trim()) return
    void act(async () => {
      const p = await api<ChatPage>(path, 'POST', { text })
      atEnd.current = true
      merge(p)
      write('')
    })
  }
  const older = () =>
    void act(async () => {
      const p = await api<ChatPage>(`${path}?before=${chat!.messages[0].id}`)
      before.current = box.current?.scrollHeight ?? null
      setChat((cur) => ({ messages: [...p.messages, ...cur!.messages], more: p.more }))
    })
  const remove = (m: ChatMessage) =>
    void act(async () => {
      setRemoving(null)
      await api(`${path}/${m.id}`, 'DELETE')
      setChat((cur) => cur && { ...cur, messages: cur.messages.filter((x) => x.id !== m.id) })
    })

  return (
    <>
      {msg && <p className="small" role="status">{msg}</p>}
      <div
        ref={box}
        className="gc-list"
        role="log"
        aria-label="Recados do grupo"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
      >
        {chat?.more && (
          <button className="small-btn gc-more" disabled={busy} onClick={older}>
            Ver recados anteriores
          </button>
        )}
        {!chat && !err && <p className="muted">Carregando…</p>}
        {chat?.messages.length === 0 && <p className="gc-none muted">Nenhum recado ainda. Escreva o primeiro: combine a próxima partida ou avise do torneio.</p>}
        {chat?.messages.map((m) => (
          <div key={m.id} className={`gc-msg${m.user === me ? ' me' : ''}`}>
            <UserAvatar user={m.user} />
            <div className="gc-main">
              <span className="gc-head">
                <b translate="no">{m.user}</b>
                <time className="muted small" dateTime={new Date(m.at).toISOString()}>{when(m.at)}</time>
              </span>
              <p className="gc-text" translate="no">{m.text}</p>
              {removing === m.id && (
                <span className="gr-row">
                  <button className="small-btn" disabled={busy} onClick={() => remove(m)}>
                    Apagar para todos
                  </button>
                  <button className="small-btn" onClick={() => setRemoving(null)}>
                    Cancelar
                  </button>
                </span>
              )}
            </div>
            {m.user !== me && (
              <button className="mini" title="Denunciar ou bloquear" aria-label={`Denunciar ou bloquear ${m.user}`} onClick={() => setTarget({ name: m.user, acc: m.user, group: code, msg: m.id })}>
                <Icon name="report" size={15} />
              </button>
            )}
            {(m.user === me || staff) && removing !== m.id && (
              <button className="mini" disabled={busy} title="Apagar recado" aria-label="Apagar recado" onClick={() => setRemoving(m.id)}>
                <Icon name="trash" size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      {err && <p className="tn-err" role="alert">{err}</p>}
      <form
        className="gc-write"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          value={text}
          rows={2}
          maxLength={CHAT_MAX}
          aria-label="Escreva um recado"
          placeholder="Escreva um recado para o grupo"
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            // No PC, Enter manda e Shift+Enter pula linha. No celular, Enter pula linha.
            if (e.key !== 'Enter' || e.shiftKey || touch || e.nativeEvent.isComposing) return
            e.preventDefault()
            send()
          }}
        />
        <button className="primary" disabled={busy || !text.trim()}>
          <Icon name="send" size={16} /> Enviar
        </button>
      </form>
      <p className="muted small">
        Todos os membros leem os recados, inclusive quem entrar depois. Eles somem depois de 90 dias, ou quando a pessoa sai do grupo.
      </p>
      {target && (
        <SafetyDialog
          target={target}
          onClose={() => setTarget(null)}
          onDone={(t, blocked) => {
            setTarget(null)
            void act(async () => {
              if (blocked) {
                // Os recados da pessoa somem também das páginas antigas já abertas.
                setChat((cur) => cur && { ...cur, messages: cur.messages.filter((m) => m.user !== target.acc) })
                merge(await api<ChatPage>(path))
              }
              setMsg(t)
            })
          }}
        />
      )}
    </>
  )
}
