import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// feature_catalog / feature_grants / feature_requests / admin_scopes come from migration v13 and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any
const MAIN_ADMIN_EMAIL = 'om22ar11mo@gmail.com'
type Ctx = { userId: string; claims: { email?: string; aal?: string } }

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}
/** Only the main admin (signed in with the strong factor) may hand out or take back features. */
const isMain = (c: unknown) => ((c as Ctx).claims.email ?? '').toLowerCase() === MAIN_ADMIN_EMAIL && (c as Ctx).claims.aal === 'aal2'
const needMain = (c: unknown) => { if (!isMain(c)) throw new Error('للأدمن الرئيسي بس') }
const missing = (e?: { message?: string } | null) => !!e && /feature_|admin_scopes|schema cache|does not exist/i.test(e.message ?? '')
const NOT_INSTALLED = 'شغّل ملف 20261201000000_flux_v13_features.sql الأول'

export type Unit = 'forever' | 'hours' | 'days' | 'months' | 'years'
const durationSchema = { unit: z.enum(['forever', 'hours', 'days', 'months', 'years']), amount: z.number().int().min(1).max(100000).default(1) }

/** forever => null. Otherwise now + amount (1000 years is fine). Anything past year 9000 is simply "forever". */
export function expiryOf(unit: Unit, amount: number): string | null {
  if (unit === 'forever') return null
  const d = new Date()
  if (unit === 'hours') d.setTime(d.getTime() + amount * 3600e3)
  else if (unit === 'days') d.setTime(d.getTime() + amount * 86400e3)
  else if (unit === 'months') d.setMonth(d.getMonth() + amount)
  else d.setFullYear(d.getFullYear() + amount)
  return Number.isNaN(d.getTime()) || d.getFullYear() > 9000 ? null : d.toISOString()
}

/** What a feature changes besides the grant row itself. */
async function applyState(db: Loose, userId: string, feature: string, on: boolean) {
  if (feature === 'verified') await db.from('profiles').update({ verified: on }).eq('id', userId)
  if (feature === 'deleted_messages') await db.from('user_features').upsert({ user_id: userId, deleted_messages: on, updated_at: new Date().toISOString() })
}
async function sweep(db: Loose) { try { await db.rpc('flux_sweep_features') } catch { /* v13 not installed */ } }
const audit = (db: Loose, actor: string, action: string, target: string | null, details: unknown) => db.from('audit_log').insert({ actor_id: actor, action, target_id: target, details })

export type CatalogRow = { key: string; label: string; description: string | null; is_free: boolean; sort: number }
export type GrantRow = { id: string; user_id: string; feature: string; expires_at: string | null; created_at: string; name: string; username: string }
export type RequestRow = { id: string; user_id: string; features: string[]; note: string | null; created_at: string; name: string; username: string }
export type StaffRow = { user_id: string; role: string; name: string; username: string; scopes: string[] }

