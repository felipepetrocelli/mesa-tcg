/** Mensagens que chegam do oponente na partida online (antes ficavam dentro do App). */
import type { Dispatch, SetStateAction } from 'react'
import type { ClockState } from '../game/ChessClock'
import { EMOTES, type EmoteShow } from './Emotes'
import { counterChanges } from '../game/counters'
import { showDefense } from '../game/FxLayer'
import type { Act } from '../game/VirtualPlay'
import type { Card } from '../decks/cards'
import { applyVact, type VAct } from '../game/effectRun'
import { attackEvents, battleEndEvents, blockEvents, diffOpp, type RxEvent } from '../game/reactions'
import { boardView } from '../game/contFx'
import { nextReplace, type RepAsk } from '../game/replace'
import type { Room } from './room'
import type { AttackMsg } from '../game/rules'
import type { Turn } from '../game/savedGame'
import { cleanLook, type Look } from '../../../shared/look'
import type { Msg, PlayerState, Token, LogEntry } from '../../shared/types'
import { setPreferredCards } from '../camera/useRecognition'
import type { SlowCause } from './videoHealth'
import { BUILD, versionNote } from './version'
import { DIGITAL_ON } from '../../shared/digital'
import { GAMES } from '../../games'
import { GAME, setGame } from '../../games/current'
import { isCardId, toGame } from '../../../shared/games'
import { applyMod, endBattle, findField, mapCard, removeTag, type CardMod, type PublicBoard, type VState } from '../game/virtual'

type Set<T> = Dispatch<SetStateAction<T>>
type Ref<T> = { current: T }
type Battle = { role: 'attacker' | 'defender'; attack: AttackMsg } | null

/** Aparência do oponente e a conta dele (para a foto). */
export type OppLook = Look & { acc?: string }

/** Como está o vídeo do oponente, contado pelo app dele. */
export type OppVideo = { cam: boolean; slow: SlowCause | null }

/** Tudo do App que as mensagens leem ou mudam. */
export type MsgCtx = {
  actRef: Ref<Act>
  battleRef: Ref<Battle>
  byIdRef: Ref<Map<string, Card>>
  cardsRef: Ref<Map<string, Card>>
  effectsRef: Ref<Map<string, string | null>>
  fireRxRef: Ref<(events: RxEvent[], st?: VState | null) => number>
  oppAccRef: Ref<string>
  /** O app do oponente responde ao aviso de bloqueio? */
  oppBlkRef: Ref<boolean>
  /** Melhor de 3: série que chegou, o outro pronto para o próximo jogo e app antigo do outro lado. */
  seriesMsgRef: Ref<((m: Extract<Msg, { type: 'series' | 'next' | 'hello' }>) => void) | null>
  oppBoardRef: Ref<PublicBoard | null>
  oppNameRef: Ref<string>
  oppRef: Ref<PlayerState | null>
  reqMsgRef: Ref<((m: Extract<Msg, { type: 'req' }>) => void) | null>
  revealRef: Ref<((id: string) => void) | null>
  roomRef: Ref<Room | null>
  turnRef: Ref<Turn>
  vsRef: Ref<VState | null>
  addLog: (from: LogEntry['from'], text: string, said?: boolean) => void
  notify: (text: string) => void
  /** Bloqueio que ainda preciso confirmar ao defensor (sai quando a minha fila de efeitos esvazia). */
  setOweBlock: Set<string | null>
  setAsks: Set<{ id: number; text: string }[]>
  setBattle: Set<Battle>
  setBattleHidden: Set<boolean>
  setChooseAsk: Set<VAct | null>
  setClock: Set<ClockState>
  setDice: Set<{ rounds: [number, number][]; key: number; hidden?: boolean } | null>
  setEmote: Set<EmoteShow | null>
  setFirst: Set<boolean | null>
  setGameOver: Set<{ won: boolean; text: string } | null>
  setHandAsk: Set<VAct | null>
  setHandPop: Set<{ id: string; name: string; from: 'deck' | 'trash' }[]>
  setMyTokens: Set<Token[]>
  setOnAir: Set<boolean>
  setOppLook: Set<OppLook>
  setOppPhotos: Set<boolean>
  setOpp: Set<PlayerState | null>
  setOppBoard: Set<PublicBoard | null>
  setOppLead: Set<string | null>
  setOppIds: Set<string[]>
  setOppTokens: Set<Token[]>
  setRepAsk: Set<RepAsk | null>
  setTurn: Set<Turn>
  setVerWarn: Set<string | null>
  setOppVideo: Set<OppVideo>
}

