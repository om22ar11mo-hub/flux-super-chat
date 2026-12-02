import { useEffect, useState } from 'react'
import { Check, CheckCheck, Eye } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useSignedUrl } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { Sheet } from './overlays'
import { readReceiptsOn } from '@/lib/flux/privacy'
import { FxLoading } from './fx-ui'

type P = { id: string; username: string;  display_name?: string | null }
const nm = (p?: P) => (p ? p.display_name || p.username : 'مستخدم')
const fmt = (iso: string) => new Date(iso).toLocaleString('ar', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })

/** @mention helpers */
export const STORY_TOKEN = /⟦story:([0-9a-f-]{36})⟧\n?/
export const STICKER_BODY = '⟦sticker⟧'
export const isStickerBody = (b: string | null | undefined): boolean => !!b && b.startsWith(STICKER_BODY)
/** Sticker message body = token, optionally followed by |creator-name. */
const STICKER_SND = '¦♪'
/** A sticker may carry a short sound: its storage path is added after the creator name. */
/** An animated sticker is a short looping video (webm / mp4). Its body carries ¦▶ + shape so even the local preview knows. */
const STICKER_ANIM = '¦▶'
export type AnimShape = 'round' | 'circle' | 'square'
/** A video file (webm / mp4) stored as a sticker. */
export const isAnimPath = (p: string | null | undefined): boolean => !!p && /\.(webm|mp4|m4v|mov)(\?|$)/i.test(p)
export const animShapeOfPath = (p: string | null | undefined): AnimShape | null => { if (!p) return null; const m = /\.anim-(round|circle|square)\./i.exec(p); return m ? (m[1]!.toLowerCase() as AnimShape) : isAnimPath(p) ? 'round' : null }
export const animShapeOfBody = (b: string | null | undefined): AnimShape | null => { const m = b ? /¦▶(round|circle|square)?/.exec(b) : null; return m ? ((m[1] as AnimShape | undefined) ?? 'round') : null }
export const animShapeOf = (b: string | null | undefined, p?: string | null): AnimShape | null => animShapeOfBody(b) ?? animShapeOfPath(p)
export const animRadius = (s: AnimShape): string => s === 'circle' ? '50%' : s === 'square' ? '0' : '11%'
export const stickerBody = (author?: string | null, audio?: string | null, anim: AnimShape | false = false): string => STICKER_BODY + (author?.trim() ? '|' + author.trim().slice(0, 30) : '') + (anim ? STICKER_ANIM + anim : '') + (audio ? STICKER_SND + audio : '')
export const stickerAudio = (b: string): string => { const i = b.indexOf(STICKER_SND); return i < 0 ? '' : b.slice(i + STICKER_SND.length).trim() }
export const stickerAuthorRaw = (b: string): string => { if (!b.startsWith(STICKER_BODY + '|')) return ''; const rest = b.slice(STICKER_BODY.length + 1); const cut = [rest.indexOf(STICKER_SND), rest.indexOf(STICKER_ANIM)].filter(i => i >= 0); const i = cut.length ? Math.min(...cut) : -1; return (i < 0 ? rest : rest.slice(0, i)).trim() }
export const stickerAuthor = (b: string): string => stickerAuthorRaw(b) || 'FLUX'
export function isMentionOf(body: string, username: string | undefined): boolean {
  if (!body.includes('@')) return false
  if (/(^|\s)@(الكل|everyone|all)(\s|$|[.,!؟?])/i.test(body)) return true
  return !!username && new RegExp(`(^|\\s)@${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`, 'i').test(body)
}

/** Text with highlighted @mentions. */
export function MentionText({ body, me }: { body: string; me?: string | undefined }) {
  const parts = body.split(/(@[\w\u0600-\u06FF._-]+)/g)
  return <p>{parts.map((t, i) => {
    if (!t.startsWith('@') || t.length < 2) return <span key={i}>{t}</span>
    const mine = t.slice(1).toLowerCase() === (me ?? '').toLowerCase() || ['الكل', 'everyone', 'all'].includes(t.slice(1).toLowerCase())
    return <b key={i} style={{ color: mine ? '#ff9f1c' : '#2ea0ff' }}>{t}</b>
  })}</p>
}

/** Member picker shown above the composer while typing @… */
export function MentionPicker({ query, members, people, avatars, onPick }: {
  query: string; members: string[]; people: Record<string, P>; avatars: Record<string, string>; onPick: (handle: string) => void
}) {
  const q = query.toLowerCase()
  const list = members.map(id => people[id]).filter((p): p is P => !!p)
    .filter(p => !q || p.username.toLowerCase().includes(q) || (p.display_name ?? '').toLowerCase().includes(q))
  const showAll = !q || 'الكل'.startsWith(q) || 'everyone'.startsWith(q)
  if (!list.length && !showAll) return null
  return <div dir="rtl" style={{ maxHeight: 220, overflowY: 'auto', background: 'var(--glass, rgba(127,127,127,.18))', backdropFilter: 'blur(10px)', borderRadius: 14, margin: '0 10px 6px', padding: 4 }}>
    {showAll && <button type="button" className="fx-row clickable" style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }} onClick={() => onPick('الكل')}><b>@الكل</b><small>تنبيه للجميع</small></button>}
    {list.map(p => <button type="button" key={p.id} className="fx-row clickable" style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }} onClick={() => onPick(p.username)}>
      <Avatar name={nm(p)} src={avatars[p.id]} small /><span className="grow">{nm(p)}</span><small dir="ltr">@{p.username}</small>
    </button>)}
  </div>
}

