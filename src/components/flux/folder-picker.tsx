import { useState } from 'react'
import { FolderPlus, Folder as FolderIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { useFolders, type Folder } from '@/lib/flux/folders'
import { Check } from 'lucide-react'
import { useUnlockedFolders } from '@/lib/flux/folder-lock'
import { FolderUnlockSheet } from './folder-lock'

/** اختيار مجلد (أو إنشاء مجلد جديد) لإضافة محادثات محددة ليه. */
export function FolderPicker({ uid, convIds, onClose, onDone }: { uid: string; convIds: string[]; onClose: () => void; onDone?: () => void }) {
  const { folders, create, addConvs, removeConvs, patch } = useFolders(uid)
  const unlocked = useUnlockedFolders()
  const [unlockFor, setUnlockFor] = useState<Folder | null>(null)
  const single = convIds.length === 1 ? convIds[0]! : null
  const takeOut = async (f: Folder) => { if (!single) return; setBusy(true); const e = await removeConvs(f.id, [single]); setBusy(false); if (e) toast.error(e); else { toast.success('اتشالت من المجلد'); onDone?.(); onClose() } }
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
      {folders.map(f => <button key={f.id} type="button" className="fx-row" disabled={busy} onClick={() => { const inside = !!single && f.conv_ids.includes(single); if (!inside) void add(f.id); else if (f.lock && !unlocked.has(f.id)) setUnlockFor(f); else void takeOut(f) }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14, border: 0, background: 'var(--glass)', color: 'inherit', textAlign: 'start' }}><FolderIcon size={18} /><span style={{ flex: 1 }}>{f.name}</span><small className="subtle">{f.conv_ids.length}</small>{single && f.conv_ids.includes(single) && <><Check size={16} /><small className="subtle">إخراج</small></>}</button>)}
      {!folders.length && <small className="subtle">لسه مفيش مجلدات. اعمل أول مجلد من تحت.</small>}
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={name} maxLength={30} onChange={e => setName(e.target.value)} placeholder="اسم مجلد جديد" style={{ flex: 1, padding: '10px 14px', borderRadius: 14, border: '1px solid var(--glass-brd)', background: 'transparent', color: 'inherit' }} />
        <button type="button" className="fx-primary" disabled={busy || !name.trim()} onClick={() => void make()}><FolderPlus size={16} /> إنشاء</button>
      </div>
    </div>
    {unlockFor && <FolderUnlockSheet uid={uid} folder={unlockFor} onResetLock={l => patch(unlockFor.id, { lock: l })} onUnlocked={() => { const f = unlockFor; setUnlockFor(null); void takeOut(f) }} onClose={() => setUnlockFor(null)} />}
  </Sheet>
}
