import { fail, json } from '../core/http.ts'
import { extractDeckText } from './deckText.ts'

/** Sites de onde o app aceita importar listas por link. */
const DECK_SITES = [
  'limitlesstcg.com',
  'egmanevents.com',
  'onepiecetopdecks.com',
  'gumgum.gg',
  'onepiece.gg',
  'dotgg.gg',
  'tcgstacked.com',
  'oplaytcg.com',
  'optcgsim.com',
  'onepiecetcgdb.com',
  'tcgplayer.com',
]

/** Busca a página do deck e devolve só o texto da lista de cartas. */
export async function deckUrl(u: string): Promise<Response> {
  let url: URL
  try {
    url = new URL(u)
  } catch {
    return fail('Link inválido.')
  }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || !DECK_SITES.some((d) => host === d || host.endsWith('.' + d)))
    return fail(`Ainda não leio links de ${host}. Use o botão de copiar/exportar lista do site e cole o texto aqui.`)
  let html: string
  try {
    const r = await fetch(url.toString(), { headers: { 'user-agent': 'Mozilla/5.0 (PlaymatLive deck import)', accept: 'text/html,*/*' }, redirect: 'follow' })
    if (!r.ok) return fail(`O site respondeu ${r.status}.`, 502)
    html = (await r.text()).slice(0, 3_000_000)
  } catch {
    return fail('Não consegui abrir esse link.', 502)
  }
  const text = extractDeckText(html)
  if (!text) return fail('Não achei a lista de cartas nessa página. Use o botão de copiar/exportar lista do site e cole o texto aqui.', 422)
  return json({ text })
}
