import { useEffect, useState } from 'react'
import { ArrowRight, Eye } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { parentChildChats, parentChildMessages, type ViewChat, type ViewMessage } from '@/lib/flux/parental-view.functions'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'حصل خطأ، جرّب تاني')
const KIND_AR: Record<string, string> = { image: '📷 صورة', video: '🎬 فيديو', audio: '🎤 رسالة صوتية', voice: '🎤 رسالة صوتية', file: '📎 ملف', sticker: '🏷️ ستيكر' }
const preview = (kind: string, body: string) => (kind !== 'text' && KIND_AR[kind]) || body || '…'
const time = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })

/** Parent's read-only window into a supervised child's conversations. It has no input box and the server exposes no write path. */
export function ParentalViewer({ childId, childName, onClose }: { childId: string; childName: string; onClose: () => void }) {
  const [chats, setChats] = useState<ViewChat[] | null>(null)
  const [open, setOpen] = useState<ViewChat | null>(null)
  const [messages, setMessages] = useState<ViewMessage[] | null>(null)

  useEffect(() => {
    let alive = true
    parentChildChats({ data: { childId } }).then(r => { if (alive) setChats(r.chats) }).catch(e => { if (alive) { setChats([]); toast.error(msg(e)) } })
    return () => { alive = false }
  }, [childId])

  useEffect(() => {
    if (!open) return
    let alive = true
    setMessages(null)
    parentChildMessages({ data: { childId, convId: open.id } }).then(r => { if (alive) setMessages(r.messages) }).catch(e => { if (alive) { setMessages([]); toast.error(msg(e)) } })
    return () => { alive = false }
  }, [open, childId])

  return <Sheet title={open ? open.title : `محادثات ${childName}`} onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div role="note" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', borderRadius: 12, background: 'rgba(127,127,127,.14)', fontSize: 13 }}><Eye size={16} /> عرض للقراءة فقط. مفيش إرسال ولا تعديل من هنا.</div>
      {open && <button type="button" className="fx-chip" style={{ alignSelf: 'flex-start' }} onClick={() => { setOpen(null); setMessages(null) }}><ArrowRight size={14} /> رجوع للمحادثات</button>}

      {!open && (chats === null ? <p className="subtle">جارٍ التحميل…</p>
        : !chats.length ? <p className="subtle">مفيش محادثات لسه.</p>
        : chats.map(c => <button type="button" key={c.id} className="fx-row clickable" style={{ textAlign: 'right' }} onClick={() => setOpen(c)}>
          <span className="grow"><b>{c.title}</b><small style={{ display: 'block', opacity: .75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.last ? `${c.last.mine ? 'هو: ' : ''}${preview(c.last.kind, c.last.body)}` : 'مفيش رسايل'}</small></span>
          {c.last && <small className="subtle">{time(c.last.created_at)}</small>}
        </button>))}

      {open && (messages === null ? <p className="subtle">جارٍ التحميل…</p>
        : !messages.length ? <p className="subtle">مفيش رسايل.</p>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{messages.map(m => <div key={m.id} style={{ alignSelf: m.mine ? 'flex-start' : 'flex-end', maxWidth: '86%', padding: '8px 12px', borderRadius: 14, background: m.mine ? 'rgba(127,127,127,.22)' : 'rgba(127,127,127,.12)' }}>
          <small style={{ display: 'block', opacity: .7 }}>{m.mine ? childName : m.sender}</small>
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.deleted ? <i style={{ opacity: .6 }}>🚫 رسالة محذوفة</i> : preview(m.kind, m.body)}</div>
          <small style={{ display: 'block', opacity: .55, textAlign: 'end' }}>{time(m.created_at)}</small>
        </div>)}</div>)}
    </div>
  </Sheet>
}
