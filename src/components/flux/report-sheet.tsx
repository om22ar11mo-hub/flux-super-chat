import { useState } from 'react'
import { Flag } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Sheet } from './overlays'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

export type ReportType = 'user' | 'message' | 'community' | 'story'
const TITLE: Record<ReportType, string> = { user: 'الإبلاغ عن مستخدم', message: 'الإبلاغ عن رسالة', community: 'الإبلاغ عن مجتمع', story: 'الإبلاغ عن حالة' }
const REASONS = ['محتوى مسيء أو تحرش', 'سبام أو إعلانات', 'انتحال شخصية', 'محتوى غير لائق', 'سبب آخر']

/** One report form for users, messages, communities and stories. The admin sees it in the reports section. */
export function ReportSheet({ type, id, label, onClose }: { type: ReportType; id: string; label?: string | undefined; onClose: () => void }) {
  const [reason, setReason] = useState(REASONS[0]!)
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    const text = `${reason}${extra.trim() ? ` — ${extra.trim()}` : ''}`.slice(0, 1000)
    setBusy(true)
    const r = await db.rpc('flux_report', { t_type: type, t_id: id, reason_text: text })
    setBusy(false)
    if (r.error) { toast.error(r.error.message || 'تعذر إرسال البلاغ. اتأكد إنك شغّلت ملف SQL الجديد'); return }
    toast.success('وصل البلاغ للإدارة. شكراً ليك'); onClose()
  }

  return <Sheet title={TITLE[type]} onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {label && <p className="fx-vault-text">{label}</p>}
      {REASONS.map(r => <button type="button" key={r} className="fx-chip" aria-pressed={reason === r}
        style={{ justifyContent: 'flex-start', padding: '12px 14px', outline: reason === r ? '2px solid currentColor' : undefined }} onClick={() => setReason(r)}>{r}</button>)}
      <div className="fx-pw"><input value={extra} maxLength={500} placeholder="تفاصيل إضافية (اختياري)" onChange={e => setExtra(e.target.value)} /></div>
      <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void send()}><Flag size={16} /> إرسال البلاغ</button>
      <small>البلاغ بيوصل للإدارة بس، والشخص اللي بلّغت عنه مش هيعرف.</small>
    </div>
  </Sheet>
}
