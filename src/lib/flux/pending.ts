import type { Msg } from '@/components/flux/messenger-part-1'

/** Messages that were just sent from this device and are still on their way to the server.
 *  The chat shows them at once (like WhatsApp) and keeps them in place until the server confirms. */
export const pendingMsgs = new Map<string, Msg>()

/** Messages the server has just confirmed. A list refresh that was already running when the message was
 *  sent does not contain it yet; keeping it here for a few seconds stops the bubble from disappearing
 *  and coming back (the "sticker vanishes then shows again" flicker). */
export const recentSent = new Map<string, { m: Msg; at: number }>()
/** server id -> the React key + local preview used while it was uploading, so the picture/video/sticker never remounts. */
export const keyOf = new Map<string, { _k: string; _local?: string }>()

export function rememberSent(real: Msg, k?: { _k: string; _local?: string }): void {
  recentSent.set(real.id, { m: real, at: Date.now() })
  if (k) keyOf.set(real.id, k)
  if (recentSent.size > 60) { const first = recentSent.keys().next().value; if (first) recentSent.delete(first) }
}
export function decorate(m: Msg): Msg { const k = keyOf.get(m.id); return k ? { ...m, ...k } : m }
export function recentFor(cid: string, have: Set<string>): Msg[] {
  const now = Date.now()
  return [...recentSent.values()].filter(r => now - r.at < 20_000 && r.m.conversation_id === cid && !have.has(r.m.id)).map(r => decorate(r.m))
}
export function hasPendingUpload(cid: string): boolean {
  for (const m of pendingMsgs.values()) if (m.conversation_id === cid && m.id.startsWith('temp-')) return true
  return false
}

/* ---- instant chat opening: the last messages of every chat are kept (memory + this device) and shown at once while the fresh ones load ---- */
export interface ThreadSnap { messages: Msg[]; reactions: Record<string, { message_id: string; user_id: string; emoji: string }[]>; reads: string[]; delivs?: string[] | null }
const KEY = 'flux-thread-cache-v1'
const KEEP_CHATS = 20
const KEEP_MSGS = 40
const mem = new Map<string, ThreadSnap & { t: number }>()
let loaded = false
let timer = 0

function loadStore(): void {
  if (loaded) return; loaded = true
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return
    const o = JSON.parse(raw) as Record<string, ThreadSnap & { t: number }>
    for (const [k, v] of Object.entries(o)) if (Array.isArray(v.messages)) mem.set(k, v)
  } catch { /* ignore */ }
}
function persist(): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    const rows = [...mem.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, KEEP_CHATS)
    const out: Record<string, ThreadSnap & { t: number }> = {}
    for (const [k, v] of rows) out[k] = v
    try { localStorage.setItem(KEY, JSON.stringify(out)) } catch { /* storage full: memory copy still works */ }
  }, 1500)
}
export function getThreadSnap(uid: string, cid: string): ThreadSnap | null {
  if (typeof localStorage === 'undefined') return null
  loadStore(); return mem.get(`${uid}:${cid}`) ?? null
}
export function putThreadSnap(uid: string, cid: string, s: ThreadSnap): void {
  if (typeof localStorage === 'undefined') return
  loadStore()
  const clean = s.messages.filter(m => !m.id.startsWith('temp-') && !(m.attachment_path ?? '').startsWith('blob:')).slice(-KEEP_MSGS).map(m => { const { _local, ...rest } = m; void _local; return rest as Msg })
  const ids = new Set(clean.map(m => m.id))
  const reactions: ThreadSnap['reactions'] = {}
  for (const [k, v] of Object.entries(s.reactions)) if (ids.has(k)) reactions[k] = v
  mem.set(`${uid}:${cid}`, { messages: clean, reactions, reads: s.reads, t: Date.now() })
  persist()
}
export function clearThreadSnaps(): void { mem.clear(); loaded = true; try { localStorage.removeItem(KEY) } catch { /* ignore */ } }
