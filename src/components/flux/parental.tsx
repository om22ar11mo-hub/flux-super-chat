import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, UserRound, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { parentRequest, parentConfirm, parentEnd } from '@/lib/flux/pairing.functions'
import { Sheet } from './overlays'

// parental_links is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
const msg = (e: unknown) => (e instanceof Error ? e.message : 'حصل خطأ، جرّب تاني')

type Link = { id: string; parent_id: string; child_id: string; status: string; created_at: string; expires_at: string }
type Person = { id: string; username: string; display_name: string | null }
const nameOf = (p?: Person) => (p ? `${p.display_name || p.username} (@${p.username})` : 'مستخدم')

/** Settings > الرقابة الأبوية: the parent asks, the child confirms with a code shown on the parent's screen. */
export function ParentalPanel({ uid }: { uid: string }) {
  const [links, setLinks] = useState<Link[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({})
  const [ident, setIdent] = useState('')
  const [sent, setSent] = useState<{ id: string; code: string; expiresAt: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await db.from('parental_links').select('id,parent_id,child_id,status,created_at,expires_at').or(`parent_id.eq.${uid},child_id.eq.${uid}`).in('status', ['pending', 'active']).order('created_at', { ascending: false }).limit(50)
    const rows = ((r.data ?? []) as Link[]).filter(l => l.status === 'active' || new Date(l.expires_at).getTime() > Date.now())
    setLinks(rows)
    const ids = [...new Set(rows.flatMap(l => [l.parent_id, l.child_id]).filter(i => i !== uid))]
    if (ids.length) {
      const p = await supabase.from('profiles').select('id,username,display_name').in('id', ids)
      const m: Record<string, Person> = {}; ((p.data ?? []) as Person[]).forEach(x => { m[x.id] = x }); setPeople(m)
    }
  }, [uid])
  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 4000); return () => window.clearInterval(t) }, [load])

  // parent: once the child confirmed, say so and clear the code
  useEffect(() => {
    if (sent && links.some(l => l.id === sent.id && l.status === 'active')) { toast.success('تم تفعيل الرقابة الأبوية'); setSent(null) }
  }, [links, sent])

  async function request() {
    if (!ident.trim() || busy) return
    setBusy(true)
    try { setSent(await parentRequest({ data: { identifier: ident.trim() } })); setIdent('') } catch (e) { toast.error(msg(e)) } finally { setBusy(false) }
  }
  async function confirm() {
    if (code.length !== 6 || busy) return
    setBusy(true)
    try { await parentConfirm({ data: { code } }); toast.success('تم تفعيل الرقابة الأبوية على حسابك'); setCode(''); void load() } catch (e) { toast.error(msg(e)) } finally { setBusy(false) }
  }
  async function end(id: string, ask: string) {
    if (ask && !window.confirm(ask)) return
    try { await parentEnd({ data: { id } }); void load() } catch (e) { toast.error(msg(e)) }
  }

  const incoming = links.filter(l => l.child_id === uid && l.status === 'pending')
  const children = links.filter(l => l.parent_id === uid && l.status === 'active')
  const parents = links.filter(l => l.child_id === uid && l.status === 'active')

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <p className="fx-vault-text">لو إنت ولي أمر: اكتب إيميل أو اسم مستخدم حساب ابنك (لازم يكون موجود). هيوصله طلب على حسابه، وهو اللي بيأكّد.</p>
    <div className="fx-pw"><input dir="ltr" placeholder="إيميل أو @username الابن" value={ident} maxLength={255} onChange={e => setIdent(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void request() }} /></div>
    <button type="button" className="fx-primary wide" disabled={busy || !ident.trim()} onClick={() => void request()}><ShieldCheck size={16} /> إرسال طلب الرقابة الأبوية</button>

    {sent && <div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(127,127,127,.14)', textAlign: 'center' }}>
      <p className="fx-vault-text">لو الحساب موجود، وصله الطلب. خلّي ابنك يفتح FLUX ← الإعدادات ← الرقابة الأبوية ويكتب الكود ده:</p>
      <div dir="ltr" style={{ fontSize: 34, fontWeight: 800, letterSpacing: 8 }}>{sent.code}</div>
      <small className="subtle">صالح 10 دقايق.</small>
    </div>}

    {incoming.map(l => <div key={l.id} role="alert" style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.14)', border: '1px solid rgba(255,159,28,.4)' }}>
      <span className="pill" style={{ background: '#f59e0b', color: '#000' }}>طلب رقابة أبوية</span>
      <b style={{ display: 'block', marginTop: 6 }}><UserRound size={15} style={{ verticalAlign: 'middle' }} /> {nameOf(people[l.parent_id])} عايز يراقب حسابك</b>
      <p className="fx-vault-text" style={{ margin: '4px 0' }}>لو ده ولي أمرك، اكتب الكود الظاهر على جهازه. ⚠️ لو ما طلبتش الكود ده، ما تكتبوش وارفض الطلب. أي حد بيطلب منك كود عشان يراقبك أو يدخل حسابك ممكن يكون بيخدعك.</p>
      <div className="fx-pw"><input dir="ltr" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button type="button" className="fx-primary" disabled={busy || code.length !== 6} onClick={() => void confirm()}>تأكيد</button>
        <button type="button" className="fx-chip" onClick={() => void end(l.id, '')}>رفض</button>
      </div>
    </div>)}

    {children.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>حسابات تحت إشرافك</h4>
      {children.map(l => <div key={l.id} className="acct-line"><span>{nameOf(people[l.child_id])}</span>
        <button type="button" aria-label="إنهاء الرقابة" onClick={() => void end(l.id, 'تنهي الرقابة الأبوية على الحساب ده؟')}><Trash2 size={15} /></button></div>)}</>}
    {parents.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>حسابك تحت إشراف</h4>
      {parents.map(l => <div key={l.id} className="acct-line"><span>{nameOf(people[l.parent_id])}</span>
        <button type="button" aria-label="إنهاء الرقابة" onClick={() => void end(l.id, 'تنهي الرقابة الأبوية على حسابك؟')}><Trash2 size={15} /></button></div>)}</>}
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
