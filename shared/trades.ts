/** Carta que serve de troca. n = quantas sobram a quem tem; need = quantas faltam para um deck de quem recebe (0 = só não tem). */
export type TradeCard = { id: string; n: number; need: number }
/** `marked`: o amigo já marcou cartas na coleção. `get`: dele para você; `give`: suas para ele. */
export type TradeFriend = { user: string; marked: boolean; get: TradeCard[]; give: TradeCard[] }
export type Trades = { on: boolean; friends: TradeFriend[] }