/** Main admin: the whole features page in one call (catalog, who has what and until when, open requests, admins and their notification scopes). */
export const adminFeaturesState = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ catalog: CatalogRow[]; grants: GrantRow[]; requests: RequestRow[]; staff: StaffRow[] }> => {
    needMain(context)
    const db = await adminDb()
    await sweep(db)
    const [cat, gr, rq, roles, scopes] = await Promise.all([
      db.from('feature_catalog').select('key,label,description,is_free,sort').order('sort'),
      db.from('feature_grants').select('id,user_id,feature,expires_at,created_at').order('created_at', { ascending: false }).limit(400),
      db.from('feature_requests').select('id,user_id,features,note,created_at').eq('status', 'pending').order('created_at').limit(100),
      db.from('user_roles').select('user_id,role'),
      db.from('admin_scopes').select('user_id,scope'),
    ])
    if (missing(cat.error)) throw new Error(NOT_INSTALLED)
    const grants = (gr.data ?? []) as { id: string; user_id: string; feature: string; expires_at: string | null; created_at: string }[]
    const reqs = (rq.data ?? []) as { id: string; user_id: string; features: string[]; note: string | null; created_at: string }[]
    const rolesRows = (roles.data ?? []) as { user_id: string; role: string }[]
    const ids = [...new Set([...grants.map(g => g.user_id), ...reqs.map(r => r.user_id), ...rolesRows.map(r => r.user_id)])]
    const names = new Map<string, { name: string; username: string }>()
    if (ids.length) {
      const p = await db.from('profiles').select('id,username,display_name').in('id', ids)
      ;((p.data ?? []) as { id: string; username: string; display_name: string | null }[]).forEach(x => names.set(x.id, { name: x.display_name || x.username, username: x.username }))
    }
    const who = (id: string) => names.get(id) ?? { name: 'مستخدم', username: '' }
    const sc = new Map<string, string[]>()
    ;((scopes.data ?? []) as { user_id: string; scope: string }[]).forEach(s => sc.set(s.user_id, [...(sc.get(s.user_id) ?? []), s.scope]))
    const rank = ['general_manager', 'operations', 'content', 'support']
    const best = new Map<string, string>()
    rolesRows.forEach(r => { const cur = best.get(r.user_id); if (!cur || rank.indexOf(r.role) < rank.indexOf(cur)) best.set(r.user_id, r.role) })
    return {
      catalog: (cat.data ?? []) as CatalogRow[],
      grants: grants.map(g => ({ ...g, ...who(g.user_id) })),
      requests: reqs.map(r => ({ ...r, ...who(r.user_id) })),
      staff: [...best.entries()].map(([user_id, role]) => ({ user_id, role, ...who(user_id), scopes: sc.get(user_id) ?? [] })),
    }
  })

export type FoundUser = { id: string; username: string; display_name: string | null; public_id: string | null; features: string[] }

/** Type-ahead: one letter is enough; names that START with what was typed come first, then names that contain it. */
export const adminFeatureSearch = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1).max(40) }).parse(d))
  .handler(async ({ data, context }): Promise<{ users: FoundUser[] }> => {
    needMain(context)
    const db = await adminDb()
    const q = data.q.replace(/^@/, '').replace(/[^\p{L}\p{N}_. -]/gu, '')
    if (!q) return { users: [] }
    const cols = 'id,username,display_name,public_id'
    const [starts, has] = await Promise.all([
      db.from('profiles').select(cols).or(`username.ilike.${q}%,display_name.ilike.${q}%`).order('username').limit(8),
      q.length >= 2 ? db.from('profiles').select(cols).or(`username.ilike.%${q}%,display_name.ilike.%${q}%,public_id.eq.${q}`).order('username').limit(8) : Promise.resolve({ data: [] }),
    ])
    const seen = new Set<string>()
    const rows: Omit<FoundUser, 'features'>[] = []
    for (const r of [...(starts.data ?? []), ...(has.data ?? [])] as Omit<FoundUser, 'features'>[]) { if (!seen.has(r.id)) { seen.add(r.id); rows.push(r) } }
    const top = rows.slice(0, 8)
    const g = top.length ? await db.from('feature_grants').select('user_id,feature,expires_at').in('user_id', top.map(r => r.id)) : { data: [] }
    const mine = new Map<string, string[]>()
    ;((g.data ?? []) as { user_id: string; feature: string; expires_at: string | null }[]).forEach(x => { if (!x.expires_at || Date.parse(x.expires_at) > Date.now()) mine.set(x.user_id, [...(mine.get(x.user_id) ?? []), x.feature]) })
    return { users: top.map(r => ({ ...r, features: mine.get(r.id) ?? [] })) }
  })

