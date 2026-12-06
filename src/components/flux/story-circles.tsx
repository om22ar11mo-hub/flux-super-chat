import { useEffect, useState } from 'react'
import { Plus, Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from './primitives'
import { OfficialAvatar } from './verified'
import { Sheet, useLongPress } from './overlays'

interface P { id: string; username: string; display_name: string | null; verified?: boolean | null | undefined }
const nm = (p?: P) => (p ? p.display_name || p.username : 'مستخدم')
type Item = { id: string; audience_mode?: string | null }

const UNSEEN = 'linear-gradient(135deg,#ffb020,#ff3b8d 55%,#8a3cff)'
const SEEN = 'rgba(150,150,165,.5)'
const CLOSE = 'linear-gradient(135deg, color-mix(in oklch, var(--avatar-pink) 72%, var(--background)), var(--avatar-pink))'

/** Round story bubbles at the top of the chats (the "circles" look). */
export function StoryCircles({ meName, meAvatar, myCount, order, groups, viewed, people, avatars, officialId, onMine, onAdd, onOpen, archived, onHold, hideMe }: {
  archived?: string[] | undefined; onHold?: ((id: string) => void) | undefined; hideMe?: boolean | undefined
  meName: string; meAvatar?: string | undefined; myCount: number
  order: string[]; groups: Record<string, Item[]>; viewed: Set<string>
  people: Record<string, P>; avatars: Record<string, string>; officialId: string | null
  onMine: () => void; onAdd: () => void; onOpen: (id: string, index: number) => void
}) {
  const lp = useLongPress()
  const bubble = (ring: string, inner: React.ReactNode, label: string, onClick: () => void, key: string, badge?: React.ReactNode, hold?: () => void) =>
    <button type="button" key={key} onClick={onClick} {...(hold ? lp(hold) : {})} aria-label={label} style={{ flex: '0 0 auto', width: 72, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>
      <span style={{ position: 'relative', width: 66, height: 66, borderRadius: '50%', padding: 3, background: ring, display: 'grid', placeItems: 'center' }}>
        <span style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--background)', display: 'grid', placeItems: 'center' }}>{inner}</span>
        {badge}
      </span>
      <small style={{ maxWidth: 72, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11, opacity: .85 }}>{label}</small>
    </button>
  const one = (id: string) => {
    const lst = groups[id] ?? []; if (!lst.length) return null
    const first = lst.findIndex(x => !viewed.has(x.id)); const allSeen = first < 0
    const close = lst.some(x => x.audience_mode === 'only')
    const isOff = id === officialId
    return bubble(close ? CLOSE : allSeen ? SEEN : UNSEEN, isOff ? <OfficialAvatar size={60} /> : <Avatar name={nm(people[id])} src={avatars[id]} />, isOff ? 'FLUX' : nm(people[id]), () => onOpen(id, allSeen ? 0 : first), id, undefined, onHold && !isOff ? () => onHold(id) : undefined)
  }
  if (hideMe && !order.length) return null
  return <div dir="rtl" style={{ display: 'flex', gap: 12, overflowX: 'auto', padding: '8px 14px 12px', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
    {!hideMe && bubble(myCount ? UNSEEN : 'transparent', <Avatar name={meName} src={meAvatar} />, 'حالتي', myCount ? onMine : onAdd, 'me',
      <i onClick={e => { e.stopPropagation(); onAdd() }} style={{ position: 'absolute', insetInlineEnd: -2, bottom: -2, width: 22, height: 22, borderRadius: '50%', background: 'var(--primary, #7c5cff)', color: '#fff', display: 'grid', placeItems: 'center', border: '2px solid var(--background)' }}><Plus size={13} /></i>)}
    {order.map(id => one(id))}
    {(archived?.length ?? 0) > 0 && <><span aria-hidden style={{ flex: '0 0 auto', alignSelf: 'center', width: 1, height: 44, background: 'var(--glass-brd)' }} />{archived!.map(id => <span key={id} style={{ flex: '0 0 auto', opacity: 0.55 }}>{one(id)}</span>)}</>}
  </div>
}

/** دواير صغيرة متداخلة جنب العنوان (زي تليجرام): بتظهر لما القصص تتضم، والضغط عليها بيفتح القصة. الشكل بيتحكم فيه PullZone */
export function StoryChips({ order, groups, viewed, people, avatars, officialId, onOpen }: {
  order: string[]; groups: Record<string, Item[]>; viewed: Set<string>
  people: Record<string, P>; avatars: Record<string, string>; officialId: string | null
  onOpen: (id: string, index: number) => void
}) {
  const unseenAt = (id: string) => (groups[id] ?? []).findIndex(x => !viewed.has(x.id))
  const ids = order.filter(id => (groups[id] ?? []).length).sort((a, b) => Number(unseenAt(a) < 0) - Number(unseenAt(b) < 0)).slice(0, 3)
  if (!ids.length) return null
  const first = ids[0]!
  return <button type="button" className="fxz-chips" aria-label="القصص" onClick={() => { const i = unseenAt(first); onOpen(first, i < 0 ? 0 : i) }}>
    {ids.map((id, i) => {
      const close = (groups[id] ?? []).some(x => x.audience_mode === 'only')
      return <span key={id} className="fxz-chip" style={{ zIndex: 3 - i, background: close ? CLOSE : unseenAt(id) < 0 ? SEEN : UNSEEN }}>
        <span>{id === officialId ? <OfficialAvatar size={22} /> : <Avatar name={nm(people[id])} src={avatars[id]} />}</span>
      </span>
    })}
  </button>
}

/* Close friends: my private list. A story sent to them is only seen by them (green ring). */
export function CloseFriendsSheet({ me, friends, avatars, onApply, onClose }: {
  me: string; friends: P[]; avatars: Record<string, string>; onApply: (ids: string[]) => void; onClose: () => void
}) {
  const [sel, setSel] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any

  useEffect(() => {
    let alive = true
    void (async () => {
      try { const r = await db.from('close_friends').select('friend_id').eq('owner_id', me); if (alive && !r.error) setSel(((r.data ?? []) as { friend_id: string }[]).map(x => x.friend_id)) } catch { /* table not installed yet */ }
      if (alive) setReady(true)
    })()
    return () => { alive = false }
  }, [me]) // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (id: string) => setSel(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id])
  async function save() {
    setBusy(true)
    try {
      const d = await db.from('close_friends').delete().eq('owner_id', me)
      if (d.error) throw new Error(d.error.message)
      if (sel.length) { const i = await db.from('close_friends').insert(sel.map(f => ({ owner_id: me, friend_id: f }))); if (i.error) throw new Error(i.error.message) }
      onApply(sel); onClose()
    } catch { toast.error('تعذر حفظ القائمة. اتأكد إنك شغّلت ملف SQL الجديد (v13)') }
    setBusy(false)
  }
  return <Sheet title="الأصدقاء المقربون" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p className="fx-vault-text">اختار اللي عاوزهم يشوفوا الحالة بتاعتك بس. بتظهر عندهم بحلقة خضراء.</p>
      {!ready && <Loader2 className="spin" size={18} />}
      {ready && friends.length === 0 && <p className="fx-empty">مفيش أصدقاء لسه.</p>}
      {friends.map(f => <button type="button" key={f.id} className="fx-row clickable" onClick={() => flip(f.id)} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Avatar name={nm(f)} src={avatars[f.id]} small /><span className="grow">{nm(f)}</span>{sel.includes(f.id) && <Check size={16} />}
      </button>)}
      <button type="button" className="fx-primary wide" disabled={busy || sel.length === 0} onClick={() => void save()}>{busy ? <Loader2 size={16} className="spin" /> : null} حفظ واستخدام ({sel.length})</button>
    </div>
  </Sheet>
}
