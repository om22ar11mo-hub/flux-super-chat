import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// push_subscriptions / app_config are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any
type Cfg = { subject: string; publicKey: string; privateKey: string }
type SubRow = { endpoint: string; p256dh: string; auth: string; muted_ids?: string[] | null }

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}

/** VAPID keys live in app_config (service role only), never in the app code. */
async function readVapid(sb: Loose): Promise<Cfg | null> {
  const r = await sb.from('app_config').select('key,value').in('key', ['vapid_public', 'vapid_private', 'vapid_subject'])
  const m: Record<string, string> = {}
  for (const x of (r.data ?? []) as { key: string; value: string }[]) m[x.key] = (x.value ?? '').trim()
  const publicKey = m['vapid_public'] ?? ''
  const privateKey = m['vapid_private'] ?? ''
  if (!publicKey || !privateKey) return null
  return { publicKey, privateKey, subject: m['vapid_subject'] || 'https://flux-super-chat.lovable.app' }
}

function preview(body: string, kind: string): string {
  if (body.startsWith('⟦sticker⟧')) return '🏷️ ملصق'
  if (body.startsWith('⟦story:')) { const t = body.split('\n').slice(1).join(' ').trim(); return t ? `↩️ ${t.slice(0, 80)}` : '↩️ رد على حالتك' }
  if (kind === 'image') return '📷 صورة'
  if (kind === 'video') return '🎬 فيديو'
  if (kind === 'voice') return '🎤 رسالة صوتية'
  if (kind === 'file') return '📎 ملف'
  const t = body.replace(/\s+/g, ' ').trim()
  return t.length > 90 ? `${t.slice(0, 90)}…` : t || 'رسالة جديدة'
}

async function pushTo(sb: Loose, cfg: Cfg, subs: SubRow[], payload: Record<string, unknown>, opts: { ttl: number; urgency: 'high' | 'normal' }): Promise<number> {
  const { sendWebPush } = await import('./webpush.server')
  const dead: string[] = []
  let ok = 0
  await Promise.all(subs.slice(0, 400).map(async s => {
    const r = await sendWebPush({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload, cfg, opts)
    if (r.gone) dead.push(s.endpoint)
    else if (r.status >= 200 && r.status < 300) ok += 1
  }))
  if (dead.length) await sb.from('push_subscriptions').delete().in('endpoint', dead)
  return ok
}

export const getPushKey = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    try { const cfg = await readVapid(await adminDb()); return { key: cfg?.publicKey ?? '' } } catch { return { key: '' } }
  })

/** Save (or move to the current account) this device's push subscription + its muted chats. */
export const savePush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().url().max(1000), p256dh: z.string().max(200), auth: z.string().max(100), muted: z.array(z.string().max(64)).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    const r = await sb.from('push_subscriptions').upsert({ user_id: context.userId, endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth, muted_ids: data.muted, updated_at: new Date().toISOString() }, { onConflict: 'endpoint' })
    if (r.error) throw new Error(r.error.message)
    return { ok: true }
  })

export const removePush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().max(1000) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    await sb.from('push_subscriptions').delete().eq('endpoint', data.endpoint).eq('user_id', context.userId)
    return { ok: true }
  })

/** Called by the sender's app right after a message is saved: pushes it to the other members' devices. */
export const notifyMessage = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ conversation_id: z.string().uuid(), body: z.string().max(300), kind: z.string().max(20) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    const cfg = await readVapid(sb)
    if (!cfg) return { sent: 0 }
    // only members of the chat can trigger a push for it (RLS lets members read the member list)
    const mem = await context.supabase.from('conversation_members').select('user_id').eq('conversation_id', data.conversation_id).limit(500)
    const ids = ((mem.data ?? []) as { user_id: string }[]).map(m => m.user_id)
    if (!ids.includes(context.userId)) return { sent: 0 }
    const others = ids.filter(i => i !== context.userId)
    if (!others.length) return { sent: 0 }
    const [me, conv] = await Promise.all([
      context.supabase.from('profiles').select('display_name,username').eq('id', context.userId).maybeSingle(),
      context.supabase.from('conversations').select('kind,title').eq('id', data.conversation_id).maybeSingle(),
    ])
    const name = me.data?.display_name || me.data?.username || 'FLUX'
    const group = !!conv.data && conv.data.kind !== 'direct'
    const title = group && conv.data?.title ? conv.data.title : name
    const body = `${group ? `${name}: ` : ''}${preview(data.body, data.kind)}`
    const sr = await sb.from('push_subscriptions').select('endpoint,p256dh,auth,muted_ids').in('user_id', others).limit(600)
    const subs = ((sr.data ?? []) as SubRow[]).filter(s => !(s.muted_ids ?? []).includes(data.conversation_id))
    const sent = await pushTo(sb, cfg, subs, { title, body, tag: `msg-${data.conversation_id}`, url: '/', call: false }, { ttl: 86400, urgency: 'high' })
    return { sent }
  })

