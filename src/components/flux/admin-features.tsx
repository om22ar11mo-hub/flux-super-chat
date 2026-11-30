import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Clock, Crown, Infinity as InfIcon, Search, Sparkles, Trash2, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  adminDecideFeatureRequest, adminFeatureSearch, adminFeaturesState, adminGrantFeatures, adminRevokeFeatures, adminSetFeatureFree, adminSetScopes,
  type CatalogRow, type FoundUser, type GrantRow, type RequestRow, type StaffRow, type Unit,
} from '@/lib/flux/features.functions'
import { Avatar } from './primitives'
import { FxLoading, FxSwitch } from './fx-ui'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'حصل خطأ')
const UNITS: { id: Unit; label: string }[] = [{ id: 'forever', label: 'دايم' }, { id: 'hours', label: 'ساعات' }, { id: 'days', label: 'أيام' }, { id: 'months', label: 'شهور' }, { id: 'years', label: 'سنين' }]
const PRESETS: { label: string; unit: Unit; amount: number }[] = [
  { label: 'يوم', unit: 'days', amount: 1 }, { label: 'يومين', unit: 'days', amount: 2 }, { label: 'أسبوع', unit: 'days', amount: 7 }, { label: 'شهر', unit: 'months', amount: 1 },
  { label: 'سنة', unit: 'years', amount: 1 }, { label: '10 سنين', unit: 'years', amount: 10 }, { label: '1000 سنة', unit: 'years', amount: 1000 }, { label: 'دايم', unit: 'forever', amount: 1 },
]
const SCOPES = [{ id: 'all', label: 'كل حاجة' }, { id: 'report', label: 'البلاغات' }, { id: 'request', label: 'الطلبات والبريميوم' }, { id: 'support', label: 'الدعم' }]

function endDate(unit: Unit, amount: number): Date | null {
  if (unit === 'forever') return null
  const d = new Date()
  if (unit === 'hours') d.setTime(d.getTime() + amount * 3600e3)
  else if (unit === 'days') d.setTime(d.getTime() + amount * 86400e3)
  else if (unit === 'months') d.setMonth(d.getMonth() + amount)
  else d.setFullYear(d.getFullYear() + amount)
  return Number.isNaN(d.getTime()) || d.getFullYear() > 9000 ? null : d
}
const fmtDate = (d: Date) => d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' })
function left(iso: string | null): string {
  if (!iso) return 'دايم'
  const ms = Date.parse(iso) - Date.now()
  if (ms <= 0) return 'خلصت'
  const h = ms / 3600e3
  if (h < 48) return `باقي ${Math.max(1, Math.round(h))} ساعة`
  const d = h / 24
  if (d < 90) return `باقي ${Math.round(d)} يوم`
  if (d < 730) return `باقي ${Math.round(d / 30)} شهر`
  return `باقي ${Math.round(d / 365)} سنة`
}

/** Duration chooser: quick presets + unit + number, with the end date shown so nothing is a surprise. */
export function DurationPicker({ unit, amount, onChange }: { unit: Unit; amount: number; onChange: (unit: Unit, amount: number) => void }) {
  const end = endDate(unit, amount)
  return <div className="fx-dur">
    <div className="fx-chips">{PRESETS.map(p => <button type="button" key={p.label} className={`fx-chip2 ${p.unit === unit && (p.unit === 'forever' || p.amount === amount) ? 'on' : ''}`} onClick={() => onChange(p.unit, p.amount)}>{p.label}</button>)}</div>
    <div className="fx-dur-row">
      <div className="fx-seg" role="radiogroup" aria-label="وحدة المدة">{UNITS.map(u => <button type="button" role="radio" aria-checked={unit === u.id} key={u.id} className={unit === u.id ? 'on' : ''} onClick={() => onChange(u.id, amount)}>{u.label}</button>)}</div>
      {unit !== 'forever' && <input dir="ltr" className="fx-num" inputMode="numeric" value={amount} aria-label="العدد" onChange={e => { const n = Number(e.target.value.replace(/\D/g, '')); onChange(unit, Math.min(100000, Math.max(1, n || 1))) }} />}
    </div>
    <p className="subtle"><Clock size={13} style={{ verticalAlign: -2 }} /> {end ? `هتنتهي يوم ${fmtDate(end)}` : 'من غير تاريخ انتهاء'}</p>
  </div>
}

