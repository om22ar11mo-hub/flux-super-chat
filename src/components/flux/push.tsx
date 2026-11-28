import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { toast } from 'sonner'
import { getPushKey, savePush, pushDiagnose } from '@/lib/flux/push.functions'
import { AiMark } from './dock'

const SNOOZE_KEY = 'flux-push-snooze'
/** After "later" the reminder comes back: 45 min, then 2 h, then every 6 h, for as long as notifications stay off. */
const SNOOZE_STEPS = [45, 120, 360].map(m => m * 60000)
const readSnooze = (): { until: number; n: number } => { try { const j = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}') as { until?: number; n?: number }; return { until: Number(j.until) || 0, n: Number(j.n) || 0 } } catch { return { until: 0, n: 0 } } }
const isIOS = (): boolean => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
const isStandalone = (): boolean => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true)
const supported = (): boolean => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function keyBytes(b64: string): Uint8Array {
  const p = b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob(p)
  const u = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i)
  return u
}
function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

/** Make sure this device is subscribed and the server knows it (+ which chats are muted here). */
async function ensureSubscription(muted: string[]): Promise<'ok' | 'nokey' | 'fail'> {
  const reg = await navigator.serviceWorker.ready
  const k = await getPushKey()
  if (!k.key) return 'nokey'
  const appKey = keyBytes(k.key)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options.applicationServerKey, appKey)) { await sub.unsubscribe(); sub = null }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey as BufferSource })
  const j = sub.toJSON()
  const p256dh = j.keys?.['p256dh']; const auth = j.keys?.['auth']
  if (!j.endpoint || !p256dh || !auth) return 'fail'
  await savePush({ data: { endpoint: j.endpoint, p256dh, auth, muted } })
  return 'ok'
}

/** Step-by-step self test: tells exactly which step of the notification chain is broken. */
async function runDiagnosis(muted: string[]): Promise<string[]> {
  const L: string[] = []
  const mark = (b: boolean) => (b ? '✅' : '❌')
  const inFrame = window.self !== window.top
  L.push(`${mark(!inFrame)} ${inFrame ? 'الصفحة جوه إطار (معاينة). افتح الرابط المنشور مباشرة' : 'الصفحة مفتوحة مباشرة'}`)
  const sup = supported()
  L.push(`${mark(sup)} المتصفح يدعم الإشعارات`)
  if (!sup) { L.push('على الأيفون لازم تضيف الموقع للشاشة الرئيسية الأول'); return L }
  L.push(`${mark(Notification.permission === 'granted')} إذن الإشعارات: ${Notification.permission}`)
  let endpoint: string | undefined
  try {
    const regs = await navigator.serviceWorker.getRegistrations()
    L.push(`${mark(regs.length > 0)} Service Worker: ${regs.length ? 'مسجّل' : 'غير مسجّل'}`)
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))])
    if (Notification.permission === 'granted') {
      try { const r = await ensureSubscription(muted); L.push(`${mark(r === 'ok')} تسجيل الجهاز: ${r === 'ok' ? 'تمام' : r === 'nokey' ? 'مفاتيح السيرفر ناقصة' : 'فشل'}`) }
      catch (e) { L.push(`❌ تسجيل الجهاز فشل: ${e instanceof Error ? e.message : String(e)}`) }
    }
    const sub = await reg.pushManager.getSubscription()
    endpoint = sub?.endpoint
    L.push(`${mark(!!sub)} اشتراك الجهاز عند المتصفح`)
  } catch { L.push('❌ Service Worker مش جاهز') }
  try {
    const d = await pushDiagnose({ data: endpoint ? { endpoint } : {} })
    L.push(`${mark(d.vapid)} مفاتيح السيرفر (VAPID)`)
    L.push(`${mark(d.devices > 0)} أجهزة مسجلة على حسابك: ${d.devices}`)
    L.push(`${mark(d.thisDevice)} الجهاز ده مسجّل في السيرفر`)
    for (const r of d.results) L.push(`${r.status >= 200 && r.status < 300 ? '✅' : '❌'} إرسال تجريبي (${r.host}): ${r.status}`)
    if (d.error) L.push(`❌ خطأ: ${d.error}`)
  } catch (e) { L.push(`❌ السيرفر مش بيرد: ${e instanceof Error ? e.message : ''}`) }
  return L
}

