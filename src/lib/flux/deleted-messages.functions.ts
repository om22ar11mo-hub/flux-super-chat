import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// user_features / deleted_message_archive / message_edit_archive come from migrations v10 and v11 and are not in the generated types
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
  // timed grants + the free/paid switch from the admin panel (v13); the old on/off flag still counts until a timed grant replaces it
  const { featureActive } = await import('./features.server')
  return featureActive(sb, (c as Ctx).userId, 'deleted_messages', !!r.data?.deleted_messages)
}

type ArchiveRow = { message_id: string; conversation_id: string; sender_id: string; kind: string; body: string; attachment_path: string | null; message_created_at: string | null; deleted_at: string }
type EditRow = { message_id: string; conversation_id: string; editor_id: string | null; old_body: string; new_body: string; edited_at: string }

/** Conversations I belong to + a readable title for each + a name for every user involved. */
async function myConvs(sb: Loose, me: string, extraUsers: string[] = []) {
  const mem = await sb.from('conversation_members').select('conversation_id').eq('user_id', me).limit(300)
  const ids = [...new Set(((mem.data ?? []) as { conversation_id: string }[]).map(m => m.conversation_id))]
  if (!ids.length) return { ids, title: {} as Record<string, string>, name: {} as Record<string, string>, kind: {} as Record<string, string> }
  const [convs, mems] = await Promise.all([
    sb.from('conversations').select('id,kind,title').in('id', ids),
    sb.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids),
  ])
  const memberRows = (mems.data ?? []) as { conversation_id: string; user_id: string }[]
  const uids = [...new Set([...memberRows.map(m => m.user_id), ...extraUsers])]
  const pr = uids.length ? await sb.from('profiles').select('id,display_name,username').in('id', uids) : { data: [] }
  const name: Record<string, string> = {}
  ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { name[p.id] = p.display_name || p.username })
  const title: Record<string, string> = {}
  const kind: Record<string, string> = {}
  ;((convs.data ?? []) as { id: string; kind: string; title: string | null }[]).forEach(c => {
    kind[c.id] = c.kind
    title[c.id] = c.title || memberRows.filter(m => m.conversation_id === c.id && m.user_id !== me).map(m => name[m.user_id] ?? '').filter(Boolean).slice(0, 3).join('، ') || 'محادثة'
  })
  return { ids, title, name, kind }
}

/** Is the premium "deleted & edited messages" section on for me? (everybody else sees "coming soon") */
export const myDeletedFeature = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ enabled: boolean }> => ({ enabled: await enabledFor(await adminDb(), context) }))

export type DeletedItem = { id: string; convId: string; convTitle: string; sender: string; mine: boolean; kind: string; body: string; hasFile: boolean; created_at: string | null; deleted_at: string }

/** Premium: red-mark counts per chat (deleted + edited). Kept under the old name so the chat list keeps working. */
export const myDeletedMessages = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: DeletedItem[]; counts: Record<string, number> }> => {
    const sb = await adminDb()
    if (!(await enabledFor(sb, context))) throw new Error('الميزة دي لسه مش متفعلة على حسابك')
    const me = context.userId
    const { ids, title, name } = await myConvs(sb, me)
    if (!ids.length) return { items: [], counts: {} }
    const [arch, edits] = await Promise.all([
      sb.from('deleted_message_archive').select('message_id,conversation_id,sender_id,kind,body,attachment_path,message_created_at,deleted_at').in('conversation_id', ids).order('deleted_at', { ascending: false }).limit(300),
      sb.from('message_edit_archive').select('message_id,conversation_id').in('conversation_id', ids).limit(500),
    ])
    const rows = (arch.data ?? []) as ArchiveRow[]
    const counts: Record<string, number> = {}
    const items: DeletedItem[] = rows.map(r => {
      counts[r.conversation_id] = (counts[r.conversation_id] ?? 0) + 1
      return { id: r.message_id, convId: r.conversation_id, convTitle: title[r.conversation_id] ?? 'محادثة', sender: name[r.sender_id] ?? '', mine: r.sender_id === me, kind: r.kind, body: r.body, hasFile: !!r.attachment_path, created_at: r.message_created_at, deleted_at: r.deleted_at }
    })
    // one mark per edited message too
    const seen = new Set<string>()
    ;((edits.data ?? []) as { message_id: string; conversation_id: string }[]).forEach(e => { if (!seen.has(e.message_id)) { seen.add(e.message_id); counts[e.conversation_id] = (counts[e.conversation_id] ?? 0) + 1 } })
    return { items, counts }
  })

export type ChatOverview = { convId: string; title: string; kind: string; deleted: number; edited: number; lastAt: string | null }

