import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

// device_pairings / parental_links / account_locks are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}
const iso = (ms: number) => new Date(ms).toISOString()
const ACTIVE = ['active', 'restricted']
/** An account can have at most this many linked devices. */
const MAX_LINKED_DEVICES = 4

async function assertActive(sb: Loose, uid: string) {
  const p = await sb.from('profiles').select('status').eq('id', uid).maybeSingle()
  if (!p.data || !ACTIVE.includes(p.data.status)) throw new Error('الحساب غير مفعّل')
}

/** "Lock my account": an optional extra password needed to approve a new device. Messages: LOCK_REQUIRED / LOCK_WRONG / LOCK_TEMP. */
async function assertLock(sb: Loose, uid: string, password?: string) {
  const h = await import('./pairing.server')
  const r = await sb.from('account_locks').select('password_hash,enabled,failed_attempts,locked_until').eq('user_id', uid).maybeSingle()
  const row = r.data as { password_hash: string; enabled: boolean; failed_attempts: number; locked_until: string | null } | null
  if (!row || !row.enabled) return
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) throw new Error('LOCK_TEMP')
  if (!password) throw new Error('LOCK_REQUIRED')
  if (await h.verifyPassword(password, row.password_hash)) {
    if (row.failed_attempts) await sb.from('account_locks').update({ failed_attempts: 0, locked_until: null }).eq('user_id', uid)
    return
  }
  const failed = row.failed_attempts + 1
  await sb.from('account_locks').update(failed >= 5 ? { failed_attempts: 0, locked_until: iso(Date.now() + 15 * 60_000) } : { failed_attempts: failed }).eq('user_id', uid)
  throw new Error('LOCK_WRONG')
}

/* ------------------------------------------------------------------ */
/* New device (not signed in)                                          */
/* ------------------------------------------------------------------ */

