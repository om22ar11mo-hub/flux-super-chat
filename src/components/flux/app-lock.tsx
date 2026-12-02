import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Check, Fingerprint, Lock, LockOpen, Mail, TriangleAlert } from 'lucide-react'
import { BIO_ID, checkPin, lockHasBiometric, readLock, rememberLen, wipeLocalData } from '@/lib/flux/applock'
import { verifyBiometric } from '@/lib/flux/biometric'
import { supabase } from '@/integrations/supabase/client'
import { signOutLogged } from '@/lib/flux/signout-log'

/**
 * Full-screen PIN pad in "liquid glass" style. Colors come from the theme the person chose (primary / foreground / background),
 * in both light and dark mode. When the last digit is typed the dots ripple like a wave, gather, spin, and then either
 * the app opens at once (right PIN, no message) or the dots turn into a red X (wrong PIN).
 */
type Anim = '' | 'wave' | 'gather' | 'spin' | 'vanish' | 'ring'
type Sheet = null | 'warn' | 'sending' | 'done' | 'err'
const MAX_FAILS = 5
const PITCH = 29 // dot width 13 + gap 16
const RING = 18

/** One glass key. It keeps its own pressed state, so pressing it never re-renders the other keys or the dots. */
const Key = memo(function Key({ k, onKey }: { k: string; onKey: (k: string) => void }) {
  const [down, setDown] = useState(false)
  const up = () => setDown(false)
  return <button type="button" className={`fxk ${down ? 'down' : ''}`} aria-label={k}
    onPointerDown={e => { if (e.pointerType === 'mouse' && e.button !== 0) return; setDown(true); onKey(k) }}
    onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onKey(k) } }}>
    <i className="fxk-sh" /><i className="fxk-bg" /><i className="fxk-fill" /><i className="fxk-rim" /><span>{k}</span>
  </button>
})

export function AppLock() {
  const [locked, setLocked] = useState(() => !!readLock())
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState('')
  const [wait, setWait] = useState(0)
  const [anim, setAnim] = useState<Anim>('')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState(false)
  const [opening, setOpening] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [email, setEmail] = useState('')
  const fails = useRef(0)
  const hiddenAt = useRef(0)
  const timers = useRef<number[]>([])
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)) }
  useEffect(() => () => { timers.current.forEach(clearTimeout) }, [])

  const [known, setKnown] = useState(() => readLock()?.len ?? 0) // 0 = an older lock that never saved its length
  const slots = known || 6

  useEffect(() => {
    const onVis = () => {
      const l = readLock()
      if (!l) return
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current > l.delay * 1000) { setKnown(l.len ?? 0); setPin(''); setMsg(''); setAnim(''); setBad(false); setOpening(false); setBusy(false); setLocked(true) }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => { if (wait <= 0) return; const t = window.setTimeout(() => setWait(w => w - 1), 1000); return () => window.clearTimeout(t) }, [wait])

  /** Right PIN (or fingerprint): the dots melt away, a check mark draws itself and the app opens at once (about half a second). */
  const openNow = useCallback((count: number) => {
    setBusy(true); fails.current = 0
    if (count) rememberLen(count)
    setAnim('ring')
    later(300, () => { setOpening(true); later(200, () => { setLocked(false); setPin(''); setAnim(''); setOpening(false); setBusy(false) }) })
  }, [])
  const finish = useCallback((ok: boolean, count: number) => {
    if (ok) { openNow(count); return }
    setBusy(true)
    setAnim('vanish')
    fails.current += 1
    setBad(true)
    try { navigator.vibrate?.(120) } catch { /* not supported */ }
    if (fails.current >= MAX_FAILS) { fails.current = 0; setWait(30); setMsg('') } else setMsg(`الرقم غلط. باقي ${MAX_FAILS - fails.current} ${MAX_FAILS - fails.current === 1 ? 'محاولة' : 'محاولات'}`)
    later(650, () => { setBad(false); setPin(''); setAnim(''); setBusy(false) })
  }, [openNow])

  // fingerprint / face first (if the person turned it on); if it is cancelled or fails the PIN pad is already there
  const bioBusy = useRef(false)
  const tryBio = useCallback(async () => {
    if (bioBusy.current || !lockHasBiometric()) return
    bioBusy.current = true
    try { if (await verifyBiometric(BIO_ID)) openNow(0) } finally { bioBusy.current = false }
  }, [openNow])
  // the system fingerprint sheet no longer pops up by itself over the PIN pad: the pad is shown first and the fingerprint button starts it

  const pressRef = useRef<(d: string) => void>(() => {})
  const onKey = useCallback((d: string) => pressRef.current(d), [])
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
  pressRef.current = d => { void press(d) }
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
      await signOutLogged()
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
        <div className={`fxl-sp ${anim === 'vanish' || anim === 'ring' ? 'vanish' : ''}`}>
          {Array.from({ length: slots }, (_, i) => {
            const a = (i * 2 * Math.PI) / slots - Math.PI / 2
            return <span key={i} className={`fxl-dot ${i < pin.length ? 'on' : ''}`} style={{ animationDelay: `${i * 30}ms`, ['--gx' as string]: `${RING * Math.cos(a) - (i - c) * PITCH}px`, ['--gy' as string]: `${RING * Math.sin(a)}px` }} />
          })}
        </div>
        <span className={`fxl-x ${bad ? 'show' : ''}`}><i /><i /></span>
        <svg className={`fxl-ring ${anim === 'ring' ? 'show' : ''}`} viewBox="0 0 64 64" aria-hidden>
          <defs><linearGradient id="fxlrg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--primary, #7c6df2)" /><stop offset="1" stopColor="#ff5fa0" /></linearGradient></defs>
          <circle className="rg" cx="32" cy="32" r="26" pathLength={100} />
          <path className="ck" d="M20 33.5l8 8 16-17" pathLength={100} />
        </svg>
      </div>
      <div className="fxl-pad">
        {keys.map((k, i) => k === '' ? <span key={i} className="fxl-gap" /> : <Key key={i} k={k} onKey={onKey} />)}
      </div>
      <div className="fxl-bar">
        <button type="button" className="fxl-tx" onClick={() => { if (!busy) setSheet('warn') }}>نسيت؟</button>
        {lockHasBiometric() && !pin.length ? <button type="button" className="fxl-tx" aria-label="فتح بالبصمة" onClick={() => void tryBio()}><Fingerprint size={20} /></button> : <button type="button" className="fxl-tx" onClick={back}>{pin.length ? 'حذف' : ' '}</button>}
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
