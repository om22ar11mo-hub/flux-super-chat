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

/** Styles for the AI mark and for sliding between tabs. They live here so this one file is the whole change. */
const DOCK_CSS = `
.fx-dock .fx-dock-btn.ai { background: radial-gradient(circle at 30% 20%, #2b1d6e, #140c3a 72%) !important; border-color: rgba(255,255,255,.16) !important; box-shadow: 0 6px 18px rgba(150,80,255,.35) !important; }
.fx-dock .fx-aimark { width: 74%; height: 74%; display: block; filter: drop-shadow(0 0 6px rgba(255,110,160,.55)); }
.fx-dock.scrubbing .fx-dock-btn { transition: none !important; }
.fx-dock { align-items: flex-end !important; }
.fx-dock .fx-dock-col { display: flex; flex-direction: column; align-items: center; gap: 10px; flex: none; }
.fx-dock .fx-dock-col .fx-dock-btn.ai { width: min(40px, 10.6vw) !important; height: min(40px, 10.6vw) !important; }
.fx-dock .fx-dock-col .fx-dock-btn.ai.hover { transform: translateY(-4px) scale(1.18) !important; }
`

/** The FLUX "F" with an AI sparkle: the logo of the assistant button. */
function AiMark() {
  return <svg className="fx-aimark" viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <linearGradient id="fxai-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb45c" /><stop offset=".55" stopColor="#ff5f8f" /><stop offset="1" stopColor="#b44cff" /></linearGradient>
    </defs>
    <circle cx="24" cy="24" r="20.5" fill="none" stroke="url(#fxai-g)" strokeWidth="3.4" />
    <path d="M17.5 14.5h13.2v4.1h-8.5v4.2h7.1v4h-7.1v7.2h-4.7z" fill="url(#fxai-g)" />
    <path d="M35.2 8.2l1.35 3.15 3.15 1.35-3.15 1.35-1.35 3.15-1.35-3.15-3.15-1.35 3.15-1.35z" fill="#fff" />
  </svg>
}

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
  const st = useRef({ id: '', cur: '', mode: '' as '' | 'scrub' | 'acc', x: 0, y: 0, moved: false, timer: 0 })
  const [hover, setHover] = useState('')
  const [accOpen, setAccOpen] = useState(false)
  const [accHover, setAccHover] = useState('')
  const [accs, setAccs] = useState<SavedAccount[]>([])
  const [switching, setSwitching] = useState<SavedAccount | null>(null)

  const buzz = () => { try { navigator.vibrate?.(10) } catch { /* not supported */ } }
  const dkAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-dk]')?.dataset['dk'] ?? ''
  const accAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-acc]')?.dataset['acc'] ?? ''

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
    if (s.mode === 'scrub') { if (!cancel && hover === 'ai') pick('ai'); setHover(''); nav.current?.classList.remove('scrubbing') }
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
        if (id === 'me') { s.mode = 'acc'; openAccounts() } else { s.mode = 'scrub'; s.cur = id; setHover(id === 'ai' ? 'ai' : ''); nav.current?.classList.add('scrubbing') }
        buzz()
      }, id === 'me' ? 350 : HOLD)
    }}
    onPointerMove={e => {
      const s = st.current
      if (!s.id) return
      if (Math.abs(e.clientX - s.x) > 10 || Math.abs(e.clientY - s.y) > 10) s.moved = true
      if (s.mode === 'scrub') {
        const id = dkAt(e.clientX, e.clientY)
        if (id && id !== 'me' && id !== s.cur) {
          s.cur = id; buzz()
          if (id === 'ai') setHover('ai')            // the AI panel opens when you let go
          else { setHover(''); onChange(id) }        // a tab opens the moment the finger reaches it
        }
      } else if (s.mode === 'acc') {
        const a = accAt(e.clientX, e.clientY)
        if (a !== accHover) { setAccHover(a); if (a) buzz() }
      } else if (s.moved) window.clearTimeout(s.timer) // sliding before the hold finished is not a long press
    }}
    onPointerUp={() => end(false)} onPointerCancel={() => end(true)}>
    {items.map(it => <button type="button" key={it.id} data-dk={it.id} aria-label={it.label} title={it.label}
      className={`fx-dock-btn ${active === it.id ? 'active' : ''} ${hover === it.id ? 'hover' : ''}`} onClick={e => { if (e.detail === 0) onChange(it.id) }}>
      <it.icon size={22} />{!!badge?.[it.id] && <b>{badge[it.id]}</b>}
    </button>)}
    <style>{DOCK_CSS}</style>
    <div className="fx-dock-col">
      {onAi && <button type="button" data-dk="ai" aria-label="FLUX AI" title="FLUX AI" className={`fx-dock-btn ai ${hover === 'ai' ? 'hover' : ''}`} onClick={e => { if (e.detail === 0) onAi() }}><AiMark /></button>}
      <button type="button" data-dk="me" aria-label="حسابي" title="حسابي" className="fx-dock-btn me" onClick={e => { if (e.detail === 0) void navigate({ to: '/settings' }) }}>
        <span className="fx-meav">{meSrc ? <img src={meSrc} alt="" draggable={false} /> : (meName || '؟').trim().charAt(0).toUpperCase()}</span>
      </button>
    </div>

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
