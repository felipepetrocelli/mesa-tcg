/** Dicionário inglês inteiro (baixado só por quem usa o app em inglês). */
import account from './account.ts'
import app from './app.ts'
import camera from './camera.ts'
import common from './common.ts'
import daily from './daily.ts'
import decks from './decks.ts'
import game from './game.ts'
import goals from './goals.ts'
import highlights from './highlights.ts'
import league from './league.ts'
import look from './look.ts'
import online from './online.ts'
import rules from './rules.ts'
import safety from './safety.ts'
import server from './server.ts'
import tourney from './tourney.ts'

export default { ...account, ...app, ...camera, ...common, ...daily, ...decks, ...game, ...goals, ...highlights, ...league, ...look, ...online, ...rules, ...safety, ...server, ...tourney } as Record<string, string>