/** Mount once in the chat list: asks for permission (banner), keeps reminding people who said no, and keeps the subscription in sync. */
export function PushManager({ userId, muted, onAi }: { userId: string; muted: string[]; onAi?: () => void }) {
  const [perm, setPerm] = useState<NotificationPermission>(() => (supported() ? Notification.permission : 'denied'))
  const [snooze, setSnooze] = useState(readSnooze)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [howTo, setHowTo] = useState(false)
  const [report, setReport] = useState<string[] | null>(null)
  const [testing, setTesting] = useState(false)
  const mutedKey = muted.join(',')

  // re-evaluate every 30 s and whenever the app comes back to the foreground (the person may have changed the browser setting)
  useEffect(() => {
    const tick = () => { setNow(Date.now()); if (supported()) setPerm(Notification.permission) }
    const t = window.setInterval(tick, 30000)
    const vis = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [])

  useEffect(() => {
    if (!supported() || perm !== 'granted') return
    const sync = () => { void ensureSubscription(muted).catch(() => undefined) }
    const t = window.setTimeout(sync, 800)
    const vis = () => { if (document.visibilityState === 'visible') sync() }
    document.addEventListener('visibilitychange', vis)
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', vis) }
  }, [perm, userId, mutedKey]) // eslint-disable-line react-hooks/exhaustive-deps

  async function enable() {
    if (busy) return
    setBusy(true)
    try {
      const r = await Notification.requestPermission()
      setPerm(r)
      if (r === 'granted') {
        const s = await ensureSubscription(muted)
        if (s === 'ok') toast.success('اتفعلت الإشعارات 🔔')
        else if (s === 'nokey') toast.error('الإشعارات لسه مش مجهزة على السيرفر')
        else toast.error('تعذر تفعيل الإشعارات')
      } else if (r === 'denied') { setHowTo(true); toast.error('الإشعارات مقفولة. فعّلها من إعدادات المتصفح') }
    } catch { toast.error('تعذر تفعيل الإشعارات') } finally { setBusy(false) }
  }
  function later() {
    const n = snooze.n + 1
    const next = { until: Date.now() + (SNOOZE_STEPS[Math.min(snooze.n, SNOOZE_STEPS.length - 1)] ?? SNOOZE_STEPS[0]!), n }
    try { localStorage.setItem(SNOOZE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    setSnooze(next); setNow(Date.now()); setHowTo(false)
  }
  async function recheck() {
    if (!supported()) return
    setPerm(Notification.permission)
    if (Notification.permission === 'granted') { const s = await ensureSubscription(muted).catch(() => 'fail'); toast[s === 'ok' ? 'success' : 'error'](s === 'ok' ? 'اتفعلت الإشعارات 🔔' : 'تعذر تفعيل الإشعارات') }
    else toast.error('لسه مقفولة. اتبع الخطوات وجرّب تاني')
  }
  async function test() {
    if (testing) return
    setTesting(true); setReport(['جاري الفحص…'])
    try { setReport(await runDiagnosis(muted)) } finally { setTesting(false) }
  }

  const snoozed = now < snooze.until
  const kind: 'ask' | 'blocked' | 'ios' | null = supported()
    ? (perm === 'default' ? 'ask' : perm === 'denied' ? 'blocked' : null)
    : (isIOS() && !isStandalone() ? 'ios' : null)
  const box = { display: 'flex', alignItems: 'center', gap: 12, margin: '8px 12px', padding: '14px 14px', borderRadius: 18, background: 'linear-gradient(135deg, color-mix(in srgb, var(--primary, #6d5dfc) 22%, transparent), var(--glass, rgba(127,127,127,.14)))', border: '1px solid color-mix(in srgb, var(--primary, #6d5dfc) 45%, transparent)', boxShadow: '0 6px 22px rgba(0,0,0,.12)', flexWrap: 'wrap' as const }
  const tester = <div dir="rtl" style={{ margin: '4px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
    <button type="button" className="fx-chip" disabled={testing} onClick={() => void test()}>🔔 اختبار الإشعارات</button>
    {onAi && <button type="button" aria-label="FLUX AI" title="مساعد FLUX AI" onClick={onAi} style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'radial-gradient(circle at 30% 20%, #2b1d6e, #140c3a 72%)', border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 4px 14px rgba(150,80,255,.35)', cursor: 'pointer', padding: 0 }}>
      <AiMark />
    </button>}
    {report && <div style={{ width: '100%', marginTop: 6, padding: '8px 10px', borderRadius: 12, background: 'rgba(127,127,127,.14)', fontSize: 12.5, lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>{report.join('\n')}</div>}
  </div>
  if (!kind || snoozed) return tester
  const steps = isIOS()
    ? 'على الآيفون: الإعدادات ← الإشعارات ← FLUX ← اسمح بالإشعارات.'
    : 'اضغط على أيقونة القفل 🔒 جنب عنوان الموقع ← الإشعارات ← سماح. (أو من إعدادات الموبايل ← التطبيقات ← المتصفح ← الإشعارات).'
  return <><div dir="rtl" style={box}>
    <span style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 14, background: 'var(--primary, #6d5dfc)', color: '#fff', flexShrink: 0 }}><Bell size={22} /></span>
    <span style={{ flex: 1, minWidth: 180, fontSize: 13, lineHeight: 1.5 }}>
      {kind === 'ask' && <><b style={{ display: 'block', fontSize: 15 }}>متفوّتش حاجة جديدة 🔔</b>فعّل الإشعارات عشان توصلك الرسائل والمكالمات والستوريز حتى لو التطبيق مقفول.</>}
      {kind === 'blocked' && <><b style={{ display: 'block', fontSize: 15 }}>الإشعارات مقفولة 🔕</b>مش هتوصلك رسائل ولا مكالمات وإنت برّه التطبيق. فعّلها من إعدادات المتصفح.</>}
      {kind === 'ios' && 'على الآيفون الإشعارات بتشتغل بس لما تضيف FLUX للشاشة الرئيسية: اضغط زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، وافتحه من هناك.'}
    </span>
    {kind === 'ask' && <button type="button" className="fx-primary" disabled={busy} onClick={() => void enable()}>تفعيل</button>}
    {kind === 'blocked' && <button type="button" className="fx-primary" onClick={() => setHowTo(v => !v)}>إزاي أفعّلها؟</button>}
    <button type="button" className="fx-chip" onClick={later}>لاحقاً</button>
    {kind === 'blocked' && howTo && <div style={{ flexBasis: '100%', fontSize: 12.5, lineHeight: 1.8 }}>{steps}<br /><button type="button" className="fx-chip" onClick={() => void recheck()}>فعّلتها، افحص تاني</button></div>}
  </div>{tester}</>
}