/** Premium: ALL my chats (normal ones too); the ones with deleted/edited messages come first and carry the mark. */
export const myChatsOverview = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ chats: ChatOverview[] }> => {
    const sb = await adminDb()
    if (!(await enabledFor(sb, context))) throw new Error('الميزة دي لسه مش متفعلة على حسابك')
    const { ids, title, kind } = await myConvs(sb, context.userId)
    if (!ids.length) return { chats: [] }
    const [arch, edits, last] = await Promise.all([
      sb.from('deleted_message_archive').select('conversation_id').in('conversation_id', ids).limit(1000),
      sb.from('message_edit_archive').select('message_id,conversation_id').in('conversation_id', ids).limit(1000),
      sb.from('messages').select('conversation_id,created_at').in('conversation_id', ids).order('created_at', { ascending: false }).limit(400),
    ])
    const del: Record<string, number> = {}; const ed: Record<string, number> = {}; const lastAt: Record<string, string> = {}
    ;((arch.data ?? []) as { conversation_id: string }[]).forEach(r => { del[r.conversation_id] = (del[r.conversation_id] ?? 0) + 1 })
    const seen = new Set<string>()
    ;((edits.data ?? []) as { message_id: string; conversation_id: string }[]).forEach(r => { if (!seen.has(r.message_id)) { seen.add(r.message_id); ed[r.conversation_id] = (ed[r.conversation_id] ?? 0) + 1 } })
    ;((last.data ?? []) as { conversation_id: string; created_at: string }[]).forEach(r => { if (!lastAt[r.conversation_id]) lastAt[r.conversation_id] = r.created_at })
    const chats = ids.map(id => ({ convId: id, title: title[id] ?? 'محادثة', kind: kind[id] ?? 'direct', deleted: del[id] ?? 0, edited: ed[id] ?? 0, lastAt: lastAt[id] ?? null }))
    chats.sort((a, b) => ((b.deleted + b.edited > 0 ? 1 : 0) - (a.deleted + a.edited > 0 ? 1 : 0)) || String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? '')))
    return { chats }
  })

export type ChatLine = {
  id: string; mine: boolean; sender: string; kind: string; body: string; created_at: string
  state: 'normal' | 'deleted' | 'edited'
  deleted_at?: string
  /** earlier versions, oldest first (only for edited messages) */
  history?: { old: string; at: string }[]
}

/** Premium: one chat the way it looks normally, with the deleted messages back in place (marked) and what each edited message used to say. */
export const myChatChanges = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ convId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ lines: ChatLine[] }> => {
    const sb = await adminDb()
    if (!(await enabledFor(sb, context))) throw new Error('الميزة دي لسه مش متفعلة على حسابك')
    const me = context.userId
    const own = await sb.from('conversation_members').select('user_id').eq('conversation_id', data.convId).eq('user_id', me).maybeSingle()
    if (!own.data) throw new Error('مش عضو في المحادثة دي')
    const [msgs, arch, edits] = await Promise.all([
      sb.from('messages').select('id,sender_id,kind,body,created_at,deleted_at').eq('conversation_id', data.convId).order('created_at', { ascending: false }).limit(80),
      sb.from('deleted_message_archive').select('message_id,sender_id,kind,body,message_created_at,deleted_at').eq('conversation_id', data.convId).order('deleted_at', { ascending: false }).limit(200),
      sb.from('message_edit_archive').select('message_id,old_body,new_body,edited_at').eq('conversation_id', data.convId).order('edited_at', { ascending: true }).limit(300),
    ])
    const msgRows = (msgs.data ?? []) as { id: string; sender_id: string; kind: string; body: string; created_at: string; deleted_at: string | null }[]
    const archRows = (arch.data ?? []) as { message_id: string; sender_id: string; kind: string; body: string; message_created_at: string | null; deleted_at: string }[]
    const editRows = (edits.data ?? []) as { message_id: string; old_body: string; new_body: string; edited_at: string }[]
    const { name } = await myConvs(sb, me, [...new Set([...msgRows.map(m => m.sender_id), ...archRows.map(a => a.sender_id)])])
    const archBy = new Map(archRows.map(a => [a.message_id, a]))
    const hist = new Map<string, { old: string; at: string }[]>()
    editRows.forEach(e => { const l = hist.get(e.message_id) ?? []; l.push({ old: e.old_body, at: e.edited_at }); hist.set(e.message_id, l) })
    const lines: ChatLine[] = []
    const used = new Set<string>()
    for (const m of msgRows) {
      used.add(m.id)
      const a = archBy.get(m.id)
      const isDel = !!m.deleted_at || !!a
      const line: ChatLine = { id: m.id, mine: m.sender_id === me, sender: name[m.sender_id] ?? '', kind: a?.kind ?? m.kind, body: (a?.body || m.body) ?? '', created_at: m.created_at, state: isDel ? 'deleted' : hist.has(m.id) ? 'edited' : 'normal' }
      if (isDel) line.deleted_at = a?.deleted_at ?? m.deleted_at ?? m.created_at
      const h = hist.get(m.id); if (h) line.history = h
      lines.push(line)
    }
    // messages that were removed for good: only the archive still knows them
    for (const a of archRows) {
      if (used.has(a.message_id)) continue
      lines.push({ id: a.message_id, mine: a.sender_id === me, sender: name[a.sender_id] ?? '', kind: a.kind, body: a.body, created_at: a.message_created_at ?? a.deleted_at, state: 'deleted', deleted_at: a.deleted_at })
    }
    lines.sort((x, y) => x.created_at.localeCompare(y.created_at))
    return { lines: lines.slice(-120) }
  })

export type OwnDeleted = { id: string; convId: string; convTitle: string; kind: string; body: string; hasFile: boolean; deleted_at: string }

/** FREE for everybody: the messages I deleted myself, with my original text. Only I can see them; the other person never does. */
export const myOwnDeleted = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: OwnDeleted[] }> => {
    const sb = await adminDb()
    const me = context.userId
    const r = await sb.from('deleted_message_archive').select('message_id,conversation_id,kind,body,attachment_path,deleted_at').eq('sender_id', me).order('deleted_at', { ascending: false }).limit(100)
    const rows = (r.data ?? []) as { message_id: string; conversation_id: string; kind: string; body: string; attachment_path: string | null; deleted_at: string }[]
    if (!rows.length) return { items: [] }
    const { title } = await myConvs(sb, me)
    return { items: rows.map(x => ({ id: x.message_id, convId: x.conversation_id, convTitle: title[x.conversation_id] ?? 'محادثة', kind: x.kind, body: x.body, hasFile: !!x.attachment_path, deleted_at: x.deleted_at })) }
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