/** Who read the message (real data: each member's last_read_at). */
export function MessageInfoSheet({ msg, convId, memberIds, communityId, selfId, people, avatars, onClose }: {
  msg: { id: string; created_at: string; sender_id: string }; convId: string; memberIds?: string[] | undefined; communityId?: string | undefined; selfId: string; people: Record<string, P>; avatars: Record<string, string>; onClose: () => void
}) {
  const [rows, setRows] = useState<{ user_id: string; last_read_at: string | null }[] | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      // what others may see is receipt_read_at (v9 SQL); without the column the old last_read_at is used
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sbx = supabase as any
      let r = await sbx.from('conversation_members').select('user_id,receipt_read_at').eq('conversation_id', convId)
      const viaReceipt = !r.error
      if (!viaReceipt) r = await sbx.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', convId)
      const byId = new Map<string, string | null>()
      for (const x of (r.data ?? []) as { user_id: string; receipt_read_at?: string | null; last_read_at?: string | null }[]) byId.set(x.user_id, (viaReceipt ? x.receipt_read_at : x.last_read_at) ?? null)
      // everyone the chat knows as a member (rooms / communities too) who has no read-row yet counts as "not seen"
      for (const id of memberIds ?? []) if (!byId.has(id)) byId.set(id, null)
      if (communityId) {
        const c = await supabase.from('community_members').select('user_id').eq('community_id', communityId)
        for (const x of (c.data ?? []) as { user_id: string }[]) if (!byId.has(x.user_id)) byId.set(x.user_id, null)
      }
      if (alive) setRows([...byId].map(([user_id, last_read_at]) => ({ user_id, last_read_at })))
    })()
    return () => { alive = false }
  }, [convId, communityId, memberIds])
  const others = (rows ?? []).filter(r => r.user_id !== msg.sender_id)
  const read = others.filter(r => r.last_read_at && r.last_read_at >= msg.created_at)
  const unread = others.filter(r => !(r.last_read_at && r.last_read_at >= msg.created_at))
  const row = (r: { user_id: string; last_read_at: string | null }, seen: boolean) => <div key={r.user_id} className="fx-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <Avatar name={nm(people[r.user_id])} src={avatars[r.user_id]} small />
    <span className="grow">{nm(people[r.user_id])}{r.user_id === selfId ? ' (أنت)' : ''}</span>
    {seen ? <small>{r.last_read_at ? fmt(r.last_read_at) : ''}</small> : <small style={{ opacity: .6 }}>لسه</small>}
  </div>
  return <Sheet title="تفاصيل الرسالة" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <small>اتبعتت: {fmt(msg.created_at)}</small>
      {rows === null && <FxLoading />}
      {rows !== null && !readReceiptsOn(selfId) && <p className="fx-vault-text">إيصالات القراءة مقفولة عندك، فمش هتشوف مين شاف الرسالة. تقدر تفتحها من الإعدادات ← الخصوصية.</p>}
      {rows !== null && readReceiptsOn(selfId) && <>
        <h4 className="fx-label" style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#2ea0ff' }}><CheckCheck size={16} /> شافها ({read.length})</h4>
        {read.length === 0 && <small style={{ opacity: .6 }}>لسه محدش شافها.</small>}
        {read.map(r => row(r, true))}
        <h4 className="fx-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Check size={16} /> لسه ما شافهاش ({unread.length})</h4>
        {unread.map(r => row(r, false))}
        <small style={{ opacity: .6 }}>«شافها» معناها فتح المحادثة بعد وقت إرسال الرسالة. اللي قافلين إيصالات القراءة بيظهروا «لسه» حتى لو قرأوا.</small>
      </>}
    </div>
  </Sheet>
}

/** Who reacted with what. */
export function ReactionsSheet({ items, people, avatars, onClose }: {
  items: { user_id: string; emoji: string }[]; people: Record<string, P>; avatars: Record<string, string>; onClose: () => void
}) {
  return <Sheet title="التفاعلات" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((r, i) => <div key={i} className="fx-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Avatar name={nm(people[r.user_id])} src={avatars[r.user_id]} small /><span className="grow">{nm(people[r.user_id])}</span><span style={{ fontSize: 22 }}>{r.emoji}</span>
      </div>)}
    </div>
  </Sheet>
}

/** Thumbnail of the story a message replies to (like WhatsApp). Falls back to nothing if the story expired. */
export function StoryRef({ id }: { id: string }) {
  const [st, setSt] = useState<{ body: string; media_path: string | null; media_kind: string | null; bg: string | null } | null>(null)
  useEffect(() => {
    let alive = true
    void supabase.from('statuses').select('body,media_path,media_kind,bg').eq('id', id).maybeSingle().then(r => { if (alive) setSt((r.data as typeof st) ?? null) })
    return () => { alive = false }
  }, [id])
  const url = useSignedUrl('statuses', st?.media_path ?? null)
  const box = { width: 64, height: 86, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: '#fff', textAlign: 'center' as const, padding: 4 }
  return <div dir="rtl" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 6, marginBottom: 6, borderRadius: 10, background: 'rgba(127,127,127,.18)' }}>
    {st?.media_kind === 'image' && url ? <img loading="lazy" decoding="async" src={url} alt="" style={{ ...box, objectFit: 'cover' }} />
      : st?.media_kind === 'video' && url ? <video src={url} preload="metadata" muted style={{ ...box, objectFit: 'cover' }} />
      : <div style={box}>{st ? (st.body || 'حالة') : <Eye size={18} />}</div>}
    <small style={{ opacity: .8 }}>{st ? 'رد على حالة' : 'حالة انتهت'}</small>
  </div>
}

/** A photo / video caption is stored in the message body behind an invisible mark, so a plain file name is never shown as a caption. */
export const CAPTION_MARK = '\u2063'
export const captionOf = (b: string | null | undefined): string => (b && b.startsWith(CAPTION_MARK) ? b.slice(1) : '')
