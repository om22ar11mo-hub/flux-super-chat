import { useEffect, useState } from 'react'
import { Ban } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'

const TEXT: Record<string, string> = {
  banned: 'تم حظر هذا الحساب. لو شايف إن ده بالغلط تواصل مع الدعم.',
  frozen: 'حسابك مجمّد مؤقتاً من الإدارة.',
  suspended: 'حسابك موقوف مؤقتاً من الإدارة.',
}

/** Shows the person right away when an admin bans/freezes the account (and signs the phone out if its session was revoked). Goes away by itself when the admin lifts it. */
export function AccountGuard({ uid, onSignOut }: { uid: string; onSignOut: () => void }) {
  const [status, setStatus] = useState('active')
  useEffect(() => {
    let alive = true
    const check = async () => {
      const u = await supabase.auth.getUser()
      if (u.error && (u.error.status === 401 || u.error.status === 403)) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
        if (alive) window.location.assign('/auth')
        return
      }
      const r = await supabase.from('profiles').select('status').eq('id', uid).maybeSingle()
      if (alive && r.data) setStatus(String(r.data.status))
    }
    void check()
    const t = window.setInterval(() => void check(), 30000)
    const vis = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', vis)
    return () => { alive = false; window.clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [uid])
  const text = TEXT[status]
  if (status === 'restricted') return <div role="status" dir="rtl" style={{ position: 'fixed', top: 0, insetInline: 0, zIndex: 8000, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 14px 8px', background: '#b45309', color: '#fff', textAlign: 'center', fontSize: 13.5 }}>تم تعليق هذا الحساب: تقدر تفتح التطبيق وتراسل جهات اتصالك الحالية بس.</div>
  if (!text) return null
  return <div role="alertdialog" aria-modal="true" dir="rtl" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center', background: 'var(--background, #0b0b10)', color: 'var(--foreground, #fff)' }}>
    <Ban size={56} />
    <h2>{status === 'banned' ? 'تم حظر هذا الحساب' : status === 'frozen' ? 'الحساب مجمّد' : 'الحساب موقوف'}</h2>
    <p style={{ maxWidth: 360, lineHeight: 1.8 }}>{text}</p>
    <button type="button" className="fx-primary" onClick={onSignOut}>تسجيل الخروج</button>
  </div>
}
