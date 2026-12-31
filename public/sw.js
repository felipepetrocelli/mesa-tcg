// Playmat Live: service worker. O que ele guarda no aparelho:
// - arquivos de /assets/ (o nome muda quando o conteúdo muda): da cópia, sem perguntar ao servidor;
// - página inicial: rede primeiro, para pegar versão nova; sem internet ou com a rede travada, a cópia;
// - fotos das cartas (até ~240 KB cada): da cópia, para não baixar de novo a cada partida;
// - catálogo e textos das cartas: da cópia na hora, e atualiza por trás para a próxima vez.
// Chamadas da API e /version.json não passam por aqui.
const APP = 'playmat-live-v2'
const CARDS = 'playmat-live-cards'
const DATA = 'playmat-live-data'
// Quantos itens cada cópia guarda; passou disso, saem os mais antigos. 250 fotos são uns 60 MB.
const MAX = { [APP]: 150, [CARDS]: 250, [DATA]: 1500 }
const CARD_IMG = /^https:\/\/(static\.dotgg\.gg\/[a-z]+\/card|cards\.scryfall\.io)\//
// Cartas, textos e índice de reconhecimento dos outros jogos (public/<jogo>/).
const GAME_DATA = /^\/(pokemon|magic|yugioh|riftbound)\//
const CARD_DATA = 'https://raw.githubusercontent.com/buhbbl/punk-records/'
const PAGE_WAIT = 3000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([self.clients.claim(), caches.delete('playmat-live-v1')])))

const puts = {}
async function keep(name, key, res) {
  try {
    const c = await caches.open(name)
    await c.put(key, res)
    // Conferir o tamanho a cada gravação custaria caro: confere de vez em quando.
    puts[name] = (puts[name] || 0) + 1
    if (puts[name] % 20 !== 1) return
    const all = await c.keys()
    await Promise.all(all.slice(0, Math.max(0, all.length - MAX[name])).map((k) => c.delete(k)))
  } catch {
    /* sem espaço: segue sem guardar */
  }
}
const kept = async (name, key) => (await caches.open(name)).match(key)

// Arquivo de uma versão antiga que já saiu do servidor volta como a página inicial (200, HTML): isso não pode ser guardado como se fosse o arquivo.
const isFile = (res) => res.ok && !(res.headers.get('content-type') || '').includes('text/html')

async function asset(e, url) {
  const hit = await kept(APP, url)
  if (hit) return hit
  const res = await fetch(e.request)
  if (isFile(res)) e.waitUntil(keep(APP, url, res.clone()))
  return res
}

async function page(e, key) {
  const net = fetch(e.request).then((res) => {
    if (res.ok) e.waitUntil(keep(APP, key, res.clone()))
    return res
  })
  const slow = new Promise((ok) => setTimeout(ok, PAGE_WAIT))
  const first = await Promise.race([net.catch(() => null), slow])
  return first || (await kept(APP, key)) || net
}

async function photo(e, url) {
  const hit = await kept(CARDS, url)
  if (hit) return hit
  // Com CORS dá para saber se deu certo; sem CORS o navegador esconde a resposta e reserva vários MB por foto.
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (res.ok) e.waitUntil(keep(CARDS, url, res.clone()))
  return res
}

