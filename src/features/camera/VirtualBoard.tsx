import type { Tracked } from './useRecognition'
import { cardTag, type Card } from '../decks/cards'
import type { PlayerState } from '../../shared/types'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import { counterValue } from '../game/counters'
import { FACELESS, PILES, ZONES, zoneAt, type ZoneId } from './zones'
import { CardImg } from '../../shared/CardImg'

type Props = {
  tracks: Tracked[]
  size: { w: number; h: number }
  player: PlayerState | null
  onFocus: (c: Card) => void
}

/** Tabuleiro virtual do oponente, montado a partir das cartas reconhecidas na câmera dele. */
export function VirtualBoard({ tracks, size, player, onFocus }: Props) {
  const byZone = new Map<ZoneId, Tracked[]>()
  for (const t of tracks) {
    const cx = (t.quad[0].x + t.quad[2].x) / 2 / size.w
    const cy = (t.quad[0].y + t.quad[2].y) / 2 / size.h
    const z = zoneAt(cx, cy)
    if (!z) continue
    // Nas zonas sem leitura (DON!!, deck, lixo) não identificamos a carta: só contamos.
    if (!t.card && !FACELESS.has(z)) continue
    const list = byZone.get(z) ?? []
    list.push(t)
    byZone.set(z, list)
  }
  for (const list of byZone.values()) list.sort((a, b) => a.quad[0].x - b.quad[0].x)

  const extra = (id: ZoneId) => {
    if (!player) return null
    const i = G.counters.findIndex((c) => (c.zone ?? c.id) === id)
    if (i >= 0) return <span className="zone-count">{counterValue(player, G.counters[i])}</span>
    if (id === 'cost') return <span className="zone-count">{player.donActive} ativos / {player.don}</span>
    return null
  }

  return (
    <div className="vboard panel">
      <div className="vboard-head">
        <strong>Tabuleiro virtual</strong>
        <span className="muted small">{ONE_PIECE ? 'montado pela câmera do oponente; cartas deitadas = descansadas' : 'montado pela câmera do oponente'}</span>
      </div>
      <div className="vboard-mat">
        {ZONES.map((z) => (
          <div
            key={z.id}
            className={`vzone vzone-${z.id}`}
            style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }}
          >
            <span className="vzone-label">{z.label}</span>
            {extra(z.id)}
            <div className="vzone-cards">
              {z.id === 'cost' &&
                (byZone.get(z.id) ?? []).map((t) => (
                  <span key={t.key} className={`don-chip ${t.landscape ? 'rested' : ''}`}>
                    DON!!
                  </span>
                ))}
              {(z.id === 'donDeck' || PILES.has(z.id)) && (byZone.get(z.id)?.length ?? 0) > 0 && (
                z.id === 'donDeck' ? <div className="don-back">DON!!</div> : <div className={ONE_PIECE ? 'vback small-back' : 'small-back plain-back'} />
              )}
              {!FACELESS.has(z.id) && (byZone.get(z.id) ?? []).map((t) => (
                <button
                  key={t.key}
                  data-card-id={t.card!.id}
                  className={`vcard ${t.landscape ? 'rested' : ''} ${t.confident ? '' : 'maybe'}`}
                  title={`${t.card!.name} (${cardTag(t.card!.id, t.card!)})${t.landscape && ONE_PIECE ? ' · descansada' : ''}`}
                  onClick={() => onFocus(t.card!)}
                >
                  <CardImg id={t.card!.id} alt={t.card!.name} card={t.card!} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
