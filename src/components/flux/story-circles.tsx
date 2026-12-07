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

/** قصص الهيدر (زي تليجرام): ملتصقة جنب بعض في طرف سطر العنوان، وبسحبة قصيرة لتحت بتتفرد في نفس المكان.
 *  الحركة كلها بـ transform من المتغير --pz-s اللي بيكتبه PullZone. الاتجاه بيتعكس حسب لغة الواجهة (RTL/LTR). */
const HEAD_CSS = `
.section-heading{--dir:-1;position:relative;height:calc(56px + var(--pz-s2,0) * var(--sr-h,96px));min-height:0;align-items:flex-start;margin-bottom:4px}
.section-heading:dir(ltr){--dir:1}
[dir=ltr] .section-heading{--dir:1}
.section-heading>h1{height:56px;display:flex;align-items:center;transform-origin:calc(50% + var(--dir) * -50%) 50%;transform:scale(calc(1 - var(--pz-s2,0) * .18));opacity:calc(1 - var(--pz-s2,0) * .25)}
.section-heading>span{margin-top:15px;opacity:calc(1 - var(--pz-s2,0))}
.fxz-sh{--dir:-1;position:absolute;inset:0;container-type:inline-size;display:flex;align-items:flex-start;gap:12px;padding:60px 14px 0;overflow:hidden;scrollbar-width:none;pointer-events:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.fxz-sh::-webkit-scrollbar{display:none}
.fxz-sh:dir(ltr){--dir:1}
[dir=ltr] .fxz-sh{--dir:1}
.conversation-sidebar[data-sx="1"] .fxz-sh{overflow-x:auto;pointer-events:auto}
.fxz-it{flex:none;width:46px;position:relative;display:block;padding:0;border:0;background:none;color:inherit;cursor:pointer;pointer-events:auto;-webkit-tap-highlight-color:transparent;
transform-origin:calc(50% + var(--dir) * -50%) 0;will-change:transform;
transform:translate3d(calc(var(--dir) * (1 - var(--pz-s2,0)) * max(0px, 100cqw - 54px - var(--ci) * 17px - var(--i) * 58px)),calc((1 - var(--pz-s2,0)) * -45px),0) scale(calc(.565 + .435 * var(--pz-s2,0)))}
.fxz-it[data-far]{opacity:calc(var(--pz-s2,0) * var(--pz-s2,0))}
.conversation-sidebar[data-sx="0"] .fxz-it[data-far]{pointer-events:none}
.fxz-ring{position:relative;display:block;width:46px;height:46px;border-radius:50%;padding:2.5px;box-sizing:border-box}
.fxz-in{display:block;width:100%;height:100%;border-radius:50%;overflow:hidden;border:1.5px solid var(--background)}
.fxz-in .flux-avatar{width:100%!important;height:100%!important;font-size:15px!important;border:0!important;box-shadow:none!important}
.fxz-nm{display:block;width:62px;margin-inline-start:-8px;margin-top:3px;text-align:center;font-size:11px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:calc(var(--pz-s2,0) * var(--pz-s2,0))}
.fxz-plus{position:absolute;inset-inline-end:-3px;bottom:-3px;width:20px;height:20px;border-radius:50%;background:var(--primary,#7c5cff);color:#fff;display:grid;place-items:center;border:2px solid var(--background)}
`

export function StoryHeader({ meName, meAvatar, myCount, order, archived, groups, viewed, people, avatars, officialId, onMine, onAdd, onOpen, onHold }: {
  meName: string; meAvatar?: string | undefined; myCount: number
  order: string[]; archived?: string[] | undefined; groups: Record<string, Item[]>; viewed: Set<string>
  people: Record<string, P>; avatars: Record<string, string>; officialId: string | null
  onMine: () => void; onAdd: () => void; onOpen: (id: string, index: number) => void; onHold?: ((id: string) => void) | undefined
}) {
  const lp = useLongPress()
  const has = (id: string) => (groups[id] ?? []).length > 0
  const unseenAt = (id: string) => (groups[id] ?? []).findIndex(x => !viewed.has(x.id))
  const others = order.filter(has).sort((a, b) => Number(unseenAt(a) < 0) - Number(unseenAt(b) < 0))
  const arch = (archived ?? []).filter(has)
  type It = { key: string; ring: string; inner: React.ReactNode; label: string; click: () => void; hold?: (() => void) | undefined; badge?: React.ReactNode; dim?: boolean; ci: number }
  const mk = (id: string, ci: number, dim: boolean): It => {
    const first = unseenAt(id), close = (groups[id] ?? []).some(x => x.audience_mode === 'only'), off = id === officialId
    return { key: id, ring: close ? CLOSE : first < 0 ? SEEN : UNSEEN, inner: off ? <OfficialAvatar size={40} /> : <Avatar name={nm(people[id])} src={avatars[id]} />, label: off ? 'FLUX' : nm(people[id]), click: () => onOpen(id, first < 0 ? 0 : first), hold: onHold && !off ? () => onHold(id) : undefined, dim, ci }
  }
  const items: It[] = [
    { key: 'me', ring: myCount ? UNSEEN : 'transparent', inner: <Avatar name={meName} src={meAvatar} />, label: 'حالتي', click: myCount ? onMine : onAdd, ci: -1,
      badge: <i className="fxz-plus" onClick={e => { e.stopPropagation(); onAdd() }}><Plus size={12} /></i> },
    ...others.map((id, k) => mk(id, k < 3 ? k : -1, false)),
    ...arch.map(id => mk(id, -1, true)),
  ]
  return <div className="fxz-sh" aria-label="القصص">
    <style>{HEAD_CSS}</style>
    {items.map((it, i) => <button type="button" key={it.key} className="fxz-it" data-far={it.ci < 0 ? '1' : undefined} onClick={it.click} {...(it.hold ? lp(it.hold) : {})} aria-label={it.label}
      style={{ ['--i' as string]: i, ['--ci' as string]: Math.max(0, it.ci), zIndex: 40 - i, ...(it.dim ? { filter: 'saturate(.5)' } : {}) }}>
      <span className="fxz-ring" style={{ background: it.ring }}><span className="fxz-in">{it.inner}</span>{it.badge}</span>
      <small className="fxz-nm">{it.label}</small>
    </button>)}
  </div>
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
