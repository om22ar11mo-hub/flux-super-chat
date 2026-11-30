import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Clock, Megaphone, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Sheet, PersonRow } from './overlays'

// scheduled_messages and its functions come from migration v14 and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
type Sched = { id: string; body: string; send_at: string }
const CHANGED = 'flux-sched-changed'
const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const nice = (iso: string) => new Date(iso).toLocaleString('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long' })
function at(days: number, h: number, m = 0) { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d }

/** Sends my due scheduled messages while the app is open (the server timer does it too when the app is closed). */
export function useSendDue(uid: string | undefined, onSent: () => void) {
  useEffect(() => {
    if (!uid) return
    let alive = true
    const run = async () => {
      if (document.visibilityState !== 'visible') return
      const r = await db.rpc('flux_send_my_due')
      if (alive && !r.error && Number(r.data) > 0) { onSent(); window.dispatchEvent(new Event(CHANGED)) }
    }
    void run()
    const t = window.setInterval(() => void run(), 30000)
    const v = () => void run()
    document.addEventListener('visibilitychange', v)
    return () => { alive = false; window.clearInterval(t); document.removeEventListener('visibilitychange', v) }
  }, [uid, onSent])
}

/** How many scheduled messages are waiting in this chat (for the little clock button). */
export function useScheduledCount(convId: string | undefined) {
  const [n, setN] = useState(0)
  const load = useCallback(async () => {
    if (!convId) { setN(0); return }
    const r = await db.from('scheduled_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', convId).eq('status', 'pending')
    setN(r.error ? 0 : (r.count ?? 0))
  }, [convId])
  useEffect(() => { void load(); window.addEventListener(CHANGED, load); return () => window.removeEventListener(CHANGED, load) }, [load])
  return n
}

/** Long-press on send: choose the day and the exact time. Also lists the ones already waiting in this chat, with cancel. */
export function ScheduleSheet({ uid, convId, body, onClose, onScheduled }: { uid: string; convId: string; body: string; onClose: () => void; onScheduled: () => void }) {
  const [when, setWhen] = useState(toLocalInput(at(1, 9)))
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState<Sched[]>([])
  const load = useCallback(async () => {
    const r = await db.from('scheduled_messages').select('id,body,send_at').eq('conversation_id', convId).eq('status', 'pending').order('send_at')
    setList(r.error ? [] : (r.data as Sched[]))
  }, [convId])
  useEffect(() => { void load() }, [load])
  const quick = useMemo(() => {
    const now = new Date()
    const q: { label: string; d: Date }[] = [{ label: 'بعد ساعة', d: new Date(now.getTime() + 3600e3) }]
    if (now.getHours() < 20) q.push({ label: 'النهارده 9 م', d: at(0, 21) })
    q.push({ label: 'بكرة 9 ص', d: at(1, 9) }, { label: 'بكرة 9 م', d: at(1, 21) })
    return q
  }, [])
  const date = new Date(when)
  const valid = !Number.isNaN(date.getTime()) && date.getTime() > Date.now() + 20000

  async function save() {
    if (!body || !valid || busy) return
    setBusy(true)
    const r = await db.from('scheduled_messages').insert({ user_id: uid, conversation_id: convId, body, send_at: date.toISOString() })
    setBusy(false)
    if (r.error) { toast.error(/row-level|policy/i.test(r.error.message) ? 'ما قدرتش أجدول (أقصى 50 رسالة مجدولة)' : r.error.message.includes('scheduled_messages') ? 'شغّل ملف v14 SQL الأول' : r.error.message); return }
    toast.success(`هتتبعت ${nice(date.toISOString())}`)
    window.dispatchEvent(new Event(CHANGED))
    onScheduled(); onClose()
  }
  async function cancel(id: string) {
    const r = await db.from('scheduled_messages').update({ status: 'cancelled' }).eq('id', id)
    if (r.error) { toast.error(r.error.message); return }
    window.dispatchEvent(new Event(CHANGED)); void load()
  }
  return <Sheet title="رسالة مجدولة" onClose={onClose}>
    {body && <>
      <p className="fx-sched-prev" dir="auto">{body.length > 220 ? `${body.slice(0, 220)}…` : body}</p>
      <div className="fx-chips" style={{ marginBottom: 10 }}>{quick.map(q => <button type="button" key={q.label} className="fx-chip2" onClick={() => setWhen(toLocalInput(q.d))}><Clock size={13} /> {q.label}</button>)}</div>
      <label className="fx-label" htmlFor="fx-sched-when">أو حدد اليوم والساعة بالظبط</label>
      <input id="fx-sched-when" type="datetime-local" className="fx-sched-input" value={when} min={toLocalInput(new Date())} onChange={e => setWhen(e.target.value)} />
      <p className="subtle" style={{ margin: '8px 0' }}>{valid ? `هتتبعت ${nice(date.toISOString())}` : 'اختار وقت جاي'}</p>
      <button type="button" className="fx-primary fx-go" disabled={!valid || busy} onClick={() => void save()}><CalendarClock size={17} style={{ verticalAlign: -3 }} /> {busy ? 'بنحفظ…' : 'جدولة الرسالة'}</button>
    </>}
    {list.length > 0 && <>
      <h4 className="fx-label" style={{ marginTop: 14 }}>مجدولة في الشات ده</h4>
      {list.map(s => <div className="fx-row" key={s.id}><span className="grow"><b style={{ display: 'block', fontSize: 13 }} dir="auto">{s.body.slice(0, 80)}</b><small>{nice(s.send_at)}</small></span><button type="button" className="fx-chip" aria-label="إلغاء" onClick={() => void cancel(s.id)}><Trash2 size={14} /></button></div>)}
    </>}
    {!body && !list.length && <p className="fx-empty">مفيش رسائل مجدولة هنا. اكتب رسالة واضغط مطوّل على زر الإرسال.</p>}
  </Sheet>
}

