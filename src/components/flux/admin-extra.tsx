import { useCallback, useEffect, useRef, useState } from 'react'
import { Headset, Bell, X, Paperclip, Check } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { bubbleStyle, listStyle, type SMsg } from './inbox'
import { notifyStaff } from '@/lib/flux/push.functions'
import { adminDeletedFeatureList, adminSetDeletedFeature } from '@/lib/flux/deleted-messages.functions'
import { adminGuestMessages, adminGuestReply, adminGuestThreads, type GuestThread } from '@/lib/flux/guest-support.functions'

// support_* tables and broadcasts.audience are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type Thread = { id: string; user_id: string; status: string; last_message_at: string }
type Person = { id: string; username: string; display_name: string }
const label = (p?: Person) => (p ? `${p.display_name || p.username} (@${p.username})` : 'مستخدم')
const when = (iso: string) => new Date(iso).toLocaleString('ar')

/** Admin: who opened a broadcast and who has not yet. */
function BroadcastReaders({ b }: { b: { id: string; audience: string[] | null } }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<{ seen: { id: string; p?: Person; at: string }[]; unseen: { id: string; p?: Person }[] } | null>(null)
  useEffect(() => {
    if (!open || data) return
    void (async () => {
      const rr = await db.from('broadcast_reads').select('user_id,read_at').eq('broadcast_id', b.id).limit(2000)
      if (rr.error) { toast.error(`تعذر التحميل: ${rr.error.message}`); setOpen(false); return }
      const reads = (rr.data ?? []) as { user_id: string; read_at: string }[]
      let pq = db.from('profiles').select('id,username,display_name').limit(2000)
      if (b.audience && b.audience.length) pq = pq.in('id', b.audience)
      const pr = await pq
      const ppl = new Map<string, Person>(((pr.data ?? []) as Person[]).map(x => [x.id, x]))
      const seenIds = new Set(reads.map(r => r.user_id))
      setData({
        seen: reads.map(r => { const it: { id: string; p?: Person; at: string } = { id: r.user_id, at: r.read_at }; const pp = ppl.get(r.user_id); if (pp) it.p = pp; return it }),
        unseen: [...ppl.values()].filter(x => !seenIds.has(x.id)).map(x => ({ id: x.id, p: x })),
      })
    })()
  }, [open, data, b.id, b.audience])
  return <div style={{ margin: '0 0 10px' }}>
    <Button type="button" variant="outline" size="sm" onClick={() => setOpen(v => !v)}>{open ? 'إخفاء' : '👁 مين شافها؟'}</Button>
    {open && !data && <p className="subtle">جاري التحميل…</p>}
    {open && data && <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8, maxHeight: 320, overflowY: 'auto' }}>
      <b>شافوها ({data.seen.length})</b>
      {data.seen.length === 0 && <p className="subtle">لسه محدش فتحها.</p>}
      {data.seen.map(r => <div key={r.id} className="admin-content-row"><Check size={16} /><div><b>{label(r.p)}</b><p className="subtle">{when(r.at)}</p></div></div>)}
      <b>لسه ما شافوهاش ({data.unseen.length})</b>
      {data.unseen.map(r => <div key={r.id} className="admin-content-row"><X size={16} /><div><b>{label(r.p)}</b></div></div>)}
      <p className="subtle">«شافها» معناها فتح شات FLUX بعد وصول الرسالة. الرسائل اللي اتبعتت قبل التحديث ده مش متسجّلة.</p>
    </div>}
  </div>
}

