import { Icon } from '../../shared/Icon'
import { useEffect, useState } from 'react'
import { sfx } from '../../shared/sfx'

/** Joga os dois dados (anfitrião, convidado) até não dar empate. */
export function rollDice(): [number, number][] {
  const rounds: [number, number][] = []
  const d = () => (crypto.getRandomValues(new Uint8Array(1))[0] % 6) + 1
  for (let i = 0; i < 10; i++) {
    const r: [number, number] = [d(), d()]
    rounds.push(r)
    if (r[0] !== r[1]) break
  }
  return rounds
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

function Die({ value, rolling, win }: { value: number; rolling: boolean; win: boolean }) {
  return (
    <div className={`die ${rolling ? 'rolling' : ''} ${win ? 'win' : ''}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[value]?.includes(i) ? 'pip' : ''} />
      ))}
    </div>
  )
}

const ROLL_MS = 1300
const TIE_MS = 1100

/**
 * Janela no meio da tela com os dois dados rolando, um de cada jogador.
 * Quem tirar o maior escolhe quem começa.
 */
export function DiceRoll({
  rounds,
  rollKey,
  iAmHost,
  myName,
  oppName,
  waitMsg,
  onChoose,
  onClose,
}: {
  rounds: [number, number][]
  rollKey: number
  iAmHost: boolean
  myName: string
  oppName: string
  /** Se não der para começar ainda (alguém decidindo a mão), o motivo. */
  waitMsg: string | null
  onChoose: (meFirst: boolean) => void
  onClose: () => void
}) {
  const [round, setRound] = useState(0)
  const [rolling, setRolling] = useState(true)
  const [shown, setShown] = useState<[number, number]>([1, 1])

  useEffect(() => {
    let alive = true
    let r = 0
    let t: number | undefined
    let spin: number | undefined
    const run = () => {
      if (!alive) return
      setRound(r)
      setRolling(true)
      sfx('dice')
      spin = window.setInterval(() => setShown([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 80)
      t = window.setTimeout(() => {
        window.clearInterval(spin)
        if (!alive) return
        setShown(rounds[r])
        setRolling(false)
        if (r < rounds.length - 1) {
          r++
          t = window.setTimeout(run, TIE_MS)
        }
      }, ROLL_MS)
    }
    run()
    return () => {
      alive = false
      window.clearTimeout(t)
      window.clearInterval(spin)
    }
  }, [rollKey, rounds])

  const last = rounds[rounds.length - 1]
  const done = !rolling && round === rounds.length - 1
  const mine = iAmHost ? shown[0] : shown[1]
  const theirs = iAmHost ? shown[1] : shown[0]
  const iWin = (iAmHost ? last[0] : last[1]) > (iAmHost ? last[1] : last[0])
  const tie = !rolling && shown[0] === shown[1]

  return (
    <div className="dice-back">
      <div className="dice-win" role="dialog" aria-label="Dados para decidir quem começa">
        <button className="win-x" onClick={onClose} title="Esconder (dá para abrir de novo no botão do dado)">
          ×
        </button>
        <h3><Icon name="dice" size={16} /> Quem começa?</h3>
        <div className="dice-row">
          <div className="dice-player">
            <span className="dp-name">{myName || 'Você'}</span>
            <Die value={mine} rolling={rolling} win={done && iWin} />
          </div>
          <span className="dice-vs">×</span>
          <div className="dice-player">
            <span className="dp-name">{oppName}</span>
            <Die value={theirs} rolling={rolling} win={done && !iWin} />
          </div>
        </div>
        <div className="dice-msg">
          {rolling ? (
            round > 0 ? 'Jogando de novo…' : 'Rolando os dados…'
          ) : tie && !done ? (
            'Empate! Vamos jogar de novo.'
          ) : iWin ? (
            <>
              <strong>Você tirou o maior!</strong> Escolha quem começa:
            </>
          ) : (
            <>
              <strong>{oppName}</strong> tirou o maior e está escolhendo quem começa…
            </>
          )}
        </div>
        {done && iWin && (
          <>
            <div className="dice-btns">
              <button className="primary" disabled={!!waitMsg} onClick={() => onChoose(true)}>
                Eu começo
              </button>
              <button disabled={!!waitMsg} onClick={() => onChoose(false)}>
                {oppName} começa
              </button>
            </div>
            {waitMsg && <div className="dice-wait">{waitMsg}</div>}
          </>
        )}
      </div>
    </div>
  )
}
