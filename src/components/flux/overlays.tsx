import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, PointerEvent as RPointerEvent } from 'react'
import { X, Reply, Copy, Pencil, Trash2, Pin, BellOff, Bell, Archive, EyeOff, Star, UserPlus, Check, Plus, Radio, UsersRound, Crown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { useI18n } from '@/lib/flux/i18n'

export interface OPerson { id: string; display_name: string | null; handle: string | null; avatar_path?: string | null; status?: string | null }
export interface OConversation { id: string; type: string; title: string | null; channel_handle?: string | null; avatar_path?: string | null; community_id?: string | null; last_message_preview?: string | null; updated_at?: string }

/* ---------- long press hook (420ms) ---------- */
export function useLongPress<T = unknown>(onLongPress: (payload: T, pos: { x: number; y: number }) => void, ms = 420) {
  const timer = useRef<number | null>(null)
  const pos = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const start = useCallback((payload: T, e: RPointerEvent) => {
    pos.current = { x: e.clientX, y: e.clientY }
    timer.current = window.setTimeout(() => {
      onLongPress(payload, pos.current)
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate(20) } catch {}
      }
    }, ms)
  }, [onLongPress, ms])
  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  return {
    onPointerDown: (payload: T) => (e: RPointerEvent) => start(payload, e),
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
  }
}

/* ---------- glass modal backdrop ---------- */
function Backdrop({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fx-overlay-backdrop" onClick={onClose}>
      <div className="fx-overlay-shell" onClick={e => e.stopPropagation()}>{children}</div>
    </div>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Backdrop onClose={onClose}>
      <div className="fx-sheet">
        <header className="fx-sheet-head">
          <button type="button" className="fx-sheet-close" onClick={onClose} aria-label="close"><X size={18} /></button>
          <h3 className="fx-sheet-title">{title}</h3>
          <span style={{ width: 32 }} />
        </header>
        <div className="fx-sheet-body">{children}</div>
      </div>
    </Backdrop>
  )
}

/* ---------- message menu ---------- */
export function MessageMenu({
  x, y, canEdit, isFavorite, onReply, onCopy, onEdit, onDelete, onFavorite, onClose,
}: {
  x: number; y: number; canEdit: boolean; isFavorite?: boolean
  onReply: () => void; onCopy: () => void; onEdit?: () => void; onDelete?: () => void; onFavorite?: () => void; onClose: () => void
}) {
  const { tr } = useI18n()
  const style = useMemo(() => {
    const w = 210; const h = canEdit ? 210 : 130
    const top = Math.min(window.innerHeight - h - 16, Math.max(16, y - 40))
    const left = Math.min(window.innerWidth - w - 16, Math.max(16, x - w / 2))
    return { top, left, width: w }
  }, [x, y, canEdit])

  return (
    <div className="fx-menu-backdrop" onClick={onClose}>
      <div className="fx-glass-menu" style={style} onClick={e => e.stopPropagation()}>
        <button type="button" onClick={() => { onReply(); onClose() }}><Reply size={16} /><span>{tr('reply')}</span></button>
        <button type="button" onClick={() => { onCopy(); onClose() }}><Copy size={16} /><span>{tr('copy')}</span></button>
        {onFavorite && <button type="button" onClick={() => { onFavorite(); onClose() }}><Star size={16} className={isFavorite ? 'fx-starred' : ''} /><span>{isFavorite ? tr('unfavorite') : tr('favorite')}</span></button>}
        {canEdit && onEdit && <button type="button" onClick={() => { onEdit(); onClose() }}><Pencil size={16} /><span>{tr('edit')}</span></button>}
        {canEdit && onDelete && <button type="button" className="danger" onClick={() => { onDelete(); onClose() }}><Trash2 size={16} /><span>{tr('delete')}</span></button>}
      </div>
    </div>
  )
}

/* ---------- chat row menu ---------- */
export function ChatRowMenu({
  x, y, isPinned, isMuted, isArchived, isHidden,
  onPin, onMute, onArchive, onHide, onDelete, onClose,
}: {
  x: number; y: number; isPinned?: boolean; isMuted?: boolean; isArchived?: boolean; isHidden?: boolean
  onPin: () => void; onMute: () => void; onArchive: () => void; onHide: () => void; onDelete: () => void; onClose: () => void
}) {
  const { tr } = useI18n()
  const style = useMemo(() => {
    const w = 220; const h = 230
    const top = Math.min(window.innerHeight - h - 16, Math.max(16, y - 20))
    const left = Math.min(window.innerWidth - w - 16, Math.max(16, x - w / 2))
    return { top, left, width: w }
  }, [x, y])

  return (
    <div className="fx-menu-backdrop" onClick={onClose}>
      <div className="fx-glass-menu" style={style} onClick={e => e.stopPropagation()}>
        <button type="button" onClick={() => { onPin(); onClose() }}><Pin size={16} /><span>{isPinned ? tr('unpin') : tr('pin')}</span></button>
        <button type="button" onClick={() => { onMute(); onClose() }}>{isMuted ? <Bell size={16} /> : <BellOff size={16} />}<span>{isMuted ? tr('unmute') : tr('mute')}</span></button>
        <button type="button" onClick={() => { onArchive(); onClose() }}><Archive size={16} /><span>{isArchived ? tr('unarchive') : tr('archive')}</span></button>
        <button type="button" onClick={() => { onHide(); onClose() }}><EyeOff size={16} /><span>{isHidden ? tr('unhide') : tr('hide')}</span></button>
        <button type="button" className="danger" onClick={() => { onDelete(); onClose() }}><Trash2 size={16} /><span>{tr('delete_chat')}</span></button>
      </div>
    </div>
  )
}