/** Starts a pairing. qr: returns {id, scan} for the QR. code: returns a 6-digit code to show on screen (the account owner types it on their own device). */
export const pairCreate = createServerFn({ method: 'POST' })
  .inputValidator((d: unknown) => z.object({
    mode: z.enum(['qr', 'code']),
    claim: z.string().regex(/^[0-9a-f]{64}$/),
    label: z.string().trim().max(80).optional(),
    identifier: z.string().trim().max(255).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const sb = await adminDb()
    const h = await import('./pairing.server')
    const recent = await sb.from('device_pairings').select('id', { count: 'exact', head: true }).gte('created_at', iso(Date.now() - 60_000))
    if ((recent.count ?? 0) > 200) throw new Error('محاولات كتيرة، جرّب بعد دقيقة')
    void sb.rpc('flux_purge_pairings')
    const id = crypto.randomUUID()
    const expiresAt = Date.now() + 3 * 60_000
    const row: Record<string, unknown> = { id, mode: data.mode, claim_hash: await h.sha256(data.claim), device_label: data.label || 'جهاز جديد', expires_at: iso(expiresAt) }
    const out: { id: string; expiresAt: string; scan?: string; code?: string } = { id, expiresAt: iso(expiresAt) }
    if (data.mode === 'qr') {
      const scan = h.randomHex(16)
      row['scan_hash'] = await h.sha256(scan)
      out.scan = scan
    } else {
      if (!data.identifier) throw new Error('اكتب الإيميل أو اسم المستخدم')
      const code = h.randomCode()
      row['code_hash'] = await h.codeHash(id, code)
      out.code = code
      // The answer is identical whether or not the account exists (no account enumeration).
      const t = await sb.rpc('flux_user_by_identifier', { ident: data.identifier })
      const target = typeof t.data === 'string' ? t.data : null
      if (target) {
        const p = await sb.from('profiles').select('status').eq('id', target).maybeSingle()
        const flood = await sb.from('device_pairings').select('id', { count: 'exact', head: true }).eq('target_user', target).gte('created_at', iso(Date.now() - 10 * 60_000))
        if (p.data && ACTIVE.includes(p.data.status) && (flood.count ?? 0) < 5) row['target_user'] = target
      }
    }
    const ins = await sb.from('device_pairings').insert(row)
    if (ins.error) throw new Error('تعذر بدء الربط')
    return out
  })

/** The new device polls until the owner approves; a session token is released exactly once. */
export const pairPoll = createServerFn({ method: 'POST' })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), claim: z.string().regex(/^[0-9a-f]{64}$/) }).parse(d))
  .handler(async ({ data }): Promise<{ status: 'pending' | 'denied' | 'expired' } | { status: 'approved'; tokenHash: string }> => {
    const sb = await adminDb()
    const h = await import('./pairing.server')
    const r = await sb.from('device_pairings').select('*').eq('id', data.id).maybeSingle()
    const row = r.data as { claim_hash: string; status: string; expires_at: string; target_user: string | null; device_label: string } | null
    if (!row || !h.safeEqual(row.claim_hash, await h.sha256(data.claim))) return { status: 'expired' }
    if (row.status === 'denied') return { status: 'denied' }
    if (row.status === 'consumed' || new Date(row.expires_at).getTime() < Date.now()) return { status: 'expired' }
    if (row.status === 'pending' || !row.target_user) return { status: 'pending' }
    // approved -> single use: only one caller can flip approved -> consumed
    const won = await sb.from('device_pairings').update({ status: 'consumed' }).eq('id', data.id).eq('status', 'approved').select('id')
    if (!won.data?.length) return { status: 'expired' }
    const p = await sb.from('profiles').select('status').eq('id', row.target_user).maybeSingle()
    if (!p.data || !ACTIVE.includes(p.data.status)) return { status: 'denied' }
    const u = await sb.auth.admin.getUserById(row.target_user)
    const email = u.data?.user?.email
    if (!email) return { status: 'denied' }
    const link = await sb.auth.admin.generateLink({ type: 'magiclink', email })
    const tokenHash = link.data?.properties?.hashed_token as string | undefined
    if (link.error || !tokenHash) return { status: 'denied' }
    // at most 4 linked devices per account
    const cnt = await sb.from('linked_devices').select('id', { count: 'exact', head: true }).eq('user_id', row.target_user)
    if ((cnt.count ?? 0) >= MAX_LINKED_DEVICES) return { status: 'denied' }
    await sb.from('linked_devices').insert({ user_id: row.target_user, name: row.device_label })
    return { status: 'approved', tokenHash }
  })

/* ------------------------------------------------------------------ */
/* Signed-in device (the owner approves)                               */
/* ------------------------------------------------------------------ */

