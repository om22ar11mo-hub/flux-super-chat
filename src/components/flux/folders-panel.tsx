import { useState } from 'react'
import { ArrowDown, ArrowUp, FolderPlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useFolders } from '@/lib/flux/folders'

/** صفحة مجلدات المحادثات في الإعدادات: إنشاء وإعادة تسمية وترتيب وحذف. المحادثات بتتضاف من قايمة المحادثات (تحديد ← مجلد). */
export function FoldersPanel({ uid }: { uid: string }) {
  const { folders, create, patch, remove, move } = useFolders(uid)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const make = async () => { if (!name.trim() || busy) return; setBusy(true); const r = await create(name); setBusy(false); if (r.error) toast.error(r.error); else setName('') }
  return <div style={{ display: 'grid', gap: 10 }}>
    <small className="subtle">كل مجلد بيظهر كتبويب فوق قايمة المحادثات. علشان تضيف محادثات: اضغط مطوّل على محادثة ← تحديد ← أيقونة المجلد.</small>
    {folders.map((f, i) => <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', borderRadius: 14, background: 'var(--glass)' }}>
      <input defaultValue={f.name} maxLength={30} aria-label="اسم المجلد" onBlur={e => { const v = e.target.value.trim(); if (v && v !== f.name) void patch(f.id, { name: v }); else e.target.value = f.name }} style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, color: 'inherit', fontSize: 15 }} />
      <small className="subtle">{f.conv_ids.length} محادثة</small>
      <button type="button" aria-label="لفوق" disabled={i === 0} onClick={() => void move(f.id, -1)} style={{ background: 'none', border: 0, color: 'inherit', opacity: i === 0 ? 0.3 : 1 }}><ArrowUp size={17} /></button>
      <button type="button" aria-label="لتحت" disabled={i === folders.length - 1} onClick={() => void move(f.id, 1)} style={{ background: 'none', border: 0, color: 'inherit', opacity: i === folders.length - 1 ? 0.3 : 1 }}><ArrowDown size={17} /></button>
      <button type="button" aria-label="حذف المجلد" onClick={() => { if (window.confirm(`حذف مجلد «${f.name}»؟ المحادثات نفسها مش هتتمسح.`)) void remove(f.id) }} style={{ background: 'none', border: 0, color: 'var(--destructive,#e5484d)' }}><Trash2 size={17} /></button>
    </div>)}
    {!folders.length && <small className="subtle">لسه مفيش مجلدات.</small>}
    <div style={{ display: 'flex', gap: 8 }}>
      <input value={name} maxLength={30} onChange={e => setName(e.target.value)} placeholder="اسم مجلد جديد" style={{ flex: 1, padding: '10px 14px', borderRadius: 14, border: '1px solid var(--glass-brd)', background: 'transparent', color: 'inherit' }} />
      <button type="button" className="fx-primary" disabled={busy || !name.trim()} onClick={() => void make()}><FolderPlus size={16} /> إنشاء</button>
    </div>
  </div>
}