/** Admin panel > الدعم: list of users who wrote to support + reply box. */
function AdminSupportUsers() {
  const [threads, setThreads] = useState<Thread[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({})
  const [sel, setSel] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<SMsg[]>([])
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [me, setMe] = useState('')
  const end = useRef<HTMLDivElement>(null)

  const loadThreads = useCallback(async () => {
    const t = await db.from('support_threads').select('id,user_id,status,last_message_at').order('last_message_at', { ascending: false }).limit(100)
    const rows = (t.data ?? []) as Thread[]; setThreads(rows)
    const ids = rows.map(r => r.user_id)
    if (ids.length) {
      const p = await db.from('profiles').select('id,username,display_name').in('id', ids)
      const map: Record<string, Person> = {}
      ;((p.data ?? []) as Person[]).forEach(x => { map[x.id] = x }); setPeople(map)
    }
  }, [])
  const loadMsgs = useCallback(async (tid: string) => {
    const m = await db.from('support_messages').select('*').eq('thread_id', tid).order('created_at', { ascending: true }).limit(300)
    setMsgs((m.data ?? []) as SMsg[])
  }, [])

  useEffect(() => { void supabase.auth.getUser().then(r => setMe(r.data.user?.id ?? '')); void loadThreads() }, [loadThreads])
  useEffect(() => { if (sel) void loadMsgs(sel); else setMsgs([]) }, [sel, loadMsgs])
  useEffect(() => {
    const ch = db.channel('admin-support')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages' }, () => { void loadThreads(); if (sel) void loadMsgs(sel) })
      .subscribe()
    return () => { void db.removeChannel(ch) }
  }, [sel, loadThreads, loadMsgs])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  async function reply() {
    const body = text.trim()
    if (!body || !sel || !me || busy) return
    setBusy(true)
    const r = await db.from('support_messages').insert({ thread_id: sel, sender_id: me, from_admin: true, body })
    setBusy(false)
    if (r.error) { toast.error('تعذر الإرسال'); return }
    { const to = threads.find(t => t.id === sel)?.user_id; if (to) void notifyStaff({ data: { kind: 'support', body: body.slice(0, 300), to: [to] } }).catch(() => undefined) }
    setText(''); void loadMsgs(sel)
  }

  const current = threads.find(t => t.id === sel)
  if (sel && current) return <section dir="rtl">
    <div className="admin-toolbar"><Button variant="outline" onClick={() => setSel(null)}>رجوع</Button><h2>{label(people[current.user_id])}</h2></div>
    <div style={{ ...listStyle, maxHeight: '55vh' }}>
      {msgs.map(m => <div key={m.id} style={bubbleStyle(m.from_admin)}>
        {m.body}<div style={{ fontSize: 11, opacity: .6, marginTop: 4 }}>{when(m.created_at)}</div>
      </div>)}
      <div ref={end} />
    </div>
    <form className="admin-toolbar" onSubmit={e => { e.preventDefault(); void reply() }}>
      <div className="search-field"><input value={text} maxLength={2000} placeholder="اكتب الرد…" onChange={e => setText(e.target.value)} /></div>
      <Button disabled={busy || !text.trim()}>إرسال الرد</Button>
    </form>
  </section>

  return <section dir="rtl">
    {threads.map(t => <div className="admin-content-row" key={t.id}>
      <Headset />
      <div><b>{label(people[t.user_id])}</b><p className="subtle">آخر رسالة: {when(t.last_message_at)}</p></div>
      <Button variant="outline" onClick={() => setSel(t.id)}>فتح</Button>
    </div>)}
    {!threads.length && <p className="subtle">لا توجد رسائل دعم حتى الآن.</p>}
  </section>
}


const ago = (iso?: string | null) => {
  if (!iso) return '—'
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5)
  return d <= 0 ? 'النهارده' : d === 1 ? 'من يوم' : d < 30 ? `من ${d} يوم` : d < 365 ? `من ${Math.floor(d / 30)} شهر` : `من ${Math.floor(d / 365)} سنة`
}

