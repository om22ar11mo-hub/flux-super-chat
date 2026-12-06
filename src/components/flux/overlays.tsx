import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode, PointerEvent as RPointerEvent, MouseEvent as RMouseEvent } from 'react'
import { Sparkles, X, Reply, Copy, Pencil, Trash2, Pin, BellOff, Bell, Archive, EyeOff, Star, UserPlus, Check, Users, UserMinus, Eye, LogOut, Flag, Info, Languages, Megaphone, ChevronLeft, FolderInput } from 'lucide-react'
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
    <div ref={end} />
  </div>
}

export function ChatRowMenu({ conv, name, selfId, people, pinned, muted, archived, onClose, onOpen, onPin, onMute, onArchive, onFavorite, onHide, onDelete, onSelect, onFolder }: {
  conv: OConv; name: string; selfId: string; people: Record<string, OPerson>
  pinned: boolean; muted: boolean; archived: boolean
  onClose: () => void; onOpen: () => void; onPin: () => void; onMute: () => void; onArchive: () => void; onFavorite: () => void; onHide: () => void; onDelete: () => void; onSelect?: () => void; onFolder?: () => void
}) {
  const { tr } = useI18n()
  return <Backdrop onClose={onClose}>
    <style>{`.fx-row-menu.fxc{position:fixed;top:calc(env(safe-area-inset-top,0px) + 56px);left:0;right:0;margin-inline:auto;width:min(92vw,320px);max-width:320px;gap:8px}.fxc .fx-peekcard{border-radius:20px;max-height:210px}.fxc .fx-peekcard>header{padding:8px 12px}.fxc .fx-peekbody{max-height:140px;overflow:auto}.fxc .fx-actions{border-radius:18px}.fxc .fx-action{padding:10px 14px;font-size:14px}`}</style>
    <div className="fx-row-menu fxc" onClick={e => e.stopPropagation()}>
      <div className="fx-peekcard">
        <header>
          <span className="grow"><b><VName name={name} verified={conv.verified} size={16} /></b><small>معاينة · الرسائل مش بتتعلّم كمقروءة</small></span>
          <button type="button" className="fx-open" onClick={onOpen}>فتح</button>
        </header>
        <div className="fx-peekbody"><PeekList conv={conv} selfId={selfId} people={people} /></div>
      </div>
      <div className="fx-actions">
        {onSelect && <button type="button" className="fx-action" onClick={onSelect}>تحديد<Check size={17} /></button>}
        <button type="button" className="fx-action" onClick={onPin}>{pinned ? tr('unpin') : tr('pin')}<Pin size={17} /></button>
        <button type="button" className="fx-action" onClick={onMute}>{muted ? tr('unmute') : tr('mute')}{muted ? <Bell size={17} /> : <BellOff size={17} />}</button>
        {onFolder && <button type="button" className="fx-action" onClick={onFolder}>نقل لمجلد<FolderInput size={17} /></button>}
        <button type="button" className="fx-action" onClick={onFavorite}>{conv.favorite ? tr('unfavorite') : tr('favorite')}<Star size={17} /></button>
        <button type="button" className="fx-action" onClick={onArchive}>{archived ? tr('unarchive') : tr('archive')}<Archive size={17} /></button>
        <button type="button" className="fx-action" onClick={onHide}>{tr('hide')}<EyeOff size={17} /></button>
        <button type="button" className="fx-action danger" onClick={onDelete}>{tr('delete_chat')}<Trash2 size={17} /></button>
      </div>
    </div>
  </Backdrop>
}

