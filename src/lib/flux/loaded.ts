import { useSyncExternalStore } from 'react'

/** Becomes true once the first load of chats finished, so the list can show placeholder rows (skeleton) instead of a blank screen. */
let loaded = false
const listeners = new Set<() => void>()
export function markLoaded(): void { if (loaded) return; loaded = true; listeners.forEach(l => l()) }
export function useFirstLoadDone(): boolean {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => loaded, () => true)
}
