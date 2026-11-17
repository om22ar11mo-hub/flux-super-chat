const CACHE = 'flux-shell-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch', () => {})

self.addEventListener('message', e => {
  const d = e.data || {}
  if (d.type === 'incoming-call') {
    e.waitUntil(self.registration.showNotification(d.title || 'مكالمة واردة', {
      body: d.body || '',
      tag: 'flux-call',
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 200, 400, 200, 400, 200, 400],
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: '/', call: true },
    }))
  } else if (d.type === 'clear-call') {
    e.waitUntil(self.registration.getNotifications({ tag: 'flux-call' }).then(list => list.forEach(n => n.close())))
  }
})

self.addEventListener('push', e => {
  let data = {}
  try { data = e.data ? e.data.json() : {} } catch { data = {} }
  const isCall = !!data.call
  e.waitUntil((async () => {
    // a message for the chat the person is looking at right now: the app already shows it
    if (!isCall) {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (all.some(c => c.visibilityState === 'visible' && c.focused)) return
    }
    await self.registration.showNotification(data.title || 'FLUX', {
      body: data.body || '',
      tag: data.tag || (isCall ? 'flux-call' : 'flux-msg'),
      renotify: true,
      requireInteraction: isCall,
      vibrate: isCall ? [400, 200, 400, 200, 400, 200, 400] : [120, 60, 120],
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/', call: isCall },
    })
  })())
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) { if ('focus' in c) { await c.focus(); return } }
    await self.clients.openWindow(url)
  })())
})
