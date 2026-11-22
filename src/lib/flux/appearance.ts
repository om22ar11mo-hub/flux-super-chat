import { useSyncExternalStore } from 'react'

/** Chat look kept on this device: text size and a chat wallpaper (own photo) with blur, dimming and motion. */
export type Motion = 'none' | 'zoom' | 'tilt'
export type Appearance = { fontScale: number; wallpaper: string; blur: number; dim: number; motion: Motion }

const KEY = 'flux-appearance'
const DEFAULT: Appearance = { fontScale: 1, wallpaper: '', blur: 0, dim: 20, motion: 'none' }
const listeners = new Set<() => void>()
let cache: Appearance | null = null

function read(): Appearance {
  if (cache) return cache
  let v = DEFAULT
  try { v = { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>) } } catch { v = DEFAULT }
  cache = v
  return v
}
export function getAppearance(): Appearance { return typeof localStorage === 'undefined' ? DEFAULT : read() }

export function setAppearance(patch: Partial<Appearance>): boolean {
  const next = { ...read(), ...patch }
  cache = next
  let ok = true
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { ok = false }
  applyTextScale(next.fontScale)
  listeners.forEach(l => l())
  return ok
}
export function useAppearance(): Appearance {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, getAppearance, () => DEFAULT)
}

/** Text size applies to message bubbles and chat list rows (zoom keeps the layout proportional). */
export function applyTextScale(scale: number): void {
  if (typeof document === 'undefined') return
  let el = document.getElementById('flux-text-scale') as HTMLStyleElement | null
  if (!el) { el = document.createElement('style'); el.id = 'flux-text-scale'; document.head.appendChild(el) }
  el.textContent = scale === 1 ? '' : `.message-bubble,.contact-row,.composer textarea,.chat-composer textarea{zoom:${scale}}`
}

/** Shrinks a chosen photo so it fits in local storage (max 1280px, JPEG). */
export async function photoToWallpaper(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.72)
}
