import { hasBiometric, removeBiometric } from './biometric'

/** App lock: a PIN asked when FLUX opens or comes back after a while. Stored only on this device (salted hash). */
const KEY = 'flux-applock'
type Lock = { salt: string; hash: string; delay: number /* seconds in background before locking again */; len?: number /* digits of the PIN, so the screen can open by itself */ }

async function sha(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
}
export function readLock(): Lock | null { try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as Lock) : null } catch { return null } }
export async function setPin(pin: string, delay = 30): Promise<void> {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await sha(salt + pin), delay, len: pin.length } satisfies Lock))
}
export function setDelay(delay: number): void { const l = readLock(); if (l) localStorage.setItem(KEY, JSON.stringify({ ...l, delay })) }
export async function checkPin(pin: string): Promise<boolean> { const l = readLock(); return !!l && (await sha(l.salt + pin)) === l.hash }
export function removeLock(): void { try { localStorage.removeItem(KEY) } catch { /* ignore */ } removeBiometric(BIO_ID) }

/** Fingerprint / face / screen-lock for the app lock (kept on this device only; the PIN always still works). */
export const BIO_ID = 'applock'
export const lockHasBiometric = () => hasBiometric(BIO_ID)

/** Used by "forgot PIN": wipes every chat copy kept on this device (caches, queued messages, saved accounts, the lock itself).
 *  Theme, color mode and language are kept. The messages stay safe on the server. */
export async function wipeLocalData(): Promise<void> {
  const keep = new Set(['flux-theme', 'flux-color-mode', 'flux-lang', 'flux-device-key', 'flux-appearance'])
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('flux') && !keep.has(k)) localStorage.removeItem(k)
    sessionStorage.clear()
  } catch { /* storage unavailable */ }
  try {
    const dbs = (await indexedDB.databases?.()) ?? []
    await Promise.all(dbs.map(d => new Promise<void>(res => { if (!d.name) return res(); const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => res() })))
  } catch { /* ignore */ }
  try { const names = await caches.keys(); await Promise.all(names.filter(n => /flux-(data|api|media)/.test(n)).map(n => caches.delete(n))) } catch { /* ignore */ }
}

/** An older lock never saved its length: after the first successful unlock we keep it, so next time the screen shows the right number of circles. */
export function rememberLen(n: number) {
  const l = readLock()
  if (!l || l.len) return
  try { localStorage.setItem(KEY, JSON.stringify({ ...l, len: n })) } catch { /* storage unavailable */ }
}