/** Admin panel > الدعم > زوّار: people who wrote from the login screen (may or may not have an account). */
function AdminSupportGuests() {
  const [threads, setThreads] = useState<GuestThread[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<{ id: string; from_admin: boolean; body: string; created_at: string }[]>([])
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  const loadThreads = useCallback(async () => { try { setThreads((await adminGuestThreads()).threads) } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر التحميل') } }, [])
  const loadMsgs = useCallback(async (id: string) => { try { setMsgs((await adminGuestMessages({ data: { threadId: id } })).messages) } catch { /* keep */ } }, [])
  useEffect(() => { void loadThreads(); const t = window.setInterval(() => void loadThreads(), 15000); return () => window.clearInterval(t) }, [loadThreads])
  useEffect(() => {
    if (!sel) { setMsgs([]); return }
    void loadMsgs(sel)
    const t = window.setInterval(() => void loadMsgs(sel), 6000)
    return () => window.clearInterval(t)
  }, [sel, loadMsgs])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  async function reply() {
    const body = text.trim()
    if (!body || !sel || busy) return
    setBusy(true)
    try { await adminGuestReply({ data: { threadId: sel, body } }); setText(''); await loadMsgs(sel); void loadThreads() } catch { toast.error('تعذر الإرسال') } finally { setBusy(false) }
  }

  const Info = ({ t }: { t: GuestThread }) => <>
    <span className={`status-badge ${t.registered ? 'active' : 'frozen'}`}>{t.registered ? 'مسجّل' : 'غير مسجّل'}</span>
    {t.registered && <p className="subtle">سجّل {ago(t.user_created_at)} ({t.user_created_at ? when(t.user_created_at) : '—'}) · آخر دخول: {t.user_last_sign_in ? when(t.user_last_sign_in) : 'لم يسجّل دخول'}</p>}
    {!t.registered && <p className="subtle">{t.contact ? `«${t.contact}» مش مسجّل عندنا` : 'ما كتبش إيميل ولا اسم مستخدم'}</p>}
  </>

  const current = threads.find(t => t.id === sel)
  if (sel && current) return <section dir="rtl">
    <div className="admin-toolbar"><Button variant="outline" onClick={() => setSel(null)}>رجوع</Button><h2>{current.contact || 'زائر'}</h2></div>
    <Info t={current} />
    <div style={{ ...listStyle, maxHeight: '50vh' }}>
      {msgs.map(m => <div key={m.id} style={bubbleStyle(m.from_admin)}>{m.body}<div style={{ fontSize: 11, opacity: .6, marginTop: 4 }}>{when(m.created_at)}</div></div>)}
      <div ref={end} />
    </div>
    <form className="admin-toolbar" onSubmit={e => { e.preventDefault(); void reply() }}>
      <div className="search-field"><input value={text} maxLength={2000} placeholder="اكتب الرد…" onChange={e => setText(e.target.value)} /></div>
      <Button disabled={busy || !text.trim()}>إرسال الرد</Button>
      </form>
  </section>

  return <section dir="rtl">
    {threads.map(t => <div className="admin-content-row" key={t.id}>
      <Headset />
      <div><b>{t.contact || 'زائر بدون بيانات'}</b><Info t={t} /><p className="subtle">أول رسالة: {when(t.created_at)} · آخر رسالة: {when(t.last_message_at)}</p></div>
      <Button variant="outline" onClick={() => setSel(t.id)}>فتح</Button>
    </div>)}
    {!threads.length && <p className="subtle">لا توجد رسائل من زوّار حتى الآن.</p>}
  </section>
}

/** Admin panel > الدعم: registered users + visitors from the login screen. */
export function AdminSupport() {
  const [tab, setTab] = useState<'users' | 'guests'>('users')
  return <section dir="rtl">
    <div className="filter-bar">
      <Button variant="ghost" className={tab === 'users' ? 'selected' : ''} onClick={() => setTab('users')}>المسجّلين</Button>
      <Button variant="ghost" className={tab === 'guests' ? 'selected' : ''} onClick={() => setTab('guests')}>الزوّار (من شاشة الدخول)</Button>
    </div>
    {tab === 'users' ? <AdminSupportUsers /> : <AdminSupportGuests />}
  </section>
}

/** Admin panel > إشعارات عامة: send a message (text + image / video / file) from the verified FLUX account to everyone or chosen users. */
export function AdminBroadcast() {
  const [text, setText] = useState(''); const [mode, setMode] = useState<'all' | 'pick'>('all')
  const [users, setUsers] = useState<Person[]>([]); const [q, setQ] = useState(''); const [picked, setPicked] = useState<string[]>([])
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false)
  const pickRef = useRef<HTMLInputElement>(null)
  const [hist, setHist] = useState<{ id: string; body: string; audience: string[] | null; created_at: string; media_kind?: string | null }[]>([])

  const loadHist = useCallback(async () => {
    let r = await db.from('broadcasts').select('id,body,audience,created_at,media_kind').order('created_at', { ascending: false }).limit(15)
    if (r.error) r = await db.from('broadcasts').select('id,body,audience,created_at').order('created_at', { ascending: false }).limit(15)
    setHist(r.data ?? [])
  }, [])
  useEffect(() => { void loadHist() }, [loadHist])
  useEffect(() => {
    if (mode !== 'pick' || users.length) return
    void db.from('profiles').select('id,username,display_name').order('display_name', { ascending: true }).limit(1000)
      .then((r: { data: Person[] | null }) => setUsers(r.data ?? []))
  }, [mode, users.length])

  const shown = users.filter(u => { const s = q.trim().toLowerCase(); return !s || (u.display_name ?? '').toLowerCase().includes(s) || u.username.toLowerCase().includes(s) })
  const flip = (id: string) => setPicked(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id])

  async function send() {
    const body = text.trim()
    if ((!body && !file) || busy) return
    if (mode === 'pick' && !picked.length) { toast.error('اختار شخص واحد على الأقل'); return }
    if (file && file.size > 50 * 1024 * 1024) { toast.error('الملف أكبر من 50 ميغابايت'); return }
    setBusy(true)
    try {
      let m_path: string | null = null; let m_kind: string | null = null; let m_name: string | null = null
      if (file) {
        const uid = (await supabase.auth.getUser()).data.user?.id ?? 'admin'
        const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-60)
        const path = `${uid}/${crypto.randomUUID()}-${safe}`
        const up = await supabase.storage.from('announcements').upload(path, file, { ...(file.type ? { contentType: file.type } : {}) })
                                                                       
        if (up.error) { toast.error(`فشل رفع الملف: ${up.error.message}`); return }
        m_path = path; m_name = file.name
        m_kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file'
      }
      const r = await db.rpc('flux_admin_broadcast', { body_text: body, audience_ids: mode === 'all' ? null : picked, m_path, m_kind, m_name })
      if (r.error) { toast.error(r.error.message || 'تعذر الإرسال'); return }
      void notifyStaff({ data: { kind: 'broadcast', body: (body || (m_kind === 'image' ? '📷 صورة' : m_kind === 'video' ? '🎬 فيديو' : '📎 مرفق')).slice(0, 300), ...(mode === 'all' ? {} : { to: picked }) } }).catch(() => undefined)
      toast.success(mode === 'all' ? 'اتبعتت لكل المستخدمين' : `اتبعتت لـ ${picked.length}`)
      setText(''); setPicked([]); setQ(''); setFile(null); void loadHist()
    } finally { setBusy(false) }
  }

  return <div dir="rtl">
    <div className="broadcast-form">
      <Bell /><h2>رسالة من FLUX ✔</h2>
      <p className="subtle">بتوصل كشات «FLUX» للقراءة فقط، من غير ما المستلم يقدر يرد.</p>
      <label className="field">نص الرسالة<textarea value={text} maxLength={2000} onChange={e => setText(e.target.value)} placeholder="اكتب الرسالة…" /></label>
      <div className="filter-bar">
        <Button type="button" variant="outline" onClick={() => pickRef.current?.click()}><Paperclip size={15} /> {file ? 'تغيير الملف' : 'إرفاق صورة أو فيديو أو ملف'}</Button>
        {file && <span className="pill">{file.name} <button type="button" aria-label="إزالة" onClick={() => setFile(null)}><X size={12} /></button></span>}
      </div>
      <input ref={pickRef} hidden type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" onChange={e => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} />
      <div className="filter-bar">
        <Button type="button" variant="ghost" className={mode === 'all' ? 'selected' : ''} onClick={() => setMode('all')}>كل المستخدمين</Button>
        <Button type="button" variant="ghost" className={mode === 'pick' ? 'selected' : ''} onClick={() => setMode('pick')}>أشخاص محددين</Button>
      </div>
      {mode === 'pick' && <>
        <div className="search-field"><input placeholder="ابحث في المستخدمين" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="filter-bar">
          <Button type="button" variant="outline" size="sm" onClick={() => setPicked(p => [...new Set([...p, ...shown.map(u => u.id)])])}>تحديد الكل ({shown.length})</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setPicked([])}>إلغاء التحديد</Button>
          <span className="subtle">المحدد: {picked.length}</span>
        </div>
        <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {shown.map(u => <button type="button" key={u.id} className="admin-content-row" onClick={() => flip(u.id)} style={{ textAlign: 'start', cursor: 'pointer' }}>
            <span style={{ width: 22 }}>{picked.includes(u.id) ? <Check size={18} /> : null}</span>
            <div><b>{label(u)}</b></div>
          </button>)}
          {!shown.length && <p className="subtle">لا يوجد مستخدمين.</p>}
        </div>
      </>}
      <Button disabled={busy || (!text.trim() && !file) || (mode === 'pick' && !picked.length)} onClick={() => void send()}>
        {busy ? 'جاري الإرسال…' : mode === 'all' ? 'إرسال لكل المستخدمين' : `إرسال لـ ${picked.length} شخص`}
      </Button>
    </div>
    <h3>آخر الرسائل المرسلة</h3>
    {hist.map(h => <div key={h.id}>
      <div className="admin-content-row">
      <Bell /><div><b>{h.body ? h.body.slice(0, 80) : (h.media_kind === 'image' ? '📷 صورة' : h.media_kind === 'video' ? '🎬 فيديو' : '📎 ملف')}</b><p className="subtle">{h.audience && h.audience.length ? `${h.audience.length} شخص` : 'الكل'} · {when(h.created_at)}</p></div>
    </div>
      <BroadcastReaders b={h} />
    </div>)}
  </div>
}