/** Texto do registro para um marcador posto numa carta digital. */
export function modText(m: CardMod) {
  if (m.kind === 'power') return `${(m.value ?? 0) > 0 ? '+' : '−'}${Math.abs(m.value ?? 0)} de poder`
  if (m.kind === 'count') return 'um contador'
  if (m.kind === 'chip') return 'uma ficha'
  return `"${m.text}"`
}

export function handleRoomMessage(m: Msg, x: MsgCtx) {
  switch (m.type) {
    case 'video':
      x.setOppVideo({ cam: !!m.cam, slow: m.slow === 'net' || m.slow === 'pc' || m.slow === 'cam' ? m.slow : null })
      break
    case 'hello':
      if (toGame(m.game) !== GAME) {
        const theirs = toGame(m.game)
        const name = GAMES[theirs]?.short
        // O jogo da sala é o de quem criou: o convidado troca e volta para a sala.
        if (!x.roomRef.current?.isHost && name) return setGame(theirs, { sala: x.roomRef.current?.code }, `Essa sala é de ${name}. Escolha o seu deck de ${name} e entre de novo.`)
        x.addLog('sistema', `${m.name} está com outro jogo no app. Peça para recarregar a página e entrar pelo link da sala.`)
      }
      x.oppAccRef.current = m.acc ?? ''
      x.oppBlkRef.current = !!m.blk
      x.seriesMsgRef.current?.(m)
      x.addLog('sistema', `${m.name} entrou na mesa.`)
      {
        const note = versionNote(BUILD, m.v, m.name)
        x.setVerWarn(note)
        if (note) x.addLog('sistema', note)
      }
      break
    case 'look':
      x.setOppLook({ ...cleanLook(m.look), acc: typeof m.acc === 'string' ? m.acc : undefined })
      break
    case 'state': {
      const prev = x.oppRef.current
      if (prev) for (const c of counterChanges(prev, m.state)) x.addLog('oponente', c)
      x.oppRef.current = m.state
      x.setOpp(m.state)
      break
    }
    case 'chat':
      // "Sala cheia." chega pelo chat, mas é aviso do app.
      x.addLog('oponente', m.text, m.text !== 'Sala cheia.')
      break
    case 'emote':
      if (EMOTES.includes(m.text as (typeof EMOTES)[number])) {
        x.setEmote({ text: m.text, from: 'opp', key: Date.now() })
        x.addLog('oponente', m.text)
      }
      break
    case 'live':
      x.setOnAir(m.on === true)
      break
    case 'photos':
      x.setOppPhotos(m.on === true)
      break
    case 'coin':
      x.addLog('sistema', `${m.by} jogou a moeda: ${m.result.toUpperCase()}`)
      break
    case 'dice':
      x.setDice({ rounds: m.rounds, key: m.at })
      x.addLog('sistema', `${x.oppNameRef.current} jogou os dados para decidir quem começa.`)
      break
    case 'turn':
      x.setTurn({ activeIsHost: m.activeIsHost, turn: m.turn })
      break
    case 'first':
      x.setFirst(m.activeIsHost)
      break
    case 'vmod': {
      const cur = x.vsRef.current
      const card = cur ? findField(cur, m.uid) : null
      if (!cur || !card) break
      const nm = x.byIdRef.current.get(card.id)?.name ?? card.id
      if (m.mod) x.actRef.current?.(applyMod(cur, m.uid, m.mod), { text: `${x.oppNameRef.current} pôs ${modText(m.mod)} em ${nm}.`, public: false })
      else if (m.removeTag != null) x.actRef.current?.(removeTag(cur, m.uid, m.removeTag), { text: `${x.oppNameRef.current} tirou um marcador de ${nm}.`, public: false })
      break
    }
    case 'vact': {
      const cur = x.vsRef.current
      if (!cur) break
      if (m.act.op === 'choose') {
        x.setChooseAsk(m.act)
        x.notify(`Efeito do oponente: escolha uma opção (${m.act.src ?? 'efeito'}).`)
        break
      }
      if (m.act.op === 'handTrash' && cur.hand.length) {
        x.setHandAsk(m.act)
        x.notify(`Efeito do oponente: escolha ${m.act.n ?? 1} carta(s) da sua mão para descartar.`)
        break
      }
      // Uma carta minha pode ficar em campo pagando um custo ("… instead")? Eu decido antes.
      {
        const t = x.turnRef.current
        const r = x.roomRef.current
        const mine = !!t && !!r && t.activeIsHost === r.isHost
        const nx = nextReplace(cur, m.act, mine, t?.turn ?? 0, x.byIdRef.current, x.effectsRef.current, boardView(x.oppBoardRef.current))
        if (nx) {
          x.setRepAsk({ act: m.act, uid: nx.uid, opts: nx.opts })
          x.notify('Efeito do oponente: uma carta sua pode ficar em campo. Decida na janela.')
          break
        }
      }
      const { next, text } = applyVact(cur, m.act, x.byIdRef.current)
      x.actRef.current?.(next, { text: `${x.oppNameRef.current}: ${text}`, public: false })
      x.notify(`Efeito do oponente: ${text}`)
      break
    }
    case 'vask':
      x.setAsks((l) => [...l, { id: m.id, text: m.text }])
      x.addLog('oponente', `pede: ${m.text}`)
      x.notify(`Efeito do oponente: ${m.text}`)
      break
    case 'vaskdone':
      // Oponente de câmera concluiu: a marca e a seta do ataque somem.
      x.setOppTokens((cur) => {
        if (!cur.some((t) => t.id.startsWith('atk'))) return cur
        const next = cur.filter((t) => !t.id.startsWith('atk'))
        x.roomRef.current?.send({ type: 'tokens', tokens: next, on: 'receiver' })
        return next
      })
      x.addLog('oponente', `concluiu: ${m.text}`)
      x.notify(`${x.oppNameRef.current} concluiu: ${m.text}`)
      break
    case 'clock':
      x.setClock((c) => {
        const t = x.turnRef.current
        const running = c.runningHost ?? (t ? t.activeIsHost : null)
        return { limitMin: m.limitMin, usedHost: m.usedHost, usedGuest: m.usedGuest, runningHost: m.limitMin ? running : null, since: m.limitMin && running != null ? Date.now() : null }
      })
      break
    case 'identify':
      x.addLog('sistema', `${m.by} identificou sua carta: ${m.name} (${m.cardId})`)
      break
    case 'vboard':
      // App antigo do outro lado ainda com deck digital: aqui só vale o vídeo.
      if (!DIGITAL_ON) break
      x.fireRxRef.current(diffOpp(x.oppBoardRef.current, m.board, x.cardsRef.current))
      x.oppBoardRef.current = m.board
      x.setOppBoard(m.board)
      break
    case 'vlog':
      x.addLog('oponente', m.text)
      break
    case 'decklist':
      setPreferredCards(m.ids)
      x.setOppIds(m.ids)
      x.setOppLead(isCardId(m.lead, GAME) ? m.lead : null)
      if (m.ids.length) x.addLog('sistema', `Oponente vai jogar com "${m.name}": o reconhecimento prioriza as ${m.ids.length} cartas dessa lista.`)
      break
    case 'attack':
      if (!DIGITAL_ON) break
      // Mesmo ataque reenviado depois de uma queda: ignora.
      if (x.battleRef.current?.attack.attackerUid === m.attack.attackerUid && x.battleRef.current.role === 'defender') break
      x.setBattle({ role: 'defender', attack: m.attack })
      {
        const me = x.vsRef.current
        const tgt = me && [me.leader, ...me.chars].find((c) => c?.uid === m.attack.target.uid)
        if (tgt) x.fireRxRef.current(attackEvents({ uid: m.attack.attackerUid, id: m.attack.attackerId }, tgt, m.attack.target.kind).def)
      }
      x.setBattleHidden(false)
      x.notify('Você está sendo atacado!')
      x.addLog('oponente', `ataca ${m.attack.target.kind === 'leader' ? 'seu Líder' : m.attack.target.name} com ${m.attack.attackerName} (${m.attack.power}).`)
      break
    case 'atkready':
      x.setBattle((b) => {
        if (!b || b.role !== 'defender') return b
        if (m.block) return b.attack.blocker === m.block ? { ...b, attack: { ...b.attack, waitBlock: false } } : b
        return { ...b, attack: { ...b.attack, waitFx: false } }
      })
      break
    case 'block': {
      // O defensor bloqueou: resolvo agora o que isso dispara nas minhas cartas; ele só conclui depois do meu 'atkready'.
      const b = x.battleRef.current
      if (b?.role === 'attacker' && b.attack.attackerUid === m.attackerUid && b.attack.blocker !== m.uid) {
        x.setBattle({ ...b, attack: { ...b.attack, blocker: m.uid } })
        const st = x.vsRef.current
        if (st && findField(st, m.attackerUid)) x.actRef.current?.(mapCard(st, m.attackerUid, (c) => ({ ...c, bt: x.turnRef.current?.turn })))
        const note = `bloqueou com ${x.byIdRef.current.get(m.id)?.name ?? m.id}.`
        x.addLog('oponente', note)
        x.notify(`${x.oppNameRef.current} ${note}`)
        x.fireRxRef.current(blockEvents({ uid: m.attackerUid, id: b.attack.attackerId }, m).atk)
      }
      x.setOweBlock(m.uid)
      break
    }
    case 'battle': {
      const atk = x.battleRef.current?.role === 'attacker' ? x.battleRef.current.attack : null
      if (atk) {
        const ev: RxEvent[] = []
        if (m.result.hit && atk.target.kind === 'leader') ev.push({ kind: 'damage', side: 'opp', attackerUid: atk.attackerUid })
        // App antigo do oponente: não avisou na hora do bloqueio.
        if (!atk.blocker && /bloqueou com/.test(m.result.text)) ev.push({ kind: 'blocker', side: 'opp' })
        if (/foi nocauteado/.test(m.result.text)) ev.push({ kind: 'battleKo', attackerUid: atk.attackerUid })
        // Batalhei com um Personagem: o alvo ou quem bloqueou.
        const foeUid = m.result.blockerUid ?? (atk.target.kind === 'char' ? atk.target.uid : null)
        const st = x.vsRef.current
        const me = st && [st.leader, ...st.chars].find((c) => c?.uid === atk.attackerUid)
        // O tabuleiro novo do oponente pode chegar antes ou depois deste aviso: usa a carta como foi vista por último.
        const seen = foeUid ? x.oppBoardRef.current?.chars.find((c) => c.uid === foeUid) : undefined
        const foe = foeUid ? (seen ?? { uid: foeUid, id: m.result.blockerId ?? atk.target.id }) : null
        if (st) {
          const n = endBattle(foe && me ? mapCard(st, me.uid, (c) => ({ ...c, bt: x.turnRef.current?.turn })) : st)
          if (n !== st) x.actRef.current?.(n)
        }
        if (me && foe) ev.push(...battleEndEvents(me, foe, !seen || /foi nocauteado/.test(m.result.text), false).atk)
        x.fireRxRef.current(ev)
      }
      x.setBattle(null)
      x.addLog('oponente', m.result.text)
      showDefense(m.result, 'Oponente')
      if (m.result.defeated) x.setGameOver({ won: true, text: 'Você venceu! O Líder do oponente foi atingido sem vidas.' })
      break
    }
    case 'series':
    case 'next':
      x.seriesMsgRef.current?.(m)
      break
    case 'req':
      x.reqMsgRef.current?.(m)
      break
    case 'gameover':
      x.setGameOver({ won: true, text: `Você venceu! ${m.reason}` })
      x.addLog('sistema', `Fim de jogo: ${m.reason}`)
      break
    case 'tokens':
      if (m.on === 'receiver') x.setMyTokens(m.tokens)
      else x.setOppTokens(m.tokens)
      break
    case 'reveal':
      if (!m.quiet) x.addLog('oponente', `revelou ${m.name} (${m.cardId}).`)
      x.revealRef.current?.(m.cardId)
      if (m.toHand) x.setHandPop((l) => [...l, { id: m.cardId, name: m.name, from: m.toHand! }])
      break
  }
}
