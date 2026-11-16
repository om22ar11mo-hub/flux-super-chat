import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Eye, Volume2, VolumeX, Type, Image as ImageIcon, Send, Clock, Loader2, MoreVertical, Trash2, Pencil, Lock, Check, Heart, Flag, Repeat2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl, useSignedUrl, agoLabel, uploadMedia } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { VideoTrimmer } from './trimmer'
import { Sheet } from './overlays'

export interface SStatus { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string; expires_at?: string | null; bg?: string | null; audience_mode?: string | null; audience_ids?: string[] | null; allow_repost?: boolean | null; reposted_from?: string | null }
interface SPerson { id: string; username: string; display_name: string | null }
const pname = (p?: SPerson) => (p ? p.display_name || p.username : 'مستخدم')

export const STORY_BGS = [
  'linear-gradient(135deg,#7c6df2,#c084fc)', 'linear-gradient(135deg,#f97316,#ec4899)', 'linear-gradient(135deg,#0ea5e9,#22d3ee)',
  'linear-gradient(135deg,#10b981,#84cc16)', 'linear-gradient(135deg,#111827,#4b5563)', 'linear-gradient(135deg,#e11d48,#f59e0b)',
]
const IMG_MS = 5000
const TEXT_MS = 6500

export type AudMode = 'all' | 'friends' | 'except' | 'only'
const AUD_LABEL: Record<AudMode, string> = { all: 'كل المستخدمين', friends: 'أصدقائي فقط', except: 'أصدقائي ماعدا…', only: 'ناس محددين فقط' }
export const audLabel = (m: AudMode, n: number) => (m === 'except' || m === 'only') ? `${AUD_LABEL[m]} (${n})` : AUD_LABEL[m]
const AUD_KEY = 'flux-story-audience'
export function loadAudience(): { mode: AudMode; ids: string[] } {
  try { const r = JSON.parse(localStorage.getItem(AUD_KEY) ?? 'null') as { mode: AudMode; ids: string[] } | null; if (r && r.mode in AUD_LABEL) return r } catch { /* ignore */ }
  return { mode: 'all', ids: [] }
}

