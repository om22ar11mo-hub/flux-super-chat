import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { getLang } from './i18n'

// flux_touch_presence / flux_presence_of / flux_mark_delivered come from the v14 SQL and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

export type Presence = { online: boolean; seenAt: string | null }
/** What the server told us about each person: a missing id means "this person hides it from me". */
const cache = new Map<string, { at: number; value: Presence | null }>()
const TTL = 20_000

/** Tells the server "I am here" now and every 25 s while the app is open and visible. */
export function startPresenceHeartbeat(): () => void {
  let stopped = false
  const beat = () => { if (!stopped && document.visibilityState === 'visible') void Promise.resolve(db.rpc('flux_touch_presence')).then((r: { error?: unknown }) => { if (r?.error) console.warn('[presence] heartbeat failed', r.error) }).catch(() => undefined) }
  beat()
  const id = window.setInterval(beat, 25_000)
  document.addEventListener('visibilitychange', beat)
  window.addEventListener('online', beat)
  return () => { stopped = true; window.clearInterval(id); document.removeEventListener('visibilitychange', beat); window.removeEventListener('online', beat) }
}

/** Presence of several people, as far as their privacy settings allow me to see it. */
export async function fetchPresence(ids: string[]): Promise<Map<string, Presence | null>> {
  const out = new Map<string, Presence | null>()
  const now = Date.now()
  const need: string[] = []
  for (const id of ids) {
    const c = cache.get(id)
    if (c && now - c.at < TTL) out.set(id, c.value); else need.push(id)
  }
  if (need.length) {
    try {
      const r = await db.rpc('flux_presence_of', { peers: need }) as { data: { uid: string; seen_at: string; is_online: boolean }[] | null; error: unknown }
      if (r.error) console.warn('[presence] flux_presence_of failed', r.error)
      if (!r.error) {
        const got = new Map((r.data ?? []).map(x => [x.uid, { online: !!x.is_online, seenAt: x.seen_at } as Presence]))
        for (const id of need) { const v = got.get(id) ?? null; cache.set(id, { at: Date.now(), value: v }); out.set(id, v) }
      }
    } catch (e) { console.warn('[presence] offline or SQL not installed', e) }
  }
  return out
}

/** Live presence of one person: refreshed every 20 s while the screen is visible. null = hidden from me / unknown. */
export function usePresence(peerId: string | undefined): Presence | null {
  const [p, setP] = useState<Presence | null>(null)
  useEffect(() => {
    setP(null)
    if (!peerId) return
    let alive = true
    const pull = () => { if (document.visibilityState !== 'visible') return; void fetchPresence([peerId]).then(m => { if (alive) setP(m.get(peerId) ?? null) }) }
    pull()
    const id = window.setInterval(pull, 20_000)
    document.addEventListener('visibilitychange', pull)
    return () => { alive = false; window.clearInterval(id); document.removeEventListener('visibilitychange', pull) }
  }, [peerId])
  return p
}

const time = (d: Date, ar: boolean) => {
  const s = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).format(d)
  return ar ? s.replace('AM', 'ص').replace('PM', 'م') : s
}

/** "متصل الآن" / "آخر ظهور اليوم 3:20 م" / "آخر ظهور أمس 9:05 ص" / "آخر ظهور 12/9". Null when nothing may be shown. */
export function presenceText(p: Presence | null, now: Date = new Date()): string | null {
  if (!p) return null
  const ar = getLang() !== 'en'
  if (p.online) return ar ? 'متصل الآن' : 'Online'
  if (!p.seenAt) return null
  const d = new Date(p.seenAt)
  if (Number.isNaN(d.getTime())) return null
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(now) - day(d)) / 86_400_000)
  if (diff === 0) return ar ? `آخر ظهور اليوم ${time(d, ar)}` : `Last seen today at ${time(d, ar)}`
  if (diff === 1) return ar ? `آخر ظهور أمس ${time(d, ar)}` : `Last seen yesterday at ${time(d, ar)}`
  const date = `${d.getDate()}/${d.getMonth() + 1}`
  return ar ? `آخر ظهور ${date}` : `Last seen ${date}`
}

export type Badge = { kind: 'dot' } | { kind: 'text'; text: string }

/** What to draw on the avatar: green dot while online, "41 د" (green pill) up to one hour after leaving,
 *  "+1 س" up to two hours, and nothing after that (just the plain picture). */
export function presenceBadge(p: Presence | null | undefined, now: number = Date.now()): Badge | null {
  if (!p) return null
  if (p.online) return { kind: 'dot' }
  if (!p.seenAt) return null
  const t = new Date(p.seenAt).getTime()
  if (Number.isNaN(t)) return null
  const ar = getLang() !== 'en'
  const mins = Math.floor((now - t) / 60_000)
  if (mins < 0) return { kind: 'dot' }
  if (mins < 60) { const n = Math.max(1, mins); return { kind: 'text', text: ar ? `${n} د` : `${n}m` } }
  if (mins < 120) return { kind: 'text', text: ar ? '+1 س' : '+1h' }
  return null
}

/** Presence of many people at once (the chat list): one request every 30 s while the screen is visible. */
export function usePresenceMap(ids: string[]): Map<string, Presence | null> {
  const key = ids.join(',')
  const [map, setMap] = useState<Map<string, Presence | null>>(() => new Map())
  const lastSig = useRef('')
  useEffect(() => {
    if (!key) { lastSig.current = ''; setMap(new Map()); return }
    const list = key.split(',')
    let alive = true
    const pull = () => {
      if (document.visibilityState !== 'visible') return
      void fetchPresence(list).then(r => {
        if (!alive) return
        // only re-render the list when something visible changed
        const sig = list.map(id => { const p = r.get(id); return p ? `${p.online ? 1 : 0}${p.seenAt ?? ''}` : '-' }).join('|')
        if (sig === lastSig.current) return
        lastSig.current = sig; setMap(r)
      })
    }
    pull()
    const id = window.setInterval(pull, 30_000)
    document.addEventListener('visibilitychange', pull)
    return () => { alive = false; window.clearInterval(id); document.removeEventListener('visibilitychange', pull) }
  }, [key])
  return map
}

// ---- delivered ticks: tell the server this phone has received the messages ----
let pendingAll = false
let pendingIds = new Set<string>()
let timer: number | undefined
/** Marks chats as delivered to me. No ids = every chat. Calls within one second are joined into one request. */
export function markDelivered(convIds?: string[]) {
  if (convIds) convIds.forEach(i => pendingIds.add(i)); else pendingAll = true
  if (timer) return
  timer = window.setTimeout(() => {
    timer = undefined
    const all = pendingAll; const ids = [...pendingIds]
    pendingAll = false; pendingIds = new Set()
    void Promise.resolve(db.rpc('flux_mark_delivered', all ? {} : { convs: ids })).catch(() => undefined)
  }, 1000)
}
