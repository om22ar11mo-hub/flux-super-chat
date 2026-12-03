/**
 * FLUX offline layer.
 *
 * Wraps the `fetch` that the Supabase client uses, so the whole app gets offline support
 * without touching every screen:
 *
 *  1. READS (select queries, signed-URL requests, the user lookup) are saved in IndexedDB after every
 *     successful response. With no internet (or a very slow one) the last saved answer is returned,
 *     so old chats, the chat list, stories and contacts still open.
 *  2. WRITES that matter (sending a message, posting a story, uploading its media) are put in an
 *     "outbox" in IndexedDB when there is no internet. The app gets a normal success answer straight away,
 *     so the message shows in the chat, and the outbox is sent in order as soon as internet returns.
 *     Every queued row gets its id on the phone, so a retry can never create a duplicate message.
 *  3. A token refresh that fails only because there is no network keeps the saved login alive,
 *     so the app does not throw you to the login screen while offline.
 *
 * Nothing here runs on the server (SSR): there `withOffline` returns the fetch it was given.
 */

type Json = Record<string, unknown>

export interface OfflineState {
  online: boolean
  pending: number
  flushing: boolean
  /** ids of messages still waiting in the outbox (shown with a clock instead of a tick) */
  queued: ReadonlySet<string>
  /** last reason an item could not be sent (HTTP status or short text), to see why something is stuck */
  lastError: string
}

interface CacheRow { key: string; ct: string; cr: string; body: string; ts: number }
type Packed =
  | { kind: 'text'; data: string }
  | { kind: 'form'; data: [string, string | Blob][] }
  | { kind: 'blob'; data: Blob }
  | { kind: 'none'; data: null }
interface OutItem {
  id?: number
  user: string
  method: string
  url: string
  headers: Record<string, string>
  kind: Packed['kind']
  data: unknown
  alt?: string
  ts: number
}

const DB_NAME = 'flux-offline'
const CACHE = 'cache'
const OUTBOX = 'outbox'
const MAX_CACHE = 700
const MAX_ROW_BYTES = 2_000_000
const READ_TIMEOUT_MS = 2500
const FLUSH_EVERY_MS = 8000
const SENT_EVENT = 'flux-outbox-sent'

const isBrowser = typeof window !== 'undefined' && typeof indexedDB !== 'undefined'

/* ------------------------------ tiny state store ------------------------------ */

const SERVER_STATE: OfflineState = { online: true, pending: 0, flushing: false, queued: new Set<string>(), lastError: '' }
let state: OfflineState = SERVER_STATE
const listeners = new Set<() => void>()
function setState(p: Partial<OfflineState>) {
  state = { ...state, ...p }
  listeners.forEach(l => l())
}
export function subscribeOffline(l: () => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
export const getOfflineState = (): OfflineState => state
export const getServerOfflineState = (): OfflineState => SERVER_STATE
export const OUTBOX_SENT_EVENT = SENT_EVENT

/* ----------------------------------- IndexedDB ----------------------------------- */

let dbp: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1)
      r.onupgradeneeded = () => {
        const d = r.result
        if (!d.objectStoreNames.contains(CACHE)) d.createObjectStore(CACHE, { keyPath: 'key' }).createIndex('ts', 'ts')
        if (!d.objectStoreNames.contains(OUTBOX)) d.createObjectStore(OUTBOX, { keyPath: 'id', autoIncrement: true })
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    dbp.catch(() => { dbp = null })
  }
  return dbp
}
function wrap<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
}
async function store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return (await db()).transaction(name, mode).objectStore(name)
}

