import type { GameId } from '../../shared/games'
import type { Token } from '../shared/types'
import type { Card } from '../features/decks/cards'
import type { Deck } from '../features/decks/decks'

export type { GameId }

/** Parte do deck. A primeira de `GameDef.parts` é a principal e fica em `Deck.cards`; as outras, em `Deck.parts[id]`. */
export type DeckPart = { id: string; label: string; min: number; max: number }

/** Contador de cada jogador. O primeiro da lista fica em `PlayerState.life`; os outros, em `PlayerState.extra[id]`. */
export type CounterDef = {
  id: string
  label: string
  start: number
  /** Outros começos que o jogador pode escolher (Magic: 20 ou 40). */
  starts?: number[]
  min?: number
  max: number
  /** Quanto cada botão soma ou tira. Padrão: [1]. */
  steps?: number[]
  /** Deixa digitar um valor (Yu-Gi-Oh!: 8000 − 1750) e dividir por dois. */
  free?: boolean
  hint?: string
}

export type TokenTool = Omit<Token, 'id' | 'x' | 'y'>
/** Uma linha da caixa de marcadores. `name`: o que aparece no botão (sem ele, o valor ou o texto do marcador). */
export type TokenRow = { title?: string; tools: (TokenTool & { name?: string; hint?: string })[] }

export type Zone = { id: string; label: string; x: number; y: number; w: number; h: number }

/** O que o app precisa saber de um jogo antes de baixar as cartas. Pequeno: vai no pacote de todo mundo. */
export type GameDef = {
  id: GameId
  /** "Pokémon TCG" */
  name: string
  /** "Pokémon" */
  short: string
  /** De quem são as cartas (aviso no rodapé). */
  owner: string
  /** Ainda não aparece para os jogadores (abre só com `?jogo=` no endereço, para testar). */
  off?: boolean
  /** O que este jogo não pode ter, por regra do dono das cartas ou porque não faz sentido. Sem isto, tem tudo. */
  without?: ('ranking' | 'meta' | 'matchups' | 'deckScore' | 'price')[]
  /** Aviso legal próprio, no rodapé, no lugar do padrão ("projeto de fãs, sem ligação com…"). */
  legal?: string
  /** Carta que representa o deck (`Deck.leader`): Líder, Pokémon principal, comandante, lenda. `inside`: ela já está contada em `Deck.cards`. */
  lead: { label: string; inside: boolean; required: boolean }
  parts: DeckPart[]
  /** Cartas da mão inicial. */
  hand: number
  counters: CounterDef[]
  tokens: TokenRow[]
  /** Zonas do playmat visto de cima, com o jogador embaixo (0 a 1). */
  zones: Zone[]
  /** Zonas onde a câmera não tenta ler (verso, pilha). */
  faceless: string[]
  /** Fotos da carta, em ordem de preferência. A primeira precisa liberar CORS. */
  images: (id: string) => string[]
  /** Índice de reconhecimento: endereço sem extensão. `.json` = { ids: 'a,b,c', groups?: '0,0,1' }, `.bin` = int8, 264 por foto (scripts/lib/cardIndex.ts). */
  index: string | null
  /** Catálogo, regras e textos: só baixa quando o jogo é escolhido. */
  load: () => Promise<{ default: GameData }>
}

export type Filter = { id: string; label: string; options: [value: string, label: string][]; test: (c: Card, value: string) => boolean }
export type DeckList = Pick<Deck, 'leader' | 'cards' | 'parts'>
export type ImportResult = { deck: DeckList; unknown: string[]; guessed: string[] }

/** Cartas e regras de um jogo. A tela de montar deck, a coleção e a câmera usam só isto. */
export type GameData = {
  /** Todas as impressões, da mais antiga para a mais nova. `Card.same` junta as impressões da mesma carta. */
  catalog: () => Promise<Card[]>
  /** Preenche `effect` (e o texto em português, se houver: `setCardPt`). */
  text: (c: Card) => Promise<void>
  /** Tipo de carta, em botões. */
  categories: [value: string, label: string][]
  colors: { label: string; list: [value: string, label: string, css: string][] }
  /** Outros filtros, em listas. */
  filters: (all: Card[]) => Filter[]
  sets: () => Promise<{ code: string; name: string; date: string }[]>
  /** Coleção da carta (`code` de `sets`). */
  setOf: (c: Card) => string
  formats: { id: string; label: string; hint: string }[]
  /** A carta vale no formato? Se não, o motivo. */
  cardIssue: (c: Card, format: string) => string | null
  /** Tudo o que está errado no deck, do mais importante ao menos ([] = deck válido). */
  issues: (d: DeckList, byId: Map<string, Card>, format: string) => string[]
  /** Cópias que ainda cabem desta carta, contando todas as partes e impressões. */
  room: (d: DeckList, c: Card, byId: Map<string, Card>, format: string) => number
  /** Parte do deck em que a carta entra (id de `GameDef.parts`), ou 'lead' quando só pode representar o deck. */
  partOf: (c: Card) => string
  /** Pode ser a carta que representa o deck? */
  canLead: (c: Card) => boolean
  /** Como agrupar as cartas de uma parte na tela. */
  group: (c: Card) => string
  search: (all: Card[], q: string, limit: number) => Card[]
  parse: (text: string, byId: Map<string, Card>) => ImportResult
  toText: (d: DeckList, byId: Map<string, Card>) => string
  /** Exemplo do que dá para colar em "Importar". */
  importHint: string
  /** Números do deck que ajudam a montar ("Energia: 12"). */
  stats: (d: DeckList, byId: Map<string, Card>) => [label: string, value: string][]
  /** Legenda curta da carta na lista ("SVI 181"). */
  tag: (c: Card) => string
  /** Dados da carta na janela dela ("HP 330 · Estágio 2"). */
  facts: (c: Card) => [label: string, value: string][]
  /** Onde ver o preço. */
  price?: { name: string; url: (c: Card) => string }
}