async function data(e, url) {
  const net = fetch(e.request).then((res) => {
    if (isFile(res)) e.waitUntil(keep(DATA, url, res.clone()))
    return res
  })
  const hit = await kept(DATA, url)
  if (!hit) return net
  e.waitUntil(net.catch(() => {}))
  return hit
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname === '/version.json') return
    if (url.pathname.startsWith('/assets/')) return e.respondWith(asset(e, url.href))
    if (GAME_DATA.test(url.pathname)) return e.respondWith(data(e, url.href))
    // Convite, torneio e desafio (/?sala=…) são a mesma página inicial.
    return e.respondWith(page(e, url.origin + url.pathname))
  }
  if (req.destination === 'image' && CARD_IMG.test(req.url)) return e.respondWith(photo(e, req.url))
  if (req.url.startsWith(CARD_DATA)) e.respondWith(data(e, req.url))
})
// O app manda a lista do que já baixou antes de o service worker existir (src/features/account/pwa.ts).
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'warm') return
  const urls = [`${location.origin}/`, ...(e.data.urls || [])].filter((u) => typeof u === 'string' && u.startsWith(`${location.origin}/`))
  e.waitUntil(
    Promise.all(
      urls.map(async (u) => {
        if (await kept(APP, u)) return
        const res = await fetch(u).catch(() => null)
        if (res && (u.endsWith('/') ? res.ok : isFile(res))) await keep(APP, u, res)
      }),
    ),
  )
})
// Clicar no aviso (sua vez, ataque…) volta para o app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const url = (e.notification.data && e.notification.data.url) || null
      const w = list.find((c) => 'focus' in c)
      // Convite/torneio: abre o link (sala ou torneio). Aviso do jogo: só volta para a aba aberta.
      if (url && url !== '/') return w && 'navigate' in w ? w.navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url)
      return w ? w.focus() : self.clients.openWindow('/')
    }),
  )
})
// Avisos em inglês: o servidor manda em português e o app guarda aqui o idioma escolhido (src/i18n/index.ts).
const EN = [
  [/^Você tem um aviso novo\.$/, 'You have a new notification.'],
  [/^Rodada (.+) começou$/, 'Round $1 started'],
  [/^Torneio "(.*)": sua mesa está pronta\.$/, 'Tournament "$1": your table is ready.'],
  [/^Deck recebido$/, 'Deck received'],
  [/^(.+) mandou o deck "(.*)" para você\. .*$/, '$1 sent you the deck "$2". Open it in My decks → Friends.'],
  [/^Novo amigo$/, 'New friend'],
  [/^(.+) adicionou você como amigo no Playmat Live\.$/, '$1 added you as a friend on Playmat Live.'],
  [/^Convite para jogar$/, 'Invitation to play'],
  [/^(.+) chamou você para uma partida com cartas físicas\. .*$/, '$1 invited you to a match with physical cards. Tap to join the room.'],
  [/^(.+) chamou você para uma partida com deck digital\. .*$/, '$1 invited you to a match with a virtual deck. Tap to join the room.'],
  [/^(.+) chamou você para uma partida de (.+) com cartas físicas\. .*$/, '$1 invited you to a $2 match with physical cards. Tap to join the room.'],
  [/^(.+) chamou você para uma partida .*$/, '$1 invited you to a match. Tap to join the room.'],
  // Agenda (worker/routes/meetups.ts e worker/services/reminders.ts)
  [/^Partida marcada\?$/, 'Match request'],
  [/^(.+) quer jogar com você com cartas físicas: (.+)\. Você pode\?$/, '$1 wants to play you with physical cards: $2. Can you make it?'],
  [/^(\S+) quer jogar de (.+) com você com cartas físicas: (.+)\. Você pode\?$/, '$1 wants to play $2 with you with physical cards: $3. Can you make it?'],
  [/^(.+) quer jogar com você com deck digital: (.+)\. Você pode\?$/, '$1 wants to play you with virtual decks: $2. Can you make it?'],
  [/^Partida confirmada$/, 'Match confirmed'],
  [/^(.+) aceitou: (.+)\.$/, '$1 accepted: $2.'],
  [/^Outro horário$/, 'New time'],
  [/^(.+) propôs outro horário para a partida: (.+)\. Você pode\?$/, '$1 suggested a new time for your match: $2. Can you make it?'],
  [/^Partida recusada$/, 'Match declined'],
  [/^(.+) não pode jogar: (.+)\.$/, '$1 can\'t play: $2.'],
  [/^Partida desmarcada$/, 'Match canceled'],
  [/^(.+) desmarcou a partida: (.+)\.$/, '$1 canceled the match: $2.'],
  [/^Seu oponente chegou$/, 'Your opponent is here'],
  [/^(.+) já está na sala esperando você\.$/, '$1 is in the room waiting for you.'],
  [/^Hora da partida$/, 'Match time'],
  [/^Sua partida com (.+) é agora\. .*$/, 'Your match with $1 is now. Tap to join the room.'],
  [/^Sua partida de (.+) com (\S+) é agora\. .*$/, 'Your $1 match with $2 is now. Tap to join the room.'],
  [/^Partida chegando$/, 'Match coming up'],
  [/^Você joga com (.+): (.+)\. A sala já está aberta\.$/, 'You play $1: $2. The room is open.'],
  [/^Convite para um grupo$/, 'Invitation to a group'],
  [/^(\S+) chamou você para "(.*)"\.$/, '$1 invited you to "$2".'],
  [/^Torneio novo em (.+)$/, 'New tournament in $1'],
  [/^"(.*)": veja na página do grupo e entre\.$/, '"$1": see it on the group page and join.'],
  [/^Partida em destaque$/, 'Featured match'],
  [/^(.+) quer mostrar uma partida de vocês nos destaques da semana\. .*$/, '$1 wants to feature one of your matches this week. Do you approve?'],
  [/^Desafio de um amigo$/, 'Challenge from a friend'],
  [/^(.+) montou uma jogada para você resolver: "(.*)"\.$/, '$1 built a play for you to solve: "$2".'],
  [/^Seu desafio foi resolvido$/, 'Your challenge was solved'],
  [/^(.+) resolveu "(.*)" em 1 tentativa\.$/, '$1 solved "$2" in 1 try.'],
  [/^(.+) resolveu "(.*)" em (\d+) tentativas\.$/, '$1 solved "$2" in $3 tries.'],
]
async function english() {
  const r = await caches.match('/lang', { cacheName: 'playmat-live-lang' }).catch(() => null)
  return !!r && (await r.text()) === 'en'
}
function translator(en) {
  if (!en) return (t) => t
  return (t) => {
    const hit = EN.find(([re]) => re.test(t))
    return hit ? t.replace(hit[0], hit[1]) : t
  }
}
// Aviso com hora marcada: escreve o horário no fuso deste aparelho.
function bodyOf(m, en) {
  if (!m.text || !m.at) return m.body || ''
  const lang = en ? (/^en\b/i.test(navigator.language) ? navigator.language : 'en-US') : 'pt-BR'
  return m.text.replace('{quando}', new Date(m.at).toLocaleString(lang, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))
}
// Aviso com o app fechado: o servidor só "toca" o aparelho; o texto vem de /api/push/inbox.
self.addEventListener('push', (e) => {
  e.waitUntil(
    (async () => {
      let msgs = []
      try {
        const sub = await self.registration.pushManager.getSubscription()
        if (sub) {
          const r = await fetch('/api/push/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
          msgs = (await r.json()).msgs || []
        }
      } catch {
        /* sem rede */
      }
      if (!msgs.length) msgs = [{ title: 'Playmat Live', body: 'Você tem um aviso novo.', url: '/' }]
      const en = await english()
      const tr = translator(en)
      for (const m of msgs)
        await self.registration.showNotification(tr(m.title || 'Playmat Live'), { body: tr(bodyOf(m, en)), tag: m.tag, data: { url: m.url || '/' }, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [120, 60, 120], renotify: !!m.tag })
    })(),
  )
})
