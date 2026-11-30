import { useCallback, useEffect, useState } from 'react'
import { BellRing, CheckCheck, Flag, Headset, Shield, Sparkles, X } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'

// admin_notifications and its functions come from migration v13 and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
export type AdminNote = { id: string; kind: 'report' | 'request' | 'support' | 'system'; title: string; body: string | null; ref: Record<string, string>; read_by: string[]; created_at: string }
const KIND: Record<AdminNote['kind'], { label: string; icon: typeof Flag; section: string }> = {
  report: { label: 'بلاغات', icon: Flag, section: 'reports' },
  request: { label: 'طلبات وبريميوم', icon: Sparkles, section: 'premium' },
  support: { label: 'دعم', icon: Headset, section: 'support' },
  system: { label: 'النظام', icon: Shield, section: 'overview' },
}
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000))
  if (m < 1) return 'دلوقتي'
  if (m < 60) return `من ${m} دقيقة`
  if (m < 1440) return `من ${Math.round(m / 60)} ساعة`
  return `من ${Math.round(m / 1440)} يوم`
}

/** Is this account part of the admin team (and which kinds of notifications does it get)? Notifications are filtered by the DATABASE, so a role never sees what it is not meant to. */
export function useAdminInbox(uid: string | undefined) {
  const [kinds, setKinds] = useState<string[]>([])
  const [unread, setUnread] = useState(0)
  const [last, setLast] = useState<AdminNote | null>(null)
  const refresh = useCallback(async () => {
    if (!uid) return
    const k = await db.rpc('flux_my_admin_kinds')
    if (k.error) { setKinds([]); return } // v13 SQL not installed
    const list = ((k.data ?? []) as string[])
    setKinds(list)
    if (!list.length) return
    const [u, l] = await Promise.all([db.rpc('flux_admin_unread'), db.from('admin_notifications').select('id,kind,title,body,ref,read_by,created_at').order('created_at', { ascending: false }).limit(1)])
    setUnread(Number(u.data ?? 0)); setLast(((l.data ?? []) as AdminNote[])[0] ?? null)
  }, [uid])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!uid || !kinds.length) return
    const ch = supabase.channel(`admin-inbox:${uid}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_notifications' }, () => void refresh()).subscribe()
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 60000)
    return () => { window.clearInterval(t); void supabase.removeChannel(ch) }
  }, [uid, kinds.length, refresh])
  return { isStaff: kinds.length > 0, kinds, unread, last, refresh }
}

/** The list itself: filter by kind, mark as read, open the matching admin section. */
export function AdminInboxList({ uid, onChanged }: { uid: string; onChanged?: () => void }) {
  const [rows, setRows] = useState<AdminNote[] | null>(null)
  const [kind, setKind] = useState<'all' | AdminNote['kind']>('all')
  const load = useCallback(async () => {
    const r = await db.from('admin_notifications').select('id,kind,title,body,ref,read_by,created_at').order('created_at', { ascending: false }).limit(100)
    setRows(r.error ? [] : ((r.data ?? []) as AdminNote[]))
  }, [])
  useEffect(() => { void load() }, [load])
  const shown = (rows ?? []).filter(r => kind === 'all' || r.kind === kind)
  const unreadIds = (rows ?? []).filter(r => !r.read_by.includes(uid)).map(r => r.id)
  async function markAll() { if (!unreadIds.length) return; await db.rpc('flux_admin_mark_read', { ids: unreadIds }); await load(); onChanged?.() }
  async function open(n: AdminNote) {
    if (!n.read_by.includes(uid)) { await db.rpc('flux_admin_mark_read', { ids: [n.id] }); onChanged?.() }
    const r = n.ref ?? {}
    const q = new URLSearchParams()
    if (r['report_id']) { q.set('section', 'reports'); q.set('rid', r['report_id']) }
    else if (r['verification_request_id']) { q.set('section', 'verify'); q.set('vid', r['verification_request_id']) }
    else if (r['feature_request_id']) { q.set('section', 'premium') }
    else if (r['user_id']) { q.set('section', 'users'); q.set('uid', r['user_id']) }
    else q.set('section', KIND[n.kind].section)
    window.location.assign(`/admin?${q.toString()}`)
  }
  const kindsHere = [...new Set((rows ?? []).map(r => r.kind))]
  return <div className="fx-inbox" dir="rtl">
    <div className="fx-chips" style={{ padding: '0 0 8px' }}>
      <button type="button" className={`fx-chip2 ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>الكل</button>
      {kindsHere.map(k => <button type="button" key={k} className={`fx-chip2 ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{KIND[k].label}</button>)}
      {unreadIds.length > 0 && <button type="button" className="fx-chip2" onClick={() => void markAll()}><CheckCheck size={14} /> قرأت الكل</button>}
    </div>
    {rows === null ? <p className="subtle">جارٍ التحميل…</p> : !shown.length ? <p className="subtle">مفيش إشعارات.</p> : shown.map(n => {
      const K = KIND[n.kind]; const isNew = !n.read_by.includes(uid)
      return <button type="button" key={n.id} className={`fx-note ${isNew ? 'new' : ''}`} onClick={() => void open(n)}>
        <span className="fx-note-ic"><K.icon size={18} /></span>
        <span className="fx-note-tx"><b>{n.title}</b>{n.body && <small>{n.body}</small>}<small>{K.label} · {ago(n.created_at)}</small></span>
        {isNew && <i aria-label="جديد" />}
      </button>
    })}
  </div>
}

/** Row in the chat list, only for the admin team: a private "chat" with the admin notifications. */
export function AdminInboxRow({ uid }: { uid: string }) {
  const { isStaff, unread, last, refresh } = useAdminInbox(uid)
  const [open, setOpen] = useState(false)
  if (!isStaff) return null
  return <>
    <button type="button" className="contact-row no-select" onClick={() => setOpen(true)}>
      <span className="flux-avatar avatar-0 saved-avatar"><BellRing /></span>
      <div className="contact-copy"><span className="contact-name">إشعارات الإدارة</span><span className="contact-excerpt">{last ? last.title : 'مفيش إشعارات جديدة'}</span></div>
      <div className="contact-meta">{unread > 0 ? <b>{unread}</b> : <CheckCheck size={14} />}</div>
    </button>
    {open && <div className="fx-sheet-bg" onClick={() => setOpen(false)}>
      <div className="fx-sheet-card" onClick={e => e.stopPropagation()} dir="rtl">
        <header><h3><BellRing size={18} /> إشعارات الإدارة</h3><button type="button" aria-label="إغلاق" onClick={() => setOpen(false)}><X size={18} /></button></header>
        <p className="subtle">بتوصلك هنا حاجات حسب مسؤوليتك بس.</p>
        <AdminInboxList uid={uid} onChanged={() => void refresh()} />
      </div>
    </div>}
  </>
}

/** The same list as a page of the admin panel (the person id is read from the session). */
export function AdminInboxPage() {
  const [uid, setUid] = useState('')
  useEffect(() => { void supabase.auth.getUser().then(r => setUid(r.data.user?.id ?? '')) }, [])
  return uid ? <AdminInboxList uid={uid} /> : <p className="subtle">جارٍ التحميل…</p>
}