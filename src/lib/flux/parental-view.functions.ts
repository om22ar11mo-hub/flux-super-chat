import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// parental_links is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}

/** Only the PARENT of an ACTIVE link may look. Everything below is read-only: there is no write path in this file. */
async function assertParent(sb: Loose, parentId: string, childId: string) {
  const r = await sb.from('parental_links').select('id').eq('parent_id', parentId).eq('child_id', childId).eq('status', 'active').maybeSingle()
  if (!r.data) throw new Error('مش مسموح لك تشوف الحساب ده')
}


/** Transparency: every look of a parent at the child's chats is written down; the child sees it in Settings. Never blocks the viewer. */
async function logView(sb: Loose, parentId: string, childId: string, kind: 'chats' | 'chat' | 'hidden', convId?: string) {
  try { await sb.from('parental_view_log').insert({ parent_id: parentId, child_id: childId, kind, conv_id: convId ?? null }) } catch { /* logging must never break the viewer */ }
}

const iso = (ms: number) => new Date(ms).toISOString()
const unb64 = (b: string) => Uint8Array.from(atob(b), c => c.charCodeAt(0))
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)))

/** The child's hidden-chats vault. Hidden chats stay hidden from the parent unless the parent types the child's vault password. */
async function vaultOf(sb: Loose, childId: string): Promise<{ hidden: string[]; salt: string; hash: string; iterations: number } | null> {
  const r = await sb.from('chat_vault').select('salt,hash,iterations,hidden').eq('user_id', childId).maybeSingle()
  if (!r.data) return null
  return { hidden: (r.data.hidden ?? []) as string[], salt: r.data.salt, hash: r.data.hash, iterations: r.data.iterations }
}

/** Checks the password (same PBKDF2 as the app). Wrong tries are counted: 4 in 10 minutes, then wait. */
async function checkVaultPassword(sb: Loose, parentId: string, v: NonNullable<Awaited<ReturnType<typeof vaultOf>>>, password: string) {
  const fails = await sb.from('flux_lookup_attempts').select('at').eq('user_id', parentId).gte('at', iso(Date.now() - 600_000)).order('at', { ascending: true }).limit(10)
  const rows = (fails.data ?? []) as { at: string }[]
  if (rows.length >= 4) throw new Error(`جرّبت 4 مرات. استنى ${Math.max(1, Math.ceil((new Date(rows[0]!.at).getTime() + 600_000 - Date.now()) / 60_000))} دقيقة`)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(v.salt), iterations: v.iterations }, key, 256)
  if (b64(bits) !== v.hash) { await sb.from('flux_lookup_attempts').insert({ user_id: parentId }); throw new Error('الباسورد غلط') }
}

export type ViewChat = { id: string; title: string; kind: string; members: string[]; last: { body: string; kind: string; created_at: string; mine: boolean } | null }
export type ViewMessage = { id: string; sender: string; mine: boolean; kind: string; body: string; created_at: string; deleted: boolean }

/** The child's conversations (newest first) for the parent's read-only viewer. */
export const parentChildChats = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ childId: z.string().uuid(), onlyHidden: z.boolean().optional(), password: z.string().max(128).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<{ child: string; chats: ViewChat[] }> => {
    const sb = await adminDb()
    await assertParent(sb, context.userId, data.childId)
    if (data.onlyHidden) {
      const v = await vaultOf(sb, data.childId)
      if (!v) throw new Error('مفيش محادثات مخفية')
      await checkVaultPassword(sb, context.userId, v, data.password ?? '')
    }
    await logView(sb, context.userId, data.childId, data.onlyHidden ? 'hidden' : 'chats')
    const cp = await sb.from('profiles').select('display_name,username').eq('id', data.childId).maybeSingle()
    const child = cp.data?.display_name || cp.data?.username || ''
    const mem = await sb.from('conversation_members').select('conversation_id').eq('user_id', data.childId).limit(150)
    const vault = await vaultOf(sb, data.childId)
    const hiddenSet = new Set(vault?.hidden ?? [])
    const allIds = [...new Set(((mem.data ?? []) as { conversation_id: string }[]).map(m => m.conversation_id))]
    const ids = data.onlyHidden ? allIds.filter(i => hiddenSet.has(i)) : allIds.filter(i => !hiddenSet.has(i))
    if (!ids.length) return { child, chats: [] }
    const [convs, allMem, msgs] = await Promise.all([
      sb.from('conversations').select('id,kind,title').in('id', ids),
      sb.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids),
      sb.from('messages').select('conversation_id,sender_id,body,kind,created_at,deleted_at').in('conversation_id', ids).is('deleted_at', null).order('created_at', { ascending: false }).limit(600),
    ])
    const memberRows = (allMem.data ?? []) as { conversation_id: string; user_id: string }[]
    const pids = [...new Set(memberRows.map(m => m.user_id))]
    const pr = await sb.from('profiles').select('id,display_name,username').in('id', pids)
    const nameOf: Record<string, string> = {}
    ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { nameOf[p.id] = p.display_name || p.username })
    const lastBy: Record<string, ViewChat['last']> = {}
    for (const m of (msgs.data ?? []) as { conversation_id: string; sender_id: string; body: string; kind: string; created_at: string }[]) {
      if (!lastBy[m.conversation_id]) lastBy[m.conversation_id] = { body: String(m.body ?? '').slice(0, 140), kind: m.kind, created_at: m.created_at, mine: m.sender_id === data.childId }
    }
    const chats: ViewChat[] = ((convs.data ?? []) as { id: string; kind: string; title: string | null }[]).map(c => {
      const others = memberRows.filter(m => m.conversation_id === c.id && m.user_id !== data.childId).map(m => nameOf[m.user_id] ?? '')
      return { id: c.id, kind: c.kind, title: c.title || others.filter(Boolean).slice(0, 3).join('، ') || 'محادثة', members: others, last: lastBy[c.id] ?? null }
    })
    chats.sort((a, b) => (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? ''))
    return { child, chats }
  })

