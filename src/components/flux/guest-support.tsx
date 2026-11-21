import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { bubbleStyle, listStyle } from './inbox'
import { guestSupportList, guestSupportSend } from '@/lib/flux/guest-support.functions'

type GMsg = { id: string; from_admin: boolean; body: string; created_at: string }
const TOKEN_KEY = 'flux-guest-support-token'
const CONTACT_KEY = 'flux-guest-support-contact'

function readLocal(k: string): string { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
function writeLocal(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* storage unavailable */ } }
function guestToken(): string {
  let t = readLocal(TOKEN_KEY)
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(t)) {
    t = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '').slice(0, 40)
    writeLocal(TOKEN_KEY, t)
  }
  return t
}
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'تعذر الإرسال')

/** "مساعدة" on the login / sign-up screen: chat with FLUX support without an account. */
export function GuestSupportSheet({ onClose, defaultContact = '' }: { onClose: () => void; defaultContact?: string }) {
  const [msgs, setMsgs] = useState<GMsg[]>([])
  const [contact, setContact] = useState(() => readLocal(CONTACT_KEY) || defaultContact)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try { const r = await guestSupportList({ data: { token: guestToken() } }); setMsgs(r.messages) } catch { /* offline: keep what we have */ }
  }, [])

  useEffect(() => {
    void load()
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 6000)
    return () => window.clearInterval(t)
  }, [load])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  async function send() {
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    try {
      const c = contact.trim()
      writeLocal(CONTACT_KEY, c)
      await guestSupportSend({ data: { token: guestToken(), ...(c ? { contact: c } : {}), body } })
      setText(''); await load()
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }

  return <Sheet title="مساعدة والدعم" onClose={onClose}>
    <div dir="rtl">
      <p className="fx-vault-text">
        نسيت كلمة المرور؟ استخدم «نسيت كلمة المرور؟». عندك جهاز تاني مسجّل؟ اختار «ربط جهاز» من القائمة (⋮).
        ولو محتاج مساعدة تانية اكتب لفريق الدعم هنا، حتى لو لسه معندكش حساب.
      </p>
      <div className="fx-pw">
        <input dir="ltr" value={contact} maxLength={120} placeholder="إيميلك أو اسم المستخدم (اختياري، عشان الدعم يعرفك)" onChange={e => setContact(e.target.value)} />
      </div>
      <div style={listStyle}>
        {msgs.map(m => <div key={m.id} style={bubbleStyle(!m.from_admin)}>
          {m.from_admin && <b style={{ display: 'block', fontSize: 12, opacity: .7 }}>فريق الدعم</b>}
          {m.body}
          <div style={{ fontSize: 11, opacity: .6, marginTop: 4 }}>{timeLabel(m.created_at)}</div>
        </div>)}
        <div ref={end} />
      </div>
      <div className="fx-pw">
        <input value={text} maxLength={1000} placeholder="اكتب رسالتك…" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send() }} />
      </div>
      <button type="button" className="fx-primary wide" disabled={busy || !text.trim()} onClick={() => void send()}>إرسال</button>
    </div>
  </Sheet>
}