/* ------------------------------------------------------------------ */
/* Add friend + incoming requests                                      */
/* ------------------------------------------------------------------ */
export function AddFriendModal({ incoming, people, avatars, onAccept, onReject, onChanged, onClose }: {
  incoming: { id: string; requester_id: string }[]; people: Record<string, OPerson>; avatars: Record<string, string>
  onAccept: (id: string) => void; onReject: (id: string) => void; onChanged: () => void; onClose: () => void
}) {
  const { tr } = useI18n()
  const [h, setH] = useState(''); const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<OPerson | null>(null)
  useEffect(() => {
    const handle = h.trim().replace(/^@/, '').toLowerCase()
    if (!/^[a-z0-9_]{3,24}$/.test(handle)) { setFound(null); return }
    let alive = true
    const t = window.setTimeout(async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = supabase as any
      let r = await db.from('profiles').select('id,username,display_name,avatar_url,public_id,verified').eq('username', handle).maybeSingle()
      if (r.error) r = await db.from('profiles').select('id,username,display_name,avatar_url,public_id').eq('username', handle).maybeSingle()
      if (alive) setFound(!r.error && r.data ? (r.data as OPerson) : null)
    }, 350)
    return () => { alive = false; window.clearTimeout(t) }
  }, [h])
  async function add() {
    const handle = h.trim().replace(/^@/, ''); if (!handle || busy) return
    setBusy(true)
    const r = await supabase.rpc('flux_add_friend', { handle })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    toast.success(tr('request_sent')); setH(''); onChanged()
  }
  return <Sheet title={tr('add_friend')} onClose={onClose}>
    <div className="fx-field">
      <input autoFocus dir="ltr" value={h} onChange={e => setH(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void add() }} placeholder={tr('username_or_id')} />
      {found && <div className="fx-found"><small>ده الحساب اللي هتبعتله طلب صداقة:</small><PersonRow p={found} /></div>}
      <button type="button" className="fx-primary" disabled={busy || !h.trim()} onClick={() => void add()}><UserPlus size={16} />{tr('add_friend')}</button>
    </div>
    {incoming.length > 0 && <>
      <h4 className="fx-label">{tr('friend_requests')}</h4>
      {incoming.map(req => <PersonRow key={req.id} p={people[req.requester_id]} avatar={avatars[req.requester_id]} extra={<>
        <button type="button" className="fx-chip ok" aria-label="قبول" onClick={() => onAccept(req.id)}><Check size={14} /></button>
        <button type="button" className="fx-chip" aria-label="رفض" onClick={() => onReject(req.id)}><X size={14} /></button></>} />)}
    </>}
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* New chat                                                            */
/* ------------------------------------------------------------------ */
export function NewChatModal({ friends, avatars, onPick, onGroup, onBulk, onClose }: {
  friends: OPerson[]; avatars: Record<string, string>; onPick: (id: string) => void; onGroup: () => void; onBulk?: () => void; onClose: () => void
}) {
  const { tr } = useI18n()
  return <Sheet title={tr('new_chat')} onClose={onClose}>
    <button type="button" className="fx-row clickable" onClick={onGroup}><span className="fx-ico"><Users size={18} /></span><span className="grow"><span>{tr('new_group')}</span></span></button>
    {onBulk && <button type="button" className="fx-row clickable" onClick={onBulk}><span className="fx-ico"><Megaphone size={18} /></span><span className="grow"><span>رسالة جماعية (من غير جروب)</span></span></button>}
    <h4 className="fx-label">{tr('tab_chats')}</h4>
    {friends.length === 0 && <p className="fx-empty">أضف أصدقاء أولاً لبدء محادثة.</p>}
    {friends.map(p => <PersonRow key={p.id} p={p} avatar={avatars[p.id]} onClick={() => onPick(p.id)} />)}
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Create group / community / channel                                  */
/* ------------------------------------------------------------------ */
export function CreateModal({ mode, friends, avatars, busy, onClose, onCreate }: {
  mode: string; friends: OPerson[]; avatars: Record<string, string>; busy: boolean; onClose: () => void
  onCreate: (name: string, description: string, picked: string[], opts: { visibility: 'public' | 'private'; write: 'everyone' | 'admins' }) => void
}) {
  const { tr } = useI18n()
  const [name, setName] = useState(''); const [desc, setDesc] = useState(''); const [picked, setPicked] = useState<string[]>([])
  const [vis, setVis] = useState<'public' | 'private'>('public'); const [write, setWrite] = useState<'everyone' | 'admins'>('everyone')
  const title = mode === 'group' ? tr('new_group') : mode === 'channel' ? tr('create_channel') : tr('create_community')
  const flip = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])
  return <Sheet title={title} onClose={onClose}>
    <div className="fx-field">
      <input autoFocus maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="الاسم" />
      {mode !== 'group' && <textarea className="fx-textarea" rows={3} maxLength={300} value={desc} onChange={e => setDesc(e.target.value)} placeholder="الوصف (اختياري)" />}
    </div>
    {mode !== 'group' && <>
      <h4 className="fx-label">الخصوصية</h4>
      <div className="fx-seg" role="radiogroup" aria-label="الخصوصية">
        {([['public', 'عام'], ['private', 'خاص']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={vis === id} className={vis === id ? 'on' : ''} onClick={() => setVis(id)}>{l}</button>)}
      </div>
      <small style={{ opacity: .7 }}>{vis === 'public' ? 'أي حد يقدر يلاقيه وينضم.' : 'محدش يدخل غير بلينك دعوة أو بإضافة منك. واللي يخرج ما يتضافش تاني إلا بلينك.'}</small>
      {mode === 'community' && <>
        <h4 className="fx-label">مين يقدر يكتب؟</h4>
        <div className="fx-seg" role="radiogroup" aria-label="مين يكتب">
          {([['everyone', 'الكل'], ['admins', 'الأدمن بس']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={write === id} className={write === id ? 'on' : ''} onClick={() => setWrite(id)}>{l}</button>)}
        </div>
      </>}
      {mode === 'channel' && <small style={{ opacity: .7 }}>القناة: المالك والمشرفين بس هما اللي بينشروا، ومحدش يعرف مين المشتركين غيركم.</small>}
    </>}
    {mode !== 'channel' && <>
      <h4 className="fx-label">إضافة أعضاء ({picked.length})</h4>
      {friends.map(p => <PersonRow key={p.id} p={p} avatar={avatars[p.id]} selected={picked.includes(p.id)} onClick={() => flip(p.id)} />)}
    </>}
    <button type="button" className="fx-primary wide" disabled={busy || !name.trim()} onClick={() => onCreate(name.trim(), desc.trim(), picked, { visibility: vis, write: mode === 'channel' ? 'admins' : write })}>{busy ? '…' : tr('done')}</button>
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Chat info (members management)                                      */
/* ------------------------------------------------------------------ */
export function ChatInfoModal({ conv, name, selfId, people, friends, avatars, onClose, onFavorite, onAdd, onRemove }: {
  conv: OConv; name: string; selfId: string; people: Record<string, OPerson>; friends: OPerson[]; avatars: Record<string, string>
  onClose: () => void; onFavorite: () => void; onAdd: (ids: string[]) => void | Promise<void>; onRemove: (id: string) => void | Promise<void>
}) {
  const { tr } = useI18n()
  const [picked, setPicked] = useState<string[]>([])
  const isGroup = conv.kind === 'group'
  const isOwner = conv.ownerId === selfId
  const candidates = friends.filter(f => !conv.members.includes(f.id))
  const flip = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])
  return <Sheet title={name} onClose={onClose}>
    <div className="fx-info-head"><Avatar name={name} /><b>{name}</b><small>{isGroup ? `${conv.members.length} ${tr('member')}` : ''}</small></div>
    <button type="button" className="fx-row clickable" onClick={onFavorite}><span className="fx-ico"><Star size={17} /></span><span className="grow"><span>{conv.favorite ? tr('unfavorite') : tr('favorite')}</span></span></button>
    {isGroup && <>
      <h4 className="fx-label">{tr('member')}</h4>
      {conv.members.map(id => <PersonRow key={id} p={people[id]} avatar={avatars[id]} extra={
        id === selfId
          ? <button type="button" className="fx-chip" onClick={() => { void onRemove(id); onClose() }}><LogOut size={13} /> مغادرة</button>
          : isOwner ? <button type="button" className="fx-chip" aria-label="إزالة" onClick={() => void onRemove(id)}><UserMinus size={13} /></button>
          : id === conv.ownerId ? <span className="fx-chip">مالك</span> : null} />)}
      {isOwner && !conv.channel && candidates.length > 0 && <>
        <h4 className="fx-label">إضافة أعضاء</h4>
        {candidates.map(p => <PersonRow key={p.id} p={p} avatar={avatars[p.id]} selected={picked.includes(p.id)} onClick={() => flip(p.id)} />)}
        <button type="button" className="fx-primary wide" disabled={!picked.length} onClick={async () => { await onAdd(picked); setPicked([]) }}><UserPlus size={16} />{tr('done')}</button>
      </>}
    </>}
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Composer panels                                                     */
/* ------------------------------------------------------------------ */
export function EmojiPanel({ emojis, onPick }: { emojis: string[]; onPick: (e: string) => void }) {
  return <div className="fx-panel emoji">{emojis.map((e, k) => <button type="button" key={`${e}${k}`} onClick={() => onPick(e)}>{e}</button>)}</div>
}

export function AttachPanel({ items, onPick, onLong }: { items: { id: string; label: string; icon: LucideIcon; color: number }[]; onPick: (id: string) => void; onLong?: (id: string) => void }) {
  const t = useRef(0); const fired = useRef(false)
  const down = (id: string) => { fired.current = false; window.clearTimeout(t.current); if (onLong && (id === 'photo' || id === 'video')) t.current = window.setTimeout(() => { fired.current = true; onLong(id) }, 450) }
  const up = () => window.clearTimeout(t.current)
  return <div className="fx-panel attach">{items.map(a => <button type="button" key={a.id} onPointerDown={() => down(a.id)} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={e => e.preventDefault()}
    onClick={() => { if (fired.current) { fired.current = false; return } onPick(a.id) }}><span className={`fx-attach-ico c${a.color}`}><a.icon size={22} /></span><small>{a.label}</small></button>)}</div>
}

/* ------------------------------------------------------------------ */
/* Bottom dock (mobile)                                                */
/* ------------------------------------------------------------------ */
export function Dock({ items, active, badge, onChange, onAi }: {
  items: { id: string; label: string; icon: LucideIcon }[]; active: string; badge?: Record<string, number>; onChange: (id: string) => void; onAi?: () => void
}) {
  return <nav className="fx-dock" aria-label="التنقل">
    {items.map(it => <button type="button" key={it.id} aria-label={it.label} title={it.label} className={`fx-dock-btn ${active === it.id ? 'active' : ''}`} onClick={() => onChange(it.id)}>
      <it.icon size={22} />{!!badge?.[it.id] && <b>{badge[it.id]}</b>}
    </button>)}
    {onAi && <button type="button" aria-label="FLUX AI" title="FLUX AI" className="fx-dock-btn ai" onClick={onAi}><Sparkles size={22} /></button>}
  </nav>
}