/* ---------- chat peek (Telegram-like instant preview) ---------- */
export function ChatPeekModal({
  conversation, avatarUrl, onClose, onOpen,
}: {
  conversation: OConversation; avatarUrl: string; onClose: () => void; onOpen: () => void
}) {
  const { tr } = useI18n()
  const [messages, setMessages] = useState<{ id: string; content: string | null; created_at: string }[]>([])
  useEffect(() => {
    let active = true
    void (async () => {
      const { data } = await supabase.from('messages').select('id, content, created_at').eq('conversation_id', conversation.id).order('created_at', { ascending: false }).limit(6)
      if (active && data) setMessages(data.reverse())
    })()
    return () => { active = false }
  }, [conversation.id])

  return (
    <Backdrop onClose={onClose}>
      <div className="fx-peek-card">
        <header className="fx-peek-head">
          <Avatar url={avatarUrl} name={conversation.title || 'Chat'} size={44} />
          <div className="fx-peek-meta">
            <h4>{conversation.title || tr('chat')}</h4>
            <span>{conversation.type}</span>
          </div>
        </header>
        <div className="fx-peek-body">
          {messages.length === 0 ? <p className="fx-peek-empty">{tr('no_messages')}</p> : messages.map(m => (
            <div key={m.id} className="fx-peek-bubble">{m.content || '...'}</div>
          ))}
        </div>
        <div className="fx-peek-actions">
          <button type="button" className="fx-btn-glass" onClick={onClose}>{tr('close')}</button>
          <button type="button" className="fx-primary" onClick={() => { onClose(); onOpen() }}>{tr('open_chat')}</button>
        </div>
      </div>
    </Backdrop>
  )
}
/* ---------- add friend ---------- */
export function AddFriendModal({ incoming, people, avatars, onAccept, onReject, onChanged, onClose }: {
  incoming: { id: string; requester_id: string }[]; people: Record<string, OPerson>; avatars: Record<string, string>
  onAccept: (id: string) => void; onReject: (id: string) => void; onChanged: () => void; onClose: () => void
}) {
  const { tr } = useI18n()
  const [h, setH] = useState(''); const [busy, setBusy] = useState(false)
  async function add() {
    const handle = h.trim().replace(/^@/, ''); if (!handle || busy) return
    setBusy(true)
    const r = await supabase.rpc('flux_add_friend', { handle })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    toast.success(tr('request_sent')); setH(''); onChanged()
  }
  return <Sheet title={tr('add_friend')} onClose={onClose}>
    <div className="fx-field"><input autoFocus dir="ltr" value={h} onChange={e => setH(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void add() }} placeholder={tr('username_or_id')} /><button type="button" className="fx-primary" disabled={busy || !h.trim()} onClick={() => void add()}><UserPlus size={16} />{tr('add_friend')}</button></div>
    {incoming.length > 0 && <><h4 className="fx-label">{tr('friend_requests')}</h4>
      <div className="fx-list">{incoming.map(req => {
        const p = people[req.requester_id]
        return <div key={req.id} className="fx-row"><Avatar url={avatars[req.requester_id] || ''} name={p?.display_name || 'U'} size={38} /><div className="fx-row-body"><b>{p?.display_name || req.requester_id.slice(0, 8)}</b><small>@{p?.handle || 'user'}</small></div><div className="fx-row-actions"><button type="button" className="fx-btn-ok" onClick={() => onAccept(req.id)}><Check size={14} /></button><button type="button" className="fx-btn-no" onClick={() => onReject(req.id)}><X size={14} /></button></div></div>
      })}</div></>}
  </Sheet>
}

