import { useCallback, useEffect, useRef, useState } from 'react'
import { useServerFn } from '@tanstack/react-start'
import { Search, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { adminVerify } from '@/lib/flux/admin.functions'
import { VerifiedBadge } from './verified'
import { FxLoading, FxSwitch } from './fx-ui'

type Row = { id: string; username?: string; display_name?: string | null; public_id?: string | null; title?: string | null; kind?: string; verified?: boolean }
type Res = { users: Row[]; groups: Row[] }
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
