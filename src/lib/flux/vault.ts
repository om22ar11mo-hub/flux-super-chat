import { supabase as typedClient } from '@/integrations/supabase/client'

// chat_vault is created by flux_v3.sql and is not in the generated types yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supabase = typedClient as any

/** Hidden-chats vault: PBKDF2 hash of the password and of the security answer (never plain text), synced in public.chat_vault, cached locally. */
const LS = 'flux-vault-v1'
const ITER = 150000
export type VaultRow = {
  salt: string; hash: string; iterations: number; hidden: string[]
  q?: string | undefined; aSalt?: string | undefined; aHash?: string | undefined
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : b)))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

export async function derive(password: string, salt: string, iterations = ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations }, key, 256)
  return b64(bits)
}
export const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)))

/** Make the answer forgiving: spaces, case, Arabic diacritics and alef/yaa/taa variants don't matter. */
export const normAnswer = (s: string) => s.trim().toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ')
export const deriveAnswer = (answer: string, salt: string, iterations = ITER) => derive(normAnswer(answer), salt, iterations)

export function readLocal(uid: string): VaultRow | null {
  try { const r = JSON.parse(localStorage.getItem(`${LS}:${uid}`) ?? 'null') as VaultRow | null; return r && r.hash ? r : null } catch { return null }
}
export function writeLocal(uid: string, row: VaultRow | null) {
  try { if (row) localStorage.setItem(`${LS}:${uid}`, JSON.stringify(row)); else localStorage.removeItem(`${LS}:${uid}`) } catch { /* storage unavailable */ }
}

export async function loadVault(uid: string): Promise<VaultRow | null> {
  const r = await supabase.from('chat_vault').select('salt,hash,iterations,hidden,q,a_salt,a_hash').eq('user_id', uid).maybeSingle()
  if (!r.error) {
    if (r.data) {
      const d = r.data
      const row: VaultRow = { salt: d.salt, hash: d.hash, iterations: d.iterations, hidden: (d.hidden ?? []) as string[], q: d.q ?? undefined, aSalt: d.a_salt ?? undefined, aHash: d.a_hash ?? undefined }
      writeLocal(uid, row); return row
    }
    // no server row: keep local (table may not exist yet)
  }
  return readLocal(uid)
}

export async function saveVault(uid: string, row: VaultRow): Promise<boolean> {
  writeLocal(uid, row)
  const r = await supabase.from('chat_vault').upsert({
    user_id: uid, salt: row.salt, hash: row.hash, iterations: row.iterations, hidden: row.hidden,
    q: row.q ?? null, a_salt: row.aSalt ?? null, a_hash: row.aHash ?? null, updated_at: new Date().toISOString(),
  })
  return !r.error
}

export async function destroyVault(uid: string) {
  writeLocal(uid, null)
  await supabase.from('chat_vault').delete().eq('user_id', uid)
}
