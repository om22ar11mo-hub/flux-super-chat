import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'
import { canAdmin } from './rules'

// support_guest_* tables are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

type Reg = { registered: boolean; user_id: string | null; user_created_at: string | null; user_last_sign_in: string | null }
const NOT_REG: Reg = { registered: false, user_id: null, user_created_at: null, user_last_sign_in: null }

/** Is this email / username a real FLUX account? Returns its registration date and last sign-in. */
async function lookup(sb: Loose, contact: string): Promise<Reg> {
  const c = contact.trim().replace(/^@/, '')
  if (!c) return NOT_REG
  let id: string | null = null
  if (c.includes('@')) {
    // one page holds at most 1000 accounts, so read page by page until the email is found
    for (let page = 1; page <= 50 && !id; page++) {
      const lu = await sb.auth.admin.listUsers({ page, perPage: 1000 })
      const batch = (lu.data?.users ?? []) as { id: string; email?: string }[]
      id = batch.find(u => (u.email ?? '').toLowerCase() === c.toLowerCase())?.id ?? null
      if (batch.length < 1000) break
    }
  } else {
    const p = await sb.from('profiles').select('id').eq('username', c.toLowerCase()).maybeSingle()
    id = (p.data?.id as string | undefined) ?? null
  }
  if (!id) return NOT_REG
  const u = await sb.auth.admin.getUserById(id)
  const user = u.data?.user as { created_at?: string; last_sign_in_at?: string | null } | null | undefined
  if (!user) return NOT_REG
  return { registered: true, user_id: id, user_created_at: user.created_at ?? null, user_last_sign_in: user.last_sign_in_at ?? null }
}

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/)

/** Guest (not signed in) writes to support. The thread is created on the first message. */
export const guestSupportSend = createServerFn({ method: 'POST' })
  .inputValidator((d: unknown) => z.object({
    token: tokenSchema,
    contact: z.string().trim().max(120).optional(),
    body: z.string().trim().min(1).max(1000),
  }).parse(d))
  .handler(async ({ data }) => {
    const sb = await adminDb()
    const hash = await sha256(data.token)
    const found = await sb.from('support_guest_threads').select('id,contact').eq('token_hash', hash).maybeSingle()
    let threadId = found.data?.id as string | undefined
    const hourAgo = new Date(Date.now() - 3600_000).toISOString()

    if (threadId) {
      const n = await sb.from('support_guest_messages').select('id', { count: 'exact', head: true }).eq('thread_id', threadId).eq('from_admin', false).gte('created_at', hourAgo)
      if ((n.count ?? 0) >= 15) throw new Error('رسايل كتير في وقت قصير، حاول بعد شوية')
    } else {
      const n = await sb.from('support_guest_threads').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo)
      if ((n.count ?? 0) >= 200) throw new Error('الدعم مشغول حاليًا، حاول بعد شوية')
    }

    const contact = (data.contact ?? (found.data?.contact as string | null | undefined) ?? '').trim()
    const reg = await lookup(sb, contact)
    const now = new Date().toISOString()
    const row = { contact: contact || null, ...reg, status: 'open', last_message_at: now }
    if (threadId) {
      await sb.from('support_guest_threads').update(row).eq('id', threadId)
    } else {
      const ins = await sb.from('support_guest_threads').insert({ token_hash: hash, ...row }).select('id').single()
      if (ins.error || !ins.data) throw new Error('تعذر فتح محادثة الدعم')
      threadId = ins.data.id as string
    }
    const m = await sb.from('support_guest_messages').insert({ thread_id: threadId, from_admin: false, body: data.body })
    if (m.error) throw new Error('تعذر الإرسال')
    return { ok: true as const }
  })

/** Guest reads the replies of their own thread (found by the token only). */
export const guestSupportList = createServerFn({ method: 'POST' })
  .inputValidator((d: unknown) => z.object({ token: tokenSchema }).parse(d))
  .handler(async ({ data }) => {
    const sb = await adminDb()
    const t = await sb.from('support_guest_threads').select('id').eq('token_hash', await sha256(data.token)).maybeSingle()
    if (!t.data?.id) return { messages: [] as { id: string; from_admin: boolean; body: string; created_at: string }[] }
    const m = await sb.from('support_guest_messages').select('id,from_admin,body,created_at').eq('thread_id', t.data.id).order('created_at', { ascending: true }).limit(200)
    return { messages: (m.data ?? []) as { id: string; from_admin: boolean; body: string; created_at: string }[] }
  })

const RANK = ['general_manager', 'operations', 'content', 'support']
async function assertSupportAdmin(ctx: { supabase: Loose; userId: string; claims: { aal?: string } }) {
  const roles = await ctx.supabase.from('user_roles').select('role').eq('user_id', ctx.userId)
  const list = ((roles.data ?? []) as { role: string }[]).map(r => r.role).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))
  const role = list[0]
  if (!role || ctx.claims.aal !== 'aal2' || !canAdmin(role, 'support')) throw new Error('Not found')
}

export type GuestThread = {
  id: string; contact: string | null; registered: boolean; user_id: string | null
  user_created_at: string | null; user_last_sign_in: string | null; status: string; created_at: string; last_message_at: string
}

export const adminGuestThreads = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertSupportAdmin(context as never)
  const sb = await adminDb()
  const t = await sb.from('support_guest_threads').select('*').order('last_message_at', { ascending: false }).limit(100)
  return { threads: (t.data ?? []) as GuestThread[] }
})

export const adminGuestMessages = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ threadId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSupportAdmin(context as never)
    const sb = await adminDb()
    const m = await sb.from('support_guest_messages').select('id,from_admin,body,created_at').eq('thread_id', data.threadId).order('created_at', { ascending: true }).limit(300)
    return { messages: (m.data ?? []) as { id: string; from_admin: boolean; body: string; created_at: string }[] }
  })

export const adminGuestReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ threadId: z.string().uuid(), body: z.string().trim().min(1).max(2000) }).parse(d))
  .handler(async ({ context, data }) => {
    await assertSupportAdmin(context as never)
    const sb = await adminDb()
    const r = await sb.from('support_guest_messages').insert({ thread_id: data.threadId, from_admin: true, body: data.body })
    if (r.error) throw new Error('تعذر الإرسال')
    await sb.from('support_guest_threads').update({ last_message_at: new Date().toISOString() }).eq('id', data.threadId)
    return { ok: true as const }
  })
