import { useCallback, useEffect, useRef, useState } from 'react'
import { Headset, Bell, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { bubbleStyle, listStyle, type SMsg } from './inbox'

// support_* tables and broadcasts.audience are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type Thread = { id: string; user_id: string; status: string; last_message_at: string }
type Person = { id: string; username: string; display_name: string }
const label = (p?: Person) => (p ? `${p.display_name || p.username} (@${p.username})` : 'مستخدم')
const when = (iso: string) => new Date(iso).toLocaleString('ar')

/** Admin panel > الدعم: list of users who wrote to support + reply box. */
export function AdminSupport() {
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

/** Admin panel > إشعارات عامة: send a message from the verified FLUX account to everyone or chosen users. */
export function AdminBroadcast() {
  const [text, setText] = useState(''); const [mode, setMode] = useState<'all' | 'pick'>('all')
  const [q, setQ] = useState(''); const [found, setFound] = useState<Person[]>([]); const [picked, setPicked] = useState<Person[]>([])
  const [busy, setBusy] = useState(false)
  const [hist, setHist] = useState<{ id: string; body: string; audience: string[] | null; created_at: string }[]>([])

  const loadHist = useCallback(async () => {
    const r = await db.from('broadcasts').select('id,body,audience,created_at').order('created_at', { ascending: false }).limit(15)
    setHist(r.data ?? [])
  }, [])
  useEffect(() => { void loadHist() }, [loadHist])

  useEffect(() => {
    const s = q.replace(/[,()%*]/g, '').trim()
    if (mode !== 'pick' || s.length < 2) { setFound([]); return }
    const t = window.setTimeout(() => {
      void db.from('profiles').select('id,username,display_name').or(`username.ilike.%${s}%,display_name.ilike.%${s}%`).limit(8)
        .then((r: { data: Person[] | null }) => setFound(r.data ?? []))
    }, 300)
    return () => window.clearTimeout(t)
  }, [q, mode])

  async function send() {
    const body = text.trim()
    if (!body || busy) return
    if (mode === 'pick' && !picked.length) { toast.error('اختار شخص واحد على الأقل'); return }
    setBusy(true)
    const r = await db.rpc('flux_admin_broadcast', { body_text: body, audience_ids: mode === 'all' ? null : picked.map(p => p.id) })
    setBusy(false)
    if (r.error) { toast.error(r.error.message || 'تعذر الإرسال'); return }
    toast.success(mode === 'all' ? 'اتبعتت لكل المستخدمين' : `اتبعتت لـ ${picked.length}`)
    setText(''); setPicked([]); setQ(''); void loadHist()
  }

  return <div dir="rtl">
    <div className="broadcast-form">
      <Bell /><h2>رسالة من FLUX ✔</h2>
      <p className="subtle">بتوصل كشات «FLUX» للقراءة فقط، من غير ما المستلم يقدر يرد.</p>
      <label className="field">نص الرسالة<textarea value={text} maxLength={2000} onChange={e => setText(e.target.value)} placeholder="اكتب الرسالة…" /></label>
      <div className="filter-bar">
        <Button type="button" variant="ghost" className={mode === 'all' ? 'selected' : ''} onClick={() => setMode('all')}>كل المستخدمين</Button>
        <Button type="button" variant="ghost" className={mode === 'pick' ? 'selected' : ''} onClick={() => setMode('pick')}>أشخاص محددين</Button>
      </div>
      {mode === 'pick' && <>
        <div className="search-field"><input placeholder="ابحث بالاسم أو @username" value={q} onChange={e => setQ(e.target.value)} /></div>
        {found.filter(f => !picked.some(p => p.id === f.id)).map(f => <Button type="button" key={f.id} variant="outline" size="sm" onClick={() => { setPicked(p => [...p, f]); setQ('') }}>+ {label(f)}</Button>)}
        {picked.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {picked.map(p => <span className="pill" key={p.id}>{label(p)} <button type="button" aria-label="إزالة" onClick={() => setPicked(x => x.filter(y => y.id !== p.id))}><X size={12} /></button></span>)}
        </div>}
      </>}
      <Button disabled={busy || !text.trim() || (mode === 'pick' && !picked.length)} onClick={() => void send()}>
        {mode === 'all' ? 'إرسال لكل المستخدمين' : `إرسال لـ ${picked.length} شخص`}
      </Button>
    </div>
    <h3>آخر الرسائل المرسلة</h3>
    {hist.map(h => <div className="admin-content-row" key={h.id}>
      <Bell /><div><b>{h.body.slice(0, 80)}</b><p className="subtle">{h.audience && h.audience.length ? `${h.audience.length} شخص` : 'الكل'} · {when(h.created_at)}</p></div>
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
