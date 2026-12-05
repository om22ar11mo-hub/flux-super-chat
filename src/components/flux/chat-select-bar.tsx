import { useState } from 'react'
import { Archive, BellOff, Bell, FolderPlus, Pin, Trash2, X } from 'lucide-react'
import { FolderPicker } from './folder-picker'
import { toast } from 'sonner'
import { chatSelect, useChatSelect } from './chat-select'

type Prefs = { pinned: string[]; muted: string[]; archived: string[] }
type PrefKey = 'pinned' | 'muted' | 'archived'

const CSS = `
.fxsb{display:flex;align-items:center;gap:6px;padding:10px 12px;position:sticky;top:0;z-index:30;background:var(--nav-bg,var(--background));border-bottom:1px solid var(--glass-brd);animation:fxsbIn .22s ease-out}
@keyframes fxsbIn{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}
.fxsb b{flex:1;font-size:17px}
.fxsb button{width:42px;height:42px;border-radius:50%;border:0;background:transparent;color:inherit;display:grid;place-items:center}
.fxsb button:active{background:var(--glass)}
.fxsb .danger{color:var(--destructive,#e5484d)}
.contact-row.selected-multi{background:color-mix(in srgb,var(--primary,#7c6df2) 16%,transparent)}
.fx-avlp{position:relative}
.fx-selchk{position:absolute;bottom:-2px;inset-inline-end:-2px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--prim-bg,var(--primary,#7c6df2));color:var(--prim-fg,#fff);border:2px solid var(--background);font-style:normal;font-size:12px;animation:fxpop .18s ease-out}
`

export function ChatSelectBar({ uid, prefs, togglePref, convs, deleteChatForMe }: {
  uid: string
  prefs: Prefs
  togglePref: (key: PrefKey, id: string, force?: boolean) => void
  convs: { id: string }[]
  deleteChatForMe: (c: never) => Promise<void>
}) {
  const { ids } = useChatSelect()
  const [picker, setPicker] = useState(false)
  const all = (k: PrefKey) => ids.length > 0 && ids.every(id => prefs[k].includes(id))
  const setAll = (k: PrefKey) => { const want = !all(k); ids.forEach(id => togglePref(k, id, want)); chatSelect.clear() }
  const pin = () => {
    const want = !all('pinned')
    const adding = ids.filter(id => !prefs.pinned.includes(id)).length
    if (want && prefs.pinned.length + adding > 4) { toast.error('ما ينفعش تثبّت أكتر من 4 محادثات'); return }
    ids.forEach(id => togglePref('pinned', id, want)); chatSelect.clear()
  }
  const del = async () => {
    if (!window.confirm(`حذف ${ids.length} محادثة من عندك؟`)) return
    const list = convs.filter(c => ids.includes(c.id))
    chatSelect.clear()
    for (const c of list) await deleteChatForMe(c as never)
  }
  return <div className="fxsb"><style>{CSS}</style>
    <button type="button" aria-label="إلغاء التحديد" onClick={chatSelect.clear}><X /></button>
    <b>{ids.length}</b>
    <button type="button" aria-label="تثبيت" onClick={pin}><Pin size={20} /></button>
    <button type="button" aria-label="كتم" onClick={() => setAll('muted')}>{all('muted') ? <Bell size={20} /> : <BellOff size={20} />}</button>
    <button type="button" aria-label="إضافة لمجلد" onClick={() => setPicker(true)}><FolderPlus size={20} /></button>
    <button type="button" aria-label="أرشفة" onClick={() => setAll('archived')}><Archive size={20} /></button>
    <button type="button" className="danger" aria-label="حذف" onClick={() => void del()}><Trash2 size={20} /></button>
    {picker && <FolderPicker uid={uid} convIds={ids} onClose={() => setPicker(false)} onDone={chatSelect.clear} />}
  </div>
}
