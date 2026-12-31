import type { GameId } from '../../shared/games'
import type { ArtWindow } from '../features/camera/vision'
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
  /** Começo com o deck que tem `Deck.leader` (Magic: 40 com comandante). */
  startLead?: number
  min?: number
  max: number
  /** Quanto cada botão soma ou tira. Padrão: [1]. */
  steps?: number[]
  /** Deixa digitar um valor (Yu-Gi-Oh!: 8000 − 1750) e dividir por dois. */
  free?: boolean
  hint?: string
  /** Chegar a este valor vence a partida (Pokémon: 0 prêmios; Riftbound: 8 pontos). Sem isto, quem chega ao mínimo perde. */
  win?: number
  /** Botão grande com o que mais acontece ("Peguei 1 prêmio"). */
  act?: { label: string; add: number }
  /** Zona do playmat onde o número aparece no tabuleiro digital do oponente (id de `GameDef.zones`). */
  zone?: string
  /** Comandos de voz: como o navegador escreve o nome do contador (regex, sem acento, minúsculas). Sem isto, não dá para mudar por voz. */
  voice?: { pt: string; en: string; /** Para os exemplos: ["um prêmio", "prêmios"]. */ say: { pt: [one: string, name: string]; en: [one: string, name: string] } }
}

export type TokenTool = Omit<Token, 'id' | 'x' | 'y'>
/** Uma linha da caixa de marcadores. `name`: o que aparece no botão (sem ele, o valor ou o texto do marcador). */
export type TokenRow = {
  title?: string
  tools: (TokenTool & { name?: string; hint?: string })[]
  /** Campo para digitar outro valor, com o marcador igual ao primeiro da linha. O texto é o que aparece no campo vazio. */
  free?: string
  /** Pouco usada: fica dentro de "Mais marcadores". */
  more?: boolean
}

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
  /** Fotos da carta, em ordem de preferência. A primeira precisa liberar CORS. Vazio = o app desenha a carta com nome e números, sem foto. */
  images: (id: string) => string[]
  /** Índice de reconhecimento: endereço sem extensão. `.json` = { ids: 'a,b,c', groups?: '0,0,1' }, `.bin` = int8, 264 por foto (scripts/lib/cardIndex.ts). */
  index: string | null
  /** O índice foi feito só com a ilustração (`artFeature`): janela dela na carta em pé [x0, y0, x1, y1]. Para jogos em que as cartas dividem a mesma moldura. */
  artWindow?: ArtWindow
  /** Altura dividida pela largura da carta de papel. Sem ele, 63 × 88 mm. */
  cardRatio?: number
  /** Assistente da câmera: o que fica perto do jogador ("Banco") e o que pôr na mesa para testar. */
  mat?: { near: string; test: string }
  /** Guia de regras em português: só baixa quando o jogador abre. */
  rules?: () => Promise<{ default: GameRules }>
  /** Catálogo, regras e textos: só baixa quando o jogo é escolhido. */
  load: () => Promise<{ default: GameData }>
}

/** Guia de regras de um jogo (`src/games/<jogo>/rules.ts`), com palavras nossas. */
export type GameRules = {
  sections: { title: string; items: string[] }[]
  /** Palavras que aparecem nas cartas. */
  keywords: { key: string; name: string; text: string }[]
  /** Rodapé: de onde vem e qual regra vale na dúvida. */
  note: string
  /** Exemplo do que dá para buscar. */
  search?: string
}

export type Filter = { id: string; label: string; options: [value: string, label: string][]; test: (c: Card, value: string) => boolean }
export type DeckList = Pick<Deck, 'leader' | 'cards' | 'parts'>
export type ImportResult = { deck: DeckList; unknown: string[]; guessed: string[] }

/** Cartas e regras de um jogo. A tela de montar deck, a coleção e a câmera usam só isto. */
export type GameData = {
  /** Todas as impressões, da mais antiga para a mais nova. `Card.same` junta as impressões da mesma carta. */
  catalog: () => Promise<Card[]>
  /** Preenche `effect` (e o texto em português, se houver: `setCardPt`). Sem isto, o app não mostra texto de carta deste jogo. */
  text?: (c: Card) => Promise<void>
  /** Onde ler a carta no site do dono dela. Vira um link na janela da carta. */
  official?: { name: string; url: (c: Card) => string | null }
  /** Tipo de carta, em botões. */
  categories: [value: string, label: string][]
  colors: { label: string; list: [value: string, label: string, css: string][] }
  /** Outros filtros, em listas. */
  filters: (all: Card[]) => Filter[]
  sets: () => Promise<{ code: string; name: string; date: string }[]>
  /** Coleção da carta (`code` de `sets`). */
  setOf: (c: Card) => string
  /** Jogos com uma carta só para todas as reimpressões: a carta também saiu nesta coleção? Sem isto, vale `setOf`. */
  inSet?: (c: Card, set: string) => boolean
  /** Gráfico do deck por `Card.cost`. Sem isto: "Curva de custo". */
  curve?: { title: string; each: string }
  /** `main`: cartas da parte principal neste formato, quando não é o mínimo de `GameDef.parts` (Commander: 99). */
  formats: { id: string; label: string; hint: string; main?: number }[]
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
  /** Exemplo de código na busca. Sem isto, o fim do `importHint`. */
  codeHint?: string
  /** Números do deck que ajudam a montar ("Energia: 12"). */
  stats: (d: DeckList, byId: Map<string, Card>) => [label: string, value: string][]
  /** Legenda curta da carta na lista ("SVI 181"). */
  tag: (c: Card) => string
  /** Dados da carta na janela dela ("HP 330 · Estágio 2"). */
  facts: (c: Card) => [label: string, value: string][]
  /** Mão inicial, no que foge do comum (mão de `GameDef.hand`, trocada inteira uma vez se o jogador quiser, e quem começa não compra no primeiro turno). */
  hand?: {
    /** A mão se refaz até vir uma destas ("Pokémon Básico"). */
    needs?: { label: string; test: (c: Card) => boolean }
    /** Quantas vezes dá para trocar a mão inteira por vontade própria (0 = não pode). Padrão: 1. */
    mulligans?: number
    /** Quem começa compra no primeiro turno. */
    firstDraws?: boolean
    /** Regra explicada embaixo da mão, em uma frase. */
    hint?: string
  }
  /** Onde ver o preço. */
  price?: { name: string; url: (c: Card) => string }
}
