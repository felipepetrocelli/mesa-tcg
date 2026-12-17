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
      const w = list.find((c) => 'focus' in c)
      return w ? w.focus() : self.clients.openWindow('/')
    }),
  )
})