/** Staff only: push a FLUX announcement (broadcast) or a support reply to the people's phones, even when the app is closed. */
export const notifyStaff = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ kind: z.enum(['broadcast', 'support']), body: z.string().max(300), to: z.array(z.string().uuid()).max(600).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId)
    if (!(roles.data ?? []).length) return { sent: 0 }
    const sb = await adminDb()
    const cfg = await readVapid(sb)
    if (!cfg) return { sent: 0 }
    let q = sb.from('push_subscriptions').select('endpoint,p256dh,auth').limit(600)
    if (data.to && data.to.length) q = q.in('user_id', data.to)
    else if (data.kind === 'support') return { sent: 0 }
    const sr = await q
    const title = data.kind === 'broadcast' ? 'FLUX ✔' : 'فريق الدعم'
    const sent = await pushTo(sb, cfg, (sr.data ?? []) as SubRow[], { title, body: data.body || 'رسالة جديدة', tag: `staff-${data.kind}`, url: '/', call: false }, { ttl: 86400, urgency: 'high' })
    return { sent }
  })

/** Called by the caller's app when a call starts: wakes the other person's device. */
export const notifyCall = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ to: z.string().uuid(), kind: z.enum(['audio', 'video']) }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.to === context.userId) return { sent: 0 }
    const sb = await adminDb()
    const cfg = await readVapid(sb)
    if (!cfg) return { sent: 0 }
    // only people who share a chat with the caller (RLS only returns the callee's rows for shared chats)
    const shared = await context.supabase.from('conversation_members').select('conversation_id').eq('user_id', data.to).limit(1)
    if (!shared.data?.length) return { sent: 0 }
    const me = await context.supabase.from('profiles').select('display_name,username').eq('id', context.userId).maybeSingle()
    const name = me.data?.display_name || me.data?.username || 'FLUX'
    const sr = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', data.to).limit(20)
    const sent = await pushTo(sb, cfg, (sr.data ?? []) as SubRow[], { title: data.kind === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة', body: name, tag: 'flux-call', url: '/', call: true }, { ttl: 45, urgency: 'high' })
    return { sent }
  })

/** Diagnostics: checks the server side and sends a test push to every device of the caller. */
export const pushDiagnose = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().max(1000).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const out: { vapid: boolean; devices: number; thisDevice: boolean; results: { host: string; status: number }[]; error?: string } = { vapid: false, devices: 0, thisDevice: false, results: [] }
    try {
      const sb = await adminDb()
      const cfg = await readVapid(sb)
      out.vapid = !!cfg
      const sr = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', context.userId).limit(20)
      if (sr.error) { out.error = sr.error.message; return out }
      const subs = (sr.data ?? []) as SubRow[]
      out.devices = subs.length
      out.thisDevice = !!data.endpoint && subs.some(s => s.endpoint === data.endpoint)
      if (cfg) {
        const { sendWebPush } = await import('./webpush.server')
        for (const sub of subs) {
          const r = await sendWebPush(sub, { title: 'FLUX', body: 'اختبار الإشعارات ✅', tag: 'flux-test', url: '/', call: true }, cfg, { ttl: 60, urgency: 'high' })
          out.results.push({ host: new URL(sub.endpoint).hostname, status: r.status })
          if (r.gone) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
        }
      }
    } catch (e) { out.error = e instanceof Error ? e.message : String(e) }
    return out
  })
