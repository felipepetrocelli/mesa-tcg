import type { GameDef } from '../games/types'
import type { PublicBoard } from '../features/game/virtual'
import type { AttackMsg, BattleResult } from '../features/game/rules'

export type PlayerState = {
  name: string
  life: number
  don: number
  donActive: number
  /** Último turno meu em que os DON!! já entraram (modo câmera). */
  donTurn?: number
  /** Outros contadores do jogo (GameDef.counters, menos o primeiro): veneno, energia… */
  extra?: Record<string, number>
}

/** Marcador colocado sobre a câmera (posição relativa ao quadro do vídeo, 0..1). */
export type Token = {
  id: string
  kind: 'power' | 'count' | 'label' | 'chip'
  x: number
  y: number
  value?: number
  /** Quanto o clique soma no contador (padrão 1; dano de Pokémon: 10). */
  step?: number
  text?: string
  color?: string
  /** Sinal de ataque: uid da carta digital que está atacando (a seta sai dela). */
  from?: string
}

export type Msg =
  /** on: 'sender' = marcadores sobre a câmera de quem manda; 'receiver' = sobre a câmera de quem recebe. */
  | { type: 'tokens'; tokens: Token[]; on?: 'sender' | 'receiver' }
  | { type: 'hello'; name: string; v?: string; /** Conta de quem está logado (para o placar entre amigos). */ acc?: string; /** Este app responde ao aviso de bloqueio ('block'). */ blk?: true; /** Este app sabe jogar melhor de 3. */ bo3?: true; /** Jogo de quem manda (sem isto = One Piece). */ game?: import('../../shared/games').GameId }
  /** Aparência: tapete, verso e figura. `acc` = conta, para buscar a foto aprovada no servidor (a imagem nunca vem do outro jogador). */
  | { type: 'look'; look: import('../../shared/look').Look; acc?: string }
  | { type: 'state'; state: PlayerState }
  | { type: 'chat'; text: string; at: number }
  /** Como está o vídeo de quem manda: tem câmera de verdade? Está lento, e por quê? */
  | { type: 'video'; cam: boolean; slow: import('../features/online/videoHealth').SlowCause | null }
  | { type: 'coin'; result: 'cara' | 'coroa'; by: string; at: number }
  | { type: 'turn'; activeIsHost: boolean; turn: number }
  | { type: 'identify'; cardId: string; name: string; by: string }
  | { type: 'vboard'; board: PublicBoard | null }
  | { type: 'vlog'; text: string }
  | { type: 'reveal'; cardId: string; name: string; quiet?: boolean; toHand?: 'deck' | 'trash' }
  | { type: 'decklist'; name: string; ids: string[]; /** Carta que representa o deck (fora do One Piece). */ lead?: string }
  | { type: 'attack'; attack: AttackMsg }
  | { type: 'battle'; result: BattleResult }
  | { type: 'gameover'; loser: string; reason: string }
  /** Marcador aplicado numa carta digital do oponente (ou etiqueta tirada: removeTag = índice, -1 = contador −1). */
  | { type: 'vmod'; uid: string; mod?: import('../features/game/virtual').CardMod; removeTag?: number }
  /** Relógio de xadrez: tempo total por jogador (0 = desligado) e o tempo já usado por cada um. */
  | { type: 'clock'; limitMin: number; usedHost: number; usedGuest: number }
  /** Efeito de carta aplicado no tabuleiro digital do oponente (KO, descansar, −poder…). */
  | { type: 'vact'; act: import('../features/game/effectRun').VAct }
  /** Oponente com cartas físicas: pedido do que fazer no tabuleiro dele, e a confirmação. */
  | { type: 'vask'; id: number; text: string }
  | { type: 'vaskdone'; id: number; text: string }
  /** Dados para decidir quem começa: cada rodada é [dado do anfitrião, dado do convidado]; empates jogam de novo. */
  /** O atacante terminou os efeitos [When Attacking]: a defesa pode concluir. */
  | { type: 'atkready'; /** Resposta a um 'block': o bloqueador que ela confirma. */ block?: string }
  /** O defensor bloqueou com esta carta: os efeitos do atacante ("When this Character battles …") resolvem antes do dano. */
  | { type: 'block'; uid: string; id: string; attackerUid: string }
  /** Reação rápida (Boa jogada!, GG, emoji). */
  | { type: 'emote'; text: string }
  /** O anfitrião avisa: tem (ou não tem mais) uma tela de transmissão aberta nesta partida. */
  | { type: 'live'; on: boolean }
  /** Pedidos que o outro aceita ou recusa: revanche (nova partida) e desfazer a última ação. */
  | { type: 'req'; kind: 'rematch' | 'undo' | 'bo3' | /** "Venci": quem perdeu confirma. */ 'win'; op: 'ask' | 'yes' | 'no' | 'cancel'; text?: string }
  /** Fotos da mesa de quem manda, para o resumo da partida: pode ou não pode. App antigo não manda, e aí não há fotos dele. */
  | { type: 'photos'; on: boolean }
  | { type: 'dice'; rounds: [number, number][]; at: number }
  /** Quem começa (decidido nos dados, antes da mão inicial). */
  | { type: 'first'; activeIsHost: boolean }
  /** Placar da sala (partida única ou melhor de 3): ao conectar e quando muda. */
  | { type: 'series'; s: import('../../shared/series').Series }
  /** Pronto para o jogo `game` da série `n`: começa quando os dois estão prontos. */
  | { type: 'next'; n: number; game: number }

export type LogEntry = { id: number; at: number; from: 'eu' | 'oponente' | 'sistema'; text: string; /** Mensagem do chat (não se traduz). */ said?: boolean }

/** Vida inicial de um Líder (nos dados das cartas, a Vida dele vem no campo do custo); sem Líder conhecido, 5. */
export const startLife = (leader?: { cost: number | null } | null) => leader?.cost ?? 5

export const initialState = (name: string, life = 5): PlayerState => ({
  name,
  life,
  don: 0,
  donActive: 0,
})

/** Começo da partida em qualquer jogo. `start`: a Vida do Líder (One Piece) ou o começo que o jogador escolheu (Magic: 40). */
export const initialFor = (g: Pick<GameDef, 'counters'>, name: string, start = g.counters[0].start): PlayerState => ({
  ...initialState(name, start),
  ...(g.counters.length > 1 && { extra: Object.fromEntries(g.counters.slice(1).map((c) => [c.id, c.start])) }),
})
