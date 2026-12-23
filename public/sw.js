// Playmat Live: service worker simples. Páginas e arquivos do app: rede primeiro, cópia em cache para abrir sem internet.
// Imagens de cartas e chamadas da API não passam por aqui (vão direto para a rede).
const CACHE = 'playmat-live-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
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
  [/^(.+) chamou você para uma partida .*$/, '$1 invited you to a match. Tap to join the room.'],
  [/^Partida em destaque$/, 'Featured match'],
  [/^(.+) quer mostrar uma partida de vocês nos destaques da semana\. .*$/, '$1 wants to feature one of your matches this week. Do you approve?'],
  [/^Desafio de um amigo$/, 'Challenge from a friend'],
  [/^(.+) montou uma jogada para você resolver: "(.*)"\.$/, '$1 built a play for you to solve: "$2".'],
  [/^Seu desafio foi resolvido$/, 'Your challenge was solved'],
  [/^(.+) resolveu "(.*)" em 1 tentativa\.$/, '$1 solved "$2" in 1 try.'],
  [/^(.+) resolveu "(.*)" em (\d+) tentativas\.$/, '$1 solved "$2" in $3 tries.'],
]
async function translator() {
  const r = await caches.match('/lang', { cacheName: 'playmat-live-lang' }).catch(() => null)
  if (!r || (await r.text()) !== 'en') return (t) => t
  return (t) => {
    const hit = EN.find(([re]) => re.test(t))
    return hit ? t.replace(hit[0], hit[1]) : t
  }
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
      const tr = await translator()
      for (const m of msgs)
        await self.registration.showNotification(tr(m.title || 'Playmat Live'), { body: tr(m.body || ''), tag: m.tag, data: { url: m.url || '/' }, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [120, 60, 120], renotify: !!m.tag })
    })(),
  )
})
