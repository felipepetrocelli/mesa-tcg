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
      for (const m of msgs)
        await self.registration.showNotification(m.title || 'Playmat Live', { body: m.body || '', tag: m.tag, data: { url: m.url || '/' }, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [120, 60, 120], renotify: !!m.tag })
    })(),
  )
})