/* ---------- new channel ---------- */
export function NewChannelModal({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const { tr } = useI18n()
  const [title, setTitle] = useState(''); const [handle, setHandle] = useState(''); const [about, setAbout] = useState(''); const [busy, setBusy] = useState(false)
  async function create() {
    const t = title.trim(); const h = handle.trim().replace(/^@/, ''); if (!t || !h || busy) return
    setBusy(true)
    const { data: u } = await supabase.auth.getUser()
    if (!u?.user) { setBusy(false); return }
    const { data: conv, error } = await supabase.from('conversations').insert({
      type: 'channel', title: t, channel_handle: h, created_by: u.user.id,
      only_admins_can_send: true,
    } as never).select('id').single()
    if (error || !conv) { setBusy(false); toast.error(error?.message || 'Error'); return }
    await supabase.from('conversation_members').insert({ conversation_id: conv.id, user_id: u.user.id, role: 'owner' } as never)
    setBusy(false); toast.success(tr('channel_created')); onCreated(conv.id)
  }
  return <Sheet title={tr('new_channel')} onClose={onClose}>
    <div className="fx-form">
      <label>{tr('channel_name')}<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: أخبار فلوكس" /></label>
      <label>{tr('channel_handle')}<input dir="ltr" value={handle} onChange={e => setHandle(e.target.value)} placeholder="flux_news" /></label>
      <label>{tr('channel_description')}<textarea rows={3} value={about} onChange={e => setAbout(e.target.value)} placeholder="عن ماذا تتحدث هذه القناة؟" /></label>
      <button type="button" className="fx-primary full" disabled={busy || !title.trim() || !handle.trim()} onClick={() => void create()}><Radio size={16} />{tr('create_channel')}</button>
    </div>
  </Sheet>
}

/* ---------- new community ---------- */
export function NewCommunityModal({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const { tr } = useI18n()
  const [name, setName] = useState(''); const [about, setAbout] = useState(''); const [busy, setBusy] = useState(false)
  async function create() {
    const n = name.trim(); if (!n || busy) return
    setBusy(true)
    const { data: u } = await supabase.auth.getUser(); if (!u?.user) { setBusy(false); return }
    const { data: c, error } = await supabase.from('communities').insert({ name: n, description: about.trim() || null, created_by: u.user.id } as never).select('id').single()
    if (error || !c) { setBusy(false); toast.error(error?.message || 'Error'); return }
    await supabase.from('community_members').insert({ community_id: c.id, user_id: u.user.id, role: 'owner' } as never)
    // create general chat
    const { data: conv } = await supabase.from('conversations').insert({
      type: 'group', title: `${n} — دردشة عامة`, community_id: c.id, created_by: u.user.id,
    } as never).select('id').single()
    if (conv) await supabase.from('conversation_members').insert({ conversation_id: conv.id, user_id: u.user.id, role: 'owner' } as never)
    setBusy(false); toast.success(tr('community_created')); onCreated(c.id)
  }
  return <Sheet title={tr('new_community')} onClose={onClose}>
    <div className="fx-form">
      <label>{tr('community_name')}<input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="مثال: مصممو فلوكس" /></label>
      <label>{tr('community_description')}<textarea rows={3} value={about} onChange={e => setAbout(e.target.value)} placeholder="اجمع مجموعاتك وقنواتك في مكان واحد" /></label>
      <button type="button" className="fx-primary full" disabled={busy || !name.trim()} onClick={() => void create()}><UsersRound size={16} />{tr('create_community')}</button>
    </div>
  </Sheet>
}

/* ---------- bottom dock (macOS / glass tactile tabs) ---------- */
export function BottomDock({
  active, onChange, badge,
  items,
}: {
  active: string
  onChange: (id: string) => void
  badge?: Record<string, number>
  items: { id: string; label: string; icon: LucideIcon }[]
}) {
  const [hover, setHover] = useState<string | null>(null)
  const navRef = useRef<HTMLDivElement | null>(null)
  const [lens, setLens] = useState<number | null>(null)
  const [left, setLeft] = useState(0)

  useEffect(() => {
    function recalc() {
      if (navRef.current) setLeft(navRef.current.getBoundingClientRect().left)
    }
    recalc()
    window.addEventListener('resize', recalc)
    return () => window.removeEventListener('resize', recalc)
  }, [])

  const centers = useRef<{ id: string; x: number }[]>([])
  useEffect(() => {
    if (!navRef.current) return
    const btns = navRef.current.querySelectorAll<HTMLButtonElement>('.fx-dock-btn')
    centers.current = Array.from(btns).map(b => {
      const r = b.getBoundingClientRect()
      return { id: b.dataset['id'] || '', x: r.left + r.width / 2 }
    })
  }, [items])

  return (
    <nav
      ref={navRef}
      className="fx-dock"
      onPointerMove={e => setLens(e.clientX)}
      onPointerLeave={() => { setLens(null); setHover(null) }}
    >
      {lens !== null && <span className="fx-lens" style={{ insetInlineStart: 'auto', left: lens - left - 34 }} />}
      {items.map(it => {
        const c = centers.current.find(k => k.id === it.id); const d = lens !== null && c ? Math.abs(c.x - lens) : 999
        const scale = lens !== null ? 1 + Math.max(0, 1 - d / 90) * 0.35 : 1
        return <button type="button" key={it.id} data-id={it.id} aria-label={it.label} title={it.label} className={`fx-dock-btn ${active === it.id ? 'active' : ''} ${hover === it.id ? 'hover' : ''}`} style={{ transform: `scale(${scale})` }} onClick={() => onChange(it.id)}>
          <it.icon size={22} />{!!badge?.[it.id] && <b>{badge[it.id]}</b>}
        </button>
      })}
    </nav>
  )
}