async function cacheGet(key: string): Promise<CacheRow | undefined> {
  try { return (await wrap((await store(CACHE, 'readonly')).get(key))) as CacheRow | undefined } catch { return undefined }
}
let puts = 0
async function cachePut(row: CacheRow): Promise<void> {
  try {
    await wrap((await store(CACHE, 'readwrite')).put(row))
    if (++puts % 50 === 0) void prune()
  } catch { /* storage full or blocked: the app still works online */ }
}
async function prune(): Promise<void> {
  try {
    const s = await store(CACHE, 'readwrite')
    const n = await wrap(s.count())
    if (n <= MAX_CACHE) return
    let extra = n - MAX_CACHE + 50
    const cur = s.index('ts').openCursor()
    await new Promise<void>(resolve => {
      cur.onsuccess = () => {
        const c = cur.result
        if (!c || extra <= 0) { resolve(); return }
        c.delete(); extra--; c.continue()
      }
      cur.onerror = () => resolve()
    })
  } catch { /* ignore */ }
}
/** Called on sign-out so the next person on this phone never sees the previous person's saved chats. */
export async function clearOfflineCache(): Promise<void> {
  if (!isBrowser) return
  try { await wrap((await store(CACHE, 'readwrite')).clear()) } catch { /* ignore */ }
}

async function outAll(): Promise<OutItem[]> {
  try { return (await wrap((await store(OUTBOX, 'readonly')).getAll())) as OutItem[] } catch { return [] }
}
async function outAdd(i: OutItem): Promise<void> { await wrap((await store(OUTBOX, 'readwrite')).add(i)) }
async function outPut(i: OutItem): Promise<void> { await wrap((await store(OUTBOX, 'readwrite')).put(i)) }
async function outDel(id: number): Promise<void> { await wrap((await store(OUTBOX, 'readwrite')).delete(id)) }
function queuedMessageIds(items: OutItem[]): Set<string> {
  const ids = new Set<string>()
  for (const it of items) {
    if (it.kind !== 'text' || !/\/rest\/v1\/messages(\?|$)/.test(it.url) || typeof it.data !== 'string') continue
    try {
      const j = JSON.parse(it.data) as Json | Json[]
      for (const r of Array.isArray(j) ? j : [j]) { const id = r['id']; if (typeof id === 'string') ids.add(id) }
    } catch { /* ignore */ }
  }
  return ids
}
async function refreshPending(): Promise<void> {
  const items = await outAll()
  setState({ pending: items.length, queued: queuedMessageIds(items) })
}
export async function pendingCount(): Promise<number> { return (await outAll()).length }

/* ------------------------------------ helpers ------------------------------------ */

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url

function jwtSub(h: Headers): string {
  const token = (h.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const part = token.split('.')[1]
  if (!part) return 'anon'
  try {
    const j = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as Json
    const sub = j['sub']
    return typeof sub === 'string' ? sub : 'anon'
  } catch { return 'anon' }
}

function isNetErr(e: unknown): boolean {
  const x = e as { name?: string; message?: string } | null
  return x?.name === 'TypeError' || /network|failed to fetch|load failed|offline/i.test(x?.message ?? '')
}

function jsonResponse(v: unknown, status: number): Response {
  return new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'x-flux-offline': '1' } })
}

function fromRow(row: CacheRow): Response {
  const h: Record<string, string> = { 'content-type': row.ct || 'application/json', 'x-flux-offline': '1' }
  if (row.cr) h['content-range'] = row.cr
  return new Response(row.body, { status: 200, headers: h })
}

function readStoredSession(): { access_token: string; refresh_token: string; user: unknown } | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !/^sb-.+-auth-token$/.test(k)) continue
      const v = JSON.parse(localStorage.getItem(k) ?? 'null') as Json | null
      if (v && typeof v['access_token'] === 'string' && typeof v['refresh_token'] === 'string' && v['user']) {
        return { access_token: v['access_token'], refresh_token: v['refresh_token'], user: v['user'] }
      }
    }
  } catch { /* ignore */ }
  return null
}

/* --------------------------------- auth hooks (lazy) --------------------------------- */

interface Hooks {
  auth: () => Promise<{ token?: string | undefined; uid?: string | undefined }>
  refresh: () => Promise<void>
}
const hooks: Hooks = {
  auth: async () => {
    const { supabase } = await import('@/integrations/supabase/client')
    const { data } = await supabase.auth.getSession()
    return { token: data.session?.access_token, uid: data.session?.user.id }
  },
  refresh: async () => {
    const { supabase } = await import('@/integrations/supabase/client')
    await supabase.auth.refreshSession()
  },
}
/** Test seam: lets a test replace the sign-in lookups. */
export function __setOfflineHooks(h: Partial<Hooks>): void { Object.assign(hooks, h) }

