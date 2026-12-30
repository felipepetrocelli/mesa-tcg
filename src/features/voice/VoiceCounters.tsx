import { useEffect, useRef, useState } from 'react'
import { EN, LANG, pick } from '../../i18n'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { sfx } from '../../shared/sfx'
import type { PlayerState } from '../../shared/types'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import { counterChanges } from '../game/counters'
import { applyVoice, parseAny, sameCounters } from './commands'
import { installVoice, listen, localVoice, voiceSupported, type LocalVoice } from './listen'
import './voice.css'

const VOICE_LANG = EN ? 'en-US' : 'pt-BR'
/** A fala segue o idioma do app: aqui a frase não é traduzida, é a que o reconhecimento espera. */
const ONE_PIECE_EXAMPLES: [string, string][] = [
  [pick('mesa, menos uma vida', 'table, minus one life'), 'Vida −1'],
  [pick('mesa, vida quatro', 'table, life four'), 'Vida em 4'],
  [pick('mesa, mais dois DON', 'table, plus two DON'), 'DON!! +2, já ativos'],
  [pick('mesa, usar três DON', 'table, use three DON'), 'DON!! ativos −3'],
  [pick('mesa, ativar todos os DON', 'table, refresh all DON'), 'Todos os DON!! ativos'],
  [pick('mesa, desfazer', 'table, undo'), 'Volta o último comando de voz'],
]
const SPOKEN = G.counters.filter((c) => c.voice)
/** Exemplos com as palavras do jogo: o principal inteiro e o "menos um" dos outros. */
const examples = (): [string, string][] => [
  ...SPOKEN.slice(0, 3).flatMap((c, i): [string, string][] => {
    const [one, name] = pick('pt', 'en') === 'en' ? c.voice!.say.en : c.voice!.say.pt
    const minus: [string, string] = [pick(`mesa, menos ${one}`, `table, minus ${one}`), `${c.label} −1`]
    if (i) return [minus]
    const act: [string, string][] = c.act ? [[pick(`mesa, peguei ${one}`, `table, took ${one}`), `${c.label} ${c.act.add > 0 ? '+' : '−'}1`]] : []
    return [...act, minus, [pick(`mesa, ${name} quatro`, `table, ${name} four`), `${c.label} em 4`]]
  }),
  [pick('mesa, desfazer', 'table, undo'), 'Volta o último comando de voz'],
]
const EXAMPLES = ONE_PIECE ? ONE_PIECE_EXAMPLES : examples()
/** "Vida e DON!!" ou os contadores do jogo: "Prêmios". */
const WHAT = ONE_PIECE ? 'Vida e DON!!' : SPOKEN.length > 2 ? 'Contadores' : SPOKEN.map((c) => c.label).join(' e ')

type Note = { text?: string; said?: string; bad?: boolean; undo?: boolean; key: number }
type Props = { state: PlayerState; onChange: (s: PlayerState) => void; stream: MediaStream | null }

const describe = (a: PlayerState, b: PlayerState) =>
  !ONE_PIECE ? counterChanges(a, b).join(' · ') : a.life !== b.life ? `Vida ${a.life} → ${b.life}` : a.don !== b.don ? `DON!! ${a.don} → ${b.don}` : `DON!! ativos ${a.donActive} → ${b.donActive}`

/** Botão "Voz" ao lado dos meus contadores (cartas físicas). Começa desligado em toda partida, como o microfone. */
export function VoiceCounters(props: Props) {
  const [ok] = useState(voiceSupported)
  return ok && (ONE_PIECE || SPOKEN.length) ? <Voice {...props} /> : null
}

