import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Lock, LockOpen, Mail, TriangleAlert } from 'lucide-react'
import { checkPin, readLock, wipeLocalData } from '@/lib/flux/applock'
import { supabase } from '@/integrations/supabase/client'

/**
 * Full-screen PIN pad in "liquid glass" style. Colors come from the theme the person chose (primary / foreground / background),
 * in both light and dark mode. When the last digit is typed the dots ripple like a wave, gather, spin, and then either
 * the app opens at once (right PIN, no message) or the dots turn into a red X (wrong PIN).
 */
type Anim = '' | 'wave' | 'gather' | 'spin' | 'vanish'
type Sheet = null | 'warn' | 'sending' | 'done' | 'err'
const MAX_FAILS = 5
const PITCH = 29 // dot width 13 + gap 16
const RING = 18

export function AppLock() {
  const [locked, setLocked] = useState(() => !!readLock())
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState('')
  const [wait, setWait] = useState(0)
  const [anim, setAnim] = useState<Anim>('')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState(false)
  const [opening, setOpening] = useState(false)
  const [down, setDown] = useState('')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [email, setEmail] = useState('')
  const fails = useRef(0)
  const hiddenAt = useRef(0)
  const timers = useRef<number[]>([])
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)) }
  useEffect(() => () => { timers.current.forEach(clearTimeout) }, [])

  const known = readLock()?.len ?? 0 // 0 = an older lock that never saved its length
  const slots = known || Math.max(4, pin.length)

  useEffect(() => {
    const onVis = () => {
      const l = readLock()
      if (!l) return
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current > l.delay * 1000) { setPin(''); setMsg(''); setAnim(''); setBad(false); setOpening(false); setBusy(false); setLocked(true) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => { if (wait <= 0) return; const t = window.setTimeout(() => setWait(w => w - 1), 1000); return () => window.clearTimeout(t) }, [wait])

  const finish = useCallback((ok: boolean, count: number) => {
    setBusy(true)
    setAnim('wave')
    later(300 + count * 40, () => setAnim('gather'))
    later(300 + count * 40 + 230, () => setAnim('spin'))
    later(300 + count * 40 + 230 + 340, () => {
      setAnim('vanish')
      if (ok) { fails.current = 0; setOpening(true); later(480, () => { setLocked(false); setPin(''); setAnim(''); setOpening(false); setBusy(false) }); return }
      fails.current += 1
      setBad(true)
      try { navigator.vibrate?.(140) } catch { /* not supported */ }
      if (fails.current >= MAX_FAILS) { fails.current = 0; setWait(30); setMsg('') } else setMsg(`الرقم غلط. باقي ${MAX_FAILS - fails.current} ${MAX_FAILS - fails.current === 1 ? 'محاولة' : 'محاولات'}`)
      later(1000, () => { setBad(false); setPin(''); setAnim(''); setBusy(false) })
    })
  }, [])

  async function press(d: string) {
    if (busy || wait > 0 || sheet) return
    const max = known || 6
    if (pin.length >= max) return
    const next = pin + d
    setPin(next); setMsg('')
    if (known) { if (next.length === known) finish(await checkPin(next), known); return }
    // older lock without a saved length: try from 4 digits on, fail at 6
    if (next.length >= 4 && (await checkPin(next))) { finish(true, next.length); return }
    if (next.length === 6) finish(false, 6)
  }
  const back = () => { if (!busy && pin.length) setPin(p => p.slice(0, -1)) }

  async function startReset() {
    setSheet('sending')
    try {
      const { data } = await supabase.auth.getUser()
      const mail = data.user?.email
      if (!mail) throw new Error('no email')
      const r = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: `${window.location.origin}/reset-password` })
      if (r.error) throw r.error
      setEmail(mail)
      await wipeLocalData()
      await supabase.auth.signOut()
      setSheet('done')
    } catch { setSheet('err') }
  }

  if (!locked) return null
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '']
  const c = (slots - 1) / 2
  const hint = wait > 0 ? `حاول بعد ${wait} ثانية` : msg || 'لفتح FLUX'
  const masked = email.replace(/^(.{1,2}).*(@.*)$/, '$1•••••$2')

  return <div dir="rtl" role="dialog" aria-label="قفل التطبيق" className={`fx-lock ${opening ? 'opening' : ''}`}>
    <span className="fxl-o fxl-o1" /><span className="fxl-o fxl-o2" /><span className="fxl-o fxl-o3" /><span className="fxl-o fxl-o4" />
    <div className="fxl-ui">
      <div className={`fxl-cap fxl-glass ${bad ? 'shake' : ''} ${opening ? 'open' : ''}`}>{opening ? <LockOpen size={21} /> : <Lock size={21} />}</div>
      <h3>أدخل الرقم السري</h3>
      <p className={`fxl-msg ${bad || wait > 0 ? 'bad' : ''}`} aria-live="polite">{hint}</p>
      <div className="fxl-stage">
        <div className={`fxl-sp ${anim === 'wave' ? 'wave' : ''} ${anim === 'gather' || anim === 'spin' || anim === 'vanish' ? 'gather' : ''} ${anim === 'spin' || anim === 'vanish' ? 'spin' : ''} ${anim === 'vanish' ? 'vanish' : ''}`}>
          {Array.from({ length: slots }, (_, i) => {
            const a = (i * 2 * Math.PI) / slots - Math.PI / 2
            return <span key={i} className={`fxl-dot ${i < pin.length ? 'on' : ''}`} style={{ animationDelay: `${i * 40}ms`, ['--gx' as string]: `${RING * Math.cos(a) - (i - c) * PITCH}px`, ['--gy' as string]: `${RING * Math.sin(a)}px` }} />
          })}
        </div>
        <span className={`fxl-x ${bad ? 'show' : ''}`}><i /><i /></span>
        <span className={`fxl-burst ${opening ? 'go' : ''}`} />
      </div>
      <div className="fxl-pad">
        {keys.map((k, i) => k === ''
          ? <span key={i} className="fxl-gap" />
          : <button key={i} type="button" className={`fxk ${down === k ? 'down' : ''}`} aria-label={k} onClick={() => void press(k)}
              onPointerDown={() => setDown(k)} onPointerUp={() => setDown('')} onPointerLeave={() => setDown('')} onPointerCancel={() => setDown('')}>
              <i className="fxk-sh" /><i className="fxk-bg" /><i className="fxk-rim" /><span>{k}</span>
            </button>)}
      </div>
      <div className="fxl-bar">
        <button type="button" className="fxl-tx" onClick={() => { if (!busy) setSheet('warn') }}>نسيت؟</button>
        <button type="button" className="fxl-tx" onClick={back}>{pin.length ? 'حذف' : ' '}</button>
      </div>
    </div>

    {sheet && <div className="fxl-sheet" onClick={() => { if (sheet === 'warn' || sheet === 'err') setSheet(null) }}>
      <div className="fxl-card fxl-glass" onClick={e => e.stopPropagation()}>
        {sheet === 'warn' && <>
          <span className="fxl-ic warn"><TriangleAlert size={27} /></span>
          <h4>هنمسح الدردشات من الجهاز ده</h4>
          <p>لو كمّلت، هتتمسح كل الدردشات المحفوظة على الجهاز ده وتتسجّل خروج، عشان نقدر نفتح حسابك. وهنبعتلك رسالة على إيميلك عشان تعمل كلمة مرور جديدة.</p>
          <div className="fxl-btns"><button type="button" className="fxl-sb" onClick={() => setSheet(null)}>إلغاء</button><button type="button" className="fxl-sb p" onClick={() => void startReset()}>كمّل</button></div>
        </>}
        {sheet === 'sending' && <><span className="fxl-ic"><Mail size={27} /></span><h4>بنبعت الرسالة</h4><span className="fxl-ld"><i /><i /><i /></span></>}
        {sheet === 'done' && <>
          <span className="fxl-ic ok"><Check size={27} /></span>
          <h4>بعتنا لك رسالة</h4>
          <p>افتح إيميلك ({masked}) واضغط على الرابط عشان تعمل كلمة مرور جديدة. بعدها تقدر تحط رقم سري جديد من الإعدادات.</p>
          <div className="fxl-btns"><button type="button" className="fxl-sb p" onClick={() => window.location.assign('/auth')}>تمام</button></div>
        </>}
        {sheet === 'err' && <>
          <span className="fxl-ic warn"><TriangleAlert size={27} /></span>
          <h4>مقدرناش نبعت الرسالة</h4>
          <p>اتأكد إن النت شغّال وجرّب تاني. لسه ماتمسحش حاجة من الجهاز.</p>
          <div className="fxl-btns"><button type="button" className="fxl-sb" onClick={() => setSheet(null)}>إغلاق</button><button type="button" className="fxl-sb p" onClick={() => void startReset()}>جرّب تاني</button></div>
        </>}
      </div>
    </div>}
  </div>
}
