import { useCallback, useEffect, useRef, useState } from 'react'
import { useServerFn } from '@tanstack/react-start'
import { Search, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { adminVerify } from '@/lib/flux/admin.functions'
import { supabase } from '@/integrations/supabase/client'
import { VerifiedBadge } from './verified'
import { FxLoading, FxSwitch } from './fx-ui'

type Row = { id: string; username?: string; display_name?: string | null; public_id?: string | null; title?: string | null; kind?: string; verified?: boolean }
type Res = { users: Row[]; groups: Row[] }
type Req = { id: string; user_id: string; kind: 'account' | 'room'; subject: string | null; reason: string; link: string | null; created_at: string; name?: string }
const kindLabel = (k?: string) => k === 'community' ? 'مجتمع' : k === 'channel' ? 'قناة' : 'جروب'

/** Main admin: verify (blue badge) any person, group, channel or community. Search by name, @username or ID. */
export function VerifyPanel() {
  const call = useServerFn(adminVerify)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Res | null>(null)
  const [done, setDone] = useState<Res | null>(null)
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(false)
  const [all, setAll] = useState<Row[] | null>(null)
  const [gq, setGq] = useState('')
  const [err, setErr] = useState('')
  const seq = useRef(0)
  const [reqs, setReqs] = useState<Req[]>([])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dbx = supabase as any
  const loadReqs = useCallback(async () => {
    const r = await dbx.from('verification_requests').select('id,user_id,kind,subject,reason,link,created_at').eq('status', 'pending').order('created_at', { ascending: true }).limit(50)
    if (r.error) return
    const list = (r.data ?? []) as Req[]
    const ids = [...new Set(list.map(x => x.user_id))]
    if (ids.length) { const p = await supabase.from('profiles').select('id,username,display_name').in('id', ids); const m = new Map((p.data ?? []).map(x => [x.id, `${x.display_name || x.username} (@${x.username})`])); list.forEach(x => { x.name = m.get(x.user_id) ?? 'مستخدم' }) }
    setReqs(list)
  }, [dbx])
  useEffect(() => { void loadReqs() }, [loadReqs])

  const loadList = useCallback(async () => {
    try { setDone(await call({ data: { action: 'list' } }) as Res); setErr('') } catch (e) { setErr(e instanceof Error ? e.message : 'حصل خطأ') }
  }, [call])
  useEffect(() => { void loadList() }, [loadList])

  useEffect(() => {
    const t = window.setTimeout(async () => {
      if (q.trim().length < 2) { setFound(null); return }
      const my = ++seq.current; setBusy(true)
      try { const r = await call({ data: { action: 'search', q } }) as Res; if (my === seq.current) setFound(r) } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') }
      if (my === seq.current) setBusy(false)
    }, 350)
    return () => window.clearTimeout(t)
  }, [q, call])

  async function toggleGroups() {
    if (shown) { setShown(false); return }
    setShown(true)
    if (all) return
    try { const r = await call({ data: { action: 'groups' } }) as Res; setAll(r.groups) } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ'); setShown(false) }
  }

  async function set(kind: 'user' | 'conversation', id: string, value: boolean) {
    try {
      await call({ data: { action: 'set', kind, id, value } })
      toast.success(value ? 'اتوثّق ✔' : 'اتشالت علامة التوثيق')
      const flip = (rows: Row[]) => rows.map(r => r.id === id ? { ...r, verified: value } : r)
      setFound(f => f && { users: flip(f.users), groups: flip(f.groups) })
      setAll(a => a && flip(a))
      void loadList()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') }
  }

  async function decide(r: Req, ok: boolean) {
    const note = ok ? null : window.prompt('سبب الرفض (يظهر للمستخدم، اختياري)', '')
    if (!ok && note === null) return
    try {
      if (ok && r.kind === 'account') await call({ data: { action: 'set', kind: 'user', id: r.user_id, value: true } })
      const u = await dbx.from('verification_requests').update({ status: ok ? 'approved' : 'rejected', admin_note: note || null, decided_at: new Date().toISOString() }).eq('id', r.id)
      if (u.error) throw new Error(u.error.message)
      toast.success(ok ? (r.kind === 'account' ? 'اتوثّق الحساب ✔' : 'اتقبل الطلب. وثّق الروم من البحث تحت') : 'اترفض الطلب')
      void loadReqs(); void loadList()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') }
  }
  const person = (r: Row) => <div key={r.id} className="admin-table-row" style={{ alignItems: 'center', gap: 12 }}>
    <span style={{ flex: 1, minWidth: 0 }}><b>{r.display_name || r.username}</b> {r.verified && <VerifiedBadge size={16} />}<br /><small dir="ltr">@{r.username}{r.public_id ? ` · ${r.public_id}` : ''}</small></span>
    <FxSwitch on={!!r.verified} label="توثيق" onChange={v => void set('user', r.id, v)} />
  </div>
  const group = (r: Row) => <div key={r.id} className="admin-table-row" style={{ alignItems: 'center', gap: 12 }}>
    <span style={{ flex: 1, minWidth: 0 }}><b>{r.title || 'بدون اسم'}</b> {r.verified && <VerifiedBadge size={16} />}<br /><small>{kindLabel(r.kind)}</small></span>
    <FxSwitch on={!!r.verified} label="توثيق" onChange={v => void set('conversation', r.id, v)} />
  </div>

  return <div className="admin-two-col" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
    <div className="admin-caption"><ShieldCheck size={18} /> التوثيق: العلامة الزرقاء بتظهر جنب الاسم في كل حتة. محدش يقدر يكتبها بنفسه، وإنت بس اللي بتدّيها.</div>
    {err && <div className="admin-caption" style={{ color: '#ef4444' }}>{err}</div>}
    <div>
      <div className="admin-caption">طلبات التوثيق ({reqs.length})</div>
      {reqs.length === 0 && <small>مفيش طلبات جديدة.</small>}
      {reqs.map(r => <div key={r.id} className="admin-table-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
        <span><b>{r.kind === 'account' ? 'توثيق حساب' : `توثيق روم: ${r.subject ?? ''}`}</b> · {r.name}<br /><small>{new Date(r.created_at).toLocaleString('ar')}</small></span>
        <p className="subtle">{r.reason}</p>
        {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" style={{ fontSize: 12 }}>{r.link}</a>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="fx-primary" onClick={() => void decide(r, true)}>قبول</button><button type="button" className="fx-chip" onClick={() => void decide(r, false)}>رفض</button></div>
      </div>)}
    </div>
    <div className="admin-toolbar"><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث عن شخص: الاسم أو @username أو المعرّف" style={{ flex: 1, background: 'transparent', border: 0, color: 'inherit', outline: 'none' }} /></div>
    {busy && <FxLoading text="" size={30} />}
    {found && <div className="admin-table">
      {found.users.length === 0 && <small>مفيش نتيجة.</small>}
      {found.users.map(person)}
    </div>}
    <div>
      <div className="admin-toolbar" style={{ justifyContent: 'space-between' }}>
        <span className="admin-caption" style={{ margin: 0 }}>المجتمعات والجروبات والقنوات</span>
        <button type="button" className="fx-chip" onClick={() => void toggleGroups()}>{shown ? 'إخفاء' : 'إظهار'}</button>
      </div>
      {shown && !all && <FxLoading />}
      {shown && all && <>
        <div className="admin-toolbar"><Search size={16} /><input value={gq} onChange={e => setGq(e.target.value)} placeholder="فلتر بالاسم (اختياري)" style={{ flex: 1, background: 'transparent', border: 0, color: 'inherit', outline: 'none' }} /></div>
        <div className="admin-table">
          {all.filter(r => !gq.trim() || (r.title ?? '').toLowerCase().includes(gq.trim().toLowerCase())).map(group)}
          {all.length === 0 && <small>مفيش مجتمعات لسه.</small>}
        </div>
      </>}
    </div>
    <div>
      <div className="admin-caption">الموثّقين حالياً</div>
      {!done && !err && <FxLoading />}
      {done && <div className="admin-table">
        {done.users.length + done.groups.length === 0 && <small>لسه ما وثّقتش أي حد.</small>}
        {done.users.map(person)}{done.groups.map(group)}
      </div>}
    </div>
  </div>
}