/** Give one or many people one, several or ALL features for a chosen time (forever, hours, days, months or years). */
export const adminGrantFeatures = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userIds: z.array(z.string().uuid()).min(1).max(30), features: z.array(z.string().regex(/^[a-z_]{2,40}$/)).min(1).max(30), all: z.boolean().optional(), ...durationSchema }).parse(d))
  .handler(async ({ data, context }): Promise<{ people: number; features: number; until: string | null }> => {
    needMain(context)
    const db = await adminDb()
    const cat = await db.from('feature_catalog').select('key')
    if (missing(cat.error)) throw new Error(NOT_INSTALLED)
    const all = ((cat.data ?? []) as { key: string }[]).map(x => x.key)
    const feats = data.all ? all : data.features.filter(f => all.includes(f))
    if (!feats.length) throw new Error('اختار ميزة واحدة على الأقل')
    const until = expiryOf(data.unit, data.amount)
    const rows = data.userIds.flatMap(u => feats.map(f => ({ user_id: u, feature: f, starts_at: new Date().toISOString(), expires_at: until, granted_by: (context as Ctx).userId })))
    const r = await db.from('feature_grants').upsert(rows, { onConflict: 'user_id,feature' })
    if (r.error) throw new Error('حصل خطأ، جرّب تاني')
    for (const u of data.userIds) for (const f of feats) await applyState(db, u, f, true)
    await audit(db, (context as Ctx).userId, 'feature_grant', data.userIds[0] ?? null, { users: data.userIds.length, features: feats, until })
    return { people: data.userIds.length, features: feats.length, until }
  })

export const adminRevokeFeatures = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), features: z.array(z.string().regex(/^[a-z_]{2,40}$/)).max(30).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    needMain(context)
    const db = await adminDb()
    let q = db.from('feature_grants').select('id,feature').eq('user_id', data.userId)
    if (data.features?.length) q = q.in('feature', data.features)
    const cur = await q
    const list = (cur.data ?? []) as { id: string; feature: string }[]
    for (const g of list) { await db.from('feature_grants').delete().eq('id', g.id); await applyState(db, data.userId, g.feature, false) }
    await audit(db, (context as Ctx).userId, 'feature_revoke', data.userId, { features: list.map(x => x.feature) })
    return { removed: list.length }
  })

/** Make a feature free for everybody, or paid (only people with a grant keep it). */
export const adminSetFeatureFree = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ key: z.string().regex(/^[a-z_]{2,40}$/), free: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    needMain(context)
    const db = await adminDb()
    const r = await db.from('feature_catalog').update({ is_free: data.free, updated_at: new Date().toISOString() }).eq('key', data.key)
    if (r.error) throw new Error(missing(r.error) ? NOT_INSTALLED : 'حصل خطأ، جرّب تاني')
    await audit(db, (context as Ctx).userId, data.free ? 'feature_free' : 'feature_paid', null, { key: data.key })
    return { ok: true }
  })

/** Approve (with a chosen time) or reject a user's request for the paid features. */
export const adminDecideFeatureRequest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).optional(), ...durationSchema }).parse(d))
  .handler(async ({ data, context }) => {
    needMain(context)
    const db = await adminDb()
    const rq = await db.from('feature_requests').select('id,user_id,features,status').eq('id', data.id).maybeSingle()
    if (!rq.data || rq.data.status !== 'pending') throw new Error('الطلب ده اتقرر قبل كده')
    if (data.approve) {
      const until = expiryOf(data.unit, data.amount)
      const feats = (rq.data.features as string[]) ?? []
      if (feats.length) {
        const r = await db.from('feature_grants').upsert(feats.map(f => ({ user_id: rq.data.user_id, feature: f, expires_at: until, granted_by: (context as Ctx).userId })), { onConflict: 'user_id,feature' })
        if (r.error) throw new Error('حصل خطأ، جرّب تاني')
        for (const f of feats) await applyState(db, rq.data.user_id, f, true)
      }
    }
    await db.from('feature_requests').update({ status: data.approve ? 'approved' : 'rejected', admin_note: data.note || null, decided_at: new Date().toISOString(), decided_by: (context as Ctx).userId }).eq('id', data.id)
    await audit(db, (context as Ctx).userId, data.approve ? 'feature_request_approve' : 'feature_request_reject', rq.data.user_id, { id: data.id })
    return { ok: true }
  })

