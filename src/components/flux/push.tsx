import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { toast } from 'sonner'
import { getPushKey, savePush, pushDiagnose } from '@/lib/flux/push.functions'

const DISMISS_KEY = 'flux-push-dismissed'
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

/** Mount once in the chat list: asks for permission (banner) and keeps the subscription in sync. */
export function PushManager({ userId, muted }: { userId: string; muted: string[] }) {
  const [perm, setPerm] = useState<NotificationPermission>(() => (supported() ? Notification.permission : 'denied'))
  const [hidden, setHidden] = useState(() => { try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < 3 * 86400000 } catch { return false } })
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<string[] | null>(null)
  const [testing, setTesting] = useState(false)
  const mutedKey = muted.join(',')

  useEffect(() => {
    if (!supported() || perm !== 'granted') return
    const t = window.setTimeout(() => { void ensureSubscription(muted).catch(() => undefined) }, 800)
    return () => window.clearTimeout(t)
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
      }
    } catch { toast.error('تعذر تفعيل الإشعارات') } finally { setBusy(false) }
  }
  function later() { try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* ignore */ } setHidden(true) }

  async function test() {
    if (testing) return
    setTesting(true); setReport(['جاري الفحص…'])
    try { setReport(await runDiagnosis(muted)) } finally { setTesting(false) }
  }
  const showBanner = supported() && perm === 'default' && !hidden
  const tester = <div dir="rtl" style={{ margin: '4px 12px' }}>
    <button type="button" className="fx-chip" disabled={testing} onClick={() => void test()}>🔔 اختبار الإشعارات</button>
    {report && <div style={{ marginTop: 6, padding: '8px 10px', borderRadius: 12, background: 'rgba(127,127,127,.14)', fontSize: 12.5, lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>{report.join('\n')}</div>}
  </div>
  if (!showBanner) return tester
  return <><div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 12px', padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.14)', border: '1px solid rgba(255,159,28,.4)' }}>
    <Bell size={20} style={{ flexShrink: 0, color: '#ff9f1c' }} />
    <span style={{ flex: 1, fontSize: 13, lineHeight: 1.5 }}>فعّل الإشعارات عشان توصلك الرسائل والمكالمات حتى والتطبيق مقفول.</span>
    <button type="button" className="fx-primary" disabled={busy} onClick={() => void enable()}>تفعيل</button>
    <button type="button" className="fx-chip" onClick={later}>لاحقاً</button>
  </div>{tester}</>
}
