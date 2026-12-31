import { useEffect, useState } from 'react'
import { toGame } from '../../../shared/games'
import { G, GAMES } from '../../games'
import type { GameDef } from '../../games/types'
import { cleanLook, DEFAULT_LOOK } from '../../../shared/look'
import { readSeries, type Series } from '../../../shared/series'
import type { PlayerState, Token } from '../../shared/types'
import { showDefense } from '../game/FxLayer'
import type { AttackMsg } from '../game/rules'
import type { PublicBoard } from '../game/virtual'
import { Spectator, tokensOwner, type RoomStatus, type SpecMsg } from './room'
import type { OppLook } from './roomMessages'

export type Who = 'host' | 'guest'
export const other = (w: Who): Who => (w === 'host' ? 'guest' : 'host')
export type Side = { name: string; board: PublicBoard | null; state: PlayerState | null; stream: MediaStream | null; look: OppLook; tokens: Token[] }
const EMPTY: Side = { name: '', board: null, state: null, stream: null, look: DEFAULT_LOOK, tokens: [] }
/** `chat`: escrito por um jogador (não se traduz, e a transmissão não mostra). */
export type WatchLog = { who: Who | null; text: string; chat?: boolean }

/** Acompanha uma partida de fora: tabuleiros, câmeras e registro dos dois. `live`: é a tela de transmissão. */
export function useWatch(code: string, live = false) {
  const [status, setStatus] = useState<{ s: RoomStatus; d?: string }>({ s: 'conectando' })
  const [sides, setSides] = useState<Record<Who, Side>>({ host: EMPTY, guest: EMPTY })
  const [turn, setTurn] = useState<{ active: Who; turn: number } | null>(null)
  const [series, setSeries] = useState<Series | null>(null)
  const [log, setLog] = useState<WatchLog[]>([])
  const [attack, setAttack] = useState<{ by: Who; a: AttackMsg } | null>(null)
  /** Jogo da partida, que pode não ser o escolhido por quem assiste. */
  const [game, setGame] = useState<GameDef>(G)
  const [winner, setWinner] = useState<Who | null>(null)

  useEffect(() => {
    const names: Record<Who, string> = { host: '', guest: '' }
    let turnNo = 0
    const add = (who: Who | null, text: string, chat?: boolean) => setLog((l) => [...l.slice(-300), { who, text, chat }])
    const set = (who: Who, x: Partial<Side>) => setSides((s) => ({ ...s, [who]: { ...s[who], ...x } }))
    const named = (who: Who, name: string) => {
      if (name) names[who] = name
      return { name: names[who] }
    }
    const sp = new Spectator(
      code,
      {
        onStatus: (s, d) => setStatus({ s, d }),
        onStream: (who, stream) => set(who, { stream }),
        onMessage: ({ from, m }: SpecMsg) => {
          switch (m.type) {
            case 'hello':
              set(from, named(from, m.name))
              setGame(GAMES[toGame(m.game)] ?? GAMES.onepiece)
              break
            case 'look':
              set(from, { look: { ...cleanLook(m.look), acc: typeof m.acc === 'string' ? m.acc : undefined } })
              break
            case 'state':
              set(from, { state: m.state, ...named(from, m.state.name) })
              break
            case 'vboard':
              set(from, { board: m.board })
              break
            case 'tokens':
              set(tokensOwner(from, m.on), { tokens: m.tokens })
              break
            case 'turn':
              if (m.turn !== turnNo) add(null, `Turno ${m.turn} começou.`)
              // Turno que não avança é outra partida (revanche ou próximo jogo).
              if (m.turn <= 1) setWinner(null)
              turnNo = m.turn
              setAttack(null)
              setTurn({ active: m.activeIsHost ? 'host' : 'guest', turn: m.turn })
              break
            case 'series':
              if (from === 'host') setSeries(readSeries(m.s))
              break
            case 'vlog':
              add(from, m.text)
              break
            case 'chat':
              add(from, m.text, true)
              break
            case 'attack':
              setAttack({ by: from, a: m.attack })
              add(from, `ataca ${m.attack.target.kind === 'leader' ? 'o Líder' : m.attack.target.name} com ${m.attack.attackerName} (${m.attack.power}).`)
              break
            case 'battle':
              // Quem manda o resultado é quem defendeu.
              setAttack(null)
              add(from, m.result.text)
              if (live) showDefense(m.result, names[from] || 'Oponente')
              if (m.result.defeated) setWinner(other(from))
              break
            case 'gameover':
              setAttack(null)
              setWinner(m.loser === names[from] ? other(from) : from)
              add(null, `Fim de jogo: ${m.reason}`)
              break
            case 'dice':
              add(from, 'jogou os dados para decidir quem começa.')
              break
          }
        },
      },
      live,
    )
    sp.start()
    return () => sp.close()
  }, [code, live])

  return { status, sides, turn, series, log, attack, winner, game }
}