/** Which notifications each admin gets (general manager = everything; others only what is ticked). */
export const adminSetScopes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), scopes: z.array(z.enum(['all', 'report', 'request', 'support'])).max(4) }).parse(d))
  .handler(async ({ data, context }) => {
    needMain(context)
    const db = await adminDb()
    const del = await db.from('admin_scopes').delete().eq('user_id', data.userId)
    if (del.error) throw new Error(missing(del.error) ? NOT_INSTALLED : 'حصل خطأ، جرّب تاني')
    if (data.scopes.length) await db.from('admin_scopes').insert(data.scopes.map(scope => ({ user_id: data.userId, scope })))
    await audit(db, (context as Ctx).userId, 'admin_scopes', data.userId, { scopes: data.scopes })
    return { ok: true }
  })

export type MyFeature = { key: string; label: string; description: string | null; free: boolean; active: boolean; until: string | null }

/** What the signed-in person has: free features, granted ones (and until when) and paid ones they do not have. */
export const myFeatures = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: MyFeature[]; pending: boolean; ready: boolean }> => {
    const db = await adminDb()
    const me = (context as Ctx).userId
    await sweep(db)
    const [cat, gr, rq] = await Promise.all([
      db.from('feature_catalog').select('key,label,description,is_free').order('sort'),
      db.from('feature_grants').select('feature,expires_at').eq('user_id', me),
      db.from('feature_requests').select('id').eq('user_id', me).eq('status', 'pending').limit(1),
    ])
    if (cat.error) return { items: [], pending: false, ready: false }
    const g = new Map(((gr.data ?? []) as { feature: string; expires_at: string | null }[]).map(x => [x.feature, x.expires_at]))
    const items = ((cat.data ?? []) as { key: string; label: string; description: string | null; is_free: boolean }[]).map(c => {
      const has = g.has(c.key) && (!g.get(c.key) || Date.parse(g.get(c.key)!) > Date.now())
      return { key: c.key, label: c.label, description: c.description, free: c.is_free, active: c.is_free || has, until: !c.is_free && has ? g.get(c.key) ?? null : null }
    })
    return { items, pending: !!(rq.data ?? []).length, ready: true }
  })

/** One tap: ask for every paid feature I do not have yet. */
export const requestFeatures = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ note: z.string().trim().max(300).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await adminDb()
    const me = (context as Ctx).userId
    const open = await db.from('feature_requests').select('id').eq('user_id', me).eq('status', 'pending').limit(1)
    if (open.error) throw new Error(missing(open.error) ? 'الميزة دي لسه متفعلتش' : 'حصل خطأ، جرّب تاني')
    if ((open.data ?? []).length) throw new Error('عندك طلب قيد المراجعة بالفعل')
    const [cat, gr] = await Promise.all([db.from('feature_catalog').select('key,is_free'), db.from('feature_grants').select('feature,expires_at').eq('user_id', me)])
    const have = new Set(((gr.data ?? []) as { feature: string; expires_at: string | null }[]).filter(x => !x.expires_at || Date.parse(x.expires_at) > Date.now()).map(x => x.feature))
    const want = ((cat.data ?? []) as { key: string; is_free: boolean }[]).filter(c => !c.is_free && !have.has(c.key)).map(c => c.key)
    if (!want.length) throw new Error('كل المميزات متفعّلة عندك')
    const r = await db.from('feature_requests').insert({ user_id: me, features: want, note: data.note || null })
    if (r.error) throw new Error('حصل خطأ، جرّب تاني')
    return { ok: true, features: want.length }
  })
