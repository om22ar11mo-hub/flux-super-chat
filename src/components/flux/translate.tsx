import { useEffect, useState } from 'react'
import { Copy, Languages } from 'lucide-react'
import { toast } from 'sonner'
import { askFluxAi } from '@/lib/flux/ai.functions'
import { Sheet } from './overlays'

/** Translate ONE message (Arabic <-> English) without leaving the chat. */
export function TranslateSheet({ text, onClose }: { text: string; onClose: () => void }) {
  const [out, setOut] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    askFluxAi({ data: { mode: 'translate', context: text, lang: 'ar' } })
      .then(r => { if (alive) setOut(r.answer) })
      .catch(e => { if (alive) setErr(e instanceof Error && e.message === 'rate' ? 'الطلبات كتير دلوقتي، جرّب بعد شوية.' : 'مقدرتش أترجم دلوقتي. جرّب تاني.') })
    return () => { alive = false }
  }, [text])
  async function copy() { try { await navigator.clipboard.writeText(out ?? ''); toast.success('اتنسخت') } catch { toast.error('مقدرتش أنسخ') } }
  return <Sheet title="ترجمة الرسالة" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(127,127,127,.12)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: .7 }}><Languages size={15} /> الترجمة</div>
      {err ? <p role="alert" style={{ color: '#e5484d' }}>{err}</p>
        : out === null ? <p className="subtle">بترجم…</p>
        : <><div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(109,93,252,.14)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{out}</div>
          <button type="button" className="fx-chip" style={{ alignSelf: 'flex-start' }} onClick={() => void copy()}><Copy size={14} /> نسخ الترجمة</button></>}
    </div>
  </Sheet>
}
