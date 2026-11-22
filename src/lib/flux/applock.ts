/** App lock: a PIN asked when FLUX opens or comes back after a while. Stored only on this device (salted hash). */
const KEY = 'flux-applock'
type Lock = { salt: string; hash: string; delay: number /* seconds in background before locking again */ }

async function sha(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
}
export function readLock(): Lock | null { try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as Lock) : null } catch { return null } }
export async function setPin(pin: string, delay = 30): Promise<void> {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await sha(salt + pin), delay } satisfies Lock))
}
export function setDelay(delay: number): void { const l = readLock(); if (l) localStorage.setItem(KEY, JSON.stringify({ ...l, delay })) }
export async function checkPin(pin: string): Promise<boolean> { const l = readLock(); return !!l && (await sha(l.salt + pin)) === l.hash }
export function removeLock(): void { try { localStorage.removeItem(KEY) } catch { /* ignore */ } }
