import { useSyncExternalStore } from 'react'

/** Pinned messages, kept on this device (up to 3 per chat). */
export const MAX_PINNED_MESSAGES = 3
const key = (uid: string) => `flux-msgpins:${uid}`
const listeners = new Set<() => void>()
const cache = new Map<string, Record<string, string[]>>()

function read(uid: string): Record<string, string[]> {
  const hit = cache.get(uid)
  if (hit) return hit
  let v: Record<string, string[]> = {}
  try { v = JSON.parse(localStorage.getItem(key(uid)) ?? '{}') as Record<string, string[]> } catch { v = {} }
  cache.set(uid, v)
  return v
}
function write(uid: string, v: Record<string, string[]>) {
  cache.set(uid, v)
  try { localStorage.setItem(key(uid), JSON.stringify(v)) } catch { /* storage full or blocked */ }
  listeners.forEach(l => l())
}

export function togglePinnedMessage(uid: string, conv: string, id: string): 'pinned' | 'unpinned' | 'full' {
  const all = { ...read(uid) }
  const cur = all[conv] ?? []
  if (cur.includes(id)) { all[conv] = cur.filter(x => x !== id); write(uid, all); return 'unpinned' }
  if (cur.length >= MAX_PINNED_MESSAGES) return 'full'
  all[conv] = [...cur, id]; write(uid, all); return 'pinned'
}

export function usePinnedMessages(uid: string | undefined, conv: string | undefined): string[] {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb) } },
    () => (uid && conv ? (read(uid)[conv] ?? EMPTY) : EMPTY),
    () => EMPTY,
  )
}
const EMPTY: string[] = []
