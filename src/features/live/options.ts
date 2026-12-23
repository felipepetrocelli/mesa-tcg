/** Endereço da tela de transmissão: as escolhas vão no link, porque o OBS abre a página num navegador só dele. */
import { normalizeCode } from '../online/room'

export type Who = 'host' | 'guest'
export type LiveOptions = {
  code: string
  /** Quem aparece embaixo. */
  bottom: Who
  /** De quem sai a voz. */
  voice: Who[]
  /** Mostra os nomes dos jogadores? */
  names: boolean
  /** Sons do jogo (carta, ataque, nocaute). */
  sfx: boolean
}

const KEY = 'mesa.live'
const PARAM = 'transmissao'

export const isLiveUrl = (search = location.search) => new URLSearchParams(search).has(PARAM)

export function liveUrl(base: string, o: LiveOptions, lang: string): string {
  const q = new URLSearchParams({ [PARAM]: o.code, lang })
  if (o.bottom === 'guest') q.set('embaixo', 'convidado')
  if (o.voice.length) q.set('voz', o.voice.length === 2 ? 'todos' : o.voice[0] === 'host' ? 'anfitriao' : 'convidado')
  if (!o.names) q.set('nomes', '0')
  if (o.sfx) q.set('sons', '1')
  return `${base}?${q}`
}

export function parseLive(search: string): LiveOptions {
  const q = new URLSearchParams(search)
  const v = q.get('voz')
  return {
    code: normalizeCode(q.get(PARAM) ?? ''),
    bottom: q.get('embaixo') === 'convidado' ? 'guest' : 'host',
    voice: v === 'todos' ? ['host', 'guest'] : v === 'anfitriao' ? ['host'] : v === 'convidado' ? ['guest'] : [],
    names: q.get('nomes') !== '0',
    sfx: q.get('sons') === '1',
  }
}

/**
 * Lê as escolhas e tira o código da sala da barra de endereço: quem grava a janela inteira não mostra o código sem querer.
 * O link completo fica guardado só nesta aba, para recarregar funcionar.
 */
export function takeLive(): LiveOptions {
  let search = location.search
  try {
    if (parseLive(search).code) {
      sessionStorage.setItem(KEY, search)
      const lang = new URLSearchParams(search).get('lang')
      history.replaceState(null, '', `${location.pathname}?${PARAM}${lang ? `&lang=${encodeURIComponent(lang)}` : ''}`)
    } else search = sessionStorage.getItem(KEY) ?? search
  } catch {
    /* sem armazenamento: o endereço fica como veio */
  }
  return parseLive(search)
}
