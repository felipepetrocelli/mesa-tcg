/**
 * Magic: The Gathering com cartas físicas. Tipos usados por todos os arquivos desta pasta.
 * Aqui não há jogo digital: só catálogo, deck, marcadores e leitura pela câmera.
 */

export type MagicColor = 'W' | 'U' | 'B' | 'R' | 'G'

/** Formatos que o app confere. As chaves são as mesmas da Scryfall (`legalities`) e ficam salvas no deck: não mude. */
export const FORMATS = ['commander', 'standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper', 'casual'] as const
export type FormatId = (typeof FORMATS)[number]
/** Formatos com lista oficial de cartas (o casual aceita tudo). A ordem é a das letras em `MagicCard.legal`. */
export const LEGAL_ORDER = ['commander', 'standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper'] as const

/** Uma carta (pelo nome). As impressões ficam em `prints`: o deck conta cópias por carta, não por impressão. */
export type MagicCard = {
  /** Identidade da carta em todas as coleções: o código da impressão mais antiga (`Card.same`). */
  id: string
  /** Nome em inglês; carta de duas faces: "Delver of Secrets // Insectile Aberration". */
  name: string
  /** Nome impresso em português, para achar a carta em listas escritas em português. */
  local?: string
  /** Custo de mana da frente: "{2}{U}{U}". Vazio em terrenos. */
  mana: string
  /** Valor de mana. */
  mv: number
  /** "Legendary Creature — Human Wizard". */
  type: string
  colors: MagicColor[]
  /** Identidade de cor (regra do Commander). */
  identity: MagicColor[]
  /** Situação por formato, uma letra cada na ordem de LEGAL_ORDER: l = pode, b = banida, r = restrita (1 cópia), n = fora do formato. */
  legal: string
  /** Cópias permitidas quando a própria carta muda o limite de 4 (ou de 1 no Commander). Infinity = quantas quiser. */
  max?: number
  /** Pode ser comandante. */
  commander?: true
  /** Como divide a zona de comando: "partner", "partner with X", "friends forever", "background" (escolhe um), "is-background" (é um), "doctor", "companion-doctor". Mais de uma: separadas por "|". */
  pair?: string
  /** Impressões, da mais antiga para a mais nova. */
  prints: MagicPrint[]
}

export type MagicPrint = {
  /** Id da impressão na Scryfall: monta o endereço da imagem. */
  sid: string
  /** Sigla da coleção, minúscula ("mh3"). */
  set: string
  /** Número na coleção ("123", "45a"). */
  num: string
  /** Tem imagem própria no verso (carta de duas faces). */
  back?: true
}

/** Deck de Magic. Chaves de `main`, `side` e `commanders`: `MagicCard.id`. */
export type MagicDeck = {
  format: FormatId
  commanders: string[]
  main: Record<string, number>
  side: Record<string, number>
}