/** Search box that answers from the very first letter and shows full names as you keep typing. Selected people become chips (up to 30). */
function UserPicker({ picked, onPick, onRemove }: { picked: FoundUser[]; onPick: (u: FoundUser) => void; onRemove: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<FoundUser[]>([])
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    if (!q.trim()) { setRows([]); setBusy(false); return }
    const my = ++seq.current
    setBusy(true)
    const t = window.setTimeout(() => {
      adminFeatureSearch({ data: { q } }).then(r => { if (my === seq.current) { setRows(r.users); setBusy(false) } }).catch(e => { if (my === seq.current) { setBusy(false); toast.error(msg(e)) } })
    }, 160)
    return () => window.clearTimeout(t)
  }, [q])
  const ids = new Set(picked.map(p => p.id))
  return <div className="fx-pick">
    {picked.length > 0 && <div className="fx-chips">{picked.map(u => <span key={u.id} className="fx-who"><Avatar name={u.display_name || u.username} small color={u.username.charCodeAt(0)} /><b>{u.display_name || u.username}</b><button type="button" aria-label="شيل" onClick={() => onRemove(u.id)}><X size={14} /></button></span>)}</div>}
    <div className="fx-pick-box">
      <Search size={17} />
      <input value={q} placeholder="اكتب أول حرف من الاسم أو @username…" aria-label="بحث عن مستخدم" onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true) }} />
      {busy && <FxLoading text="" size={18} />}
    </div>
    {open && q.trim() && <div className="fx-pick-list" role="listbox">
      {rows.map(u => <button type="button" role="option" aria-selected={ids.has(u.id)} key={u.id} disabled={ids.has(u.id)} onClick={() => { onPick(u); setQ(''); setRows([]) }}>
        <Avatar name={u.display_name || u.username} small color={u.username.charCodeAt(0)} />
        <span><b>{u.display_name || u.username}</b><small dir="ltr">@{u.username}{u.public_id ? ` · ${u.public_id}` : ''}</small></span>
        {u.features.length > 0 && <em>{u.features.length} ميزة</em>}
        {ids.has(u.id) ? <Check size={16} /> : <UserPlus size={16} />}
      </button>)}
      {!rows.length && !busy && <p className="subtle" style={{ padding: 12 }}>مفيش حد بالاسم ده</p>}
    </div>}
  </div>
}

