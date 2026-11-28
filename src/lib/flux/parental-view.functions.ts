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

export type ViewChat = { id: string; title: string; kind: string; members: string[]; last: { body: string; kind: string; created_at: string; mine: boolean } | null }
export type ViewMessage = { id: string; sender: string; mine: boolean; kind: string; body: string; created_at: string; deleted: boolean }

/** The child's conversations (newest first) for the parent's read-only viewer. */
export const parentChildChats = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ childId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ child: string; chats: ViewChat[] }> => {
    const sb = await adminDb()
    await assertParent(sb, context.userId, data.childId)
    const cp = await sb.from('profiles').select('display_name,username').eq('id', data.childId).maybeSingle()
    const child = cp.data?.display_name || cp.data?.username || ''
    const mem = await sb.from('conversation_members').select('conversation_id').eq('user_id', data.childId).limit(150)
    const ids = [...new Set(((mem.data ?? []) as { conversation_id: string }[]).map(m => m.conversation_id))]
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
  .inputValidator((d: unknown) => z.object({ childId: z.string().uuid(), convId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ messages: ViewMessage[] }> => {
    const sb = await adminDb()
    await assertParent(sb, context.userId, data.childId)
    const m = await sb.from('conversation_members').select('user_id').eq('conversation_id', data.convId).eq('user_id', data.childId).maybeSingle()
    if (!m.data) throw new Error('المحادثة دي مش بتاعة الحساب ده')
    const r = await sb.from('messages').select('id,sender_id,body,kind,created_at,deleted_at').eq('conversation_id', data.convId).order('created_at', { ascending: false }).limit(200)
    const rows = (r.data ?? []) as { id: string; sender_id: string; body: string; kind: string; created_at: string; deleted_at: string | null }[]
    const sids = [...new Set(rows.map(x => x.sender_id))]
    const pr = await sb.from('profiles').select('id,display_name,username').in('id', sids)
    const nameOf: Record<string, string> = {}
    ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { nameOf[p.id] = p.display_name || p.username })
    return { messages: rows.reverse().map(x => ({ id: x.id, sender: nameOf[x.sender_id] ?? '', mine: x.sender_id === data.childId, kind: x.kind, body: x.deleted_at ? '' : String(x.body ?? ''), created_at: x.created_at, deleted: !!x.deleted_at })) }
  })