type AiRow = { id: string; user_id: string | null; mode: string; question: string | null; answer: string | null; status: string; error: string | null; created_at: string }
const MODE_AR: Record<string, string> = { summary: 'تلخيص', reply: 'اقتراح رد', translate: 'ترجمة', ask: 'سؤال' }

/** Admin panel > الذكاء الاصطناعي: who used FLUX AI, what it answered, and errors. */
export function AdminAi({ rows, names }: { rows: AiRow[]; names: Record<string, string> }) {
  const [errorsOnly, setErrorsOnly] = useState(false)
  const shown = rows.filter(r => !errorsOnly || r.status !== 'ok')
  const users = new Set(rows.map(r => r.user_id)).size
  const errors = rows.filter(r => r.status !== 'ok').length
  return <section dir="rtl">
    <div className="metrics-grid">
      <div className="metric"><p>إجمالي الاستخدام</p><strong>{rows.length}</strong></div>
      <div className="metric"><p>مستخدمين مختلفين</p><strong>{users}</strong></div>
      <div className="metric"><p>أخطاء</p><strong style={errors ? { color: '#e5484d' } : undefined}>{errors}</strong></div>
    </div>
    <div className="filter-bar">
      <Button type="button" variant="ghost" className={!errorsOnly ? 'selected' : ''} onClick={() => setErrorsOnly(false)}>الكل</Button>
      <Button type="button" variant="ghost" className={errorsOnly ? 'selected' : ''} onClick={() => setErrorsOnly(true)}>الأخطاء فقط</Button>
    </div>
    {shown.map(r => <div className="admin-content-row" key={r.id} style={{ alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{r.user_id ? (names[r.user_id] ?? 'مستخدم') : 'مجهول'} · {MODE_AR[r.mode] ?? r.mode}</b>
        <span className="subtle" style={{ marginInlineStart: 8 }}>{when(r.created_at)}</span>
        <span style={{ marginInlineStart: 8, color: r.status === 'ok' ? '#2fa36b' : '#e5484d' }}>{r.status === 'ok' ? 'نجح' : 'خطأ'}</span>
        {r.question && <p className="subtle" style={{ margin: '4px 0', wordBreak: 'break-word' }}>السؤال: {r.question}</p>}
        {r.answer && <p style={{ margin: '4px 0', wordBreak: 'break-word' }}>الرد: {r.answer}</p>}
        {r.error && <p style={{ margin: '4px 0', color: '#e5484d', wordBreak: 'break-word' }}>الخطأ: {r.error}</p>}
      </div>
    </div>)}
    {!shown.length && <p className="subtle">لا توجد سجلات.</p>}
  </section>
}


/** Main admin only: switch the premium "deleted messages" section on/off per account (everybody else sees "coming soon"). */
export function AdminPremium() {
  const [users, setUsers] = useState<{ id: string; username: string; display_name: string | null }[] | null>(null)
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = () => { adminDeletedFeatureList().then(r => { setUsers(r.users); setErr('') }).catch(e => { setUsers([]); setErr(e instanceof Error ? e.message : 'حصل خطأ') }) }
  useEffect(() => { load() }, [])
  async function set(username: string, enabled: boolean) {
    if (!username.trim() || busy) return
    setBusy(true)
    try { await adminSetDeletedFeature({ data: { username, enabled } }); toast.success(enabled ? 'اتفعّلت الميزة للحساب' : 'اتقفلت الميزة للحساب'); setHandle(''); load() } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') } finally { setBusy(false) }
  }
  return <>
    <h2>الرسائل المحذوفة · Premium</h2>
    <p className="subtle">الميزة دي مفعّلة عندك إنت بس. فعّلها لحساب معيّن بكتابة اسم المستخدم، وباقي الحسابات بيشوفوا «قريباً».</p>
    {err && <p role="alert" style={{ color: '#e5484d' }}>{err}</p>}
    <form className="admin-toolbar" style={{ flexWrap: 'wrap', gap: 8 }} onSubmit={e => { e.preventDefault(); void set(handle, true) }}>
      <input dir="ltr" className="field" placeholder="@username" value={handle} maxLength={64} onChange={e => setHandle(e.target.value)} />
      <button type="submit" className="fx-primary" disabled={busy || !handle.trim()}>تفعيل</button>
    </form>
    {users === null ? <p className="subtle">جارٍ التحميل…</p> : !users.length ? <p className="subtle">مفيش حسابات مفعّل ليها الميزة.</p>
      : users.map(u => <div className="admin-content-row" key={u.id}><div><b>{u.display_name || u.username}</b><p className="subtle" dir="ltr">@{u.username}</p></div><button type="button" className="fx-chip" disabled={busy} onClick={() => void set(u.username, false)}>إيقاف</button></div>)}
  </>
}
