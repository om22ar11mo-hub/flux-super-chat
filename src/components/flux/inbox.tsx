import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Headset } from 'lucide-react'
import { VerifiedBadge, OfficialAvatar } from './verified'
import { DotGridWave } from './fx-ui'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { Sheet } from './overlays'
import { Logo } from './primitives'
import { useSignedUrl } from '@/lib/flux/media'

// support_* tables and broadcasts.audience are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type Bc = { id: string; body: string; created_at: string; media_path?: string | null; media_kind?: string | null; media_name?: string | null }
export type SMsg = { id: string; thread_id: string; sender_id: string; from_admin: boolean; body: string; created_at: string }

const seenKey = (uid: string, k: string) => `flux-inbox-${k}:${uid}`
const getSeen = (uid: string, k: string) => { try { return localStorage.getItem(seenKey(uid, k)) ?? '' } catch { return '' } }
const putSeen = (uid: string, k: string, v: string) => { try { localStorage.setItem(seenKey(uid, k), v) } catch { /* storage unavailable */ } }
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('ar')
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })

export const bubbleStyle = (mine: boolean): CSSProperties => ({
  alignSelf: mine ? 'flex-start' : 'flex-end', maxWidth: '82%', padding: '8px 12px', borderRadius: 16,
  background: mine ? 'var(--primary, #6d5dfc)' : 'var(--glass, rgba(127,127,127,.16))',
  color: mine ? '#fff' : 'inherit', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
})
export const listStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '52vh', overflowY: 'auto', padding: '4px 0' }