export const pairApprove = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid().optional(),
    scan: z.string().regex(/^[0-9a-f]{32}$/).optional(),
    code: z.string().regex(/^\d{6}$/).optional(),
    lockPassword: z.string().max(128).optional(),
  }).refine(v => (v.id && v.scan) || v.code, 'بيانات ناقصة').parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    const h = await import('./pairing.server')
    const me = context.userId
    await assertActive(sb, me)
    await assertLock(sb, me, data.lockPassword)
    const linkedNow = await sb.from('linked_devices').select('id', { count: 'exact', head: true }).eq('user_id', me)
    if ((linkedNow.count ?? 0) >= MAX_LINKED_DEVICES) throw new Error(`وصلت للحد الأقصى (${MAX_LINKED_DEVICES} أجهزة). شيل جهاز من القائمة الأول`)
    const approve = async (id: string, claimTarget: boolean) => {
      let q = sb.from('device_pairings').update({ status: 'approved', target_user: me, approved_by: me, expires_at: iso(Date.now() + 90_000) }).eq('id', id).eq('status', 'pending').gt('expires_at', iso(Date.now()))
      q = claimTarget ? q.is('target_user', null) : q.eq('target_user', me)
      const r = await q.select('device_label')
      if (!r.data?.length) throw new Error('الطلب انتهى أو اتستخدم. اعمل واحد جديد')
      return r.data[0].device_label as string
    }
    if (data.id && data.scan) {
      const r = await sb.from('device_pairings').select('scan_hash,mode,status,expires_at').eq('id', data.id).maybeSingle()
      const row = r.data as { scan_hash: string | null; mode: string; status: string; expires_at: string } | null
      if (!row || row.mode !== 'qr' || row.status !== 'pending' || new Date(row.expires_at).getTime() < Date.now() || !row.scan_hash || !h.safeEqual(row.scan_hash, await h.sha256(data.scan)))
        throw new Error('الـQR ده انتهى أو مش صحيح. اعمل واحد جديد')
      return { ok: true, label: await approve(data.id, true) }
    }
    const rows = await sb.from('device_pairings').select('id,code_hash,attempts').eq('target_user', me).eq('mode', 'code').eq('status', 'pending').gt('expires_at', iso(Date.now())).order('created_at', { ascending: false }).limit(5)
    const list = (rows.data ?? []) as { id: string; code_hash: string; attempts: number }[]
    if (!list.length) throw new Error('مفيش طلب ربط شغال على حسابك دلوقتي')
    for (const r of list) if (h.safeEqual(r.code_hash, await h.codeHash(r.id, data.code!))) return { ok: true, label: await approve(r.id, false) }
    for (const r of list) await sb.from('device_pairings').update(r.attempts + 1 >= 5 ? { attempts: r.attempts + 1, status: 'denied' } : { attempts: r.attempts + 1 }).eq('id', r.id)
    throw new Error('الكود غلط')
  })

/** Shows the owner which device is behind a scanned QR before they approve it. */
export const pairPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), scan: z.string().regex(/^[0-9a-f]{32}$/) }).parse(d))
  .handler(async ({ data }) => {
    const sb = await adminDb(); const h = await import('./pairing.server')
    const r = await sb.from('device_pairings').select('scan_hash,mode,status,expires_at,device_label,created_at').eq('id', data.id).maybeSingle()
    const row = r.data as { scan_hash: string | null; mode: string; status: string; expires_at: string; device_label: string; created_at: string } | null
    if (!row || row.mode !== 'qr' || row.status !== 'pending' || new Date(row.expires_at).getTime() < Date.now() || !row.scan_hash || !h.safeEqual(row.scan_hash, await h.sha256(data.scan)))
      throw new Error('الـQR ده انتهى أو مش صحيح. اعمل واحد جديد')
    return { label: row.device_label, createdAt: row.created_at }
  })

export const pairDeny = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    await sb.from('device_pairings').update({ status: 'denied' }).eq('id', data.id).eq('target_user', context.userId).eq('status', 'pending')
    return { ok: true }
  })

/* ---- "Lock my account" ---- */
export const lockStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = await adminDb()
    const r = await sb.from('account_locks').select('enabled').eq('user_id', context.userId).maybeSingle()
    return { enabled: !!r.data?.enabled }
  })

export const lockSet = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ password: z.string().min(6).max(128), current: z.string().max(128).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb(); const h = await import('./pairing.server')
    await assertLock(sb, context.userId, data.current)
    const r = await sb.from('account_locks').upsert({ user_id: context.userId, password_hash: await h.hashPassword(data.password), enabled: true, failed_attempts: 0, locked_until: null }, { onConflict: 'user_id' })
    if (r.error) throw new Error('تعذر الحفظ')
    return { ok: true }
  })

export const lockDisable = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ password: z.string().max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    await assertLock(sb, context.userId, data.password)
    await sb.from('account_locks').update({ enabled: false }).eq('user_id', context.userId)
    return { ok: true }
  })

/* ------------------------------------------------------------------ */
/* Parental supervision                                                */
/* ------------------------------------------------------------------ */

/** Parental link request. `as:'parent'` = I am the parent and ask to supervise the account I typed; `as:'child'` = I am the child and ask the account I typed to become my parent.
 *  The code lives only 30 seconds and is shown on the INITIATOR's screen (as digits and as a QR); the other side types it or scans it. */
