import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react'

export type CallLog = { id: string; caller_id: string; recipient_id: string; status: string; created_at: string; kind?: string | null; duration_seconds?: number | null }
const dur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const dayLong = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} ساعة ${Math.floor((s % 3600) / 60)} دقيقة` : s >= 60 ? `${Math.floor(s / 60)} دقيقة ${s % 60} ثانية` : `${s} ثانية`)

/** A call shown inside the chat, WhatsApp style: type (voice / video), direction, how long, and when. Tap = call back. */
export function CallLine({ c, me, onCall }: { c: CallLog; me: string; onCall: (kind: 'audio' | 'video') => void }) {
  const out = c.caller_id === me
  const video = c.kind === 'video'
  const secs = c.duration_seconds ?? 0
  const done = secs > 0 || c.status === 'completed' || c.status === 'answered'
  const missed = !done && !out
  const Icon = missed ? PhoneMissed : out ? PhoneOutgoing : PhoneIncoming
  const kindAr = video ? 'فيديو' : 'صوتية'
  const text = done ? `مكالمة ${kindAr} ${out ? 'صادرة' : 'واردة'} · ${dayLong(secs)}` : c.status === 'rejected' ? (out ? `مكالمة ${kindAr} اترفضت` : `رفضت مكالمة ${kindAr}`) : out ? `مكالمة ${kindAr} · ما ردّش` : `مكالمة ${kindAr} فايتة`
  const t = new Date(c.created_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  return <button type="button" className={`fx-callline ${missed ? 'missed' : ''}`} onClick={() => onCall(video ? 'video' : 'audio')} aria-label="اتصل تاني">
    <span className="ic">{video ? <Video size={15} /> : <Phone size={15} />}<Icon size={13} /></span>
    <span className="tx"><b>{text}</b>{done && <small dir="ltr">{dur(secs)}</small>}</span>
    <time>{t}</time>
  </button>
}