/* ------------------------------------ the wrapper ------------------------------------ */

let baseFetch: typeof fetch = (...a) => fetch(...a)

export function withOffline(base: typeof fetch): typeof fetch {
  if (!isBrowser) return base
  baseFetch = base
  initOnce()
  return (input, init) => handle(base, input, init)
}

async function handle(base: typeof fetch, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = urlOf(input)
  if (!url.includes('/rest/v1/') && !url.includes('/storage/v1/') && !url.includes('/auth/v1/')) return base(input, init)
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))

  if (url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token')) return refreshWithFallback(base, input, init)

  if (method === 'GET' && (url.includes('/rest/v1/') || /\/auth\/v1\/user(\?|$)/.test(url))) {
    const one = (headers.get('accept') ?? '').includes('pgrst.object') ? 'o|' : ''
    return cachedRead(base, input, init, `${jwtSub(headers)}|GET|${one}${url}`)
  }
  // POST requests that only read: signed image links and "open my saved-messages chat"
  if (method === 'POST' && typeof init?.body === 'string' &&
      (url.includes('/storage/v1/object/sign/') || url.includes('/rest/v1/rpc/start_flux_conversation'))) {
    return cachedRead(base, input, init, `${jwtSub(headers)}|POST|${url}|${init.body}`)
  }

  const kind = queueKind(method, url)
  if (kind) return queuedWrite(base, input, init, kind, url, method, headers)
  return base(input, init)
}

function queueKind(method: string, url: string): 'insert' | 'upload' | null {
  const t = /\/rest\/v1\/([a-z_]+)(\?|$)/.exec(url)
  if (method === 'POST' && t && (t[1] === 'messages' || t[1] === 'statuses')) return 'insert'
  if ((method === 'POST' || method === 'PUT') && /\/storage\/v1\/object\/(attachments|statuses)\/[^?]+/.test(url)) return 'upload'
  return null
}

/* ------------------------------------ reads ------------------------------------ */

async function cachedRead(base: typeof fetch, input: RequestInfo | URL, init: RequestInit | undefined, key: string): Promise<Response> {
  const hitP = cacheGet(key)
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  if (offline) {
    const hit = await hitP
    if (hit) return fromRow(hit)
  }
  const real = (async () => {
    const res = await base(input, init)
    if (res.status === 200) {
      const copy = res.clone()
      void copy.text().then(body => {
        if (body.length <= MAX_ROW_BYTES) {
          void cachePut({ key, ct: copy.headers.get('content-type') ?? 'application/json', cr: copy.headers.get('content-range') ?? '', body, ts: Date.now() })
        }
      }).catch(() => undefined)
    }
    return res
  })()
  const hit = await hitP
  if (!hit) return real
  real.catch(() => undefined)
  try {
    const timeout = new Promise<'t'>(r => { setTimeout(() => r('t'), READ_TIMEOUT_MS) })
    const first = await Promise.race([real, timeout])
    return first === 't' ? fromRow(hit) : first
  } catch {
    return fromRow(hit)
  }
}

async function refreshWithFallback(base: typeof fetch, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try { return await base(input, init) } catch (e) {
    if (!isNetErr(e)) throw e
    const s = readStoredSession()
    if (!s) throw e
    // keep the saved login alive while offline; the short life makes the real refresh run as soon as the net is back
    const exp = Math.floor(Date.now() / 1000) + 100
    return jsonResponse({ access_token: s.access_token, token_type: 'bearer', expires_in: 100, expires_at: exp, refresh_token: s.refresh_token, user: s.user }, 200)
  }
}

/* ------------------------------------ writes ------------------------------------ */