/** Main admin page: timed features, free/paid switches, requests, who has what, and which admin gets which notifications. */
export function AdminFeatures() {
  const [state, setState] = useState<{ catalog: CatalogRow[]; grants: GrantRow[]; requests: RequestRow[]; staff: StaffRow[] } | null>(null)
  const [err, setErr] = useState('')
  const [picked, setPicked] = useState<FoundUser[]>([])
  const [sel, setSel] = useState<string[]>([])
  const [allFeat, setAllFeat] = useState(false)
  const [unit, setUnit] = useState<Unit>('months')
  const [amount, setAmount] = useState(1)
  const [busy, setBusy] = useState(false)
  const [rq, setRq] = useState<{ unit: Unit; amount: number }>({ unit: 'months', amount: 1 })

  const load = useCallback(() => { adminFeaturesState().then(s => { setState(s); setErr('') }).catch(e => setErr(msg(e))) }, [])
  useEffect(() => { load() }, [load])
  const label = useMemo(() => new Map((state?.catalog ?? []).map(c => [c.key, c.label])), [state])

  async function grant() {
    if (busy) return
    if (!picked.length) { toast.error('اختار شخص واحد على الأقل'); return }
    if (!allFeat && !sel.length) { toast.error('اختار ميزة أو فعّل "كل المميزات"'); return }
    setBusy(true)
    try {
      const r = await adminGrantFeatures({ data: { userIds: picked.map(p => p.id), features: allFeat ? ['all'] : sel, all: allFeat, unit, amount } })
      toast.success(`اتفعّل ${r.features} ميزة لـ ${r.people} ${r.people === 1 ? 'شخص' : 'أشخاص'}${r.until ? '' : ' (دايم)'}`)
      setPicked([]); setSel([]); setAllFeat(false); load()
    } catch (e) { toast.error(msg(e)) } finally { setBusy(false) }
  }
  async function setFree(key: string, free: boolean) {
    setState(s => s && { ...s, catalog: s.catalog.map(c => c.key === key ? { ...c, is_free: free } : c) })
    try { await adminSetFeatureFree({ data: { key, free } }); toast.success(free ? 'بقت مجانية للكل' : 'بقت مدفوعة (اللي معاه ميزة بس يستخدمها)') } catch (e) { toast.error(msg(e)); load() }
  }
  async function revoke(userId: string, features?: string[]) {
    if (!window.confirm('تشيل الميزة دي؟')) return
    try { await adminRevokeFeatures({ data: { userId, ...(features ? { features } : {}) } }); toast.success('اتشالت'); load() } catch (e) { toast.error(msg(e)) }
  }
  async function decide(id: string, approve: boolean) {
    try { await adminDecideFeatureRequest({ data: { id, approve, unit: rq.unit, amount: rq.amount } }); toast.success(approve ? 'اتفعّلت المميزات' : 'اترفض الطلب'); load() } catch (e) { toast.error(msg(e)) }
  }
  async function toggleScope(s: StaffRow, scope: string) {
    const has = s.scopes.includes(scope)
    const next = scope === 'all' ? (has ? [] : ['all']) : has ? s.scopes.filter(x => x !== scope) : [...s.scopes.filter(x => x !== 'all'), scope]
    setState(st => st && { ...st, staff: st.staff.map(x => x.user_id === s.user_id ? { ...x, scopes: next } : x) })
    try { await adminSetScopes({ data: { userId: s.user_id, scopes: next as ('all' | 'report' | 'request' | 'support')[] } }) } catch (e) { toast.error(msg(e)); load() }
  }

  if (err) return <p role="alert" className="fx-card" style={{ color: '#e5484d' }}>{err}</p>
  if (!state) return <FxLoading text="بنحمّل المميزات…" />
  const byUser = new Map<string, GrantRow[]>()
  state.grants.forEach(g => byUser.set(g.user_id, [...(byUser.get(g.user_id) ?? []), g]))

  return <div className="fx-adm-page">
    <section className="fx-card fx-hero">
      <span className="fx-hero-ic"><Crown size={22} /></span>
      <div><h2>تفعيل المميزات بمدة</h2><p className="subtle">اختار الناس، اختار المميزات (واحدة أو كلها مرة واحدة)، وحدد المدة: يوم، شهر، 10 سنين، أو دايم. بتنتهي لوحدها.</p></div>
    </section>

    <section className="fx-card">
      <h3><span>1</span> مين؟</h3>
      <UserPicker picked={picked} onPick={u => setPicked(p => (p.length >= 30 ? p : [...p, u]))} onRemove={id => setPicked(p => p.filter(x => x.id !== id))} />
    </section>

    <section className="fx-card">
      <h3><span>2</span> إيه المميزات؟</h3>
      <div className="fx-switch-row"><span><b><Sparkles size={15} style={{ verticalAlign: -2 }} /> كل المميزات مرة واحدة</b><small>التوثيق والرسائل المحذوفة وكل اللي في القائمة (وأي ميزة تتضاف بعدين)</small></span><FxSwitch on={allFeat} label="كل المميزات" onChange={setAllFeat} /></div>
      {!allFeat && <div className="fx-chips">{state.catalog.map(c => <button type="button" key={c.key} className={`fx-chip2 ${sel.includes(c.key) ? 'on' : ''}`} onClick={() => setSel(s => s.includes(c.key) ? s.filter(x => x !== c.key) : [...s, c.key])}>{sel.includes(c.key) && <Check size={13} />} {c.label}</button>)}</div>}
    </section>

    <section className="fx-card">
      <h3><span>3</span> لمدة قد إيه؟</h3>
      <DurationPicker unit={unit} amount={amount} onChange={(u, a) => { setUnit(u); setAmount(a) }} />
      <button type="button" className="fx-primary fx-go" disabled={busy || !picked.length} onClick={() => void grant()}>{busy ? 'بنفعّل…' : `تفعيل ${picked.length ? `لـ ${picked.length}` : ''}`}</button>
    </section>

    <section className="fx-card">
      <h3>مجاني ولا مدفوع؟</h3>
      <p className="subtle">لو الميزة مجانية الكل بيستخدمها. لو قفلتها بتبقى مدفوعة: بتشتغل لمن عنده تفعيل بس، والباقي بيبعت طلب فيه كل المميزات.</p>
      {state.catalog.map(c => <div className="fx-switch-row" key={c.key}><span><b>{c.label}</b><small>{c.description}</small></span><span className="fx-free"><em className={c.is_free ? 'free' : 'paid'}>{c.is_free ? 'مجانية' : 'مدفوعة'}</em><FxSwitch on={c.is_free} label={c.label} onChange={v => void setFree(c.key, v)} /></span></div>)}
    </section>

    <section className="fx-card">
      <h3>طلبات التفعيل {state.requests.length > 0 && <b className="fx-count">{state.requests.length}</b>}</h3>
      {!state.requests.length ? <p className="subtle">مفيش طلبات دلوقتي.</p> : <>
        <p className="subtle">المدة اللي هتتفعل بيها عند القبول:</p>
        <DurationPicker unit={rq.unit} amount={rq.amount} onChange={(u, a) => setRq({ unit: u, amount: a })} />
        {state.requests.map(r => <div className="fx-row" key={r.id}>
          <span><b>{r.name}</b><small dir="ltr">@{r.username}</small><small>{r.features.map(f => label.get(f) ?? f).join(' · ')}</small>{r.note && <small>«{r.note}»</small>}</span>
          <span className="fx-acts"><button type="button" className="fx-primary" onClick={() => void decide(r.id, true)}>قبول</button><button type="button" className="fx-chip" onClick={() => void decide(r.id, false)}>رفض</button></span>
        </div>)}
      </>}
    </section>

    {(() => {
      const soon = state.grants.filter(g => g.expires_at && Date.parse(g.expires_at) - Date.now() < 7 * 86400e3 && Date.parse(g.expires_at) > Date.now()).sort((a, b) => Date.parse(a.expires_at!) - Date.parse(b.expires_at!))
      return soon.length ? <section className="fx-card">
        <h3><Clock size={17} /> بتنتهي قريبًا (خلال 7 أيام) <b className="fx-count">{soon.length}</b></h3>
        {soon.map(g => <div className="fx-row" key={g.id}><span><b>{g.name}</b><small>{label.get(g.feature) ?? g.feature}</small></span><span className="fx-tag">{left(g.expires_at)}</span></div>)}
      </section> : null
    })()}

    <section className="fx-card">
      <h3>مين معاه إيه</h3>
      {!byUser.size ? <p className="subtle">مفيش تفعيلات حالياً.</p> : [...byUser.entries()].map(([uid, list]) => <div className="fx-row" key={uid}>
        <span><b>{list[0]?.name}</b><small dir="ltr">@{list[0]?.username}</small>
          <span className="fx-chips">{list.map(g => <span key={g.id} className="fx-tag">{label.get(g.feature) ?? g.feature} · {g.expires_at ? left(g.expires_at) : <><InfIcon size={12} style={{ verticalAlign: -2 }} /> دايم</>}<button type="button" aria-label="شيل" onClick={() => void revoke(uid, [g.feature])}><X size={12} /></button></span>)}</span>
        </span>
        <button type="button" className="fx-chip" aria-label="شيل الكل" onClick={() => void revoke(uid)}><Trash2 size={14} /> الكل</button>
      </div>)}
    </section>

    <section className="fx-card">
      <h3>إشعارات فريق الإدارة</h3>
      <p className="subtle">المدير العام بيوصله كل حاجة. باقي الأدمنز اختار لكل واحد يوصله إيه (بلاغات بس، طلبات وبريميوم بس، دعم…). الإشعارات بتظهر في «إشعارات الإدارة» جوه التطبيق على حساب الأدمن.</p>
      {state.staff.map(s => <div className="fx-row" key={s.user_id}>
        <span><b>{s.name}</b><small dir="ltr">@{s.username}</small></span>
        {s.role === 'general_manager' ? <em className="fx-tag">مدير عام · كل حاجة</em> : <span className="fx-chips">{SCOPES.map(sc => <button type="button" key={sc.id} className={`fx-chip2 ${s.scopes.includes(sc.id) ? 'on' : ''}`} onClick={() => void toggleScope(s, sc.id)}>{sc.label}</button>)}</span>}
      </div>)}
    </section>
  </div>
}
