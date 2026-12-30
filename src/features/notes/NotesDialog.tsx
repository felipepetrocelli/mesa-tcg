import { useEffect, useMemo, useState } from 'react'
import { baseId, NOTE_MAX, notesFor } from '../../../shared/notes'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { gameOfCard } from '../../../shared/games'
import { G, gameData } from '../../games'
import type { GameData } from '../../games/types'
import { GAME, ONE_PIECE } from '../../games/current'
import { cardTag, loadCatalog, type Card } from '../decks/cards'
import { loadStats } from '../profile/stats'
import { syncNotes, useNotes, writeNote } from './noteStore'
import { DIGITAL_ON } from '../../shared/digital'
import './notes.css'

export type NotesAt = { /** Líder do oponente; sem ele, abre a lista. */ foe?: string; /** Líder com que estou jogando. */ mine?: string }
type Props = { at: NotesAt; byId: Map<string, Card>; /** Líderes dos meus decks. */ leaders?: string[]; onClose: () => void }

const MAX_FOUND = 24
const MAX_FACED = 8

/** Anotações por confronto: a lista, a busca de um Líder e o texto. Grava sozinho enquanto a pessoa escreve. */
export function NotesDialog({ at, byId: given, leaders = [], onClose }: Props) {
  // No modo de cartas físicas a tela inicial ainda não baixou o catálogo.
  const [loaded, setLoaded] = useState<Map<string, Card>>()
  const byId = given.size ? given : (loaded ?? given)
  useEffect(() => {
    if (!given.size) loadCatalog().then((l) => setLoaded(new Map(l.map((c) => [c.id, c]))), () => {})
  }, [given.size])
  // A conta guarda as anotações de todos os jogos; aqui só as do escolhido.
  const { notes: all, cloud } = useNotes()
  const notes = useMemo(() => all.filter((n) => gameOfCard(n.foe) === GAME), [all])
  const [data, setData] = useState<GameData>()
  useEffect(() => {
    if (!ONE_PIECE) gameData().then(setData, () => {})
  }, [])
  const [foe, setFoe] = useState(at.foe && baseId(at.foe))
  const [q, setQ] = useState('')
  /** Líderes meus com caixa de texto aberta, além dos que já têm anotação. */
  const [open, setOpen] = useState<string[]>(at.mine ? [baseId(at.mine)] : [])
  useEffect(() => {
    void syncNotes()
    // Fechou a janela: manda o que faltou sem esperar.
    return () => void syncNotes()
  }, [])
  useEffect(() => void document.querySelector('.notes .dialog-body')?.scrollTo({ top: 0 }), [foe])
  const rows = useMemo(() => loadStats().filter((r) => r.kind !== 'solo' && !r.sealed && r.oppLeader && gameOfCard(r.oppLeader) === GAME), [])
  const name = (id: string) => byId.get(id)?.name ?? id
  const tag = (id: string) => cardTag(id, byId.get(id))
  /** A mesma carta em outra impressão usa a mesma anotação. */
  const same = (id: string) => byId.get(id)?.same ?? baseId(id)

  const face = (id: string) => (
    <span className="nt-img" data-card-id={id}>
      <CardImg id={id} alt="" card={byId.get(id)} />
    </span>
  )
  const where = (
    <p className="muted small" role="status">
      {
        {
          none: 'As anotações ficam guardadas só neste navegador. Entre na sua conta para levar a outros aparelhos.',
          wait: 'Buscando as anotações da sua conta…',
          ok: 'As anotações ficam guardadas na sua conta. Só você vê.',
          fail: 'Não consegui falar com a sua conta agora. As anotações estão neste navegador e sobem na próxima vez.',
        }[cloud]
      }
    </p>
  )

  if (foe) {
    const written = notesFor(notes, foe).map((n) => n.mine)
    const mines = ['', ...new Set([...open, ...written].filter(Boolean))]
    const more = [...new Set([...leaders, ...rows.flatMap((r) => r.leader ?? [])].map(same))].filter((id) => !mines.includes(id))
    const text = (mine: string) => notes.find((n) => n.foe === foe && n.mine === mine)?.text ?? ''
    const faced = rows.filter((r) => baseId(r.oppLeader!) === foe)
    const wins = faced.filter((r) => r.result === 'win').length
    return (
      <Dialog
        className="notes"
        icon="pencil"
        title="Anotações do confronto"
        actions={
          <button onClick={() => setFoe(undefined)}>
            <Icon name="back" size={16} /> Todas as anotações
          </button>
        }
        onClose={onClose}
      >
        <div className="nt-foe">
          {face(foe)}
          <span className="nt-who">
            <span className="muted small">Contra</span>
            <strong translate="no">{name(foe)}</strong>
            <span className="muted small" translate="no">
              {tag(foe)}
            </span>
          </span>
          {faced.length > 0 && (
            <span className="nt-score small" title={DIGITAL_ON ? 'Partidas terminadas neste aparelho, online e contra o robô' : 'Partidas terminadas neste aparelho'}>
              Vitórias: {wins} · Derrotas: {faced.length - wins}
            </span>
          )}
        </div>
        {mines.map((mine) => (
          <label key={mine} className="nt-box">
            {mine ? (
              <span>
                Só quando jogo com <b translate="no">{name(mine)}</b> <span className="muted small" translate="no">{tag(mine)}</span>
              </span>
            ) : (
              <span>Com qualquer deck meu</span>
            )}
            <textarea
              rows={mine ? 4 : 5}
              maxLength={NOTE_MAX}
              value={text(mine)}
              placeholder={!ONE_PIECE ? (mine ? 'O que muda quando você joga com este deck?' : 'O que funcionou? O que evitar?') : mine ? 'O que muda quando você joga com este Líder?' : 'O que funcionou? O que evitar? Ex.: guardar counter para o turno 5 e tirar os Bloqueadores antes de atacar o Líder.'}
              onChange={(e) => writeNote(foe, mine, e.target.value)}
            />
          </label>
        ))}
        {more.length > 0 && (
          <select className="nt-more" value="" aria-label={ONE_PIECE ? 'Anotar para um Líder meu' : 'Anotar para um deck meu'} onChange={(e) => e.target.value && setOpen([...open, e.target.value])}>
            <option value="">{ONE_PIECE ? 'Anotar só para um Líder meu…' : 'Anotar só para um deck meu…'}</option>
            {more.map((id) => (
              <option key={id} value={id} translate="no">
                {name(id)} ({tag(id)})
              </option>
            ))}
          </select>
        )}
        {where}
      </Dialog>
    )
  }

  // Um Líder por linha, do mexido por último ao mais antigo.
  const mine = new Map<string, string[]>()
  for (const n of [...notes].sort((a, b) => b.at - a.at)) if (n.text.trim()) mine.set(n.foe, [...(mine.get(n.foe) ?? []), n.text.trim()])
  const find = q.trim().toLowerCase()
  const found = !find
    ? []
    : ONE_PIECE
      ? [...byId.values()].filter((c) => c.category === 'Leader' && !c.id.includes('_') && `${c.name} ${c.id}`.toLowerCase().includes(find)).slice(0, MAX_FOUND)
      : data
        ? [...new Set(data.search([...byId.values()].filter(data.canLead), q.trim(), MAX_FOUND * 4).map((c) => same(c.id)))].flatMap((id) => byId.get(id) ?? []).slice(0, MAX_FOUND)
        : []
  const faced = [...new Set([...rows].sort((a, b) => b.at - a.at).map((r) => baseId(r.oppLeader!)))].filter((id) => !mine.has(id)).slice(0, MAX_FACED)
  const pick = (id: string, sub?: string) => (
    <li key={id}>
      <button onClick={() => setFoe(id)}>
        {face(id)}
        <span className="nt-who">
          <strong translate="no">{name(id)}</strong>
          {sub ? (
            <span className="nt-sub small" translate="no">
              {sub}
            </span>
          ) : (
            <span className="muted small" translate="no">
              {tag(id)}
            </span>
          )}
        </span>
      </button>
    </li>
  )
  return (
    <Dialog className="notes" icon="pencil" title="Anotações por confronto" onClose={onClose}>
      <p className="muted small">{ONE_PIECE ? 'Escreva o que funcionou contra cada Líder. O app lembra você antes da próxima partida contra ele.' : `Escreva o que funcionou contra cada deck, pela carta que representa ele (${G.lead.label}). O app lembra você antes da próxima partida contra ele.`}</p>
      <input type="search" value={q} placeholder={ONE_PIECE ? 'Contra qual Líder? Digite o nome ou o código' : 'Contra qual deck? Digite o nome ou o código da carta'} aria-label={ONE_PIECE ? 'Contra qual Líder?' : 'Contra qual deck?'} onChange={(e) => setQ(e.target.value)} />
      {find ? (
        found.length ? <ul className="nt-list">{found.map((c) => pick(c.id, mine.get(c.id)?.[0]))}</ul> : <p className="muted small">{ONE_PIECE ? 'Nenhum Líder com esse nome ou código.' : 'Nenhuma carta com esse nome ou código.'}</p>
      ) : (
        <>
          {mine.size > 0 && <ul className="nt-list">{[...mine].map(([id, t]) => pick(id, t.join(' · ')))}</ul>}
          {faced.length > 0 && (
            <>
              <h3>{ONE_PIECE ? 'Líderes que você enfrentou' : 'Decks que você enfrentou'}</h3>
              <ul className="nt-list">{faced.map((id) => pick(id))}</ul>
            </>
          )}
        </>
      )}
      {where}
    </Dialog>
  )
}
