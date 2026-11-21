// FLUX service worker: offline app shell + calls/push notifications.
const V = 'v3'
const SHELL = `flux-shell-${V}`
const ASSETS = `flux-assets-${V}`
const IMG = 'flux-img-v1'
const FONT = 'flux-font-v1'
const KEEP = [SHELL, ASSETS, IMG, FONT]
const PAGES = ['/', '/auth', '/settings']
const STATIC = ['/offline.html', '/manifest.webmanifest', '/favicon.svg', '/apple-touch-icon.png', '/icons/icon-192.png', '/icons/icon-512.png']
const ASSET_RE = /(?:\\?\/)assets(?:\\?\/)[A-Za-z0-9_.\-]+\.(?:js|css|woff2?|png|jpe?g|svg|webp|gif|mp3|ogg)/g
const NET_TIMEOUT = 4000

async function cacheUrls(urls) {
  const cache = await caches.open(ASSETS)
  const list = [...new Set((urls || []).map(u => { try { const x = new URL(u, self.location.origin); return x.origin === self.location.origin && x.pathname.startsWith('/assets/') ? x.pathname : null } catch { return null } }).filter(Boolean))]
  await Promise.all(list.map(async u => { if (!(await cache.match(u))) { try { const r = await fetch(u); if (r.ok) await cache.put(u, r) } catch {} } }))
}

async function cacheAssetsFrom(res) {
  try {
    const text = await res.text()
    const found = (text.match(ASSET_RE) || []).map(s => s.replace(/\\/g, ''))
    await cacheUrls(found)
  } catch {}
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const shell = await caches.open(SHELL)
  await Promise.all(STATIC.map(u => shell.add(u).catch(() => undefined)))
  for (const p of PAGES) {
    try {
      const res = await fetch(new Request(p, { cache: 'reload' }))
      if (res.ok) { const copy = res.clone(); await shell.put(p, res); await cacheAssetsFrom(copy) }
    } catch {}
  }
  await self.skipWaiting()
})()))

self.addEventListener('activate', e => e.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))
  await self.clients.claim()
})()))

async function trim(cache, max) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i])
}

async function navigate(e) {
  const req = e.request
  const cache = await caches.open(SHELL)
  const cached = async () => (await cache.match(req, { ignoreSearch: true })) || (new URL(req.url).pathname === '/' ? await cache.match('/') : null) || (await cache.match('/offline.html'))
  const real = fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(cache.put(new Request(new URL(req.url).pathname), copy).catch(() => undefined)) }
    return res
  })
  const hit = await cache.match(req, { ignoreSearch: true })
  try {
    if (!hit) return await real
    const timeout = new Promise(r => setTimeout(() => r(null), NET_TIMEOUT))
    const first = await Promise.race([real, timeout])
    if (first) return first
    real.catch(() => undefined)
    return hit
  } catch {
    return (await cached()) || Response.error()
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name)
  const hit = await cache.match(req)
  if (hit) return hit
  try {
    const res = await fetch(req)
    if (res.ok) await cache.put(req, res.clone())
    return res
  } catch { return Response.error() }
}

async function staleWhileRevalidate(e, name) {
  const cache = await caches.open(name)
  const hit = await cache.match(e.request)
  const net = fetch(e.request).then(res => { if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone()); return res }).catch(() => null)
  if (hit) { e.waitUntil(net); return hit }
  return (await net) || Response.error()
}

// photos from storage: the signed link changes every time but the file never does, so the file path is the cache key
async function imageStrategy(e) {
  const cache = await caches.open(IMG)
  const u = new URL(e.request.url)
  const key = u.origin + u.pathname
  const hit = await cache.match(key)
  const net = fetch(new Request(e.request.url, { mode: 'cors', credentials: 'omit' }))
    .then(async res => { if (res.ok) { await cache.put(key, res.clone()); await trim(cache, 150) } return res })
    .catch(() => null)
  if (hit) { e.waitUntil(net); return hit }
  return (await net) || Response.error()
}

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET' || req.headers.has('range')) return
  const url = new URL(req.url)
  if (req.mode === 'navigate') {
    if (url.origin !== self.location.origin || url.pathname.startsWith('/_serverFn') || url.pathname.startsWith('/api/')) return
    e.respondWith(navigate(e)); return
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/_serverFn') || url.pathname.startsWith('/api/')) return
    if (url.pathname.startsWith('/assets/')) { e.respondWith(cacheFirst(req, ASSETS)); return }
    if (url.pathname.startsWith('/icons/') || url.pathname === '/favicon.svg' || url.pathname === '/apple-touch-icon.png' || url.pathname === '/manifest.webmanifest') { e.respondWith(staleWhileRevalidate(e, SHELL)); return }
    return
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(staleWhileRevalidate(e, FONT)); return }
  if (req.destination === 'image' && url.pathname.includes('/storage/v1/object/')) { e.respondWith(imageStrategy(e)); return }
})

self.addEventListener('message', e => {
  const d = e.data || {}
  if (d.type === 'cache-urls') {
    e.waitUntil(cacheUrls(d.urls))
  } else if (d.type === 'incoming-call') {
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

// Background Sync: the phone got internet back. Wake any open FLUX window so it sends the waiting messages/stories.
self.addEventListener('sync', e => {
  if (e.tag !== 'flux-outbox') return
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!all.length) throw new Error('no-window') // keep the sync pending; the browser retries later
    all.forEach(c => c.postMessage({ type: 'flush-outbox' }))
  })())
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
      silent: false,
      dir: 'rtl',
      lang: 'ar',
      timestamp: Date.now(),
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
