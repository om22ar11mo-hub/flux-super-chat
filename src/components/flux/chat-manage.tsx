import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Camera, ChevronLeft, Crown, LogOut, ShieldCheck, ShieldOff, UserMinus, UserPlus, Users, Check, Pencil, Flag, Trash2, Search, Share2, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { uploadMedia, useSignedUrl } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { VName } from './verified'
import { RoomAccess } from './room-access'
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
  const [page, setPage] = useState<'main' | 'members' | 'add' | 'share' | 'settings'>('main')
  const [q, setQ] = useState('')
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
  const canSeeMembers = !conv.channel || isAdmin
  const match = (p?: P) => !q.trim() || nm(p).toLowerCase().includes(q.trim().toLowerCase()) || (p?.username ?? '').toLowerCase().includes(q.trim().toLowerCase())
  const go = (pg: typeof page) => { setQ(''); setPage(pg) }
  const back = () => { if (page === 'main') onClose(); else go('main') }

  const chip = (icon: ReactNode, text: string, fn: () => void, danger = false) =>
    <button type="button" className="fx-chip" disabled={busy} aria-label={text} title={text} style={danger ? { color: '#e5484d' } : undefined} onClick={fn}>{icon}</button>
  const item = (icon: ReactNode, title: string, hint: string | undefined, fn: () => void) =>
    <button type="button" className="fx-row clickable fx-page-item" onClick={fn}>{icon}<span className="grow"><b>{title}</b>{hint && <small style={{ display: 'block', opacity: .7 }}>{hint}</small>}</span><ChevronLeft size={16} style={{ opacity: .5 }} /></button>
  const titles = { main: `معلومات ${label}`, members: 'الأعضاء', add: 'إضافة أعضاء', share: `مشاركة ${label}`, settings: `إعدادات ${label}` }

  const memberRow = (id: string) => {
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
  }
  const searchBox = <div className="fx-pw" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Search size={16} /><input value={q} placeholder="بحث بالاسم" onChange={e => setQ(e.target.value)} style={{ flex: 1 }} /></div>

  const content = <div className="fx-page" dir="rtl" role="dialog" aria-label={titles[page]}>
    <header className="fx-page-top"><button type="button" aria-label="رجوع" onClick={back}><ArrowRight size={20} /></button><h1>{titles[page]}</h1></header>
    <div className="fx-page-body">

      {page === 'main' && <>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '8px 0' }}>
          <div style={{ width: 110, height: 110 }}><Avatar name={conv.title ?? label} src={photo || undefined} /></div>
          {isAdmin && <div style={{ display: 'flex', gap: 6 }}><button type="button" className="fx-chip" disabled={busy} onClick={() => file.current?.click()}><Camera size={14} /> تغيير الصورة</button>{path && <button type="button" className="fx-chip" disabled={busy} style={{ color: '#e5484d' }} onClick={() => void removePhoto()}><Trash2 size={14} /> حذف الصورة</button>}</div>}
          {!editName
            ? <b style={{ fontSize: 20 }}>{conv.title ?? label}{isAdmin && <button type="button" aria-label="تعديل الاسم" style={{ background: 'none', border: 0, marginInlineStart: 6, cursor: 'pointer', color: 'inherit' }} onClick={() => setEditName(true)}><Pencil size={15} /></button>}</b>
            : <div className="fx-pw" style={{ width: '100%' }}><input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && title.trim()) void act('rename', undefined, title.trim(), 'اتغيّر الاسم').then(() => setEditName(false)) }} /></div>}
          {editName && <button type="button" className="fx-primary" disabled={busy || !title.trim()} onClick={() => void act('rename', undefined, title.trim(), 'اتغيّر الاسم').then(() => setEditName(false))}>حفظ الاسم</button>}
          {canSeeMembers && <small className="subtle">{conv.members.length} عضو</small>}
        </div>

        {isComm && <section className="fx-page-card">
          <h4 className="fx-label">النبذة</h4>
          {isAdmin
            ? <><div className="fx-pw"><input value={desc} maxLength={300} placeholder={`نبذة عن ${label}`} onChange={e => setDesc(e.target.value)} /></div>
                <button type="button" className="fx-chip" disabled={busy} onClick={() => void act('describe', undefined, desc.trim(), 'اتحفظت النبذة')}><Check size={14} /> حفظ النبذة</button></>
            : <p className="fx-vault-text">{desc || 'مفيش نبذة.'}</p>}
        </section>}

        <section className="fx-page-card">
          {isAdmin && item(<UserPlus size={20} />, 'إضافة أعضاء', 'اختار من أصدقائك', () => go('add'))}
          {canSeeMembers && item(<Users size={20} />, 'الأعضاء', `${conv.members.length} عضو`, () => go('members'))}
          {isComm && conv.communityId && item(<Share2 size={20} />, `مشاركة ${label}`, 'نسخ اللينك أو مشاركته على تطبيق تاني', () => go('share'))}
          {isComm && conv.communityId && (isOwner || isAdmin) && item(<SlidersHorizontal size={20} />, `إعدادات ${label}`, 'الخصوصية ومين يقدر يكتب', () => go('settings'))}
        </section>

        <section className="fx-page-card">
          {isComm && !isOwner && <button type="button" className="fx-row clickable" style={{ color: '#e5484d' }} onClick={() => setReporting(true)}><Flag size={18} /> إبلاغ عن {label}</button>}
          <button type="button" className="fx-row clickable" disabled={busy} style={{ color: '#e5484d' }} onClick={async () => { if (window.confirm(`تغادر ${label}؟`) && await act('leave', undefined, undefined, 'غادرت')) onClose() }}><LogOut size={18} /> مغادرة {label}</button>
          {isOwner && conv.members.length > 1 && <small className="subtle" style={{ padding: '0 10px' }}>لو عايز تغادر، انقل الملكية لعضو الأول من صفحة الأعضاء (زر التاج).</small>}
        </section>
      </>}

      {page === 'members' && canSeeMembers && <>
        {searchBox}
        {(() => {
          const staff = conv.members.filter(id => (id === conv.ownerId || roles[id] === 'admin') && match(people[id]))
          const rest = conv.members.filter(id => !(id === conv.ownerId || roles[id] === 'admin') && match(people[id]))
          return <>
            {staff.length > 0 && <><h4 className="fx-label">المالك والمشرفين ({staff.length})</h4>{staff.map(memberRow)}</>}
            {rest.length > 0 && <><h4 className="fx-label">الأعضاء ({rest.length})</h4>{rest.map(memberRow)}</>}
            {!staff.length && !rest.length && <small className="subtle">مفيش نتيجة.</small>}
          </>
        })()}
      </>}

      {page === 'add' && isAdmin && <>
        {searchBox}
        {candidates.filter(match).map(p => <button type="button" key={p.id} className="fx-row clickable" style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          onClick={() => setPicked(x => x.includes(p.id) ? x.filter(y => y !== p.id) : [...x, p.id])}>
          <Avatar name={nm(p)} src={avatars[p.id]} small /><span className="grow">{nm(p)}</span>{picked.includes(p.id) && <Check size={16} />}
        </button>)}
        {candidates.length === 0 && <small className="subtle">كل أصدقائك أعضاء بالفعل.</small>}
        <button type="button" className="fx-primary wide fx-page-cta" disabled={busy || !picked.length}
          onClick={async () => { for (const id of picked) await act('add', id); toast.success('تمت الإضافة'); setPicked([]); go('main') }}><UserPlus size={16} /> إضافة {picked.length > 0 ? `(${picked.length})` : ''}</button>
      </>}

      {page === 'share' && conv.communityId && <RoomAccess commId={conv.communityId} isOwner={isOwner} isStaff={isAdmin} isChannel={!!conv.channel} part="link" />}
      {page === 'settings' && conv.communityId && <RoomAccess commId={conv.communityId} isOwner={isOwner} isStaff={isAdmin} isChannel={!!conv.channel} part="settings" />}
    </div>
    {reporting && conv.communityId && <ReportSheet type="community" id={conv.communityId} label={conv.title ?? label} onClose={() => setReporting(false)} />}
    <input ref={file} hidden type="file" accept="image/*" onChange={e => { void uploadPhoto(e.target.files?.[0]); e.target.value = '' }} />
  </div>
  return typeof document === 'undefined' ? null : createPortal(content, document.body)
}
