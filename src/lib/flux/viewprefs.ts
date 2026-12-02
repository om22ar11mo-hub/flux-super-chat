import { useSyncExternalStore } from 'react'

/** How the chat list looks for this person (kept on the device). */
export interface ViewPrefs {
  /** hide the strip of people I added but have not talked to yet */
  hideSuggest: boolean
  /** hide the official FLUX chat while it has nothing unread */
  hideOfficial: boolean
  /** 'list' = the classic status list, 'circles' = round story bubbles at the top of the chats */
  storyStyle: 'list' | 'circles'
}
const KEY = 'flux-viewprefs-v1'
const DEF: ViewPrefs = { hideSuggest: false, hideOfficial: false, storyStyle: 'circles' }

function read(): ViewPrefs {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ViewPrefs> | null
    return { ...DEF, ...(j && typeof j === 'object' ? j : {}) }
  } catch { return DEF }
}
let cur: ViewPrefs = read()
const subs = new Set<() => void>()

export function setViewPrefs(patch: Partial<ViewPrefs>): void {
  cur = { ...cur, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(cur)) } catch { /* ignore */ }
  subs.forEach(f => f())
}
export function useViewPrefs(): ViewPrefs {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => cur, () => DEF)
}
