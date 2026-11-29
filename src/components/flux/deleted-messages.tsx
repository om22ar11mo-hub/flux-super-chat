import { Fragment, useEffect, useMemo, useState } from 'react'
import { Crown, Lock, AlertCircle, ArrowRight, Pencil, Copy, Send, Search, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { myDeletedFeature, myDeletedMessages, myChatsOverview, myChatChanges, myOwnDeleted, type ChatOverview, type ChatLine, type OwnDeleted } from '@/lib/flux/deleted-messages.functions'

const KIND_AR: Record<string, string> = { image: '📷 صورة', video: '🎬 فيديو', voice: '🎤 رسالة صوتية', audio: '🎤 رسالة صوتية', file: '📎 ملف', sticker: '🏷️ ستيكر' }
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
const hm = (iso: string) => new Date(iso).toLocaleTimeString('ar-EG', { timeStyle: 'short' })
const RED = '#e5484d'

let featureCache: boolean | null = null
/** null = still loading. Only accounts the main admin switched on get true; everybody else sees "coming soon". */
export function useDeletedFeature(): boolean | null {
  const [on, setOn] = useState<boolean | null>(featureCache)
  useEffect(() => {
    if (featureCache !== null) return
    let alive = true
    myDeletedFeature().then(r => { featureCache = r.enabled; if (alive) setOn(r.enabled) }).catch(() => { if (alive) setOn(false) })
    return () => { alive = false }
  }, [])
  return on
}

/** conversation id -> how many deleted + edited messages it has (empty when the feature is off). */
export function useDeletedCounts(): Record<string, number> {
  const on = useDeletedFeature()
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!on) return
    let alive = true
    const run = () => { myDeletedMessages().then(r => { if (alive) setCounts(r.counts) }).catch(() => undefined) }
    run()
    const t = window.setInterval(run, 60_000)
    return () => { alive = false; window.clearInterval(t) }
  }, [on])
  return counts
}

/** Red exclamation inside a circle, shown on a chat that has deleted or edited messages. */
export function DeletedMark({ n }: { n: number }) {
  return <span title={`${n} رسالة محذوفة أو معدّلة`} aria-label={`${n} رسالة محذوفة أو معدّلة`} style={{ display: 'inline-grid', placeItems: 'center', width: 18, height: 18, borderRadius: '50%', border: `2px solid ${RED}`, color: RED, fontWeight: 900, fontSize: 11, lineHeight: 1, marginInlineEnd: 4, flexShrink: 0 }}>!</span>
}

const bodyOf = (kind: string, body: string) => (kind !== 'text' ? (KIND_AR[kind] ?? '📎 مرفق') : body)

/** FREE for everybody: messages I deleted myself, with my own original text. Only I can see this. */
function MyDeleted() {
  const [items, setItems] = useState<OwnDeleted[] | null>(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    let alive = true
    myOwnDeleted().then(r => { if (alive) setItems(r.items) }).catch(e => { if (alive) { setItems([]); setErr(e instanceof Error ? e.message : 'حصل خطأ') } })
    return () => { alive = false }
  }, [])
  const shown = useMemo(() => (items ?? []).filter(i => !q.trim() || i.body.toLowerCase().includes(q.trim().toLowerCase()) || i.convTitle.toLowerCase().includes(q.trim().toLowerCase())), [items, q])

  async function copy(t: string) { try { await navigator.clipboard.writeText(t); toast.success('اتنسخت') } catch { toast.error('مقدرتش أنسخ') } }
  async function resend(it: OwnDeleted) {
    const r = await supabase.from('messages').insert({ conversation_id: it.convId, body: it.body, kind: 'text' })
    if (r.error) toast.error('مقدرتش أبعتها تاني'); else { toast.success('اتبعتت تاني في الشات'); setItems(l => (l ?? []).filter(x => x.id !== it.id)) }
  }
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <p className="subtle" style={{ margin: 0 }}>الرسايل اللي إنت مسحتها بتظهر هنا ليك إنت بس. الطرف التاني مش بيشوفها أبداً. تقدر تنسخها أو تبعتها تاني.</p>
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 14, background: 'rgba(127,127,127,.12)' }}><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="دوّر في رسايلك المحذوفة" style={{ flex: 1, background: 'transparent', border: 0, outline: 0, color: 'inherit' }} /></label>
    {items === null ? <p className="subtle">جارٍ التحميل…</p>
      : err ? <p role="alert" style={{ color: RED }}>{err}</p>
      : !shown.length ? <p className="subtle">مفيش رسايل محذوفة.</p>
      : shown.map(it => <div key={it.id} style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(127,127,127,.1)' }}>
        <small className="subtle" style={{ display: 'block' }}>{it.convTitle} · اتمسحت {when(it.deleted_at)}</small>
        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: '6px 0' }}>{bodyOf(it.kind, it.body)}</div>
        {it.kind === 'text' && <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="fx-chip" onClick={() => void copy(it.body)}><Copy size={14} /> نسخ</button>
          <button type="button" className="fx-chip" onClick={() => void resend(it)}><Undo2 size={14} /> ابعتها تاني</button>
        </div>}
      </div>)}
  </div>
}

