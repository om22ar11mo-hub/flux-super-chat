import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode, PointerEvent as RPointerEvent, MouseEvent as RMouseEvent } from 'react'
import { Sparkles, X, Reply, Copy, Pencil, Trash2, Pin, BellOff, Bell, Archive, EyeOff, Star, UserPlus, Check, Users, UserMinus, Eye, LogOut, Flag, Info, Languages, Megaphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { useI18n } from '@/lib/flux/i18n'
import { VName } from './verified'
import { FxLoading } from './fx-ui'

/* ------------------------------------------------------------------ */
/* Shared lightweight types (structurally compatible with messenger)   */
/* ------------------------------------------------------------------ */
export interface OPerson { id: string; username: string; display_name: string | null; avatar_url?: string | null; public_id?: string; verified?: boolean | null | undefined }
export interface OConv { id: string; kind: string; members: string[]; favorite: boolean; lastBody: string; verified?: boolean | undefined; self?: boolean | undefined; channel?: boolean | undefined; ownerId?: string | undefined; communityId?: string | undefined }
export interface OStatus { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string }

const pname = (p?: OPerson) => (p ? p.display_name || p.username : 'مستخدم')

/* ------------------------------------------------------------------ */
/* Chat preferences (hidden / archived / pinned / muted) — persisted   */
/* ------------------------------------------------------------------ */
export type PrefKey = 'hidden' | 'archived' | 'pinned' | 'muted'
export type ChatPrefs = Record<PrefKey, string[]>
const PREF_KEY = 'flux-chat-prefs'
const EMPTY: ChatPrefs = { hidden: [], archived: [], pinned: [], muted: [] }
const prefListeners = new Set<() => void>()
let prefCache: ChatPrefs | null = null

function readPrefs(): ChatPrefs {
  if (prefCache) return prefCache
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') as Partial<ChatPrefs>
    prefCache = {
      hidden: Array.isArray(raw.hidden) ? raw.hidden : [],
      archived: Array.isArray(raw.archived) ? raw.archived : [],
      pinned: Array.isArray(raw.pinned) ? raw.pinned : [],
      muted: Array.isArray(raw.muted) ? raw.muted : [],
    }
  } catch { prefCache = { ...EMPTY } }
  return prefCache
}
function writePrefs(next: ChatPrefs) {
  prefCache = next
  try { localStorage.setItem(PREF_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  prefListeners.forEach(f => f())
}

export function useChatPrefs() {
  const prefs = useSyncExternalStore(
    cb => { prefListeners.add(cb); return () => { prefListeners.delete(cb) } },
    readPrefs,
    () => EMPTY,
  )
  /** toggle(key, id) flips; toggle(key, id, true|false) forces the value. */
  const toggle = useCallback((key: PrefKey, id: string, force?: boolean) => {
    const cur = readPrefs()
    const has = cur[key].includes(id)
    const want = force ?? !has
    if (want === has) return
    writePrefs({ ...cur, [key]: want ? [...cur[key], id] : cur[key].filter(x => x !== id) })
  }, [])
  return { prefs, toggle }
}

/* ------------------------------------------------------------------ */
/* Long press: const lp = useLongPress();  <div {...lp(() => ...)} />  */
/* ------------------------------------------------------------------ */
export function useLongPress(ms = 420) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)
  const origin = useRef({ x: 0, y: 0 })
  const clear = useCallback(() => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null } }, [])
  useEffect(() => clear, [clear])
  return useCallback((onLong: () => void) => ({
    onPointerDown: (e: RPointerEvent) => {
      fired.current = false; origin.current = { x: e.clientX, y: e.clientY }; clear()
      timer.current = window.setTimeout(() => { fired.current = true; timer.current = null; try { navigator.vibrate?.(20) } catch { /* unsupported */ } onLong() }, ms)
    },
    onPointerMove: (e: RPointerEvent) => { if (timer.current !== null && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) clear() },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: RMouseEvent) => { e.preventDefault(); clear(); fired.current = true; onLong() },
    // swallow the click that follows a long press so it does not also open the chat
    onClickCapture: (e: RMouseEvent) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false } },
  }), [clear, ms])
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */
function Backdrop({ onClose, bottom = false, children }: { onClose: () => void; bottom?: boolean; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return <div className={`fx-backdrop ${bottom ? 'bottom' : ''}`} onClick={onClose}><div className="fx-stop" onClick={e => e.stopPropagation()}>{children}</div></div>
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { tr } = useI18n()
  return <Backdrop onClose={onClose} bottom>
    <div className="fx-sheet" role="dialog" aria-label={title}>
      <header><h3>{title}</h3><button type="button" aria-label={tr('close')} onClick={onClose}><X size={16} /></button></header>
      <div className="fx-sheet-body">{children}</div>
    </div>
  </Backdrop>
}

export function PersonRow({ p, avatar, selected, onClick, extra }: { p: OPerson | undefined; avatar?: string | undefined; selected?: boolean; onClick?: () => void; extra?: ReactNode }) {
  const body = <><Avatar name={pname(p)} src={avatar} small /><span className="grow"><VName name={pname(p)} verified={p?.verified} size={16} /><small dir="ltr" style={{ display: 'block' }}>@{p?.username ?? ''}</small></span>{selected !== undefined && (selected ? <span className="fx-chip ok"><Check size={13} /></span> : null)}{extra}</>
  return onClick
    ? <button type="button" className={`fx-row clickable ${selected ? 'on' : ''}`} onClick={onClick}>{body}</button>
    : <div className="fx-row">{body}</div>
}

/* ------------------------------------------------------------------ */
/* Message menu                                                        */
/* ------------------------------------------------------------------ */
export function MessageMenu({ msg, isMe, canModerate, onReport, onInfo, onTranslate, onPin, pinned, mineEmoji, emojis, canEdit, onClose, onReact, onReply, onCopy, onEdit, onDeleteMe, onDeleteAll }: {
  msg: { body: string; kind: string; deleted_at?: string | null }; isMe: boolean; canModerate?: boolean; onReport?: () => void; onInfo?: () => void; onTranslate?: () => void; onPin?: () => void; pinned?: boolean; mineEmoji?: string | undefined; emojis: string[]; canEdit: boolean
  onClose: () => void; onReact: (e: string) => void; onReply: () => void; onCopy: () => void; onEdit: () => void; onDeleteMe: () => void; onDeleteAll: () => void
}) {
  const { tr } = useI18n()
  const deleted = !!msg.deleted_at
  return <Backdrop onClose={onClose}>
    <div className={`fx-msg-menu ${isMe ? 'mine' : ''}`}>
      {!deleted && <div className="fx-emoji-bar">{emojis.map(e => <button type="button" key={e} className={mineEmoji === e ? 'on' : ''} onClick={() => onReact(e)}>{e}</button>)}</div>}
      <div className={`fx-preview ${isMe ? 'out' : 'in'}`}>{msg.kind === 'text' ? msg.body : msg.body.startsWith('⟦sticker⟧') ? '🏷️ ملصق' : `📎 ${msg.body}`}</div>
      <div className="fx-actions">
        {!deleted && <button type="button" className="fx-action" onClick={onReply}>{tr('reply')}<Reply size={17} /></button>}
        {!deleted && msg.kind === 'text' && <button type="button" className="fx-action" onClick={onCopy}>{tr('copy')}<Copy size={17} /></button>}
        {onTranslate && !deleted && msg.kind === 'text' && !msg.body.startsWith('⟦') && <button type="button" className="fx-action" onClick={onTranslate}>ترجمة<Languages size={17} /></button>}
        {onPin && !deleted && <button type="button" className="fx-action" onClick={onPin}>{pinned ? 'إلغاء التثبيت' : 'تثبيت'}<Pin size={17} /></button>}
        {canEdit && !deleted && msg.kind === 'text' && <button type="button" className="fx-action" onClick={onEdit}>{tr('edit')}<Pencil size={17} /></button>}
        <button type="button" className="fx-action danger" onClick={onDeleteMe}>حذف لدي<Trash2 size={17} /></button>
        {isMe && !deleted && onInfo && <button type="button" className="fx-action" onClick={onInfo}>التفاصيل<Info size={17} /></button>}
        {!isMe && !deleted && onReport && <button type="button" className="fx-action danger" onClick={onReport}>إبلاغ<Flag size={17} /></button>}
        {(isMe || canModerate) && !deleted && <button type="button" className="fx-action danger" onClick={onDeleteAll}>حذف للجميع<Trash2 size={17} /></button>}
      </div>
    </div>
  </Backdrop>
}

/* ------------------------------------------------------------------ */
/* Chat row menu (long press on a conversation)                        */
/* ------------------------------------------------------------------ */
/** iPhone-style peek: the last messages of a chat, scrollable, without opening it (nothing is marked as read). */
type PeekMsg = { id: string; sender_id: string; body: string; kind: string; created_at: string; deleted_at?: string | null }
const peekText = (m: PeekMsg) => m.deleted_at ? 'اتمسحت الرسالة دي'
  : m.kind === 'text' ? m.body.replace(/⟦story:[0-9a-f-]{36}⟧\n?/, '↩️ رد على حالة: ')
  : m.body.startsWith('⟦sticker⟧') ? '🏷️ ملصق'
  : m.kind === 'image' ? '📷 صورة' : m.kind === 'video' ? '🎬 فيديو' : m.kind === 'voice' ? '🎤 رسالة صوتية' : `📎 ${m.body}`
const peekTime = (iso: string) => new Date(iso).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
const peekDay = (iso: string) => new Date(iso).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'short' })