async function pack(body: BodyInit | null | undefined): Promise<Packed | null> {
  if (body == null) return { kind: 'none', data: null }
  if (typeof body === 'string') return { kind: 'text', data: body }
  if (body instanceof URLSearchParams) return { kind: 'text', data: body.toString() }
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const entries: [string, string | Blob][] = []
    body.forEach((v, k) => { entries.push([k, v]) })
    return { kind: 'form', data: entries }
  }
  if (body instanceof Blob) return { kind: 'blob', data: body }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return { kind: 'blob', data: new Blob([body as BlobPart]) }
  return null
}

function unpack(it: OutItem): BodyInit | undefined {
  switch (it.kind) {
    case 'text': return it.data as string
    case 'blob': return it.data as Blob
    case 'form': {
      const fd = new FormData()
      for (const [k, v] of it.data as [string, string | Blob][]) fd.append(k, v)
      return fd
    }
    default: return undefined
  }
}

async function queuedWrite(
  base: typeof fetch, input: RequestInfo | URL, init: RequestInit | undefined,
  kind: 'insert' | 'upload', url: string, method: string, headers: Headers,
): Promise<Response> {
  const prefer = headers.get('prefer') ?? ''
  const accept = headers.get('accept') ?? ''
  let body = init?.body
  let rows: Json[] | null = null
  let isArr = false

  if (kind === 'insert' && typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as Json | Json[]
      isArr = Array.isArray(parsed)
      rows = isArr ? (parsed as Json[]) : [parsed as Json]
      // the id is made on the phone: a retry after a lost answer is then rejected as "already exists" instead of duplicating
      rows.forEach(r => { if (!r['id']) r['id'] = crypto.randomUUID() })
      body = JSON.stringify(isArr ? rows : rows[0])
    } catch { rows = null }
  }
  const sendInit: RequestInit | undefined = body === init?.body ? init : { ...init, body: body as BodyInit }

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const sent = base(input, sendInit)
      if (kind !== 'insert') return await sent
      // weak Wi-Fi (signal but no data): a small message must not hang. After 8 s it goes to the outbox and is retried by itself.
      // If the first try still lands, the retry gets "already exists" (the id is made on the phone) and counts as sent: no duplicate.
      const first = await Promise.race([sent, new Promise<'slow'>(r => { setTimeout(() => r('slow'), 8000) })])
      if (first !== 'slow') return first
      sent.catch(() => undefined)
    } catch (e) { if (!isNetErr(e)) throw e }
  }

  // ---- no internet: put it in the outbox ----
  let queuedBody: BodyInit | null | undefined = body
  let alt: string | undefined
  let echo: Json[] | null = null
  if (rows) {
    const now = new Date().toISOString()
    const stamped = rows.map(r => ({ created_at: now, ...r }))
    alt = typeof body === 'string' ? body : undefined
    queuedBody = JSON.stringify(isArr ? stamped : stamped[0])
    echo = stamped
  }
  const packed = await pack(queuedBody)
  if (!packed) return base(input, sendInit)

  const stored: Record<string, string> = {}
  headers.forEach((v, k) => {
    if (k === 'authorization' || k === 'apikey' || k === 'content-length' || k === 'host') return
    if (packed.kind === 'form' && k === 'content-type') return
    stored[k] = v
  })
  const item: OutItem = { user: jwtSub(headers), method, url, headers: stored, kind: packed.kind, data: packed.data, ts: Date.now() }
  if (alt !== undefined) item.alt = alt
  try { await outAdd(item) } catch { return base(input, sendInit) }
  await refreshPending()
  void registerBackgroundSync()

  if (kind === 'insert') {
    if (/return=representation/.test(prefer) && echo) {
      return jsonResponse(accept.includes('pgrst.object') ? echo[0] : echo, 201)
    }
    return new Response(null, { status: 201, headers: { 'x-flux-offline': '1' } })
  }
  const m = /\/storage\/v1\/object\/([^/]+)\/([^?]+)/.exec(url)
  return jsonResponse({ Id: crypto.randomUUID(), Key: `${m?.[1] ?? ''}/${decodeURIComponent(m?.[2] ?? '')}` }, 200)
}

/* ------------------------------------ sending the outbox ------------------------------------ */

type Verdict = 'ok' | 'drop' | 'stop' | 'alt' | 'auth'

