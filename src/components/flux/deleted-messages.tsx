import { useEffect, useMemo, useState } from 'react'
import { Crown, Lock, AlertCircle } from 'lucide-react'
import { myDeletedFeature, myDeletedMessages, type DeletedItem } from '@/lib/flux/deleted-messages.functions'

const KIND_AR: Record<string, string> = { image: '📷 صورة', video: '🎬 فيديو', voice: '🎤 رسالة صوتية', audio: '🎤 رسالة صوتية', file: '📎 ملف', sticker: '🏷️ ستيكر' }
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })

let featureCache: boolean | null = null
/** null = still loading. Only accounts the main admin switched on get true; everybody else sees "coming soon". */
export function useDeletedFeature(): boolean | null {
  const [on, setOn] = useState<boolean | null>(featureCache)
  useEffect(() => {
    if (featureCache !== null) return
    let alive = true
    myDeletedFeature().then(r => { featureCache = r.enabled; if (alive) setOn(r.enabled) }).catch(() => { if (alive) setOn(false) })
    return () => { alive = false }
  }, [])
  return on
}

/** conversation id -> how many deleted messages it has (empty when the feature is off). */
export function useDeletedCounts(): Record<string, number> {
  const on = useDeletedFeature()
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!on) return
    let alive = true
    const run = () => { myDeletedMessages().then(r => { if (alive) setCounts(r.counts) }).catch(() => undefined) }
    run()
    const t = window.setInterval(run, 60_000)
    return () => { alive = false; window.clearInterval(t) }
  }, [on])
  return counts
}

/** Red exclamation inside a circle, shown on a chat that has deleted messages. */
export function DeletedMark({ n }: { n: number }) {
  return <span title={`${n} رسالة محذوفة`} aria-label={`${n} رسالة محذوفة`} style={{ display: 'inline-grid', placeItems: 'center', width: 18, height: 18, borderRadius: '50%', border: '2px solid #e5484d', color: '#e5484d', fontWeight: 900, fontSize: 11, lineHeight: 1, marginInlineEnd: 4 }}>!</span>
}

/** Settings page: the premium "deleted messages" section. */
export function DeletedMessagesPanel() {
  const on = useDeletedFeature()
  const [items, setItems] = useState<DeletedItem[] | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    if (!on) return
    let alive = true
    myDeletedMessages().then(r => { if (alive) setItems(r.items) }).catch(e => { if (alive) { setItems([]); setErr(e instanceof Error ? e.message : 'حصل خطأ') } })
    return () => { alive = false }
  }, [on])

  const groups = useMemo(() => {
    const m = new Map<string, { title: string; list: DeletedItem[] }>()
    for (const it of items ?? []) { const g = m.get(it.convId) ?? { title: it.convTitle, list: [] }; g.list.push(it); m.set(it.convId, g) }
    return [...m.entries()]
  }, [items])

  const hero = <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(255,180,92,.22), rgba(255,95,143,.2), rgba(180,76,255,.2))', border: '1px solid rgba(255,159,28,.4)' }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 14, background: 'linear-gradient(135deg,#ffb45c,#ff5f8f,#b44cff)', color: '#fff' }}><Crown size={22} /></span>
    <span style={{ flex: 1 }}><b style={{ display: 'block' }}>الرسائل المحذوفة · Premium</b><small style={{ opacity: .8 }}>شوف الكلام الأصلي اللي اتمسح منك أو من الطرف التاني</small></span>
  </div>

  if (on === null) return <p className="subtle">جارٍ التحميل…</p>
  if (!on) return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    {hero}
    <div style={{ textAlign: 'center', padding: '22px 12px', borderRadius: 16, background: 'rgba(127,127,127,.12)' }}>
      <Lock size={26} style={{ opacity: .7 }} />
      <b style={{ display: 'block', marginTop: 8 }}>قريباً</b>
      <small className="subtle">الميزة دي هتتفتح مع بوابة الدفع. حالياً مش متاحة للحسابات العادية.</small>
    </div>
  </div>

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    {hero}
    <p className="subtle" style={{ margin: 0 }}>بتظهر هنا الرسائل اللي اتمسحت من وقت تفعيل الميزة.</p>
    {items === null ? <p className="subtle">جارٍ التحميل…</p>
      : err ? <p role="alert" style={{ color: '#e5484d' }}>{err}</p>
      : !groups.length ? <p className="subtle">مفيش رسايل محذوفة لسه.</p>
      : groups.map(([id, g]) => <div key={id} style={{ borderRadius: 16, background: 'rgba(127,127,127,.1)', overflow: 'hidden' }}>
        <button type="button" className="acct-line" style={{ width: '100%', textAlign: 'right' }} onClick={() => setOpen(open === id ? null : id)}>
          <DeletedMark n={g.list.length} /><b style={{ flex: 1 }}>{g.title}</b><small className="subtle">{g.list.length}</small>
        </button>
        {open === id && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 10px 10px' }}>
          {g.list.map(it => <div key={it.id} style={{ padding: '8px 12px', borderRadius: 14, background: 'rgba(229,72,77,.1)', border: '1px solid rgba(229,72,77,.35)' }}>
            <small style={{ display: 'flex', alignItems: 'center', gap: 4, opacity: .85 }}><AlertCircle size={13} color="#e5484d" /> {it.mine ? 'إنت' : it.sender} · اتمسحت {when(it.deleted_at)}</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 4 }}>{it.kind !== 'text' ? (KIND_AR[it.kind] ?? '📎 مرفق') : it.body}</div>
          </div>)}
        </div>}
      </div>)}
  </div>
}