function Voice({ state, onChange, stream }: Props) {
  /** `null`: desligado. */
  const [on, setOn] = useState<'local' | 'net' | null>(null)
  const [hearing, setHearing] = useState(false)
  const [ask, setAsk] = useState(false)
  const [note, setNote] = useState<Note | null>(null)
  /** Antes e depois do último comando: só dá para desfazer se nada mudou desde então. */
  const last = useRef<{ from: PlayerState; to: PlayerState } | null>(null)

  const say = (n: Omit<Note, 'key'>) => setNote({ ...n, key: Date.now() })
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), note.undo || note.bad ? 8000 : 4000)
    return () => clearTimeout(t)
  }, [note])

  const undo = () => {
    const l = last.current
    last.current = null
    if (!l || !sameCounters(state, l.to)) return say({ text: 'Nada para desfazer.' })
    onChange({ ...state, life: l.from.life, don: l.from.don, donActive: l.from.donActive, ...(l.from.extra && { extra: l.from.extra }) })
    say({ text: 'Desfeito.' })
  }

  const phrase = (alts: string[]) => {
    const { heard, said } = parseAny(alts, LANG)
    if (!heard) return
    if (heard === 'unknown') return say({ said, bad: true })
    if (heard.kind === 'undo') return undo()
    const next = applyVoice(state, heard)
    if (sameCounters(state, next)) return say({ text: 'O contador já está assim.' })
    last.current = { from: state, to: next }
    onChange(next)
    sfx('notify')
    say({ text: describe(state, next), undo: true })
  }
  // Quem ouve fica ligado por muito tempo: usa sempre os contadores e o microfone de agora.
  const phraseRef = useRef(phrase)
  useEffect(() => {
    phraseRef.current = phrase
  })

  useEffect(() => {
    if (!on) return
    const stop = listen({
      lang: VOICE_LANG,
      local: on === 'local',
      mic: () => stream?.getAudioTracks().find((t) => t.readyState === 'live'),
      onPhrase: (a) => phraseRef.current(a),
      onListening: () => setHearing(true),
      onStop: (why) => {
        setOn(null)
        setNote({ text: why, bad: true, key: Date.now() })
      },
    })
    return () => {
      stop()
      setHearing(false)
    }
  }, [on, stream])

  return (
    <div className="voice">
      <button
        className={`mini voice-btn ${on ? 'on' : ''}`}
        aria-pressed={!!on}
        onClick={() => {
          if (!on) return setAsk(true)
          setOn(null)
          setNote(null)
        }}
        title={on ? 'Comandos de voz ligados (clique para desligar)' : `Mudar ${WHAT} falando`}
      >
        <Icon name="mic" size={16} /> <span>{!on ? 'Voz' : hearing ? 'Ouvindo' : 'Ligando…'}</span>
      </button>
      {note && (
        <div key={note.key} className={`voice-note ${note.bad ? 'bad' : ''}`} role="status">
          {note.said !== undefined ? (
            <>
              <span>Não entendi:</span> <q translate="no">{note.said}</q>
            </>
          ) : (
            <span>{note.text}</span>
          )}
          {note.undo && (
            <button className="mini" onClick={undo}>
              Desfazer
            </button>
          )}
        </div>
      )}
      {ask && (
        <VoiceDialog
          onClose={() => setAsk(false)}
          onStart={(how) => {
            setAsk(false)
            setNote(null)
            setOn(how)
          }}
        />
      )}
    </div>
  )
}

function VoiceDialog({ onClose, onStart }: { onClose: () => void; onStart: (how: 'local' | 'net') => void }) {
  const [where, setWhere] = useState<LocalVoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    void localVoice(VOICE_LANG).then((w) => open.current && setWhere(w))
    return () => void (open.current = false)
  }, [])

  const download = async () => {
    setBusy(true)
    const ok = await installVoice(VOICE_LANG)
    if (!open.current) return
    setBusy(false)
    if (ok) onStart('local')
    else setFailed(true)
  }

  return (
    <Dialog title={`${WHAT} por voz`} icon="mic" className="voice-dialog" onClose={onClose}>
      <p>
        Comece a frase com <b translate="no">{pick('“mesa”', '“table”')}</b> e diga só o comando. O resto da conversa não muda nada.
      </p>
      <ul className="voice-list">
        {EXAMPLES.map(([say, does]) => (
          <li key={say}>
            <q translate="no">{say}</q>
            <span className="muted">{does}</span>
          </li>
        ))}
      </ul>
      {where === 'pronto' && (
        <>
          <p className="voice-privacy">A sua fala é entendida neste computador. O áudio não é enviado para fora por causa dos comandos.</p>
          <button className="primary" onClick={() => onStart('local')}>
            Ligar
          </button>
        </>
      )}
      {where === 'baixar' && (
        <>
          <p className="voice-privacy">O navegador pode baixar um pacote de voz, uma vez só, e entender a sua fala neste computador, sem enviar o áudio para fora.</p>
          <button className="primary" disabled={busy} onClick={() => void download()}>
            {busy ? 'Baixando o pacote de voz…' : 'Baixar e ligar'}
          </button>
          {failed && (
            <p className="voice-fail" role="alert">
              Não consegui baixar o pacote de voz.
            </p>
          )}
        </>
      )}
      {where && where !== 'pronto' && (
        <>
          <div className="voice-privacy warn">
            <b>{where === 'baixar' ? 'Sem baixar, o áudio sai do seu computador' : 'O áudio sai do seu computador'}</b>
            <p>
              Para entender a sua fala, o navegador envia o som do microfone para um serviço na internet, em geral o do fabricante dele (no Chrome, o Google).
            </p>
            <p>Vai tudo o que o microfone captar enquanto a voz estiver ligada, também no “Mudo”: a sua conversa e, sem fone de ouvido, a voz do oponente.</p>
            <p>O Playmat Live não recebe nem guarda esse áudio.</p>
          </div>
          <button className={where === 'fora' ? 'primary' : ''} disabled={busy} onClick={() => onStart('net')}>
            {where === 'baixar' ? 'Ligar sem baixar' : 'Entendi, ligar'}
          </button>
        </>
      )}
      <p className="muted small">Use fone de ouvido, para a voz do oponente não entrar no seu microfone.</p>
    </Dialog>
  )
}
