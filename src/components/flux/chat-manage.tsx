import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera, Crown, LogOut, ShieldCheck, ShieldOff, UserMinus, UserPlus, Check, Pencil, Flag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { uploadMedia, useSignedUrl } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { VName } from './verified'
import { RoomAccess } from './room-access'
import { Sheet } from './overlays'
import { ReportSheet } from './report-sheet'

// flux_chat_manage and the new columns are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type P = { id: string; username: string; display_name?: string | null; verified?: boolean | null | undefined }
type Role = 'member' | 'admin'
const nm = (p?: P) => (p ? p.display_name || p.username : 'مستخدم')

/** Manage a group or community: name, photo, members, admins, ownership, leave. */
export function ChatManage({ conv, selfId, people, friends, avatars, photoPath, onClose, onChanged }: {
  conv: { id: string; title: string | null; kind: string; members: string[]; ownerId?: string | undefined; channel?: boolean | undefined; communityId?: string | undefined }
  selfId: string; people: Record<string, P>; friends: P[]; avatars: Record<string, string>; photoPath?: string | undefined
  onClose: () => void; onChanged: () => void
}) {
  const [roles, setRoles] = useState<Record<string, Role>>({})
  const [title, setTitle] = useState(conv.title ?? '')
  const [desc, setDesc] = useState('')
  const [editName, setEditName] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [path, setPath] = useState(photoPath ?? '')
  const photo = useSignedUrl('avatars', path)
  const file = useRef<HTMLInputElement>(null)

  const isOwner = conv.ownerId === selfId
  const isAdmin = isOwner || roles[selfId] === 'admin'
  const isComm = !!conv.communityId

  const loadRoles = useCallback(async () => {
    const r = await db.from('conversation_members').select('user_id,role').eq('conversation_id', conv.id)
    if (r.error) return
    const m: Record<string, Role> = {}
    ;((r.data ?? []) as { user_id: string; role: Role }[]).forEach(x => { m[x.user_id] = x.role })
    setRoles(m)
  }, [conv.id])
  useEffect(() => { void loadRoles() }, [loadRoles])
  useEffect(() => {
    if (!conv.communityId) return
    void supabase.from('communities').select('description').eq('id', conv.communityId).maybeSingle().then(r => setDesc((r.data?.description as string | undefined) ?? ''))
  }, [conv.communityId])

  async function act(a: string, target?: string, val?: string, ok?: string) {
    setBusy(true)
    const r = await db.rpc('flux_chat_manage', { conv: conv.id, act: a, target: target ?? null, val: val ?? null })
    setBusy(false)
    if (r.error) { toast.error(r.error.message || 'تعذر التنفيذ. اتأكد إنك شغّلت ملف SQL الجديد'); return false }
    if (ok) toast.success(ok)
    await loadRoles(); onChanged(); return true
  }

  async function uploadPhoto(f?: File) {
    if (!f || !f.type.startsWith('image/')) return
    setBusy(true)
    const up = await uploadMedia(f, selfId, undefined, 'avatars')
    setBusy(false)
    if (!up.path) { toast.error('فشل رفع الصورة'); return }
    const old = path
    if (await act('avatar', undefined, up.path, 'اتغيّرت الصورة')) { setPath(up.path); if (old) void supabase.storage.from('avatars').remove([old]) }
  }

  async function removePhoto() {
    if (!path || busy) return
    if (!window.confirm('تحذف الصورة نهائياً؟')) return
    setBusy(true)
    const rm = await supabase.storage.from('avatars').remove([path])
    setBusy(false)
    if (rm.error) { toast.error('تعذر حذف الصورة. اتأكد إنك شغّلت ملف SQL الجديد'); return }
    if (await act('avatar', undefined, '', 'اتحذفت الصورة')) setPath('')
  }

  const candidates = friends.filter(f => !conv.members.includes(f.id))
  const label = conv.channel ? 'القناة' : isComm ? 'الروم' : 'المجموعة'

  const chip = (icon: ReactNode, text: string, fn: () => void, danger = false) =>
    <button type="button" className="fx-chip" disabled={busy} aria-label={text} title={text} style={danger ? { color: '#e5484d' } : undefined} onClick={fn}>{icon}</button>

  return <Sheet title={conv.title ?? label} onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
        <Avatar name={conv.title ?? label} src={photo || undefined} />
        {isAdmin && <div style={{ display: 'flex', gap: 6 }}><button type="button" className="fx-chip" disabled={busy} onClick={() => file.current?.click()}><Camera size={14} /> تغيير الصورة</button>{path && <button type="button" className="fx-chip" disabled={busy} style={{ color: '#e5484d' }} onClick={() => void removePhoto()}><Trash2 size={14} /> حذف الصورة</button>}</div>}
        {!editName
          ? <b>{conv.title ?? label}{isAdmin && <button type="button" aria-label="تعديل الاسم" style={{ background: 'none', border: 0, marginInlineStart: 6, cursor: 'pointer', color: 'inherit' }} onClick={() => setEditName(true)}><Pencil size={14} /></button>}</b>
          : <div className="fx-pw" style={{ width: '100%' }}><input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && title.trim()) void act('rename', undefined, title.trim(), 'اتغيّر الاسم').then(() => setEditName(false)) }} /></div>}
        {editName && <button type="button" className="fx-primary" disabled={busy || !title.trim()} onClick={() => void act('rename', undefined, title.trim(), 'اتغيّر الاسم').then(() => setEditName(false))}>حفظ الاسم</button>}
        {!(conv.channel && !isAdmin) && <small>{conv.members.length} عضو</small>}
      </div>
      {isComm && isAdmin && <>
        <div className="fx-pw"><input value={desc} maxLength={300} placeholder="وصف الروم" onChange={e => setDesc(e.target.value)} /></div>
        <button type="button" className="fx-chip" disabled={busy} onClick={() => void act('describe', undefined, desc.trim(), 'اتحفظ الوصف')}><Check size={14} /> حفظ الوصف</button>
      </>}

      {isComm && conv.communityId && <RoomAccess commId={conv.communityId} isOwner={isOwner} isStaff={isAdmin} isChannel={!!conv.channel} />}
      {(!conv.channel || isAdmin) && <>
      <h4 className="fx-label">الأعضاء</h4>
      {conv.members.map(id => {
        const owner = id === conv.ownerId; const adm = roles[id] === 'admin'
        return <div key={id} className="fx-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Avatar name={nm(people[id])} src={avatars[id]} small />
          <span className="grow"><span><VName name={nm(people[id])} verified={people[id]?.verified} size={16} />{id === selfId ? ' (أنت)' : ''}</span>
            <small style={{ display: 'block' }}>{owner ? 'المالك' : adm ? 'مشرف' : ''}</small></span>
          {owner && <Crown size={16} />}
          {isOwner && !owner && <>
            {adm ? chip(<ShieldOff size={14} />, 'إلغاء الإشراف', () => void act('remove_admin', id, undefined, 'اتلغى الإشراف'))
                 : chip(<ShieldCheck size={14} />, 'تعيين مشرف', () => void act('make_admin', id, undefined, 'اتعيّن مشرف'))}
            {chip(<Crown size={14} />, 'نقل الملكية', () => { if (window.confirm(`تنقل ملكية ${label} لـ ${nm(people[id])}؟ هيبقى هو المالك وإنت هتفضل مشرف.`)) void act('transfer', id, undefined, 'اتنقلت الملكية') })}
          </>}
          {isAdmin && !owner && id !== selfId && (isOwner || !adm) && chip(<UserMinus size={14} />, 'إزالة', () => { if (window.confirm(`تشيل ${nm(people[id])}؟`)) void act('remove', id, undefined, 'اتشال العضو') }, true)}
        </div>
      })}
      </>}

      {isAdmin && candidates.length > 0 && <>
        <h4 className="fx-label">إضافة أعضاء</h4>
        {candidates.map(p => <button type="button" key={p.id} className="fx-row clickable" style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          onClick={() => setPicked(x => x.includes(p.id) ? x.filter(y => y !== p.id) : [...x, p.id])}>
          <Avatar name={nm(p)} src={avatars[p.id]} small /><span className="grow">{nm(p)}</span>{picked.includes(p.id) && <Check size={16} />}
        </button>)}
        <button type="button" className="fx-primary wide" disabled={busy || !picked.length}
          onClick={async () => { for (const id of picked) await act('add', id); toast.success('تمت الإضافة'); setPicked([]) }}><UserPlus size={16} /> إضافة</button>
      </>}

      {isComm && !isOwner && <button type="button" className="fx-chip" style={{ justifyContent: 'center' }} onClick={() => setReporting(true)}><Flag size={14} /> إبلاغ عن {label}</button>}
      {reporting && conv.communityId && <ReportSheet type="community" id={conv.communityId} label={conv.title ?? label} onClose={() => setReporting(false)} />}
      <button type="button" className="fx-chip" disabled={busy} style={{ color: '#e5484d', justifyContent: 'center' }}
        onClick={async () => { if (window.confirm(`تغادر ${label}؟`) && await act('leave', undefined, undefined, 'غادرت')) onClose() }}><LogOut size={14} /> مغادرة {label}</button>
      {isOwner && conv.members.length > 1 && <small>لو عايز تغادر، انقل الملكية لعضو الأول (زر التاج جنب العضو).</small>}
    </div>
    <input ref={file} hidden type="file" accept="image/*" onChange={e => { void uploadPhoto(e.target.files?.[0]); e.target.value = '' }} />
  </Sheet>
}