const PARENTAL_CODE_TTL_MS = 30_000
export const parentRequest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ identifier: z.string().trim().min(1).max(255), as: z.enum(['parent', 'child']).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb(); const h = await import('./pairing.server')
    const me = context.userId
    const asChild = data.as === 'child'
    await assertActive(sb, me)
    void sb.rpc('flux_purge_pairings')
    const recent = await sb.from('parental_links').select('id', { count: 'exact', head: true }).or(`parent_id.eq.${me},child_id.eq.${me}`).gte('created_at', iso(Date.now() - 10 * 60_000))
    if ((recent.count ?? 0) >= 12) throw new Error('طلبات كتير. استنى شوية وجرّب تاني')
    // typing a wrong username/email: 4 tries, then wait 10 minutes (counted per account)
    const WINDOW_MS = 10 * 60_000
    const fails = await sb.from('flux_lookup_attempts').select('at').eq('user_id', me).gte('at', iso(Date.now() - WINDOW_MS)).order('at', { ascending: true }).limit(10)
    const failRows = (fails.data ?? []) as { at: string }[]
    if (failRows.length >= 4) {
      const mins = Math.max(1, Math.ceil((new Date(failRows[0]!.at).getTime() + WINDOW_MS - Date.now()) / 60_000))
      throw new Error(`جرّبت 4 مرات. استنى ${mins} دقيقة وجرّب تاني`)
    }
    const notFound = async (text: string): Promise<never> => {
      await sb.from('flux_lookup_attempts').insert({ user_id: me })
      throw new Error(text)
    }
    const id = crypto.randomUUID(); const code = h.randomCode(); const expiresAt = iso(Date.now() + PARENTAL_CODE_TTL_MS)
    const t = await sb.rpc('flux_user_by_identifier', { ident: data.identifier })
    const other = typeof t.data === 'string' ? t.data : null
    if (!other) await notFound('الحساب ده مش موجود. اتأكد من الإيميل أو اسم المستخدم')
    if (other === me) throw new Error('ده حسابك إنت. اكتب حساب الطرف التاني')
    const p = await sb.from('profiles').select('status').eq('id', other).maybeSingle()
    if (!p.data || !ACTIVE.includes(p.data.status)) await notFound('الحساب ده مش موجود أو مش متاح دلوقتي')
    {
      const parent = asChild ? other! : me; const child = asChild ? me : other!
      const dup = await sb.from('parental_links').select('id').eq('parent_id', parent).eq('child_id', child).eq('status', 'active').maybeSingle()
      if (dup.data) throw new Error('الحسابين مربوطين ببعض بالفعل')
      await sb.from('parental_links').delete().eq('parent_id', parent).eq('child_id', child).eq('status', 'pending')
      await sb.from('parental_links').insert({ id, parent_id: parent, child_id: child, initiated_by: me, code_hash: await h.codeHash(id, code), expires_at: expiresAt })
      const pr = await sb.from('profiles').select('display_name,username').eq('id', me).maybeSingle()
      const who = pr.data?.display_name || pr.data?.username || 'شخص'
      const { pushToUser } = await import('./push-user.server')
      void pushToUser(sb, other!, asChild
        ? { title: 'طلب ربط ولي أمر', body: `${who} عايز يضيفك كولي أمر على حسابه. لو مش هو اللي طلب، تجاهل الطلب.`, tag: 'flux-parental' }
        : { title: 'طلب رقابة أبوية', body: `${who} عايز يراقب حسابك. لو مش ولي أمرك، تجاهل الطلب.`, tag: 'flux-parental' })
    }
    return { id, code, expiresAt }
  })

