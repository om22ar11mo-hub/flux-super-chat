// Server-only helpers for device pairing / parental links. WebCrypto only (works on Workers and Node).
const enc = new TextEncoder()
const hex = (u: Uint8Array): string => Array.from(u, b => b.toString(16).padStart(2, '0')).join('')
const buf = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

export async function sha256(s: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))))
}
export function randomHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)))
}
/** 6 digits, uniformly random (rejection sampling, no modulo bias). */
export function randomCode(): string {
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]!
    if (n < limit) return String(n % 1_000_000).padStart(6, '0')
  }
}
export const codeHash = (id: string, code: string): Promise<string> => sha256(`${id}:${code.replace(/\D/g, '')}`)

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

const ITER = 150_000
async function pbkdf2(password: string, salt: Uint8Array, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', buf(enc.encode(password)), 'PBKDF2', false, ['deriveBits'])
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations: iter }, key, 256)))
}
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${ITER}$${hex(salt)}$${await pbkdf2(password, salt, ITER)}`
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, iter, saltHex, h] = stored.split('$')
  if (kind !== 'pbkdf2' || !iter || !saltHex || !h) return false
  const salt = new Uint8Array((saltHex.match(/../g) ?? []).map(x => parseInt(x, 16)))
  return safeEqual(await pbkdf2(password, salt, Number(iter)), h)
}
