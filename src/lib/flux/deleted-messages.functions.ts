import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// user_features / deleted_message_archive come from migration 20261128000000_flux_v10.sql and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any
const MAIN_ADMIN_EMAIL = 'om22ar11mo@gmail.com'
type Ctx = { userId: string; claims: { email?: string; aal?: string } }

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}
const emailOf = (c: unknown) => ((c as Ctx).claims.email ?? '').toLowerCase()
/** Only the main admin (signed in with the strong factor) may switch the feature for other people. */
const isMain = (c: unknown) => emailOf(c) === MAIN_ADMIN_EMAIL && (c as Ctx).claims.aal === 'aal2'

async function enabledFor(sb: Loose, c: unknown): Promise<boolean> {
  if (emailOf(c) === MAIN_ADMIN_EMAIL) return true
  const r = await sb.from('user_features').select('deleted_messages').eq('user_id', (c as Ctx).userId).maybeSingle()
  return !!r.data?.deleted_messages
}

/** Is the premium "deleted messages" section on for me? (everybody else sees "coming soon") */
export const myDeletedFeature = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ enabled: boolean }> => ({ enabled: await enabledFor(await adminDb(), context) }))

export type DeletedItem = { id: string; convId: string; convTitle: string; sender: string; mine: boolean; kind: string; body: string; hasFile: boolean; created_at: string | null; deleted_at: string }

/** My deleted messages (deleted by me or by the other person) with the ORIGINAL text. Enabled accounts only. */
export const myDeletedMessages = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: DeletedItem[]; counts: Record<string, number> }> => {
    const sb = await adminDb()
    if (!(await enabledFor(sb, context))) throw new Error('الميزة دي لسه مش متفعلة على حسابك')
    const me = context.userId
    const mem = await sb.from('conversation_members').select('conversation_id').eq('user_id', me).limit(300)
    const ids = [...new Set(((mem.data ?? []) as { conversation_id: string }[]).map(m => m.conversation_id))]
    if (!ids.length) return { items: [], counts: {} }
    const [arch, convs, mems] = await Promise.all([
      sb.from('deleted_message_archive').select('message_id,conversation_id,sender_id,kind,body,attachment_path,message_created_at,deleted_at').in('conversation_id', ids).order('deleted_at', { ascending: false }).limit(300),
      sb.from('conversations').select('id,kind,title').in('id', ids),
      sb.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids),
    ])
    const rows = (arch.data ?? []) as { message_id: string; conversation_id: string; sender_id: string; kind: string; body: string; attachment_path: string | null; message_created_at: string | null; deleted_at: string }[]
    const memberRows = (mems.data ?? []) as { conversation_id: string; user_id: string }[]
    const uids = [...new Set([...rows.map(r => r.sender_id), ...memberRows.map(m => m.user_id)])]
    const pr = uids.length ? await sb.from('profiles').select('id,display_name,username').in('id', uids) : { data: [] }
    const name: Record<string, string> = {}
    ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { name[p.id] = p.display_name || p.username })
    const title: Record<string, string> = {}
    ;((convs.data ?? []) as { id: string; title: string | null }[]).forEach(c => {
      title[c.id] = c.title || memberRows.filter(m => m.conversation_id === c.id && m.user_id !== me).map(m => name[m.user_id] ?? '').filter(Boolean).slice(0, 3).join('، ') || 'محادثة'
    })
    const counts: Record<string, number> = {}
    const items: DeletedItem[] = rows.map(r => {
      counts[r.conversation_id] = (counts[r.conversation_id] ?? 0) + 1
      return { id: r.message_id, convId: r.conversation_id, convTitle: title[r.conversation_id] ?? 'محادثة', sender: name[r.sender_id] ?? '', mine: r.sender_id === me, kind: r.kind, body: r.body, hasFile: !!r.attachment_path, created_at: r.message_created_at, deleted_at: r.deleted_at }
    })
    return { items, counts }
  })

/** Main admin: who has the premium section on. */
export const adminDeletedFeatureList = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ users: { id: string; username: string; display_name: string | null }[] }> => {
    if (!isMain(context)) throw new Error('للأدمن الرئيسي بس')
    const sb = await adminDb()
    const f = await sb.from('user_features').select('user_id').eq('deleted_messages', true).limit(200)
    const ids = ((f.data ?? []) as { user_id: string }[]).map(x => x.user_id)
    if (!ids.length) return { users: [] }
    const p = await sb.from('profiles').select('id,username,display_name').in('id', ids)
    return { users: (p.data ?? []) as { id: string; username: string; display_name: string | null }[] }
  })

export const adminSetDeletedFeature = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ username: z.string().trim().min(1).max(64), enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!isMain(context)) throw new Error('للأدمن الرئيسي بس')
    const sb = await adminDb()
    const handle = data.username.replace(/^@/, '').toLowerCase()
    const p = await sb.from('profiles').select('id').eq('username', handle).maybeSingle()
    if (!p.data) throw new Error('المستخدم ده مش موجود')
    const r = await sb.from('user_features').upsert({ user_id: p.data.id, deleted_messages: data.enabled, updated_at: new Date().toISOString() })
    if (r.error) throw new Error('حصل خطأ، جرّب تاني')
    return { ok: true }
  })
