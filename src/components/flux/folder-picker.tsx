import { useState } from 'react'
import { FolderPlus, Folder as FolderIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { useFolders } from '@/lib/flux/folders'

/** اختيار مجلد (أو إنشاء مجلد جديد) لإضافة محادثات محددة ليه. */
export function FolderPicker({ uid, convIds, onClose, onDone }: { uid: string; convIds: string[]; onClose: () => void; onDone?: () => void }) {
  const { folders, create, addConvs } = useFolders(uid)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const add = async (id: string) => { setBusy(true); const e = await addConvs(id, convIds); setBusy(false); if (e) toast.error(e); else { toast.success('اتضافت للمجلد'); onDone?.(); onClose() } }
  const make = async () => {
    if (!name.trim() || busy) return
    setBusy(true); const r = await create(name, convIds); setBusy(false)
    if (r.error) toast.error(r.error); else { toast.success('اتعمل المجلد'); onDone?.(); onClose() }
  }
  return <Sheet title="إضافة لمجلد" onClose={onClose}>
    <div style={{ display: 'grid', gap: 8, paddingBottom: 12 }}>
      {folders.map(f => <button key={f.id} type="button" className="fx-row" disabled={busy} onClick={() => void add(f.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14, border: 0, background: 'var(--glass)', color: 'inherit', textAlign: 'start' }}><FolderIcon size={18} /><span style={{ flex: 1 }}>{f.name}</span><small className="subtle">{f.conv_ids.length}</small></button>)}
      {!folders.length && <small className="subtle">لسه مفيش مجلدات. اعمل أول مجلد من تحت.</small>}
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={name} maxLength={30} onChange={e => setName(e.target.value)} placeholder="اسم مجلد جديد" style={{ flex: 1, padding: '10px 14px', borderRadius: 14, border: '1px solid var(--glass-brd)', background: 'transparent', color: 'inherit' }} />
        <button type="button" className="fx-primary" disabled={busy || !name.trim()} onClick={() => void make()}><FolderPlus size={16} /> إنشاء</button>
      </div>
    </div>
  </Sheet>
}
