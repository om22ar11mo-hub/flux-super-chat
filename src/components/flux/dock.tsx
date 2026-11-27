import { useState, useRef } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Check, Plus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { MAX_ACCOUNTS, readAccounts, rememberCurrent, switchTo, type SavedAccount } from '@/lib/flux/accounts'
import { Avatar } from './primitives'
import { FxLoading } from './fx-ui'

type Item = { id: string; label: string; icon: LucideIcon }
const HOLD = 300

/**
 * Bottom dock (mobile): the tabs, the FLUX AI orb and the profile picture, as separate glass circles.
 *  - tap a circle: opens it            - hold a circle, slide to another one and let go: switches to it (like iOS)
 *  - tap the picture: the account page - hold the picture, slide to an account and let go: switches to that account
 * Everything runs on pointer events and only changes classes, so nothing re-renders while the finger moves.
 */
export function Dock({ items, active, badge, onChange, onAi, meId, meName, meSrc }: {
  items: Item[]; active: string; badge?: Record<string, number>; onChange: (id: string) => void; onAi?: () => void
  meId: string; meName: string; meSrc?: string | undefined
}) {
  const navigate = useNavigate()
  const nav = useRef<HTMLElement>(null)
  const st = useRef({ id: '', mode: '' as '' | 'scrub' | 'acc', x: 0, y: 0, moved: false, timer: 0 })
  const [hover, setHover] = useState('')
  const [lens, setLens] = useState<{ left: number; width: number } | null>(null)
  const [accOpen, setAccOpen] = useState(false)
  const [accHover, setAccHover] = useState('')
  const [accs, setAccs] = useState<SavedAccount[]>([])
  const [switching, setSwitching] = useState<SavedAccount | null>(null)

  const buzz = () => { try { navigator.vibrate?.(10) } catch { /* not supported */ } }
  const dkAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-dk]')?.dataset['dk'] ?? ''
  const accAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-acc]')?.dataset['acc'] ?? ''
  const lensFor = (id: string) => {
    const b = nav.current?.querySelector<HTMLElement>(`[data-dk="${id}"]`)
    return b ? { left: b.offsetLeft, width: b.offsetWidth } : null
  }

  function openAccounts() {
    const list = readAccounts()
    // the signed-in account always comes first, even if it was not saved on this device yet
    const cur = list.find(a => a.id === meId) ?? { id: meId, email: '', name: meName, access_token: '', refresh_token: '' }
    setAccs([cur, ...list.filter(a => a.id !== meId)])
    setAccOpen(true)
    void rememberCurrent()
  }
  function pick(id: string) {
    if (id === 'ai') onAi?.()
    else if (id === 'me') void navigate({ to: '/settings' })
    else onChange(id)
  }
  async function chooseAccount(id: string) {
    if (id === meId) return
    if (id === '__add') { void rememberCurrent().then(() => navigate({ to: '/add-account' })); return }
    const target = accs.find(a => a.id === id)
    if (!target) return
    setSwitching(target)
    const r = await switchTo(id)
    if (!r.ok) { setSwitching(null); toast.error(r.error ?? 'تعذر التبديل'); return }
    window.location.assign('/')
  }

  const end = (cancel: boolean) => {
    const s = st.current
    window.clearTimeout(s.timer)
    if (s.mode === 'scrub') { if (!cancel && hover) pick(hover); setHover(''); setLens(null) }
    else if (s.mode === 'acc') { if (!cancel && accHover) void chooseAccount(accHover); setAccOpen(false); setAccHover('') }
    else if (!cancel && s.id && !s.moved) pick(s.id)
    s.id = ''; s.mode = ''
  }

  return <nav ref={nav} className="fx-dock" aria-label="التنقل" onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      const id = dkAt(e.clientX, e.clientY)
      if (!id) return
      const s = st.current
      window.clearTimeout(s.timer)
      s.id = id; s.mode = ''; s.moved = false; s.x = e.clientX; s.y = e.clientY
      nav.current?.setPointerCapture(e.pointerId)
      s.timer = window.setTimeout(() => {
        if (id === 'me') { s.mode = 'acc'; openAccounts() } else { s.mode = 'scrub'; setHover(id); setLens(lensFor(id)) }
        buzz()
      }, id === 'me' ? 350 : HOLD)
    }}
    onPointerMove={e => {
      const s = st.current
      if (!s.id) return
      if (Math.abs(e.clientX - s.x) > 10 || Math.abs(e.clientY - s.y) > 10) s.moved = true
      if (s.mode === 'scrub') {
        const id = dkAt(e.clientX, e.clientY)
        if (id && id !== 'me' && id !== hover) { setHover(id); setLens(lensFor(id)); buzz() }
      } else if (s.mode === 'acc') {
        const a = accAt(e.clientX, e.clientY)
        if (a !== accHover) { setAccHover(a); if (a) buzz() }
      } else if (s.moved) window.clearTimeout(s.timer) // sliding before the hold finished is not a long press
    }}
    onPointerUp={() => end(false)} onPointerCancel={() => end(true)}>
    {lens && <span className="fx-lens2" style={{ left: lens.left, width: lens.width }} />}
    {items.map(it => <button type="button" key={it.id} data-dk={it.id} aria-label={it.label} title={it.label}
      className={`fx-dock-btn ${active === it.id ? 'active' : ''} ${hover === it.id ? 'hover' : ''}`} onClick={e => { if (e.detail === 0) onChange(it.id) }}>
      <it.icon size={22} />{!!badge?.[it.id] && <b>{badge[it.id]}</b>}
    </button>)}
    {onAi && <button type="button" data-dk="ai" aria-label="FLUX AI" title="FLUX AI" className={`fx-dock-btn ai ${hover === 'ai' ? 'hover' : ''}`} onClick={e => { if (e.detail === 0) onAi() }}><span className="fx-orb" /></button>}
    <button type="button" data-dk="me" aria-label="حسابي" title="حسابي" className="fx-dock-btn me" onClick={e => { if (e.detail === 0) void navigate({ to: '/settings' }) }}>
      <span className="fx-meav">{meSrc ? <img src={meSrc} alt="" draggable={false} /> : (meName || '؟').trim().charAt(0).toUpperCase()}</span>
    </button>

    {accOpen && <div className="fx-accpop" role="menu" aria-label="الحسابات">
      <small>ارفع صباعك على الحساب اللي عايزه</small>
      {accs.map(a => <div key={a.id} data-acc={a.id} role="menuitem" className={`fx-accrow ${accHover === a.id ? 'hv' : ''}`}>
        <Avatar name={a.name} small />
        <span className="grow"><b>{a.name}</b>{a.email && <small dir="ltr">{a.email}</small>}</span>
        {a.id === meId && <Check size={17} aria-label="الحساب الحالي" />}
      </div>)}
      {accs.length < MAX_ACCOUNTS && <div data-acc="__add" role="menuitem" className={`fx-accrow ${accHover === '__add' ? 'hv' : ''}`}><span className="fx-accplus"><Plus size={18} /></span><span className="grow"><b>إضافة حساب</b></span></div>}
    </div>}
    {switching && <div className="fx-switching" dir="rtl"><Avatar name={switching.name} /><FxLoading text={`بنبدّل لحساب ${switching.name}…`} /></div>}
  </nav>
}
