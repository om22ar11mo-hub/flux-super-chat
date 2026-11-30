import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, Clock, Crown, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { VerifiedBadge } from './verified'
import { myFeatures, requestFeatures, type MyFeature } from '@/lib/flux/features.functions'

// verification_requests is not in the generated types yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
type Req = { id: string; kind: 'account' | 'room'; subject: string | null; reason: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string }
const STATUS: Record<Req['status'], string> = { pending: 'قيد المراجعة', approved: 'اتقبل ✔', rejected: 'اترفض' }

/** Settings > التوثيق والمميزات: what Premium is (free for a limited time) + a form to ask for the blue badge. */
export function VerifyRequestPanel({ uid, verified }: { uid: string; verified: boolean }) {
  const [rows, setRows] = useState<Req[]>([])
  const [kind, setKind] = useState<'account' | 'room'>('account')
  const [subject, setSubject] = useState('')
  const [reason, setReason] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(false)
  const [feats, setFeats] = useState<{ items: MyFeature[]; pending: boolean; ready: boolean } | null>(null)
  const loadFeats = useCallback(() => { myFeatures().then(setFeats).catch(() => setFeats(null)) }, [])
  useEffect(() => { loadFeats() }, [loadFeats])
  async function askAll() { try { const r = await requestFeatures({ data: {} }); toast.success(`اتبعت طلبك لـ ${r.features} ميزة`); loadFeats() } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') } }

  const load = useCallback(async () => {
    const r = await db.from('verification_requests').select('id,kind,subject,reason,status,admin_note,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(10)
    if (r.error) { setMissing(true); return }
    setMissing(false); setRows((r.data ?? []) as Req[])
  }, [uid])
  useEffect(() => { void load() }, [load])

  const pending = rows.some(r => r.kind === kind && r.status === 'pending')
  async function send() {
    if (busy || pending) return
    if (reason.trim().length < 5) { toast.error('اكتب سبب الطلب (5 حروف على الأقل)'); return }
    if (kind === 'room' && !subject.trim()) { toast.error('اكتب اسم الروم أو القناة'); return }
    setBusy(true)
    const r = await db.from('verification_requests').insert({ user_id: uid, kind, subject: kind === 'room' ? subject.trim().slice(0, 120) : null, reason: reason.trim(), link: link.trim() || null })
    setBusy(false)
    if (r.error) { toast.error(r.error.message.includes('one_pending') ? 'عندك طلب قيد المراجعة بالفعل' : 'تعذر إرسال الطلب'); return }
    toast.success('وصل طلبك. هنراجعه قريباً'); setReason(''); setSubject(''); setLink(''); void load()
  }
  async function cancel(id: string) {
    if (!window.confirm('تلغي الطلب؟')) return
    await db.from('verification_requests').delete().eq('id', id); void load()
  }

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    <section style={{ padding: 16, borderRadius: 22, background: 'linear-gradient(135deg, rgba(247,160,67,.28), rgba(226,86,108,.28))', border: '1px solid rgba(247,160,67,.5)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Crown size={20} /><b style={{ fontSize: 17 }}>FLUX Premium</b>
        <span className="pill" style={{ background: '#34d399', color: '#04201a', marginInlineStart: 'auto' }}><Sparkles size={12} /> مجاني لفترة محدودة</span></div>
      <ul style={{ margin: '10px 0 0', paddingInlineStart: 18, lineHeight: 2, fontSize: 13 }}>
        <li>علامة التوثيق الزرقاء <VerifiedBadge size={14} /> جنب اسمك في كل مكان.</li>
        <li>أولوية في مراجعة الدعم.</li>
        <li>مميزات إضافية هتتضاف تدريجياً.</li>
      </ul>
      <small className="subtle" style={{ display: 'block', marginTop: 8 }}>المميزات دي مجانية دلوقتي لفترة محدودة، وبعدها ممكن تتحول لاشتراك مدفوع.</small>
    </section>
    {feats?.ready && <section className="fx-card" style={{ padding: 16 }}>
      <b>مميزاتك</b>
      {feats.items.map(f => <div className="fx-row" key={f.key} style={{ padding: '8px 0' }}>
        <span><b style={{ fontSize: 13.5 }}>{f.label}</b>{f.description && <small>{f.description}</small>}</span>
        <em className={`fx-tag`} style={f.active ? undefined : { background: 'rgba(245,158,11,.2)', color: '#f59e0b' }}>{f.free ? 'مجانية' : f.active ? (f.until ? `متفعّلة لحد ${new Date(f.until).toLocaleDateString('ar-EG')}` : 'متفعّلة دايم') : 'مدفوعة'}</em>
      </div>)}
      {feats.items.some(f => !f.active) && (feats.pending ? <small className="subtle">طلبك قيد المراجعة</small> : <button type="button" className="acct-save" onClick={() => void askAll()}>اطلب تفعيل كل المميزات</button>)}
    </section>}

    {verified && <div className="fx-official-chip" style={{ alignSelf: 'flex-start' }}><VerifiedBadge size={13} /> حسابك موثّق بالفعل</div>}

    <h4 style={{ margin: '4px 0 0' }}><BadgeCheck size={16} style={{ verticalAlign: 'middle' }} /> طلب توثيق</h4>
    {missing && <p className="subtle">الخدمة لسه مش متفعّلة. شغّل ملف SQL الجديد الأول.</p>}
    <div className="fx-seg" role="radiogroup" aria-label="نوع التوثيق">
      {([['account', 'حسابي'], ['room', 'روم / قناة']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={kind === id} className={kind === id ? 'on' : ''} onClick={() => setKind(id)}>{l}</button>)}
    </div>
    {kind === 'room' && <div className="fx-pw"><input placeholder="اسم الروم أو القناة" maxLength={120} value={subject} onChange={e => setSubject(e.target.value)} /></div>}
    <div className="fx-pw"><textarea rows={4} maxLength={600} placeholder="ليه محتاج التوثيق؟ (مثلاً: شخصية عامة، صاحب مشروع، قناة رسمية)" value={reason} onChange={e => setReason(e.target.value)} style={{ width: '100%', background: 'transparent', border: 0, color: 'inherit', outline: 'none', resize: 'vertical', font: 'inherit' }} /></div>
    <div className="fx-pw"><input dir="ltr" placeholder="رابط يثبت هويتك (اختياري)" maxLength={300} value={link} onChange={e => setLink(e.target.value)} /></div>
    <button type="button" className="fx-primary wide" disabled={busy || pending || missing} onClick={() => void send()}>{pending ? 'عندك طلب قيد المراجعة' : 'إرسال الطلب'}</button>

    {rows.length > 0 && <><h4 style={{ margin: '8px 0 0' }}>طلباتي</h4>
      {rows.map(r => <div key={r.id} className="fx-row" style={{ flexWrap: 'wrap' }}>
        <span className="grow"><b>{r.kind === 'account' ? 'توثيق الحساب' : `توثيق: ${r.subject ?? ''}`}</b>
          <small style={{ display: 'block' }}>{new Date(r.created_at).toLocaleDateString('ar')} · {r.status === 'pending' ? <Clock size={11} style={{ verticalAlign: 'middle' }} /> : null} {STATUS[r.status]}</small>
          {r.admin_note && <small style={{ display: 'block', opacity: .8 }}>ملاحظة الإدارة: {r.admin_note}</small>}</span>
        {r.status === 'pending' && <button type="button" className="fx-chip" aria-label="إلغاء الطلب" onClick={() => void cancel(r.id)}><X size={14} /></button>}
      </div>)}</>}
  </div>
}
