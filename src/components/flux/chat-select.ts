import { useSyncExternalStore } from 'react'

/* التحديد المتعدد في قايمة المحادثات (بيتشارك بين القايمة والقايمة الصغيرة) */
let ids: string[] = []
const EMPTY: string[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())

export const chatSelect = {
  start(id: string) { ids = [id]; emit() },
  toggle(id: string) { ids = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]; emit() },
  clear() { ids = []; emit() },
}

export function useChatSelect() {
  const v = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => ids, () => EMPTY)
  return { ids: v, active: v.length > 0 }
}
