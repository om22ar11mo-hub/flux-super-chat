import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { ShieldCheck, UserRound, Trash2, Camera, Eye } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { parentRequest, parentConfirm, parentEnd } from '@/lib/flux/pairing.functions'
import { Sheet } from './overlays'
import { QrScanner } from './device-link'
import { ParentalViewer } from './parental-viewer'
import { qrSvg } from '@/lib/flux/qr'
import { myParentalViewLog, type ViewLogItem } from '@/lib/flux/parental-view.functions'

// parental_links is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
const msg = (e: unknown) => (e instanceof Error ? e.message : 'حصل خطأ، جرّب تاني')

type Link = { id: string; parent_id: string; child_id: string; initiated_by?: string | null; status: string; created_at: string; expires_at: string; end_requested_by?: string | null; end_requested_at?: string | null }
type Person = { id: string; username: string; display_name: string | null }
const nameOf = (p?: Person) => (p ? `${p.display_name || p.username} (@${p.username})` : 'مستخدم')

const PREFIX = 'flux-parental:'
const QrBox = memo(function QrBox({ text }: { text: string }) {
  const qr = useMemo(() => qrSvg(text, 'H'), [text])
  // the FLUX "F" sits in the middle (level H error correction keeps the code readable)
  return <div style={{ position: 'relative', width: 220, height: 220, borderRadius: 14, background: '#fff', padding: 6 }}>
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width="100%" height="100%" role="img" aria-label="QR الرقابة الأبوية" shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" />
    </svg>
    <div aria-hidden style={{ position: 'absolute', top: '50%', left: '50%', width: 46, height: 46, transform: 'translate(-50%,-50%)', borderRadius: 13, background: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 0 0 3px #fff' }}>
      <svg viewBox="0 0 48 48" width="38" height="38"><defs><linearGradient id="fxqr-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb45c" /><stop offset=".55" stopColor="#ff5f8f" /><stop offset="1" stopColor="#b44cff" /></linearGradient></defs>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#fxqr-g)" /><path d="M17.5 13.5h13.2v4.1h-8.5v4.2h7.1v4h-7.1v8.2h-4.7z" fill="#fff" /></svg>
    </div>
  </div>
})

/** For the child: who looked at my chats, and when. */
function ViewLog() {
  const [items, setItems] = useState<ViewLogItem[] | null>(null)
  useEffect(() => { let alive = true; myParentalViewLog().then(r => { if (alive) setItems(r.items) }).catch(() => { if (alive) setItems([]) }); return () => { alive = false } }, [])
  const kindAr = (k: ViewLogItem['kind']) => k === 'hidden' ? 'فتح محادثة مخفية' : k === 'chat' ? 'فتح محادثة' : 'تصفّح قائمة محادثاتك'
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <h4 style={{ margin: '8px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}><Eye size={16} /> سجل الشفافية: مين شاف محادثاتك</h4>
    {items === null ? <p className="subtle">جارٍ التحميل…</p> : !items.length ? <p className="subtle">ولي الأمر لسه ما فتحش محادثاتك.</p>
      : items.map(x => <div key={x.id} className="acct-line" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span style={{ flex: 1 }}><b>{x.parent}</b> · {kindAr(x.kind)}{x.chat ? ` «${x.chat}»` : ''}</span>
        <small className="subtle">{new Date(x.at).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</small>
      </div>)}
  </div>
}

/** Settings > الرقابة الأبوية. Either side can start: the starter sees a 30-second code + QR, the other side scans it or types it. */
export function ParentalPanel({ uid }: { uid: string }) {
  const [links, setLinks] = useState<Link[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({})
  const [role, setRole] = useState<'parent' | 'child'>('parent')
  const [ident, setIdent] = useState('')
  const [sent, setSent] = useState<{ id: string; code: string; expiresAt: string; ident: string; role: 'parent' | 'child' } | null>(null)
  const [showAs, setShowAs] = useState<'qr' | 'code' | null>(null)
  const [code, setCode] = useState('')
  const [scan, setScan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [viewing, setViewing] = useState<{ id: string; name: string } | null>(null)

  const load = useCallback(async () => {
    const r = await db.from('parental_links').select('id,parent_id,child_id,initiated_by,status,created_at,expires_at,end_requested_by,end_requested_at').or(`parent_id.eq.${uid},child_id.eq.${uid}`).in('status', ['pending', 'active']).order('created_at', { ascending: false }).limit(30)
    const rows = (r.data ?? []) as Link[]
    setLinks(rows)
    const ids = [...new Set(rows.flatMap(l => [l.parent_id, l.child_id]).filter(i => i !== uid))]
    if (ids.length) {
      const p = await supabase.from('profiles').select('id,username,display_name').in('id', ids)
      const m: Record<string, Person> = {}; ((p.data ?? []) as Person[]).forEach(x => { m[x.id] = x }); setPeople(m)
    }
  }, [uid])
  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 3000); return () => window.clearInterval(t) }, [load])
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 500); return () => window.clearInterval(t) }, [])

  // starter: once the other side confirmed, say so and clear the code
  useEffect(() => {
    if (sent && links.some(l => l.id === sent.id && l.status === 'active')) { toast.success('تم تفعيل الرقابة الأبوية'); setSent(null) }
  }, [links, sent])

  const left = sent ? Math.max(0, Math.ceil((new Date(sent.expiresAt).getTime() - now) / 1000)) : 0
  const expired = !!sent && left <= 0

  async function request(identifier = ident.trim(), as: 'parent' | 'child' = role) {
    if (!identifier || busy) return
    setBusy(true)
    try { const r = await parentRequest({ data: { identifier, as } }); setSent({ ...r, ident: identifier, role: as }); setShowAs(null); setIdent('') } catch (e) { toast.error(msg(e)) } finally { setBusy(false) }
  }
  async function confirm(c = code) {
    if (c.length !== 6 || busy) return
    setBusy(true)
    try { await parentConfirm({ data: { code: c } }); toast.success('تم ربط الحسابين'); setCode(''); void load() } catch (e) { toast.error(msg(e)) } finally { setBusy(false) }
  }
  async function end(id: string, ask: string, action?: 'request' | 'approve' | 'decline' | 'cancel') {
    if (ask && !window.confirm(ask)) return
    try {
      const r = await parentEnd({ data: { id, ...(action ? { action } : {}) } })
      if (r.state === 'requested') toast.success('اتبعت طلب الإنهاء. لازم الطرف التاني يوافق من جهازه')
      void load()
    } catch (e) { toast.error(msg(e)) }
  }
  const endFresh = (l: Link) => !!l.end_requested_by && !!l.end_requested_at && Date.now() - new Date(l.end_requested_at).getTime() < 24 * 3600_000
  /** Active link row: ending needs a yes from the other phone. */
  const linkRow = (l: Link, otherId: string, canView = false) => {
    const byMe = endFresh(l) && l.end_requested_by === uid
    const byOther = endFresh(l) && !!l.end_requested_by && l.end_requested_by !== uid
    return <div key={l.id} className="acct-line" style={{ flexWrap: 'wrap', gap: 8 }}>
      <span style={{ flex: 1 }}>{nameOf(people[otherId])}</span>
      {canView && !byOther && <button type="button" className="fx-chip" onClick={() => setViewing({ id: otherId, name: people[otherId]?.display_name || people[otherId]?.username || '' })}><Eye size={14} /> عرض المحادثات</button>}
      {byOther ? <>
        <small style={{ flexBasis: '100%', color: '#f59e0b' }}>⚠️ {nameOf(people[otherId])} طلب إنهاء الرقابة الأبوية</small>
        <button type="button" className="fx-primary" onClick={() => void end(l.id, 'توافق على إنهاء الرقابة الأبوية؟', 'approve')}>موافقة</button>
        <button type="button" className="fx-chip" onClick={() => void end(l.id, '', 'decline')}>رفض</button>
      </> : byMe ? <>
        <small style={{ flexBasis: '100%', opacity: .75 }}>⏳ في انتظار موافقة الطرف التاني من جهازه</small>
        <button type="button" className="fx-chip" onClick={() => void end(l.id, '', 'cancel')}>إلغاء الطلب</button>
      </> : <button type="button" aria-label="إنهاء الرقابة" onClick={() => void end(l.id, 'هتبعت طلب إنهاء الرقابة الأبوية، ولازم الطرف التاني يوافق من جهازه. متأكد؟', 'request')}><Trash2 size={15} /></button>}
    </div>
  }

  const live = links.filter(l => l.status === 'active' || new Date(l.expires_at).getTime() > now)
  // a request waiting for ME: somebody else started it (old rows without initiated_by were started by the parent)
  const incoming = live.filter(l => l.status === 'pending' && (l.initiated_by ?? l.parent_id) !== uid)
  const children = live.filter(l => l.parent_id === uid && l.status === 'active')
  const parents = live.filter(l => l.child_id === uid && l.status === 'active')
  const tab = (r: 'parent' | 'child', label: string) => <button type="button" className={role === r ? 'fx-primary' : 'fx-chip'} style={{ flex: 1 }} onClick={() => { setRole(r); setSent(null) }}>{label}</button>

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div style={{ display: 'flex', gap: 8 }}>{tab('parent', 'أنا ولي أمر')}{tab('child', 'أنا الابن')}</div>
    <p className="fx-vault-text">{role === 'parent'
      ? 'اكتب إيميل أو اسم مستخدم حساب ابنك. هيظهرله طلب على حسابه، وهو اللي بيمسح الـQR أو يكتب الكود.'
      : 'اكتب إيميل أو اسم مستخدم حساب ولي الأمر. هيظهرله طلب على حسابه، وهو اللي بيمسح الـQR أو يكتب الكود.'}</p>
    <div className="fx-pw"><input dir="ltr" placeholder={role === 'parent' ? 'إيميل أو @username الابن' : 'إيميل أو @username ولي الأمر'} value={ident} maxLength={255} onChange={e => setIdent(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void request() }} /></div>
    <button type="button" className="fx-primary wide" disabled={busy || !ident.trim()} onClick={() => void request()}><ShieldCheck size={16} /> إظهار الكود والـQR</button>

    {sent && <div style={{ padding: '12px', borderRadius: 14, background: 'rgba(127,127,127,.14)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      {expired ? <>
        <p className="fx-vault-text">الكود خلّص. اطلب كود جديد.</p>
        <button type="button" className="fx-primary" disabled={busy} onClick={() => void request(sent.ident, sent.role)}>كود جديد</button>
      </> : <>
        {!showAs ? <>
          <p className="fx-vault-text">الحساب موجود ✅ والطلب وصل للطرف التاني. اختار طريقة الربط:</p>
          <div style={{ display: 'flex', gap: 8, width: '100%' }}>
            <button type="button" className="fx-primary" style={{ flex: 1 }} onClick={() => setShowAs('qr')}>إظهار QR</button>
            <button type="button" className="fx-primary" style={{ flex: 1 }} onClick={() => setShowAs('code')}>إظهار الكود</button>
          </div>
        </> : <>
          <p className="fx-vault-text">{showAs === 'qr' ? 'خلّي الطرف التاني يفتح FLUX ويمسح الـQR بالكاميرا:' : 'خلّي الطرف التاني يكتب الكود ده:'}</p>
          {showAs === 'qr' ? <QrBox text={PREFIX + sent.code} /> : <div dir="ltr" style={{ fontSize: 40, fontWeight: 800, letterSpacing: 10 }}>{sent.code}</div>}
          <button type="button" className="fx-chip" onClick={() => setShowAs(showAs === 'qr' ? 'code' : 'qr')}>{showAs === 'qr' ? 'اعرض الكود بدل الـQR' : 'اعرض QR بدل الكود'}</button>
        </>}
        <div style={{ width: '100%', height: 6, borderRadius: 6, background: 'rgba(127,127,127,.25)', overflow: 'hidden' }}><div style={{ width: `${(left / 30) * 100}%`, height: '100%', background: left <= 8 ? '#e5484d' : '#34d399', transition: 'width .5s linear' }} /></div>
        <small className="subtle">صالح {left} ثانية.</small>
      </>}
      <button type="button" className="fx-chip" onClick={() => { void end(sent.id, ''); setSent(null) }}>إلغاء الطلب</button>
    </div>}

    {incoming.map(l => {
      const starter = (l.initiated_by ?? l.parent_id)
      const starterIsParent = starter === l.parent_id
      const lft = Math.max(0, Math.ceil((new Date(l.expires_at).getTime() - now) / 1000))
      return <div key={l.id} role="alert" style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.14)', border: '1px solid rgba(255,159,28,.4)' }}>
        <span className="pill" style={{ background: '#f59e0b', color: '#000' }}>{starterIsParent ? 'طلب رقابة أبوية' : 'طلب ربط ولي أمر'}</span>
        <b style={{ display: 'block', marginTop: 6 }}><UserRound size={15} style={{ verticalAlign: 'middle' }} /> {nameOf(people[starter])} {starterIsParent ? 'عايز يراقب حسابك' : 'عايز يضيفك كولي أمر له'}</b>
        <p className="fx-vault-text" style={{ margin: '4px 0' }}>لو تعرفه: امسح الـQR الظاهر على جهازه أو اكتب الكود (باقي {lft} ثانية). ⚠️ لو إنت ما طلبتش ده أو ما تعرفوش، اضغط «تجاهل». مفيش حد سليم هيطلب منك الكود في رسالة.</p>
        <div className="fx-pw"><input dir="ltr" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={e => { const v = e.target.value.replace(/\D/g, ''); setCode(v); if (v.length === 6) void confirm(v) }} /></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          <button type="button" className="fx-primary" onClick={() => setScan(true)}><Camera size={15} /> مسح QR بالكاميرا</button>
          <button type="button" className="fx-primary" disabled={busy || code.length !== 6} onClick={() => void confirm()}>تأكيد الكود</button>
          <button type="button" className="fx-chip" onClick={() => void end(l.id, '')}>تجاهل</button>
        </div>
      </div>
    })}
    {scan && <QrScanner hint="وجّه الكاميرا على الـQR الظاهر على جهاز الطرف التاني." onClose={() => setScan(false)} onResult={raw => {
      setScan(false)
      const c = raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : ''
      if (/^\d{6}$/.test(c)) void confirm(c); else toast.error('الـQR ده مش بتاع الرقابة الأبوية')
    }} />}

    {children.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>حسابات تحت إشرافك</h4>
      {children.map(l => linkRow(l, l.child_id, true))}</>}
    {parents.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>حسابك تحت إشراف</h4>
      {parents.map(l => linkRow(l, l.parent_id))}
      <p className="subtle">ولي الأمر يقدر يشوف محادثاتك للقراءة فقط، ومش بيقدر يبعت أو يعدّل باسمك. وكل مرة بيفتح فيها محادثاتك بتتسجّل تحت.</p>
      <ViewLog /></>}
    {viewing && <ParentalViewer childId={viewing.id} childName={viewing.name} onClose={() => setViewing(null)} />}
  </div>
}

/** Opened from the ⋮ menu on the login screen: the parent signs in to their own (existing) account first. */
export function ParentalLoginSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  async function go() {
    if (busy || !email.trim() || !pw) return
    setBusy(true); setErr('')
    const r = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw })
    setBusy(false)
    if (r.error) { setErr(/banned/i.test(r.error.message) ? 'الحساب ده محظور' : 'الإيميل أو كلمة المرور غير صحيحة'); return }
    onDone()
  }
  return <Sheet title="الرقابة الأبوية" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="fx-vault-text">سجّل دخول بحسابك إنت كولي أمر (الحساب لازم يكون موجود). بعدها هتدخل حساب ابنك بإيميله أو اسم المستخدم، وابنك هيوافق من حسابه.</p>
      <div className="fx-pw"><input dir="ltr" type="email" autoComplete="email" placeholder="إيميلك" value={email} onChange={e => setEmail(e.target.value)} /></div>
      <div className="fx-pw"><input dir="ltr" type="password" autoComplete="current-password" placeholder="كلمة المرور" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void go() }} /></div>
      {err && <p role="alert" style={{ color: '#e5484d' }}>{err}</p>}
      <button type="button" className="fx-primary wide" disabled={busy || !email.trim() || !pw} onClick={() => void go()}>{busy ? 'جارٍ…' : 'دخول وإكمال'}</button>
    </div>
  </Sheet>
}
