import { useEffect, useRef, useState } from 'react'
import { Delete, Lock } from 'lucide-react'
import { checkPin, readLock, removeLock } from '@/lib/flux/applock'
import { supabase } from '@/integrations/supabase/client'

/** Full-screen PIN pad. Shown when FLUX opens and again after the app was away longer than the chosen delay. */
export function AppLock() {
  const [locked, setLocked] = useState(() => !!readLock())
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [wait, setWait] = useState(0)
  const fails = useRef(0)
  const hiddenAt = useRef(0)

  useEffect(() => {
    const onVis = () => {
      const l = readLock()
      if (!l) return
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current > l.delay * 1000) { setPin(''); setErr(''); setLocked(true) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => { if (wait <= 0) return; const t = window.setTimeout(() => setWait(w => w - 1), 1000); return () => window.clearTimeout(t) }, [wait])

  async function press(d: string) {
    if (wait > 0 || pin.length >= 6) return
    const next = pin + d; setPin(next); setErr('')
    if (next.length >= 4) {
      if (await checkPin(next)) { fails.current = 0; setLocked(false); setPin(''); return }
      if (next.length === 6) {
        fails.current += 1; setPin(''); setErr('الرقم السري غلط')
        if (fails.current >= 5) { fails.current = 0; setWait(30) }
      }
    }
  }

  if (!locked) return null
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'x']
  return <div dir="rtl" role="dialog" aria-label="قفل التطبيق" style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22, background: 'radial-gradient(120% 90% at 50% 10%, color-mix(in srgb, var(--primary, #6d5dfc) 55%, #000), #0b0b14 75%)', color: '#fff', padding: 24 }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 64, height: 64, borderRadius: 20, background: 'rgba(255,255,255,.14)' }}><Lock size={30} /></span>
    <h2 style={{ margin: 0 }}>FLUX مقفول</h2>
    <div style={{ display: 'flex', gap: 12 }}>{[0, 1, 2, 3, 4, 5].map(i => <i key={i} style={{ width: 13, height: 13, borderRadius: '50%', background: i < pin.length ? '#fff' : 'rgba(255,255,255,.28)', display: 'block' }} />)}</div>
    <p style={{ margin: 0, minHeight: 22, color: '#fca5a5' }}>{wait > 0 ? `حاول بعد ${wait} ثانية` : err}</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 76px)', gap: 14 }}>
      {keys.map((k, i) => k === '' ? <span key={i} /> : <button key={i} type="button" disabled={wait > 0} aria-label={k === 'x' ? 'مسح' : k} onClick={() => k === 'x' ? setPin(p => p.slice(0, -1)) : void press(k)} style={{ height: 76, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,.14)', color: '#fff', fontSize: 26, fontWeight: 700, cursor: 'pointer' }}>{k === 'x' ? <Delete size={24} /> : k}</button>)}
    </div>
    <small style={{ opacity: .7, maxWidth: 300, textAlign: 'center' }}>اكتب الرقم السري (4 إلى 6 أرقام).</small>
    <button type="button" onClick={() => { if (window.confirm('تسجّل خروج وتشيل القفل؟ هتدخل بالإيميل والباسورد.')) { removeLock(); void supabase.auth.signOut().finally(() => window.location.assign('/auth')) } }} style={{ background: 'none', border: 0, color: '#fff', textDecoration: 'underline', opacity: .85, cursor: 'pointer' }}>نسيت الرقم السري؟</button>
  </div>
}
