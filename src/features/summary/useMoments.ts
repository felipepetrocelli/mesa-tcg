import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { G } from '../../games'
import { risesToWin } from '../game/counters'
import { addLife, trim, type Moment } from './moments'
import { loadShots, pruneShots, saveShots } from './shotStore'

/** Foto do vídeo que está na tela; null se ainda não há imagem. */
export type Snap = () => Promise<Blob | null>
export type SnapRef = RefObject<Snap | null>

type Props = {
  /** Partida valendo e com alguma câmera. */
  on: boolean
  /** Partida do histórico (a referência já aponta para ela quando estes efeitos rodam). */
  match: RefObject<{ id: string } | null>
  turn?: number
  life: number
  oppLife?: number
  over: boolean
  mine: SnapRef
  opp: SnapRef
  /** Cada jogador decide se a própria mesa pode ser fotografada. */
  allowMine: boolean
  allowOpp: boolean
}

/** Fotografa as mesas nos momentos principais: começo, vida perdida e fim (e viradas de turno, para completar). */
export function useMoments(p: Props): Moment[] {
  const [shown, setShown] = useState<Moment[]>([])
  const list = useRef<Moment[]>([])
  const id = useRef('')
  const props = useRef(p)
  props.current = p

  const commit = useCallback((next: Moment[]) => {
    list.current = trim(next)
    const ready = list.current.filter((m) => m.mine || m.opp)
    setShown(ready)
    if (id.current && ready.length) void saveShots(id.current, ready)
  }, [])

  /** Tira as fotos do momento, que já está na lista. */
  const shoot = useCallback(
    async (m: Moment) => {
      const { mine, opp, allowMine, allowOpp } = props.current
      const match = id.current
      const [a, b] = await Promise.all([allowMine ? mine.current?.() : null, allowOpp ? opp.current?.() : null])
      if (id.current !== match) return
      // Sem imagem nenhuma, o momento não entra no resumo.
      commit(list.current.flatMap((x) => (x.at !== m.at ? [x] : a || b ? [{ ...x, ...(a && { mine: a }), ...(b && { opp: b }) }] : [])))
    },
    [commit],
  )

  const { on, turn, over } = p
  useEffect(() => {
    const cur = p.match.current?.id
    if (!on || turn == null || !cur) return
    if (id.current !== cur) {
      id.current = cur
      list.current = []
      setShown([])
      void pruneShots(cur)
      // Recarregou a página no meio: continua com as fotos que já tinha.
      void loadShots(cur).then((old) => {
        if (id.current !== cur || !old.length) return
        const had = (m: Moment) => m.kind !== 'life' && old.some((o) => o.kind !== 'life' && o.turn === m.turn && (o.kind === 'end') === (m.kind === 'end'))
        commit([...old, ...list.current.filter((m) => !had(m))].sort((x, y) => x.at - y.at))
      })
    }
    if (list.current.some((m) => m.kind === 'end' || (!over && m.kind !== 'life' && m.turn === turn))) return
    const m: Moment = { at: Date.now(), turn, kind: over ? 'end' : turn === 1 ? 'start' : 'turn' }
    list.current = [...list.current, m]
    void shoot(m)
  }, [on, turn, over, p.match, commit, shoot])

  const { life, oppLife } = p
  const seen = useRef({ me: life, opp: oppLife })
  useEffect(() => {
    const old = seen.current
    // Oponente que caiu volta com a Vida que tinha.
    seen.current = { me: life, opp: oppLife ?? old.opp }
    const { on, turn, over } = props.current
    if (!on || over || turn == null || !id.current) return
    for (const [who, from, to] of [['me', old.me, life], ['opp', old.opp, oppLife]] as const) {
      if (from == null || to == null || from === to) continue
      const r = addLife(list.current, { who, from, to }, Date.now(), turn, risesToWin(G.counters[0]))
      if (r.add) {
        list.current = r.list
        void shoot(r.add)
      } else commit(r.list)
    }
  }, [life, oppLife, commit, shoot])

  return shown
}
