import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import {
  OUTBOX_SENT_EVENT,
  clearOfflineCache,
  getOfflineState,
  getServerOfflineState,
  subscribeOffline,
} from '@/lib/flux/offline'

/** Small pill at the top: shows "offline" and how many messages/stories are waiting for the internet. */
export function OfflineBar() {
  const s = useSyncExternalStore(subscribeOffline, getOfflineState, getServerOfflineState)

  useEffect(() => {
    const onSent = (e: Event) => {
      const d = (e as CustomEvent<{ sent: number; failed: number }>).detail
      if (d.sent) toast.success(d.sent === 1 ? 'تم إرسال العنصر المعلّق' : `تم إرسال ${d.sent} عناصر كانت معلّقة`)
      if (d.failed) {
        const why = getOfflineState().lastError
        toast.error((d.failed === 1 ? 'تعذّر إرسال عنصر معلّق' : `تعذّر إرسال ${d.failed} عناصر معلّقة`) + (why ? ` (السبب: ${why})` : ''), { duration: 9000 })
      }
    }
    window.addEventListener(OUTBOX_SENT_EVENT, onSent)
    const { data } = supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') void clearOfflineCache() })
    return () => { window.removeEventListener(OUTBOX_SENT_EVENT, onSent); data.subscription.unsubscribe() }
  }, [])

  if (s.online && s.pending === 0) return null
  const text = !s.online
    ? (s.pending ? `غير متصل · ${s.pending} بانتظار الإرسال` : 'غير متصل · المحادثات المحفوظة متاحة')
    : (s.flushing ? 'جاري إرسال المعلّقات…' : `${s.pending} بانتظار الإرسال${s.lastError ? ` (${s.lastError})` : ''}`)

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', insetInline: 0, top: 'calc(env(safe-area-inset-top, 0px) + 6px)', zIndex: 99999,
        display: 'flex', justifyContent: 'center', pointerEvents: 'none',
      }}
    >
      <span
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 999,
          background: 'rgba(20,16,40,.88)', color: '#fff', fontSize: 12, fontWeight: 600,
          backdropFilter: 'blur(10px)', boxShadow: '0 4px 18px rgba(0,0,0,.28)',
        }}
      >
        <i style={{ width: 8, height: 8, borderRadius: 999, background: s.online ? '#34d399' : '#fbbf24', display: 'inline-block' }} />
        {text}
      </span>
    </div>
  )
}