/** Premium: one chat as it normally looks, with the deleted messages back in place (marked) and what each edit used to say. */
function ChatView({ chat, onBack }: { chat: ChatOverview; onBack: () => void }) {
  const [lines, setLines] = useState<ChatLine[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    myChatChanges({ data: { convId: chat.convId } }).then(r => { if (alive) setLines(r.lines) }).catch(e => { if (alive) { setLines([]); setErr(e instanceof Error ? e.message : 'حصل خطأ') } })
    return () => { alive = false }
  }, [chat.convId])

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <button type="button" className="fx-chip" onClick={onBack} style={{ alignSelf: 'flex-start' }}><ArrowRight size={15} /> كل المحادثات</button>
    <b style={{ fontSize: 16 }}>{chat.title}</b>
    {lines === null ? <p className="subtle">جارٍ التحميل…</p>
      : err ? <p role="alert" style={{ color: RED }}>{err}</p>
      : !lines.length ? <p className="subtle">مفيش رسايل.</p>
      : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {lines.map((l, idx) => {
          const dayOf = (iso: string) => new Date(iso).toDateString()
          const showDay = idx === 0 || dayOf(lines[idx - 1]!.created_at) !== dayOf(l.created_at)
          const dayLabel = dayOf(l.created_at) === new Date().toDateString() ? 'النهارده' : new Date(l.created_at).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })
          const day = showDay ? <div style={{ alignSelf: 'center', fontSize: 12, opacity: .7, padding: '2px 10px', borderRadius: 10, background: 'rgba(127,127,127,.15)', margin: '6px 0' }}>{dayLabel}</div> : null
          const el = (() => {
          const base = { maxWidth: '88%', padding: '8px 12px', borderRadius: 16, alignSelf: l.mine ? 'flex-start' : 'flex-end' } as const
          if (l.state === 'deleted') return <div key={l.id} style={{ ...base, background: 'rgba(229,72,77,.1)', border: `1px solid ${RED}66` }}>
            <small style={{ display: 'flex', alignItems: 'center', gap: 4, color: RED, fontWeight: 700 }}><AlertCircle size={13} /> <span style={{ background: RED, color: '#fff', borderRadius: 8, padding: '0 6px', fontSize: 11 }}>محذوفة</span> {l.mine ? 'إنت' : l.sender} · اتمسحت {l.deleted_at ? when(l.deleted_at) : ''}</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 3 }}>{bodyOf(l.kind, l.body)}</div>
          </div>
          if (l.state === 'edited') return <div key={l.id} style={{ ...base, background: 'rgba(255,159,28,.12)', border: '1px solid rgba(255,159,28,.5)' }}>
            <small style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#f59e0b', fontWeight: 700 }}><Pencil size={12} /> {l.mine ? 'إنت' : l.sender} · اتعدّلت</small>
            {(l.history ?? []).map((h, i) => <div key={i} style={{ marginTop: 4 }}>
              <small className="subtle">كانت ({hm(h.at)}):</small>
              <div style={{ textDecoration: 'line-through', opacity: .75, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{h.old}</div>
            </div>)}
            <small className="subtle">بقت:</small>
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{bodyOf(l.kind, l.body)}</div>
          </div>
          return <div key={l.id} style={{ ...base, background: 'rgba(127,127,127,.12)' }}>
            {!l.mine && <small className="subtle" style={{ display: 'block' }}>{l.sender}</small>}
            <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{bodyOf(l.kind, l.body)}</div>
            <small className="subtle">{hm(l.created_at)}</small>
          </div>
          })()
          return <Fragment key={l.id}>{day}{el}</Fragment>
        })}
      </div>}
  </div>
}

