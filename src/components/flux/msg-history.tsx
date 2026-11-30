import { useEffect, useState } from 'react'
import { AlertCircle, Pencil, X } from 'lucide-react'
import { myChatChanges, type ChatLine } from '@/lib/flux/deleted-messages.functions'

const KIND_AR: Record<string, string> = { image: '📷 صورة', video: '🎬 فيديو', voice: '🎤 رسالة صوتية', audio: '🎤 رسالة صوتية', file: '📎 ملف', sticker: '🏷️ ستيكر' }
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
const RED = '#e5484d'
const cache = new Map<string, { at: number; lines: ChatLine[] }>()

/** Premium: tap an edited or deleted message in the chat to see what it said before (and after) and when it changed. */
export function MsgHistorySheet({ convId, msgId, onClose }: { convId: string; msgId: string; onClose: () => void }) {
  const [line, setLine] = useState<ChatLine | null | undefined>(undefined)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    const hit = cache.get(convId)
    const pick = (lines: ChatLine[]) => lines.find(l => l.id === msgId) ?? null
    if (hit && Date.now() - hit.at < 20000 && pick(hit.lines)) { setLine(pick(hit.lines)); return }
    myChatChanges({ data: { convId } }).then(r => { cache.set(convId, { at: Date.now(), lines: r.lines }); if (alive) setLine(pick(r.lines)) }).catch(e => { if (alive) { setLine(null); setErr(e instanceof Error ? e.message : 'حصل خطأ') } })
    return () => { alive = false }
  }, [convId, msgId])
  const bodyOf = (l: ChatLine) => KIND_AR[l.kind] ? `${KIND_AR[l.kind]}${l.body && l.kind === 'file' ? ` · ${l.body}` : ''}` : l.body
  return <div className="fx-sheet-bg" onClick={onClose}>
    <div className="fx-sheet-card" dir="rtl" onClick={e => e.stopPropagation()}>
      <header><h3>{line?.state === 'deleted' ? <><AlertCircle size={18} color={RED} /> رسالة محذوفة</> : <><Pencil size={17} /> رسالة معدّلة</>}</h3><button type="button" aria-label="إغلاق" onClick={onClose}><X size={18} /></button></header>
      {line === undefined ? <p className="subtle">جارٍ التحميل…</p> : !line ? <p className="subtle" style={{ color: err ? RED : undefined }}>{err || 'مفيش سجل للرسالة دي (الميزة بتسجّل من وقت تفعيلها).'}</p> : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <small className="subtle">{line.mine ? 'إنت' : line.sender} · اتبعتت {when(line.created_at)}</small>
        {line.state === 'deleted' && <>
          <div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(229,72,77,.1)', border: `1px solid ${RED}66` }}>
            <small style={{ color: RED, fontWeight: 700 }}>الرسالة كانت</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 3 }}>{bodyOf(line)}</div>
          </div>
          {line.deleted_at && <small className="subtle">اتمسحت {when(line.deleted_at)}</small>}
        </>}
        {line.state === 'edited' && <>
          {(line.history ?? []).map((h, i) => <div key={i} style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.12)', border: '1px solid rgba(255,159,28,.5)' }}>
            <small style={{ color: '#f59e0b', fontWeight: 700 }}>{i === 0 ? 'قبل التعديل' : `نسخة سابقة ${i + 1}`} · {when(h.at)}</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 3, textDecoration: 'line-through', opacity: .8 }}>{h.old}</div>
          </div>)}
          <div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(52,211,153,.12)', border: '1px solid rgba(52,211,153,.5)' }}>
            <small style={{ color: '#10b981', fontWeight: 700 }}>بعد التعديل (الحالية)</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 3 }}>{bodyOf(line)}</div>
          </div>
        </>}
        {line.state === 'normal' && <p className="subtle">الرسالة دي مفيهاش تعديلات.</p>}
      </div>}
    </div>
  </div>
}
