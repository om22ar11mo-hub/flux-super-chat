import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { toast } from 'sonner'
import { getPushKey, savePush } from '@/lib/flux/push.functions'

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

/** Mount once in the chat list: asks for permission (banner) and keeps the subscription in sync. */
export function PushManager({ userId, muted }: { userId: string; muted: string[] }) {
  const [perm, setPerm] = useState<NotificationPermission>(() => (supported() ? Notification.permission : 'denied'))
  const [hidden, setHidden] = useState(() => { try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < 3 * 86400000 } catch { return false } })
  const [busy, setBusy] = useState(false)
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

  if (!supported() || perm !== 'default' || hidden) return null
  return <div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 12px', padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.14)', border: '1px solid rgba(255,159,28,.4)' }}>
    <Bell size={20} style={{ flexShrink: 0, color: '#ff9f1c' }} />
    <span style={{ flex: 1, fontSize: 13, lineHeight: 1.5 }}>فعّل الإشعارات عشان توصلك الرسائل والمكالمات حتى والتطبيق مقفول.</span>
    <button type="button" className="fx-primary" disabled={busy} onClick={() => void enable()}>تفعيل</button>
    <button type="button" className="fx-chip" onClick={later}>لاحقاً</button>
  </div>
}