/** Broadcasts that reach me + my support thread. Reloads live. */
function useInbox(uid: string) {
  const [bcs, setBcs] = useState<Bc[]>([])
  const [threadId, setThreadId] = useState<string | null>(null)
  const [support, setSupport] = useState<SMsg[]>([])
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick(n => n + 1), [])

  useEffect(() => {
    let alive = true
    void (async () => {
      let b = await db.from('broadcasts').select('id,body,created_at,media_path,media_kind,media_name').or(`audience.is.null,audience.cs.{${uid}}`).order('created_at', { ascending: false }).limit(50)
      if (b.error) b = await db.from('broadcasts').select('id,body,created_at').or(`audience.is.null,audience.cs.{${uid}}`).order('created_at', { ascending: false }).limit(50)
      const t = await db.from('support_threads').select('id').eq('user_id', uid).maybeSingle()
      let sm: SMsg[] = []
      if (t.data?.id) {
        const m = await db.from('support_messages').select('*').eq('thread_id', t.data.id).order('created_at', { ascending: false }).limit(50)
        sm = ((m.data ?? []) as SMsg[]).reverse()
      }
      if (!alive) return
      setBcs(b.error ? [] : ((b.data ?? []) as Bc[]).reverse())
      setThreadId(t.data?.id ?? null); setSupport(sm)
    })()
    return () => { alive = false }
  }, [uid, tick])

  useEffect(() => {
    const ch = db.channel(`flux-inbox-${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'broadcasts' }, (p: { new: unknown }) => {
        const b = p.new as { id?: string; body?: string }
        window.dispatchEvent(new CustomEvent('flux:incoming', { detail: { id: b.id ?? '', kind: 'flux', body: b.body ?? '' } }))
        reload()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages' }, (p: { new: unknown }) => {
        const m = p.new as { id?: string; body?: string; from_admin?: boolean }
        if (m.from_admin) window.dispatchEvent(new CustomEvent('flux:incoming', { detail: { id: m.id ?? '', kind: 'support', body: m.body ?? '' } }))
        reload()
      })
      .subscribe()
    return () => { void db.removeChannel(ch) }
  }, [uid, reload])

  return { bcs, threadId, support, reload }
}

export type ListRow = { key: string; at: string; node: ReactNode }

/** Chat list: the chats plus "FLUX ✔" and "الدعم". They are not pinned: every row sorts by its latest activity, so a new official message or support reply moves its row up like any chat. */
export function InboxList({ uid, rows, show }: { uid: string; rows: ListRow[]; show: boolean }) {
  const { bcs, threadId, support, reload } = useInbox(uid)
  const [open, setOpen] = useState<'' | 'flux' | 'support'>('')
  const lastBc = bcs[bcs.length - 1]; const lastSup = support[support.length - 1]
  const unreadBc = bcs.filter(b => b.created_at > getSeen(uid, 'bc')).length
  const unreadSup = support.filter(m => m.from_admin && m.created_at > getSeen(uid, 'sup')).length

  function close() {
    if (lastBc) putSeen(uid, 'bc', lastBc.created_at)
    if (lastSup) putSeen(uid, 'sup', lastSup.created_at)
    setOpen(''); reload()
  }

  const extra: ListRow[] = []
  if (show && lastBc) extra.push({ key: 'inbox-flux', at: lastBc.created_at, node: <Button key="inbox-flux" variant="ghost" className="contact-row no-select" onClick={() => { putSeen(uid, 'bc', lastBc.created_at); void db.from('broadcast_reads').upsert(bcs.map(b => ({ broadcast_id: b.id, user_id: uid })), { onConflict: 'broadcast_id,user_id', ignoreDuplicates: true }); setOpen('flux') }}>
    <OfficialAvatar size={50} />
    <div className="contact-copy">
      <span className="contact-name"><span className="fx-vname"><span className="fx-vname-t">FLUX</span><VerifiedBadge size={18} /></span></span>
      <span className="contact-excerpt">{lastBc.body}</span>
    </div>
    <div className="contact-meta"><time>{dayLabel(lastBc.created_at)}</time>{unreadBc > 0 && <b>{unreadBc}</b>}</div>
  </Button> })
  if (show && threadId) extra.push({ key: 'inbox-support', at: lastSup?.created_at ?? '', node: <Button key="inbox-support" variant="ghost" className="contact-row no-select" onClick={() => { if (lastSup) putSeen(uid, 'sup', lastSup.created_at); setOpen('support') }}>
    <span className="setting-icon avatar-1"><Headset /></span>
    <div className="contact-copy">
      <span className="contact-name"><span className="fx-vname"><span className="fx-vname-t">FLUX Team</span><VerifiedBadge size={18} /></span></span>
      <span className="contact-excerpt">{lastSup ? lastSup.body : 'كلّم فريق الدعم'}</span>
    </div>
    <div className="contact-meta">{lastSup && <time>{dayLabel(lastSup.created_at)}</time>}{unreadSup > 0 && <b>{unreadSup}</b>}</div>
  </Button> })

  // newest activity first (the saved-messages chat keeps the top with at = '9999'); equal keys keep their order
  const all = [...rows, ...extra].map((r, i) => ({ r, i })).sort((a, b) => b.r.at.localeCompare(a.r.at) || a.i - b.i).map(x => x.r)
  return <>
    {all.map(r => <Fragment key={r.key}>{r.node}</Fragment>)}
    {open === 'flux' && <FluxSheet items={bcs} onClose={close} />}
    {open === 'support' && <SupportSheet uid={uid} onClose={close} />}
  </>
}

/** Image / video / file attached to an announcement. */
function BcMedia({ path, kind, name }: { path: string; kind: string; name: string }) {
  const url = useSignedUrl('announcements', path)
  if (!url) return <span style={{ display: 'inline-block', padding: 6 }}><DotGridWave size={28} /></span>
  if (kind === 'image') return <img loading="lazy" decoding="async" src={url} alt={name} style={{ maxWidth: '100%', borderRadius: 10, display: 'block', marginBottom: 6 }} />
  if (kind === 'video') return <video src={url} controls playsInline style={{ maxWidth: '100%', borderRadius: 10, display: 'block', marginBottom: 6 }} />
  return <a href={url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginBottom: 6, color: 'inherit', textDecoration: 'underline' }}>📎 {name}</a>
}

/** Read-only official messages from FLUX (no reply box). */
function FluxSheet({ items, onClose }: { items: Bc[]; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [items.length])
  return <Sheet title="FLUX ✔" onClose={onClose}>
    <p className="fx-vault-text" dir="rtl">رسائل رسمية من فريق FLUX. للقراءة فقط.</p>
    <div style={listStyle} dir="rtl">
      {items.map(b => <div key={b.id} style={bubbleStyle(false)}>
        {b.media_path && <BcMedia path={b.media_path} kind={b.media_kind ?? 'file'} name={b.media_name ?? 'ملف'} />}
        {b.body}
        <div style={{ fontSize: 11, opacity: .6, marginTop: 4 }}>{dayLabel(b.created_at)} · {timeLabel(b.created_at)}</div>
      </div>)}
      <div ref={end} />
    </div>
  </Sheet>
}

/** Chat with the support team. The thread is created on the first message. */
export function SupportSheet({ uid, onClose }: { uid: string; onClose: () => void }) {
  const [threadId, setThreadId] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<SMsg[]>([])
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(async (tid: string) => {
    const m = await db.from('support_messages').select('*').eq('thread_id', tid).order('created_at', { ascending: true }).limit(300)
    setMsgs((m.data ?? []) as SMsg[])
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      const t = await db.from('support_threads').select('id').eq('user_id', uid).maybeSingle()
      if (!alive || !t.data?.id) return
      setThreadId(t.data.id); await load(t.data.id)
    })()
    return () => { alive = false }
  }, [uid, load])

  useEffect(() => {
    if (!threadId) return
    const ch = db.channel(`support-${threadId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `thread_id=eq.${threadId}` }, () => void load(threadId))
      .subscribe()
    return () => { void db.removeChannel(ch) }
  }, [threadId, load])

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  async function send() {
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    try {
      let tid = threadId
      if (!tid) {
        const t = await db.from('support_threads').insert({ user_id: uid }).select('id').single()
        if (t.error || !t.data) { toast.error('تعذر فتح محادثة الدعم'); return }
        tid = t.data.id as string; setThreadId(tid)
      }
      const r = await db.from('support_messages').insert({ thread_id: tid, sender_id: uid, from_admin: false, body })
      if (r.error) { toast.error('تعذر الإرسال'); return }
      setText(''); await load(tid)
    } finally { setBusy(false) }
  }

  const waitingReply = msgs.length > 0 && !msgs.some(m => m.from_admin)
  return <Sheet title="FLUX Team" onClose={onClose}>
    <div dir="rtl">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 14, background: 'var(--primary, #6d5dfc)', color: '#fff' }}><Logo /></span>
        <span style={{ display: 'flex', flexDirection: 'column' }}><b className="fx-vname"><span className="fx-vname-t">FLUX Team</span><VerifiedBadge size={19} /></b><small style={{ opacity: .65 }}>الدعم الرسمي</small></span>
      </div>
      {msgs.length === 0 && <p className="fx-vault-text">ابعت رسالتك وفريق FLUX هيرد عليك هنا.</p>}
      <div style={listStyle}>
        {msgs.map(m => <div key={m.id} style={bubbleStyle(!m.from_admin)}>
          {m.from_admin && <b style={{ display: 'block', fontSize: 12, opacity: .7 }}>FLUX Team ✔</b>}
          {m.body}
          <div style={{ fontSize: 11, opacity: .6, marginTop: 4 }}>{timeLabel(m.created_at)}</div>
        </div>)}
        {waitingReply && <div style={bubbleStyle(false)}><b style={{ display: 'block', fontSize: 12, opacity: .7 }}>FLUX Team ✔</b>تم استلام رسالتك. سيتم مراجعة طلبك والرد عليك في أقرب وقت.</div>}
        <div ref={end} />
      </div>
      <div className="fx-pw">
        <input value={text} maxLength={2000} placeholder="اكتب رسالتك…" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send() }} />
      </div>
      <button type="button" className="fx-primary wide" disabled={busy || !text.trim()} onClick={() => void send()}>إرسال</button>
    </div>
  </Sheet>
}

/** Placeholder rows shown while the chat list loads for the first time (instead of a blank screen). */
export function ChatListSkeleton() {
  return <div aria-hidden style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '6px 12px' }}>
    <style>{`@keyframes fxShimmer{0%{opacity:.35}50%{opacity:.7}100%{opacity:.35}}`}</style>
    {[0, 1, 2, 3, 4, 5].map(i => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 6px', animation: `fxShimmer 1.4s ease-in-out ${i * 0.08}s infinite` }}>
      <span style={{ width: 48, height: 48, borderRadius: '50%', background: 'rgba(127,127,127,.28)', flexShrink: 0 }} />
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <i style={{ height: 12, width: `${45 + (i * 9) % 35}%`, borderRadius: 6, background: 'rgba(127,127,127,.28)', display: 'block' }} />
        <i style={{ height: 10, width: `${60 + (i * 13) % 30}%`, borderRadius: 6, background: 'rgba(127,127,127,.2)', display: 'block' }} />
      </span>
    </div>)}
  </div>
}
