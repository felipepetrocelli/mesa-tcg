/**
 * Lista os textos do app que ainda não têm inglês: `npm run i18n`.
 * Só avisa (o texto sem tradução aparece em português). Como traduzir: src/i18n/README.md.
 */
import dict from '../src/i18n/en/index.ts'
import { makeTranslator } from '../src/i18n/tr.ts'
import { core, extract } from './i18n-extract.ts'

const tr = makeTranslator(dict)
/** Preenche os trechos variáveis com exemplos, como na partida. */
const fill = (t: string, by: string) => t.replace(/\{\}/g, by)
const known = (t: string) => ['7', 'Zoro', ''].some((by) => tr(fill(t, by)) !== fill(t, by))

/** Iguais nas duas línguas. */
const same = new Set([...Object.keys(dict).filter((k) => dict[k] === k), 'Playmat', 'Live', 'Solo', 'Auto {}', 'Counter', '[Double Attack]', 'Double Attack', 'Banish', 'Unblockable', 'Trigger', '+{} DON', '+1 DON!!', '−1 DON!!', 'Manual', 'OK', 'Normal', 'Counter +{}'])
const missing = extract().filter((x) => /\s|^\p{L}+$/u.test(core(x.text)) && !/https?:|[<>]|\\d|\.lobby|^Mozilla|^evento x|^Your |\?(sala|torneio)=|:not\(/.test(x.text) && !same.has(core(x.text)) && !known(x.text))
const leftover = (t: string) => / e /.test(t) || /[ãõçáéíóúâêôà]|\b(da|dos|das|em|na|para|por|com|que|seu|sua|uma|cartas?|vidas?|turno|jogador|oponente|partida|sala|mais|você|efeito|lixo|topo|fundo|mandou|colocou|os|ou|ao|pelos?|pelas?|dois|duas|lados?|pode|joga|jogue|jogadas?|voltar|não|tem|foi|até|quem|como|quando|sem|seus|suas|robô|amigos?|torneio|conta|senha|jogos?|todos|todas|está|são|de)\b/i.test(t)
/** Traduzidos só em parte: sobrou português no meio. */
const half = extract().filter((x) => !/\?(sala|torneio)=/.test(x.text) && known(x.text) && leftover(tr(fill(x.text, 'Zoro'))) && leftover(tr(fill(x.text, '7'))))
for (const x of missing) console.log(`${x.at}  ${x.text}`)
if (half.length) console.log('\nTraduzidos só em parte:')
for (const x of half) console.log(`${x.at}  ${x.text}\n    → ${tr(fill(x.text, 'Zoro'))}`)
console.log(`\n${missing.length} sem inglês, ${half.length} pela metade.`)