function PeekList({ conv, selfId, people }: { conv: OConv; selfId: string; people: Record<string, OPerson> }) {
  const [rows, setRows] = useState<PeekMsg[] | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const r = await supabase.from('messages').select('id,sender_id,body,kind,created_at,deleted_at').eq('conversation_id', conv.id).order('created_at', { ascending: false }).limit(40)
      if (alive) setRows(((r.data ?? []) as unknown as PeekMsg[]).reverse())
    })()
    return () => { alive = false }
  }, [conv.id])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [rows])
  if (rows === null) return <div className="fx-peeklist"><FxLoading size={34} text="" /></div>
  if (!rows.length) return <div className="fx-peeklist"><small style={{ textAlign: 'center', opacity: .6 }}>مفيش رسائل لسه.</small></div>
  const group = conv.kind !== 'direct'
  return <div className="fx-peeklist" dir="rtl">
    {rows.map((m, i) => {
      const prev = rows[i - 1]
      const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
      const mine = m.sender_id === selfId
      return <div key={m.id} style={{ display: 'contents' }}>
        {newDay && <span className="fx-pday">{peekDay(m.created_at)}</span>}
        <div className={`fx-pb ${mine ? 'out' : 'in'}`}>
          {group && !mine && (!prev || prev.sender_id !== m.sender_id || newDay) && <b><VName name={pname(people[m.sender_id])} verified={people[m.sender_id]?.verified} size={13} /></b>}
          {peekText(m)}
          <time>{peekTime(m.created_at)}</time>
        </div>
      </div>
    })}