/** The OTHER side (not the one who asked) confirms by typing/scanning the code shown on the requester's screen. */
export const parentConfirm = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().regex(/^\d{6}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb(); const h = await import('./pairing.server')
    const me = context.userId
    const rows = await sb.from('parental_links').select('id,parent_id,child_id,initiated_by,code_hash,attempts').or(`parent_id.eq.${me},child_id.eq.${me}`).eq('status', 'pending').gt('expires_at', iso(Date.now())).limit(10)
    type R = { id: string; parent_id: string; child_id: string; initiated_by: string | null; code_hash: string; attempts: number }
    // a row created before the initiated_by column existed was always started by the parent
    const list = ((rows.data ?? []) as R[]).filter(r => (r.initiated_by ?? r.parent_id) !== me)
    if (!list.length) throw new Error('مفيش طلب شغال دلوقتي. يمكن الكود خلّص (مدته 30 ثانية)')
    for (const r of list) {
      if (!h.safeEqual(r.code_hash, await h.codeHash(r.id, data.code))) continue
      const up = await sb.from('parental_links').update({ status: 'active', code_hash: null, activated_at: iso(Date.now()) }).eq('id', r.id).eq('status', 'pending').select('id')
      if (!up.data?.length) throw new Error('الطلب انتهى')
      return { ok: true }
    }
    for (const r of list) await sb.from('parental_links').update(r.attempts + 1 >= 5 ? { attempts: r.attempts + 1, status: 'declined' } : { attempts: r.attempts + 1 }).eq('id', r.id)
    throw new Error('الكود غلط')
  })

/** Either side can decline a pending request or end an active link. */
export const parentEnd = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), action: z.enum(['request', 'approve', 'decline', 'cancel']).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    const me = context.userId
    const r = await sb.from('parental_links').select('parent_id,child_id,status,initiated_by,end_requested_by,end_requested_at').eq('id', data.id).maybeSingle()
    const row = r.data as { parent_id: string; child_id: string; status: string; initiated_by?: string | null; end_requested_by: string | null; end_requested_at: string | null } | null
    if (!row || (row.parent_id !== me && row.child_id !== me)) throw new Error('غير موجود')
    // a request that is waiting for the code can be refused/cancelled at once
    if (row.status === 'pending') {
      const next = (row.initiated_by ?? row.parent_id) === me ? 'revoked' : 'declined'
      await sb.from('parental_links').update({ status: next, code_hash: null }).eq('id', data.id).eq('status', 'pending')
      return { ok: true, state: 'ended' as const }
    }
    if (row.status !== 'active') return { ok: true, state: 'ended' as const }
    // an active link ends only when the OTHER phone approves (a request older than 24h is forgotten)
    const other = row.parent_id === me ? row.child_id : row.parent_id
    const fresh = !!row.end_requested_at && Date.now() - new Date(row.end_requested_at).getTime() < 24 * 3600_000
    const requestedBy = fresh ? row.end_requested_by : null
    const action = data.action ?? (requestedBy && requestedBy !== me ? 'approve' : 'request')
    if (action === 'request') {
      if (requestedBy === me) return { ok: true, state: 'waiting' as const }
      await sb.from('parental_links').update({ end_requested_by: me, end_requested_at: iso(Date.now()) }).eq('id', data.id).eq('status', 'active')
      const pr = await sb.from('profiles').select('display_name,username').eq('id', me).maybeSingle()
      const who = pr.data?.display_name || pr.data?.username || 'الطرف التاني'
      const { pushToUser } = await import('./push-user.server')
void pushToUser(sb, other, { title: 'طلب إنهاء الرقابة الأبوية', body: `${who} طلب إنهاء الرقابة الأبوية. افتح الإعدادات للموافقة أو الرفض.`, tag: 'flux-parental-end' })
      return { ok: true, state: 'requested' as const }
    }
    if (action === 'approve') {
      if (!requestedBy || requestedBy === me) throw new Error('مفيش طلب إنهاء من الطرف التاني')
      await sb.from('parental_links').update({ status: 'revoked', code_hash: null, end_requested_by: null, end_requested_at: null }).eq('id', data.id).eq('status', 'active')
      return { ok: true, state: 'ended' as const }
    }
    // decline (other side) / cancel (requester)
    await sb.from('parental_links').update({ end_requested_by: null, end_requested_at: null }).eq('id', data.id).eq('status', 'active')
    return { ok: true, state: 'kept' as const }
  })
