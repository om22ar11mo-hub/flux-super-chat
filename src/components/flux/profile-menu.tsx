import { useEffect, useState, type ReactNode } from 'react'
import { Phone, Video, MessageCircle, Image as ImageIcon, Pencil, Info, Flag, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from './primitives'
import { Sheet } from './overlays'
import { ReportSheet } from './report-sheet'
import { VName, VerifiedBadge, OfficialAvatar } from './verified'
import { copyText } from './fx-ui'
import { useOfficialId } from '@/lib/flux/official'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type P = { id: string; username: string; display_name?: string | null; public_id?: string | null; verified?: boolean | null | undefined }

/** Tap on someone's photo: view photo, call, message, info, and give them your own private name. */
export function ProfileMenu({ person, avatar, isSelf, onClose, onViewPhoto, onCall, onMessage, onRenamed }: {
  person: P; avatar?: string | undefined; isSelf: boolean; onClose: () => void
  onViewPhoto: (url: string) => void; onCall: (kind: 'audio' | 'video') => void; onMessage: () => void; onRenamed: () => void
}) {
  const [bio, setBio] = useState('')
  const [showInfo, setShowInfo] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(person.display_name || person.username)
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const officialId = useOfficialId()
  const official = person.id === officialId
  const verified = official || !!person.verified

  useEffect(() => {
    let alive = true
    void supabase.from('profiles').select('bio').eq('id', person.id).maybeSingle().then(r => { if (alive) setBio((r.data?.bio as string | undefined) ?? '') })
    return () => { alive = false }
  }, [person.id])

  async function saveName() {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    const me = (await supabase.auth.getUser()).data.user?.id
    const r = me ? await db.from('contact_names').upsert({ owner_id: me, contact_id: person.id, name: n.slice(0, 60) }) : { error: true }
    setBusy(false)
    if (r.error) { toast.error('تعذر حفظ الاسم. اتأكد إنك شغّلت ملف SQL بتاع الأسماء'); return }
    toast.success('اتغيّر الاسم عندك إنت بس'); setEditing(false); onRenamed(); onClose()
  }

  const btn = (icon: ReactNode, text: string, fn: () => void) =>
    <button type="button" className="fx-chip" style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '12px 14px', justifyContent: 'flex-start' }} onClick={fn}>{icon}<span>{text}</span></button>

  return <Sheet title={person.display_name || person.username} onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'stretch' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        {official ? <OfficialAvatar size={84} /> : <Avatar name={person.display_name || person.username} src={avatar} />}
        <b style={{ fontSize: 17 }}><VName name={official ? 'FLUX' : (person.display_name || person.username)} verified={verified} size={21} /></b>
        {verified && <span className="fx-official-chip"><VerifiedBadge size={13} /> {official ? 'حساب رسمي' : 'حساب موثّق'}</span>}
        <small dir="ltr">@{person.username}</small>
      </div>
      {avatar && btn(<ImageIcon size={18} />, 'عرض الصورة', () => { onViewPhoto(avatar); onClose() })}
      {!isSelf && btn(<MessageCircle size={18} />, 'إرسال رسالة', () => { onMessage(); onClose() })}
      {!isSelf && btn(<Phone size={18} />, 'مكالمة صوتية', () => { onCall('audio'); onClose() })}
      {!isSelf && btn(<Video size={18} />, 'مكالمة فيديو', () => { onCall('video'); onClose() })}
      {btn(<Info size={18} />, showInfo ? 'إخفاء المعلومات' : 'معلومات', () => setShowInfo(s => !s))}
      {showInfo && <div className="fx-vault-text">
        <p className="fx-copyline">اسم المستخدم: <b dir="ltr">@{person.username}</b> (ثابت) <button type="button" aria-label="نسخ اسم المستخدم" onClick={() => void copyText('@' + person.username, 'اتنسخ اسم المستخدم')}><Copy size={15} /></button></p>
        {person.public_id && <p className="fx-copyline">المعرّف: <b dir="ltr">{person.public_id}</b> <button type="button" aria-label="نسخ المعرّف" onClick={() => void copyText(person.public_id ?? '', 'اتنسخ المعرّف')}><Copy size={15} /></button></p>}
        <p>{bio ? bio : 'مفيش نبذة.'}</p>
      </div>}
      {!isSelf && btn(<Pencil size={18} />, 'تغيير الاسم عندي', () => setEditing(e => !e))}
      {!isSelf && btn(<Flag size={18} />, 'إبلاغ عن المستخدم', () => setReporting(true))}
      {reporting && <ReportSheet type="user" id={person.id} label={person.display_name || person.username} onClose={() => setReporting(false)} />}
      {editing && <>
        <div className="fx-pw"><input value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="الاسم اللي عايزه" onKeyDown={e => { if (e.key === 'Enter') void saveName() }} /></div>
        <button type="button" className="fx-primary wide" disabled={busy || !name.trim()} onClick={() => void saveName()}>حفظ الاسم</button>
        <small>الاسم ده بيظهر عندك إنت بس، واسم المستخدم الأصلي ما بيتغيرش.</small>
      </>}
    </div>
  </Sheet>
}