/** Premium page: all my chats (normal ones too); the ones with deleted/edited messages are marked and sit on top. */
function PremiumChats() {
  const [chats, setChats] = useState<ChatOverview[] | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<ChatOverview | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    let alive = true
    myChatsOverview().then(r => { if (alive) setChats(r.chats) }).catch(e => { if (alive) { setChats([]); setErr(e instanceof Error ? e.message : 'حصل خطأ') } })
    return () => { alive = false }
  }, [])
  if (open) return <ChatView chat={open} onBack={() => setOpen(null)} />
  const shown = (chats ?? []).filter(c => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()))
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <p className="subtle" style={{ margin: 0 }}>كل محادثاتك هنا. اللي فيها رسايل اتمسحت أو اتعدّلت عليها علامة حمرا. افتح أي محادثة تشوف الرسايل المحذوفة والمعدّلة (كانت إيه وبقت إيه) في مكانها.</p>
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 14, background: 'rgba(127,127,127,.12)' }}><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="دوّر في المحادثات" style={{ flex: 1, background: 'transparent', border: 0, outline: 0, color: 'inherit' }} /></label>
    {chats === null ? <p className="subtle">جارٍ التحميل…</p>
      : err ? <p role="alert" style={{ color: RED }}>{err}</p>
      : !shown.length ? <p className="subtle">مفيش محادثات.</p>
      : shown.map(c => {
        const n = c.deleted + c.edited
        return <button key={c.convId} type="button" className="acct-line" onClick={() => setOpen(c)} style={{ width: '100%', textAlign: 'right', display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 16, border: n ? `1px solid ${RED}55` : '1px solid transparent', background: n ? 'rgba(229,72,77,.07)' : 'rgba(127,127,127,.1)', color: 'inherit' }}>
          {n > 0 && <DeletedMark n={n} />}
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</b>
            <small className="subtle">{n ? [c.deleted ? `${c.deleted} محذوفة` : '', c.edited ? `${c.edited} معدّلة` : ''].filter(Boolean).join(' · ') : 'مفيش تغييرات'}</small>
          </span>
        </button>
      })}
  </div>
}

/** Settings page: free "my deleted messages" + the premium "deleted & edited messages" section. */
export function DeletedMessagesPanel() {
  const on = useDeletedFeature()
  const [tab, setTab] = useState<'mine' | 'all'>('mine')

  const hero = <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(255,180,92,.22), rgba(255,95,143,.2), rgba(180,76,255,.2))', border: '1px solid rgba(255,159,28,.4)' }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 14, background: 'linear-gradient(135deg,#ffb45c,#ff5f8f,#b44cff)', color: '#fff' }}><Crown size={22} /></span>
    <span style={{ flex: 1 }}><b style={{ display: 'block' }}>الرسائل المحذوفة والمعدّلة · Premium</b><small style={{ opacity: .8 }}>شوف الكلام الأصلي اللي اتمسح أو اتعدّل من أي طرف</small></span>
  </div>

  const tabBtn = (id: 'mine' | 'all', text: string) => <button type="button" onClick={() => setTab(id)} style={{ flex: 1, padding: '10px 8px', borderRadius: 14, border: 0, fontWeight: 700, color: tab === id ? '#fff' : 'inherit', background: tab === id ? 'var(--primary, #6d5dfc)' : 'rgba(127,127,127,.14)' }}>{text}</button>

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    <div style={{ display: 'flex', gap: 8 }}>{tabBtn('mine', 'رسايلي أنا')}{tabBtn('all', 'محذوف ومعدّل · Premium')}</div>
    {tab === 'mine' && <MyDeleted />}
    {tab === 'all' && <>
      {hero}
      {on === null ? <p className="subtle">جارٍ التحميل…</p>
        : !on ? <div style={{ textAlign: 'center', padding: '22px 12px', borderRadius: 16, background: 'rgba(127,127,127,.12)' }}>
          <Lock size={26} style={{ opacity: .7 }} />
          <b style={{ display: 'block', marginTop: 8 }}>قريباً</b>
          <small className="subtle">الميزة دي هتتفتح مع بوابة الدفع. حالياً مش متاحة للحسابات العادية.</small>
        </div>
        : <PremiumChats />}
    </>}
  </div>
}
