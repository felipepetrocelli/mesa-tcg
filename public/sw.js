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
  // Agenda (worker/routes/meetups.ts e worker/services/reminders.ts)
  [/^Partida marcada\?$/, 'Match request'],
  [/^(.+) quer jogar com você com cartas físicas: (.+)\. Você pode\?$/, '$1 wants to play you with physical cards: $2. Can you make it?'],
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
  [/^Partida chegando$/, 'Match coming up'],
  [/^Você joga com (.+): (.+)\. A sala já está aberta\.$/, 'You play $1: $2. The room is open.'],
  [/^Partida em destaque$/, 'Featured match'],
  [/^(.+) quer mostrar uma partida de vocês nos destaques da semana\. .*$/, '$1 wants to feature one of your matches this week. Do you approve?'],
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