/** Who can see the story: everyone / friends / friends except some / only some. */
export function AudienceSheet({ mode, ids, friends, avatars, onSave, onClose }: {
  mode: AudMode; ids: string[]; friends: SPerson[]; avatars: Record<string, string>; onSave: (m: AudMode, ids: string[]) => void; onClose: () => void
}) {
  const [m, setM] = useState<AudMode>(mode)
  const [sel, setSel] = useState<string[]>(ids)
  const pick = m === 'except' || m === 'only'
  const flip = (id: string) => setSel(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id])
  return <Sheet title="مين يشوف الحالة؟" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {(Object.keys(AUD_LABEL) as AudMode[]).map(k => <button type="button" key={k} className="fx-chip" aria-pressed={m === k}
        style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start', padding: '12px 14px', outline: m === k ? '2px solid currentColor' : undefined }}
        onClick={() => setM(k)}>{m === k ? <Check size={16} /> : <span style={{ width: 16 }} />}<span>{AUD_LABEL[k]}</span></button>)}
      {pick && <>
        <p className="fx-vault-text">{m === 'except' ? 'اختار اللي مش عايزهم يشوفوا الحالة:' : 'اختار اللي هيشوفوا الحالة بس:'}</p>
        {friends.length === 0 && <p className="fx-empty">لسه معندكش أصدقاء.</p>}
        {friends.map(f => <button type="button" key={f.id} className="fx-row clickable" onClick={() => flip(f.id)} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Avatar name={pname(f)} src={avatars[f.id]} small /><span className="grow">{pname(f)}</span>{sel.includes(f.id) && <Check size={16} />}
        </button>)}
      </>}
      <button type="button" className="fx-primary wide" disabled={pick && m === 'only' && sel.length === 0}
        onClick={() => { onSave(m, pick ? sel : []); onClose() }}>حفظ</button>
    </div>
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Viewer: real progress, hold-to-pause, tap prev/next, real view log  */
/* ------------------------------------------------------------------ */
export function StatusViewer({ list, index, people, avatars, me, onClose, onViewed, onChanged, friends = [], onReply, onReport }: {
  list: SStatus[]; index: number; people: Record<string, SPerson>; avatars: Record<string, string>; me: string
  onClose: () => void; onViewed?: (id: string) => void; onChanged?: () => void; friends?: SPerson[]
  onReply?: (s: SStatus, text: string) => Promise<boolean>; onReport?: (s: SStatus) => void
}) {
  const [i, setI] = useState(index)
  const [p, setP] = useState(0)
  const [ready, setReady] = useState(false)
  const [holding, setHolding] = useState(false)
  const [panel, setPanel] = useState(false)
  const [muted, setMuted] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [viewers, setViewers] = useState<{ viewer_id: string; viewed_at: string; liked?: boolean }[]>([])
  const [liked, setLiked] = useState(false)
  const [extra, setExtra] = useState<Record<string, SPerson>>({})
  const vid = useRef<HTMLVideoElement>(null)
  const elapsed = useRef(0)
  const iRef = useRef(i); iRef.current = i
  const seen = useRef(new Set<string>())
  const ptr = useRef({ t: 0, x: 0, y: 0, hold: 0, fired: false, menu: 0, menuFired: false })
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState('')
  const [aud, setAud] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyFocus, setReplyFocus] = useState(false)
  const [sending, setSending] = useState(false)

  const s = list[i]
  const isVideo = s?.media_kind === 'video'
  const url = useSignedUrl('statuses', s?.media_path)
  const mine = !!s && s.user_id === me
  const paused = holding || panel || menu || editing || aud || replyFocus

  const goNext = useCallback(() => { if (iRef.current < list.length - 1) setI(iRef.current + 1); else onClose() }, [list.length, onClose])
  const goPrev = useCallback(() => {
    if (iRef.current === 0 || elapsed.current > 800) { elapsed.current = 0; setP(0); if (vid.current) vid.current.currentTime = 0 } else setI(iRef.current - 1)
  }, [])

  // reset on story change + preload the next one
  useEffect(() => {
    if (!s) return
    elapsed.current = 0; setP(0); setReady(!s.media_path); setBuffering(!!s.media_path)
    const nx = list[i + 1]; if (nx?.media_path) void signedUrl('statuses', nx.media_path)
  }, [s?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // timer for image / text stories
  useEffect(() => {
    if (!s || isVideo || !ready || paused) return
    const dur = s.media_path ? IMG_MS : TEXT_MS
    let raf = 0; let last = performance.now()
    const tick = (t: number) => { elapsed.current += t - last; last = t; const v = Math.min(1, elapsed.current / dur); setP(v); if (v >= 1) { goNext(); return } raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [s?.id, isVideo, ready, paused, goNext]) // eslint-disable-line react-hooks/exhaustive-deps

  // video play / pause follows hold + panel
  useEffect(() => {
    const v = vid.current; if (!v || !isVideo) return
    if (paused) v.pause(); else void v.play().catch(() => { v.muted = true; setMuted(true); void v.play().catch(() => undefined) })
  }, [paused, isVideo, url])

  // real view tracking (only once per story per viewer, only for others' stories)
  useEffect(() => {
    if (!s || mine || !me || seen.current.has(s.id)) return
    seen.current.add(s.id)
    void supabase.from('status_views').insert({ status_id: s.id, viewer_id: me }).then(() => onViewed?.(s.id))
  }, [s?.id, mine, me]) // eslint-disable-line react-hooks/exhaustive-deps

  // my like on someone else's story
  useEffect(() => {
    if (!s || mine || !me) { setLiked(false); return }
    let alive = true
    void supabase.from('status_views').select('liked' as never).eq('status_id', s.id).eq('viewer_id', me).maybeSingle().then(r => { if (alive) setLiked(!!(r.data as { liked?: boolean } | null)?.liked) })
    return () => { alive = false }
  }, [s?.id, mine, me]) // eslint-disable-line react-hooks/exhaustive-deps

  async function sendReply() {
    if (!s || mine || !onReply) return
    const t = replyText.trim()
    if (!t || sending) return
    setSending(true)
    const ok = await onReply(s, t)
    setSending(false)
    if (ok) { setReplyText(''); setReplyFocus(false); toast.success('اتبعت ردك') } else toast.error('تعذر إرسال الرد')
  }