/** The last 200 messages of one of the child's conversations. */
export const parentChildMessages = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ childId: z.string().uuid(), convId: z.string().uuid(), password: z.string().max(128).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<{ messages: ViewMessage[] }> => {
    const sb = await adminDb()
    await assertParent(sb, context.userId, data.childId)
    const m = await sb.from('conversation_members').select('user_id').eq('conversation_id', data.convId).eq('user_id', data.childId).maybeSingle()
    if (!m.data) throw new Error('المحادثة دي مش بتاعة الحساب ده')
    const vault = await vaultOf(sb, data.childId)
    if (vault?.hidden.includes(data.convId)) await checkVaultPassword(sb, context.userId, vault, data.password ?? '')
    await logView(sb, context.userId, data.childId, vault?.hidden.includes(data.convId) ? 'hidden' : 'chat', data.convId)
    const r = await sb.from('messages').select('id,sender_id,body,kind,created_at,deleted_at').eq('conversation_id', data.convId).order('created_at', { ascending: false }).limit(200)
    const rows = (r.data ?? []) as { id: string; sender_id: string; body: string; kind: string; created_at: string; deleted_at: string | null }[]
    const sids = [...new Set(rows.map(x => x.sender_id))]
    const pr = await sb.from('profiles').select('id,display_name,username').in('id', sids)
    const nameOf: Record<string, string> = {}
    ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { nameOf[p.id] = p.display_name || p.username })
    return { messages: rows.reverse().map(x => ({ id: x.id, sender: nameOf[x.sender_id] ?? '', mine: x.sender_id === data.childId, kind: x.kind, body: x.deleted_at ? '' : String(x.body ?? ''), created_at: x.created_at, deleted: !!x.deleted_at })) }
  })

export type ViewLogItem = { id: string; parent: string; kind: 'chats' | 'chat' | 'hidden'; chat: string; at: string }

/** FOR THE CHILD: who looked at my chats and when (the last 60 looks). */
export const myParentalViewLog = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: ViewLogItem[] }> => {
    const sb = await adminDb()
    const r = await sb.from('parental_view_log').select('id,parent_id,kind,conv_id,at').eq('child_id', context.userId).order('at', { ascending: false }).limit(60)
    const rows = (r.data ?? []) as { id: string; parent_id: string; kind: ViewLogItem['kind']; conv_id: string | null; at: string }[]
    if (!rows.length) return { items: [] }
    const pids = [...new Set(rows.map(x => x.parent_id))]
    const cids = [...new Set(rows.map(x => x.conv_id).filter((x): x is string => !!x))]
    const [pr, cv, mem] = await Promise.all([
      sb.from('profiles').select('id,display_name,username').in('id', pids),
      cids.length ? sb.from('conversations').select('id,title').in('id', cids) : { data: [] },
      cids.length ? sb.from('conversation_members').select('conversation_id,user_id').in('conversation_id', cids) : { data: [] },
    ])
    const name: Record<string, string> = {}
    ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { name[p.id] = p.display_name || p.username })
    const memberRows = (mem.data ?? []) as { conversation_id: string; user_id: string }[]
    const other = memberRows.filter(m => m.user_id !== context.userId).map(m => m.user_id)
    const opr = other.length ? await sb.from('profiles').select('id,display_name,username').in('id', [...new Set(other)]) : { data: [] }
    ;((opr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { name[p.id] = p.display_name || p.username })
    const title: Record<string, string> = {}
    ;((cv.data ?? []) as { id: string; title: string | null }[]).forEach(c => {
      title[c.id] = c.title || memberRows.filter(m => m.conversation_id === c.id && m.user_id !== context.userId).map(m => name[m.user_id] ?? '').filter(Boolean).slice(0, 3).join('، ') || 'محادثة'
    })
    return { items: rows.map(x => ({ id: x.id, parent: name[x.parent_id] ?? 'ولي الأمر', kind: x.kind, chat: x.conv_id ? (title[x.conv_id] ?? 'محادثة') : '', at: x.at })) }
  })
