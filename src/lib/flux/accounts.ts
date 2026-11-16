import { supabase } from '@/integrations/supabase/client'

/** Up to 3 accounts (different emails) on one device. Sessions are kept in this browser only, like the normal login. */
const KEY = 'flux-accounts-v1'
export const MAX_ACCOUNTS = 3
export type SavedAccount = { id: string; email: string; name: string; access_token: string; refresh_token: string }

export function readAccounts(): SavedAccount[] {
  try { const r = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedAccount[]; return Array.isArray(r) ? r : [] } catch { return [] }
}
function write(list: SavedAccount[]) { try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* storage unavailable */ } }
export function removeAccount(id: string) { write(readAccounts().filter(a => a.id !== id)) }

/** Save (or refresh) the account that is signed in right now. */
export async function rememberCurrent(): Promise<SavedAccount | null> {
  const { data } = await supabase.auth.getSession()
  const s = data.session
  if (!s?.user) return null
  const list = readAccounts()
  const old = list.find(a => a.id === s.user.id)
  let name = old?.name ?? ''
  if (!name) {
    const p = await supabase.from('profiles').select('display_name,username').eq('id', s.user.id).maybeSingle()
    name = (p.data?.display_name as string | undefined) || (p.data?.username as string | undefined) || (s.user.email ?? '')
  }
  const entry: SavedAccount = { id: s.user.id, email: s.user.email ?? '', name, access_token: s.access_token, refresh_token: s.refresh_token }
  write([...list.filter(a => a.id !== entry.id), entry].slice(0, MAX_ACCOUNTS))
  return entry
}

/** Keep the saved tokens of the active account fresh (refresh tokens rotate). Returns an unsubscribe function. */
export function startAccountSync(): () => void {
  const { data } = supabase.auth.onAuthStateChange((ev, session) => {
    if (!session?.user || (ev !== 'TOKEN_REFRESHED' && ev !== 'SIGNED_IN')) return
    const list = readAccounts()
    if (!list.some(a => a.id === session.user.id)) return
    write(list.map(a => a.id === session.user.id ? { ...a, access_token: session.access_token, refresh_token: session.refresh_token } : a))
  })
  return () => data.subscription.unsubscribe()
}

export async function addAccount(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const em = email.trim().toLowerCase()
  const cur = await rememberCurrent()
  const list = readAccounts()
  if (list.length >= MAX_ACCOUNTS) return { ok: false, error: `وصلت للحد الأقصى (${MAX_ACCOUNTS} حسابات)` }
  if (list.some(a => a.email.toLowerCase() === em)) return { ok: false, error: 'الإيميل ده مضاف بالفعل. لازم يكون إيميل مختلف' }
  const r = await supabase.auth.signInWithPassword({ email: em, password })
  const restore = async () => { if (cur) await supabase.auth.setSession({ access_token: cur.access_token, refresh_token: cur.refresh_token }) }
  if (r.error || !r.data.session || !r.data.user) { await restore(); return { ok: false, error: 'الإيميل أو الباسورد غلط' } }
  if (list.some(a => a.id === r.data.user!.id)) { await restore(); return { ok: false, error: 'الحساب ده مضاف بالفعل. لازم يكون إيميل مختلف' } }
  await rememberCurrent()
  return { ok: true }
}

export async function switchTo(id: string): Promise<{ ok: boolean; error?: string }> {
  await rememberCurrent()
  const a = readAccounts().find(x => x.id === id)
  if (!a) return { ok: false, error: 'الحساب مش موجود' }
  const r = await supabase.auth.setSession({ access_token: a.access_token, refresh_token: a.refresh_token })
  if (r.error) { removeAccount(id); return { ok: false, error: 'انتهت صلاحية دخول الحساب ده. ضيفه تاني بالباسورد' } }
  return { ok: true }
}