async function sendOne(it: OutItem, token: string): Promise<Verdict> {
  const h = new Headers(it.headers)
  h.set('authorization', `Bearer ${token}`)
  let res: Response
  try { res = await baseFetch(it.url, { method: it.method, headers: h, ...(it.kind === 'none' ? {} : { body: unpack(it) as BodyInit }) }) } catch { setState({ lastError: 'network' }); return 'stop' }
  if (res.ok || res.status === 409) { if (state.lastError) setState({ lastError: '' }); return 'ok' }
  if (res.status === 401) return 'auth'
  if (res.status === 408 || res.status === 429 || res.status >= 500) { setState({ lastError: String(res.status) }); return 'stop' }
  if (it.alt !== undefined && it.kind === 'text' && it.data !== it.alt) return 'alt'
  let why = String(res.status)
  try { why += ' ' + (await res.clone().text()).slice(0, 120) } catch { /* ignore */ }
  setState({ lastError: why })
  console.warn('[flux-outbox] dropped item', it.method, it.url, why)
  return 'drop'
}

export async function flushOutbox(): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 }
  if (!isBrowser || state.flushing || navigator.onLine === false) return out

  const run = async () => {
    const items = await outAll()
    setState({ pending: items.length })
    if (!items.length) return
    setState({ flushing: true })
    try {
      const a0 = await hooks.auth()
      let token = a0.token
      const uid = a0.uid
      if (!token || !uid) return
      for (const first of items) {
        if (first.user !== uid) continue
        let it = first
        for (;;) {
          let v = await sendOne(it, token)
          if (v === 'auth') {
            // the saved token is old (e.g. after a long time offline): renew it once and try the same item again
            await hooks.refresh().catch(() => undefined)
            const a1 = await hooks.auth()
            if (!a1.token) return
            token = a1.token
            v = await sendOne(it, token)
            if (v === 'auth') { setState({ lastError: '401' }); return }
          }
          if (v === 'alt') { it = { ...it, data: it.alt as string }; delete it.alt; await outPut(it); continue }
          if (v === 'stop') return
          if (it.id !== undefined) await outDel(it.id)
          if (v === 'ok') out.sent++; else out.failed++
          break
        }
      }
    } finally {
      setState({ flushing: false })
      await refreshPending()
    }
  }

  const locks = (navigator as Navigator & { locks?: LockManager }).locks
  if (locks) await locks.request('flux-outbox', { ifAvailable: true }, async lock => { if (lock) await run() })
  else await run()

  if (out.sent || out.failed) window.dispatchEvent(new CustomEvent(SENT_EVENT, { detail: out }))
  return out
}

/* ------------------------------------ start-up ------------------------------------ */


let inited = false
function initOnce() {
  if (inited) return
  inited = true
  setState({ online: navigator.onLine !== false })
  void refreshPending()
  window.addEventListener('online', () => {
    setState({ online: true })
    void hooks.refresh().catch(() => undefined).then(() => flushOutbox())
  })
  window.addEventListener('offline', () => setState({ online: false }))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void flushOutbox() })
  window.addEventListener('focus', () => { void flushOutbox() })
  window.addEventListener('pageshow', () => { void flushOutbox() })
  // the service worker wakes the page (Background Sync) when the phone gets internet again
  try {
    navigator.serviceWorker?.addEventListener('message', ev => {
      if ((ev.data as { type?: string } | null)?.type === 'flush-outbox') {
        setState({ online: navigator.onLine !== false })
        void hooks.refresh().catch(() => undefined).then(() => flushOutbox())
      }
    })
  } catch { /* ignore */ }
  window.setInterval(() => { if (state.pending > 0) void flushOutbox() }, FLUSH_EVERY_MS)
  window.setTimeout(() => void flushOutbox(), 3000)
}

/** Asks the browser to wake FLUX when internet returns, even if the app was closed (Android Chrome; other browsers just skip it). */
async function registerBackgroundSync(): Promise<void> {
  try {
    const reg = (await navigator.serviceWorker?.ready) as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined
    await reg?.sync?.register('flux-outbox')
  } catch { /* not supported: the outbox is still sent when the app is opened */ }
}
