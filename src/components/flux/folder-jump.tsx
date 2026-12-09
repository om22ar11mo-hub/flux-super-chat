import { useSyncExternalStore } from 'react'
import { Archive, Folder, Lock, MessageCircle } from 'lucide-react'
import { useUnlockedFolders } from '@/lib/flux/folder-lock'
import type { Folder as FolderT } from '@/lib/flux/folders'

let isOpen = false
const ls = new Set<() => void>()
const emit = () => ls.forEach(f => f())
/** فتح وقفل قايمة المجلدات من أي مكان (الشريط الجانبي أو الدوك اللي تحت في الموبايل) */
export const folderJump = { open() { isOpen = true; emit() }, close() { isOpen = false; emit() } }
export function useFolderJumpOpen() { return useSyncExternalStore(cb => { ls.add(cb); return () => { ls.delete(cb) } }, () => isOpen, () => false) }

/** ضغطة مطوّلة على تبويب المحادثات: قايمة صغيرة فيها كل المجلدات. تسحب إصبعك على أي مجلد وترفع فيفتح (الدوك بيدير ده عن طريق data-fj)، أو تضغط عليه عادي. */
export function FolderJump({ folders, filter, onPick, onClose }: { folders: FolderT[]; filter: string; onPick: (id: string) => void; onClose: () => void }) {
  const unlocked = useUnlockedFolders()
  const items: { id: string; label: string; icon: typeof Folder; n?: number }[] = [
    { id: 'all', label: 'كل المحادثات', icon: MessageCircle },
    ...folders.map(f => ({ id: `folder:${f.id}`, label: f.name, icon: f.lock ? Lock : Folder, ...(f.lock && !unlocked.has(f.id) ? {} : { n: f.conv_ids.length }) })),
    { id: 'archived', label: 'المؤرشفة', icon: Archive },
  ]
  return <div role="presentation" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 9000 }}>
    <div role="menu" dir="rtl" onClick={e => e.stopPropagation()} style={{ position: 'fixed', bottom: 'calc(env(safe-area-inset-bottom,0px) + 86px)', left: '50%', transform: 'translateX(-50%)', width: 'min(86vw,260px)', maxHeight: '55vh', overflow: 'auto', borderRadius: 20, background: 'var(--nav-bg,var(--background))', border: '1px solid var(--glass-brd)', boxShadow: 'var(--shadow)', backdropFilter: 'blur(24px)', padding: 6, animation: 'fxpop .18s ease-out' }}>
      <style>{`.fxfj-item[data-hv="1"]{background:color-mix(in srgb,var(--primary,#7c6df2) 26%,transparent)!important;transform:scale(1.02)}.fxfj-item{transition:background .12s,transform .12s}`}</style>
      {items.map(it => <button key={it.id} type="button" role="menuitem" data-fj={it.id} className="fxfj-item" onClick={() => onPick(it.id)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px', border: 0, borderRadius: 14, background: filter === it.id ? 'color-mix(in srgb,var(--primary,#7c6df2) 18%,transparent)' : 'transparent', color: 'inherit', textAlign: 'start', fontSize: 14 }}>
        <it.icon size={18} /><span style={{ flex: 1 }}>{it.label}</span>{it.n !== undefined && <small className="subtle">{it.n}</small>}{filter === it.id && <small style={{ color: 'var(--primary,#7c6df2)' }}>●</small>}
      </button>)}
      {!folders.length && <small className="subtle" style={{ display: 'block', padding: '6px 12px 10px' }}>لسه ما عملتش مجلدات (الإعدادات ← مجلدات المحادثات).</small>}
    </div>
  </div>
}