type BPerson = Parameters<typeof PersonRow>[0]['p'] & { id: string }

/** One message to many people, each in their own private chat (no group is created). */
export function BulkSendModal({ uid, friends, avatars, onClose, onDone }: { uid: string; friends: NonNullable<BPerson>[]; avatars: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [text, setText] = useState('')
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null)
  const shown = friends.filter(p => !q.trim() || `${p.display_name ?? ''} ${p.username}`.toLowerCase().includes(q.trim().toLowerCase()))
  const flip = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : p.length >= 30 ? (toast.error('أقصى حد 30 شخص في المرة'), p) : [...p, id]))
  const sending = prog !== null

  async function send() {
    const body = text.trim()
    if (!body || !picked.length || sending) return
    setProg({ done: 0, total: picked.length })
    let ok = 0; let fail = 0; let done = 0
    const queue = [...picked]
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        const c = await supabase.rpc('start_flux_conversation', { peer: id })
        const r = c.data ? await supabase.from('messages').insert({ conversation_id: c.data as string, sender_id: uid, body, kind: 'text' }) : { error: c.error }
        if (r.error) fail += 1; else ok += 1
        done += 1; setProg({ done, total: picked.length })
      }
    }
    await Promise.all([worker(), worker(), worker()])
    if (fail) toast.error(`اتبعتت لـ ${ok} وفشلت مع ${fail}`); else toast.success(`اتبعتت لـ ${ok} شخص`)
    onDone(); onClose()
  }

  return <Sheet title="رسالة جماعية" onClose={sending ? () => undefined : onClose}>
    <p className="subtle" style={{ marginTop: 0 }}>الرسالة بتوصل لكل شخص في شات خاص بيه، ومفيش جروب بيتعمل.</p>
    <textarea className="fx-textarea" rows={3} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="اكتب الرسالة…" disabled={sending} />
    <div className="fx-pick-box" style={{ margin: '10px 0' }}><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="دوّر بالاسم…" aria-label="بحث" /></div>
    <div className="fx-chips" style={{ marginBottom: 6 }}>
      <button type="button" className="fx-chip2" onClick={() => setPicked(shown.slice(0, 30).map(p => p.id))}>تحديد الكل</button>
      {picked.length > 0 && <button type="button" className="fx-chip2" onClick={() => setPicked([])}>مسح التحديد ({picked.length})</button>}
    </div>
    {shown.map(p => <PersonRow key={p.id} p={p} avatar={avatars[p.id]} selected={picked.includes(p.id)} onClick={() => flip(p.id)} />)}
    {!shown.length && <p className="fx-empty">مفيش حد بالاسم ده.</p>}
    <button type="button" className="fx-primary fx-go" style={{ marginTop: 12 }} disabled={!text.trim() || !picked.length || sending} onClick={() => void send()}>
      {sending ? `بنبعت… ${prog!.done}/${prog!.total}` : <><Megaphone size={17} style={{ verticalAlign: -3 }} /> ابعت لـ {picked.length || ''} {picked.length ? 'شخص' : ''}</>}
    </button>
  </Sheet>
}
