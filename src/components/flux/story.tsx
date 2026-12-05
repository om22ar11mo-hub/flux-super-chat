import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Eye, Volume2, VolumeX, Type, Image as ImageIcon, Send, Clock, Loader2, MoreVertical, Trash2, Pencil, Lock, Check, Heart, Flag, Repeat2, Music, Star, Pencil as PenIcon, Smile as SmileIcon } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl, useSignedUrl, agoLabel, uploadMedia } from '@/lib/flux/media'
import { startUpload, setUploadPct, endUpload } from '@/lib/flux/uploads'
import { InfinityTrail, LikeBurst } from './fx-ui'
import { VerifiedBadge, VName, OfficialAvatar } from './verified'
import { Avatar } from './primitives'
import { VideoTrimmer } from './trimmer'
import { Sheet } from './overlays'
import { StoryEditor, BurnBar, burnImage, burnVideo, layerEmpty, EMPTY_LAYER, toastErr, type Layer } from './story-editor'
import { FxVideoPreview, MusicSheet, MusicOptions, type MusicPick, type Mix } from './story-tools'
import { decodeAudio, type Decoded } from '@/lib/flux/audio-cut'
import { realDuration } from '@/lib/flux/trim'
import { MusicChip } from './video-player'
import { CloseFriendsSheet } from './story-circles'
import { useOfficialId } from '@/lib/flux/official'

export interface SStatus { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string; expires_at?: string | null; bg?: string | null; audience_mode?: string | null; audience_ids?: string[] | null; allow_repost?: boolean | null; reposted_from?: string | null; music_ref?: string | null; music_title?: string | null; music_cover?: string | null; music_artist?: string | null; music_vol?: number | null; video_vol?: number | null }
interface SPerson { id: string; username: string; display_name: string | null; verified?: boolean | null | undefined }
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
export function AudienceSheet({ mode, ids, friends, avatars, onSave, onClose, onCloseFriends }: {
  mode: AudMode; ids: string[]; friends: SPerson[]; avatars: Record<string, string>; onSave: (m: AudMode, ids: string[]) => void; onClose: () => void; onCloseFriends?: () => void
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
      {onCloseFriends && <button type="button" className="fx-chip" style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start', padding: '12px 14px' }} onClick={() => { onClose(); onCloseFriends() }}><span style={{ width: 16, textAlign: 'center' }}>💜</span><span>الأصدقاء المقربون (تعديل القائمة)</span></button>}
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
export function StatusViewer({ list, index, people, avatars, me, onClose, onViewed, onChanged, friends = [], onReply, onReport, onUseSong }: {
  list: SStatus[]; index: number; people: Record<string, SPerson>; avatars: Record<string, string>; me: string
  onClose: () => void; onViewed?: (id: string) => void; onChanged?: () => void; friends?: SPerson[]
  onReply?: (s: SStatus, text: string) => Promise<boolean>; onReport?: (s: SStatus) => void; onUseSong?: (m: MusicPick) => void
}) {
  const [i, setI] = useState(index)
  const [p, setP] = useState(0)
  const [ready, setReady] = useState(false)
  const [holding, setHolding] = useState(false)
  const [panel, setPanel] = useState(false)
  const [muted, setMuted] = useState(false)
  const [needSound, setNeedSound] = useState(false)
  const musicEl = useRef<HTMLAudioElement>(null)
  const [buffering, setBuffering] = useState(false)
  const [viewers, setViewers] = useState<{ viewer_id: string; viewed_at: string; liked?: boolean }[]>([])
  const [liked, setLiked] = useState(false)
  const [extra, setExtra] = useState<Record<string, SPerson>>({})
  const vid = useRef<HTMLVideoElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const [musicErr, setMusicErr] = useState(false)
  const [musicDur, setMusicDur] = useState<number | undefined>(undefined) // undefined = still loading, 0 = unknown
  const [songOpen, setSongOpen] = useState(false)
  const soundTap = useRef(false)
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
  const musicRaw = s?.music_ref ?? null
  const musicIsUrl = !!musicRaw && /^https?:/.test(musicRaw)
  const musicSigned = useSignedUrl('statuses', musicRaw && !musicIsUrl ? musicRaw : null)
  // fallback: if the signed link never comes (it used to fail silently = a song name with no sound), retry it, then download the file and play it from a local blob
  const [musicBlob, setMusicBlob] = useState<{ ref: string; url: string } | null>(null)
  const musicSrc = musicRaw ? (musicIsUrl ? musicRaw : (musicSigned || (musicBlob?.ref === musicRaw ? musicBlob.url : ''))) : null
  const mine = !!s && s.user_id === me
  const videoVol = s?.video_vol ?? (musicRaw ? 0 : 100) // old stories with a song kept the video silent
  const musicVol = s?.music_vol ?? 100
  const officialId = useOfficialId()
  const isOfficial = !!s && !!officialId && s.user_id === officialId // official FLUX stories: view only, no reply, no like
  const paused = holding || panel || menu || editing || aud || replyFocus || songOpen

  const goNext = useCallback(() => { if (iRef.current < list.length - 1) setI(iRef.current + 1); else onClose() }, [list.length, onClose])
  const goPrev = useCallback(() => {
    if (iRef.current === 0 || elapsed.current > 800) { elapsed.current = 0; setP(0); if (vid.current) vid.current.currentTime = 0 } else setI(iRef.current - 1)
  }, [])

  // reset on story change + preload the next one
  useEffect(() => {
    if (!s) return
    elapsed.current = 0; setP(0); setReady(!s.media_path); setBuffering(!!s.media_path); setMusicErr(false); setMusicDur(undefined)
    const nx = list[i + 1]; if (nx?.media_path) void signedUrl('statuses', nx.media_path)
    // a cached picture can finish loading BEFORE this effect runs, so its onLoad was missed and the bar stayed frozen: re-check, and never wait forever
    const check = () => {
      const im = img.current; const v = vid.current
      if ((im && im.complete) || (v && v.readyState >= 2)) { setReady(true); setBuffering(false) }
    }
    const t1 = window.setTimeout(check, 0); const t2 = window.setInterval(check, 400)
    const t3 = window.setTimeout(() => { setReady(true); setBuffering(false) }, 8000)
    const t4 = window.setTimeout(() => setMusicDur(d => d === undefined ? 0 : d), 5000) // never wait forever for the song's length
    return () => { window.clearTimeout(t1); window.clearInterval(t2); window.clearTimeout(t3); window.clearTimeout(t4) }
  }, [s?.id, url]) // eslint-disable-line react-hooks/exhaustive-deps

// timer for image / text stories
  useEffect(() => {
    if (!s || isVideo || !ready || paused) return
    if (musicRaw && musicDur === undefined) return // wait for the song's length: the story lasts as long as the song part
    const dur = musicRaw && musicDur ? Math.min(60000, Math.max(4000, musicDur * 1000)) : s.media_path ? IMG_MS : TEXT_MS
    let raf = 0; let last = performance.now()
    const tick = (t: number) => { elapsed.current += t - last; last = t; const v = Math.min(1, elapsed.current / dur); setP(v); if (v >= 1) { goNext(); return } raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [s?.id, isVideo, ready, paused, goNext, musicDur]) // eslint-disable-line react-hooks/exhaustive-deps

  // video play / pause follows hold + panel
  useEffect(() => {
    const v = vid.current; if (!v || !isVideo) return
    v.volume = Math.min(1, Math.max(0, videoVol / 100))
    if (paused) v.pause(); else void v.play().catch((e: unknown) => { if ((e as { name?: string } | null)?.name !== 'NotAllowedError') return; v.muted = true; setMuted(true); setNeedSound(true); void v.play().catch(() => undefined) })
  }, [paused, isVideo, url, videoVol])

// song file could not be linked? retry the link, then download it; if even that fails, say so on the chip instead of staying silent
  useEffect(() => {
    if (!musicRaw || musicIsUrl) return
    let alive = true; let made = ''
    const t = window.setTimeout(() => {
      void (async () => {
        if (!alive) return
        try { const u = await signedUrl('statuses', musicRaw); if (u) { if (alive) setMusicBlob({ ref: musicRaw, url: u }); return } } catch { /* try the download below */ }
        try {
          const { data, error } = await supabase.storage.from('statuses').download(musicRaw)
          if (error || !data) throw error ?? new Error('empty song file')
          made = URL.createObjectURL(data)
          if (alive) setMusicBlob({ ref: musicRaw, url: made }); else { URL.revokeObjectURL(made); made = '' }
        } catch (e) {
          console.error('story song failed to load', e)
          if (alive) { setMusicErr(true); setMusicDur(0) }
        }
      })()
    }, 1200)
    return () => { alive = false; window.clearTimeout(t); if (made) URL.revokeObjectURL(made) }
  }, [s?.id, musicRaw, musicIsUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  // the story's song: plays with the story, pauses when the story pauses
  useEffect(() => {
    const a = musicEl.current; if (!a || !musicSrc) return
    a.volume = Math.min(1, Math.max(0, musicVol / 100))
    if (paused) { a.pause(); return }
    a.muted = muted
    // only a REAL "the phone blocked sound" counts: pausing / switching story also rejects play() and must not silence the song
    void a.play().catch((e: unknown) => { if ((e as { name?: string } | null)?.name === 'NotAllowedError') { setMuted(true); setNeedSound(true) } })
  }, [paused, musicSrc, muted, s?.id, musicVol]) // eslint-disable-line react-hooks/exhaustive-deps

  // if the phone blocked the sound at the start, the very first touch anywhere turns it on
  useEffect(() => {
    if (!needSound) return
    const on = (e: Event) => { if ((e.target as HTMLElement | null)?.closest?.('[data-mute-btn]')) return; soundTap.current = true; setMuted(false); setNeedSound(false) }
    window.addEventListener('pointerdown', on, { once: true }); window.addEventListener('keydown', on, { once: true })
    return () => { window.removeEventListener('pointerdown', on); window.removeEventListener('keydown', on) }
  }, [needSound])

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
/** open the composer with this story's song already chosen (a new photo / video can be added on top) */
  async function useSong() {
    if (!s || !musicSrc || !onUseSong) return
    const tid = toast.loading('جاري تجهيز الأغنية…')
    try {
      const blob = await (await fetch(musicSrc)).blob()
      const file = new File([blob], 'story-music.wav', { type: blob.type || 'audio/wav' })
      let dec: Decoded | undefined
      try { dec = await decodeAudio(await blob.arrayBuffer()) } catch { /* the song still works, it just can't be re-cut */ }
      toast.dismiss(tid); setSongOpen(false)
      onUseSong({ kind: 'file', file, title: s.music_title ?? 'أغنية', cover: s.music_cover ?? undefined, artist: s.music_artist ?? undefined, dec })
    } catch { toast.error('تعذر تجهيز الأغنية', { id: tid }) }
  }

  async function repost() {
    if (!s || mine) return
    const tid = toast.loading('جاري إعادة النشر…')
    try {
      let media_path: string | null = null
      if (s.media_path) {
        const u = await signedUrl('statuses', s.media_path)
        const blob = await (await fetch(u)).blob()
        const f = new File([blob], s.media_kind === 'video' ? 'repost.mp4' : 'repost.jpg', { type: blob.type || (s.media_kind === 'video' ? 'video/mp4' : 'image/jpeg') })
        const up = await uploadMedia(f, me, undefined, 'statuses')
        if (!up.path) throw new Error('فشل نسخ الملف')
        media_path = up.path
      }
      const r = await supabase.from('statuses').insert({ user_id: me, body: s.body, media_path, media_kind: s.media_kind, bg: s.bg ?? null, reposted_from: s.reposted_from ?? s.user_id } as never)
      if (r.error) throw new Error(r.error.message)
      toast.success('اتعمل ريبوست لحالتك', { id: tid }); onChanged?.()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر إعادة النشر', { id: tid }) }
  }

  async function toggleLike() {
    if (!s || mine) return
    const next = !liked; setLiked(next)
    const r = await supabase.from('status_views').update({ liked: next } as never).eq('status_id', s.id).eq('viewer_id', me)
    if (r.error) { setLiked(!next); toast.error('تعذر الإعجاب') }
  }

  // owner: live viewer list
  useEffect(() => {
    if (!s || !mine) { setViewers([]); return }
    let alive = true
    const load = async () => {
      let r: any = await supabase.from('status_views').select('viewer_id,viewed_at,liked' as never).eq('status_id', s.id).order('viewed_at', { ascending: false })
      if (r.error) r = await supabase.from('status_views').select('viewer_id,viewed_at').eq('status_id', s.id).order('viewed_at', { ascending: false })
      if (!alive) return
      const rows = (r.data ?? []) as unknown as { viewer_id: string; viewed_at: string; liked?: boolean }[]
      setViewers(rows)
      const missing = rows.map(x => x.viewer_id).filter(id => !people[id] && !extra[id])
      if (missing.length) { const pr = await supabase.from('profiles').select('id,username,display_name').in('id', missing); if (alive && pr.data) setExtra(e => ({ ...e, ...Object.fromEntries(pr.data.map(x => [x.id, x as SPerson])) })) }
    }
    void load(); const t = window.setInterval(() => void load(), 3000)
    return () => { alive = false; window.clearInterval(t) }
  }, [s?.id, mine]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); else if (e.key === 'ArrowLeft') goNext(); else if (e.key === 'ArrowRight') goPrev() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [goNext, goPrev, onClose])
if (!s) return null
  const person = people[s.user_id]
  const left = s.expires_at ? Math.max(0, Math.round((new Date(s.expires_at).getTime() - Date.now()) / 3600000)) : null

  const down = (e: React.PointerEvent) => {
    ptr.current = {
      t: Date.now(), x: e.clientX, y: e.clientY, fired: false, menuFired: false,
      hold: window.setTimeout(() => { ptr.current.fired = true; setHolding(true) }, 220),
      // long press (0.7s) on MY story opens delete / edit
      menu: mine ? window.setTimeout(() => { ptr.current.menuFired = true; setHolding(false); setMenu(true) }, 700) : 0,
    }
  }
  // after a tap/swipe on the story the viewer changes or closes; the browser then sends a click to whatever is under the finger. Swallow it.
  const swallowClick = () => { const h = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }; window.addEventListener('click', h, true); window.setTimeout(() => window.removeEventListener('click', h, true), 450) }
  const up = (e: React.PointerEvent) => {
    swallowClick()
    const c = ptr.current; window.clearTimeout(c.hold); window.clearTimeout(c.menu)
    if (soundTap.current) { soundTap.current = false; if (c.fired) setHolding(false); return } // the first tap only turns the sound on, it must not skip or close the story
    if (c.menuFired) return
    if (c.fired) { setHolding(false); return }
    const dy = e.clientY - c.y; const dx = Math.abs(e.clientX - c.x)
    if (dy > 110 && dx < 60) { onClose(); return }
    if (dx > 30 || Math.abs(dy) > 30) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    if (e.clientX - r.left < r.width * 0.33) goPrev(); else goNext()
  }
  const cancel = () => { window.clearTimeout(ptr.current.hold); window.clearTimeout(ptr.current.menu); if (ptr.current.fired) setHolding(false) }

  async function removeStory() {
    if (!s) return
    const r = await supabase.from('statuses').delete().eq('id', s.id)
    if (r.error) { toast.error('تعذر حذف الحالة'); return }
    if (s.media_path) void supabase.storage.from('statuses').remove([s.media_path])
    toast.success('تم حذف الحالة'); setMenu(false); onChanged?.(); onClose()
  }
  async function saveText() {
    if (!s) return
    const t = editText.trim()
    if (!t) { toast.error('اكتب نص'); return }
    const r = await supabase.from('statuses').update({ body: t.slice(0, s.media_path ? 300 : 700) }).eq('id', s.id)
    if (r.error) { toast.error('تعذر التعديل'); return }
    toast.success('تم التعديل'); setEditing(false); setMenu(false); onChanged?.(); onClose()
  }
  async function saveAudience(m: AudMode, ids: string[]) {
    if (!s) return
    const r = await supabase.from('statuses').update({ audience_mode: m, audience_ids: ids } as never).eq('id', s.id)
    if (r.error) { toast.error('تعذر حفظ الخصوصية. اتأكد إنك شغّلت ملف SQL الجديد'); return }
    toast.success('اتغيّرت الخصوصية'); setMenu(false); onChanged?.(); onClose()
  }

  return <div className="fx-story" role="dialog" aria-label="حالة" dir="rtl">
    <style>{`@keyframes fxStoryOpen{from{clip-path:circle(0% at 50% 11%);opacity:.4}to{clip-path:circle(150% at 50% 11%);opacity:1}}
@keyframes fxStageIn{from{transform:translateY(28px) scale(.94);opacity:.2}60%{opacity:1}to{transform:none;opacity:1}}
@keyframes fxHeadIn{from{transform:translateY(-14px);opacity:0}to{transform:none;opacity:1}}
@keyframes fxBarIn{from{transform:scaleX(.2);opacity:0}to{transform:none;opacity:1}}
.fx-story{animation:fxStoryOpen .5s cubic-bezier(.2,.8,.2,1) both}
.fx-story-stage{animation:fxStageIn .55s .04s cubic-bezier(.2,.8,.2,1) both}
.fx-story-bars{animation:fxBarIn .45s .2s ease-out both;transform-origin:center}
.fx-story-bars i{height:3px;border-radius:3px;overflow:hidden;background:rgba(255,255,255,.3)}
.fx-story-bars i b{border-radius:3px;box-shadow:0 0 8px rgba(255,255,255,.75)}
.fx-story-head{animation:fxHeadIn .5s .18s cubic-bezier(.2,.8,.2,1) both;background:linear-gradient(to bottom,rgba(0,0,0,.6),rgba(0,0,0,0))}
@media (prefers-reduced-motion:reduce){.fx-story,.fx-story-stage,.fx-story-bars,.fx-story-head{animation:none}}`}</style>
    <div className="fx-story-stage">
      <div className="fx-story-bars">{list.map((_, k) => <i key={k}><b style={{ width: k < i ? '100%' : k === i ? `${p * 100}%` : '0%' }} /></i>)}</div>
      <div className="fx-story-head">
        {isOfficial ? <OfficialAvatar size={40} /> : <Avatar name={pname(person)} src={avatars[s.user_id]} small />}
        <div className="fx-story-who"><b>{mine ? 'حالتي' : <VName name={isOfficial ? 'FLUX' : pname(person)} verified={isOfficial || !!person?.verified} size={19} />}</b><small>{isOfficial && <span className="fx-official-chip"><VerifiedBadge size={12} /> حساب رسمي</span>}{isOfficial ? ' ' : ''}{s.reposted_from ? '↻ ريبوست · ' : ''}{agoLabel(s.created_at)}{left !== null && ` · تنتهي بعد ${left || 1} س`}</small></div>
        {!mine && s.allow_repost !== false && <button type="button" aria-label="إعادة نشر" onClick={() => void repost()}><Repeat2 size={20} /></button>}
        {!mine && onReport && <button type="button" aria-label="إبلاغ" onClick={() => { onReport(s); onClose() }}><Flag size={19} /></button>}
        {mine && <button type="button" aria-label="خيارات" onClick={() => setMenu(true)}><MoreVertical size={20} /></button>}
        {(isVideo || !!musicSrc) && <button type="button" data-mute-btn aria-label="الصوت" onClick={() => { setNeedSound(false); setMuted(m => !m) }}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>}
        <button type="button" aria-label="إغلاق" onClick={onClose}><X size={22} /></button>
      </div>

      <div className="fx-story-body" onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={cancel}
        style={!s.media_path ? { background: STORY_BGS[Number(s.bg ?? 0) % STORY_BGS.length] ?? STORY_BGS[0]! } : undefined}>
        {s.media_kind === 'image' && url && <img ref={img} src={url} alt="" draggable={false} onLoad={() => { setReady(true); setBuffering(false) }} onError={() => { setReady(true); setBuffering(false) }} />}
        {isVideo && url && <video ref={vid} src={url} playsInline autoPlay muted={muted} preload="auto" disablePictureInPicture controlsList="nodownload noremoteplayback"
          onLoadedData={() => { setReady(true); setBuffering(false) }} onCanPlay={() => { setReady(true); setBuffering(false) }} onError={() => { setReady(true); setBuffering(false); toast.error('تعذر تشغيل الفيديو') }} onPlaying={() => setBuffering(false)} onWaiting={() => setBuffering(true)}
          onTimeUpdate={e => { const v = e.currentTarget; if (v.duration) { elapsed.current = v.currentTime * 1000; setP(v.currentTime / v.duration) } }}
          onEnded={goNext} />}
        {musicSrc && <audio key={s.id} ref={musicEl} src={musicSrc} loop playsInline preload="auto" onError={() => { setMusicErr(true); setMusicDur(0) }} onPlaying={() => setMusicErr(false)} onLoadedMetadata={e => { const d = e.currentTarget.duration; setMusicDur(Number.isFinite(d) ? d : 0) }} />}
        {needSound && <button type="button" data-mute-btn onClick={() => { setMuted(false); setNeedSound(false) }} style={{ position: 'absolute', top: 128, insetInline: 0, margin: '0 auto', width: 'fit-content', zIndex: 6, display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 20, border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 13, cursor: 'pointer' }}><VolumeX size={15} /> اضغط لتشغيل الصوت</button>}
        {!!musicRaw && <MusicChip title={musicErr ? `${s.music_title ?? 'الأغنية'} — تعذر تشغيلها` : s.music_title} cover={s.music_cover} onClick={() => setSongOpen(true)} />}
        {(buffering && s.media_path) && <div className="fx-story-spin"><InfinityTrail size={72} /></div>}
        {!s.media_path && <p className="fx-story-text">{s.body}</p>}
        {s.media_path && s.body !== '📷' && s.body !== '🎬' && <p className="fx-story-caption">{s.body}</p>}
        {holding && <span className="fx-story-paused">مُوقّف مؤقتاً</span>}
      </div>

{mine && <button type="button" className="fx-story-views" onClick={() => setPanel(true)}><Eye size={16} /> {viewers.length} مشاهدة{viewers.some(v => v.liked) ? ` · ❤ ${viewers.filter(v => v.liked).length}` : ''}</button>}
      {!mine && !isOfficial && onReply && <div dir="rtl" style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)', insetInlineStart: 16, insetInlineEnd: 76, zIndex: 5, height: 48, borderRadius: 24, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', padding: '0 6px 0 14px', gap: 6 }}>
        <input value={replyText} maxLength={500} placeholder="اكتب رد…" onFocus={() => setReplyFocus(true)} onBlur={() => { if (!replyText.trim()) setReplyFocus(false) }}
          onChange={e => setReplyText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void sendReply() }}
          style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: '#fff', fontSize: 15 }} />
        {replyText.trim() && <button type="button" aria-label="إرسال" disabled={sending} onClick={() => void sendReply()} style={{ background: 'none', border: 0, color: '#fff', cursor: 'pointer', display: 'flex' }}><Send size={20} /></button>}
      </div>}
      {!mine && !isOfficial && <button type="button" aria-label="إعجاب" onClick={() => void toggleLike()} style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 18px)', insetInlineEnd: 16, zIndex: 5, width: 48, height: 48, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.45)', color: liked ? '#ff3b5c' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><LikeBurst fire={liked}><Heart size={26} fill={liked ? '#ff3b5c' : 'none'} /></LikeBurst></button>}
      {panel && <div className="fx-story-panel" onClick={() => setPanel(false)}>
        <div onClick={e => e.stopPropagation()}>
          <header><b><Eye size={15} /> المشاهدات ({viewers.length})</b><button type="button" aria-label="إغلاق" onClick={() => setPanel(false)}><X size={18} /></button></header>
          {viewers.length === 0 && <p className="fx-empty">لسه محدش شاف الحالة دي.</p>}
          {viewers.map(v => { const pp = people[v.viewer_id] ?? extra[v.viewer_id]; return <div className="fx-row" key={v.viewer_id}>
            <Avatar name={pname(pp)} src={avatars[v.viewer_id]} small /><span className="grow"><span>{pname(pp)}</span><small>{agoLabel(v.viewed_at)}</small></span>{v.liked && <Heart size={18} fill="#ff3b5c" color="#ff3b5c" />}</div> })}
        </div>
      </div>}
     {menu && !editing && !aud && <div className="fx-story-panel" onClick={() => setMenu(false)}>
        <div onClick={e => e.stopPropagation()} dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <header><b>خيارات الحالة</b><button type="button" aria-label="إغلاق" onClick={() => setMenu(false)}><X size={18} /></button></header>
          <button type="button" className="fx-row clickable" onClick={() => { setEditText(s.body === '📷' || s.body === '🎬' ? '' : s.body); setEditing(true) }}><Pencil size={17} /><span className="grow">تعديل النص</span></button>
          <button type="button" className="fx-row clickable" onClick={() => setAud(true)}><Lock size={17} /><span className="grow">مين يشوفها ({audLabel((s.audience_mode ?? 'all') as AudMode, (s.audience_ids ?? []).length)})</span></button>
          <button type="button" className="fx-row clickable" style={{ color: '#e5484d' }} onClick={() => void removeStory()}><Trash2 size={17} /><span className="grow">حذف الحالة</span></button>
        </div>
      </div>}
      {songOpen && !!musicRaw && <div className="fx-story-panel" onClick={() => setSongOpen(false)}>
        <div onClick={e => e.stopPropagation()} dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
          <header style={{ width: '100%' }}><b>الأغنية</b><button type="button" aria-label="إغلاق" onClick={() => setSongOpen(false)}><X size={18} /></button></header>
          <span aria-hidden style={{ width: 120, height: 120, borderRadius: 18, background: s.music_cover ? `center/cover url(${s.music_cover})` : 'linear-gradient(135deg,#7c5cff,#e0457b)', display: 'grid', placeItems: 'center', color: '#fff', boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>{!s.music_cover && <Music size={44} />}</span>
          <div><b style={{ display: 'block', fontSize: 17 }}>{s.music_title ?? 'أغنية'}</b>{s.music_artist && <small style={{ opacity: .75 }}>{s.music_artist}</small>}</div>
          {onUseSong && <button type="button" className="fx-primary wide" onClick={() => void useSong()}><Music size={16} /> انشر حالتك بنفس الأغنية دي</button>}
          <small style={{ opacity: .65 }}>هيفتح لك إنشاء حالة جديدة والأغنية جاهزة، تضيف عليها صورتك أو الفيديو بتاعك.</small>
        </div>
      </div>}
      {songOpen && !!musicRaw && <div className="fx-story-panel" onClick={() => setSongOpen(false)}>
        <div onClick={e => e.stopPropagation()} dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
          <header style={{ width: '100%' }}><b>الأغنية</b><button type="button" aria-label="إغلاق" onClick={() => setSongOpen(false)}><X size={18} /></button></header>
          <span aria-hidden style={{ width: 120, height: 120, borderRadius: 18, background: s.music_cover ? `center/cover url(${s.music_cover})` : 'linear-gradient(135deg,#7c5cff,#e0457b)', display: 'grid', placeItems: 'center', color: '#fff', boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}>{!s.music_cover && <Music size={44} />}</span>
          <div><b style={{ display: 'block', fontSize: 17 }}>{s.music_title ?? 'أغنية'}</b>{s.music_artist && <small style={{ opacity: .75 }}>{s.music_artist}</small>}</div>
          {onUseSong && <button type="button" className="fx-primary wide" onClick={() => void useSong()}><Music size={16} /> انشر حالتك بنفس الأغنية دي</button>}
          <small style={{ opacity: .65 }}>هيفتح لك إنشاء حالة جديدة والأغنية جاهزة، تضيف عليها صورتك أو الفيديو بتاعك.</small>
        </div>
      </div>}
      {editing && <div className="fx-story-panel" onClick={() => setEditing(false)}>
        <div onClick={e => e.stopPropagation()} dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <header><b>تعديل النص</b><button type="button" aria-label="إغلاق" onClick={() => setEditing(false)}><X size={18} /></button></header>
          <div className="fx-pw"><input autoFocus maxLength={s.media_path ? 300 : 700} value={editText} onChange={e => setEditText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void saveText() }} /></div>
          <button type="button" className="fx-primary wide" onClick={() => void saveText()}>حفظ</button>
        </div>
      </div>}
      {aud && <AudienceSheet mode={(s.audience_mode ?? 'all') as AudMode} ids={s.audience_ids ?? []} friends={friends} avatars={avatars} onSave={(m, ids) => void saveAudience(m, ids)} onClose={() => setAud(false)} />}
    </div>
  </div>
}

/* ------------------------------------------------------------------ */
/* Composer: text story (coloured) or photo/video with caption         */
/* ------------------------------------------------------------------ */
export function StatusComposer({ me, initialFile, initialMusic, onClose, onPosted, friends = [], avatars = {} }: { me: string; initialFile?: File | null; initialMusic?: MusicPick | null; onClose: () => void; onPosted: () => void; friends?: SPerson[]; avatars?: Record<string, string> }) {
  const [file, setFile] = useState<File | null>(initialFile ?? null)
  const [orig, setOrig] = useState<File | null>(initialFile ?? null)
  const [layer, setLayer] = useState<Layer>(EMPTY_LAYER)
  const [editTool, setEditTool] = useState<'draw' | 'text' | 'emoji' | null>(null)
  const [burn, setBurn] = useState<number | null>(null)
  const [preview, setPreview] = useState('')
  const [text, setText] = useState('')
  const [bg, setBg] = useState(0)
  const [busy, setBusy] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const pickLong = useRef(false)
  const pickTimer = useRef(0)
  const pv = useRef<HTMLVideoElement>(null)
  const range = useRef({ a: 0, b: 0 })
  const [aud, setAud] = useState(loadAudience)
  const [audOpen, setAudOpen] = useState(false)
  const [allowRepost, setAllowRepost] = useState(true)
  const [music, setMusic] = useState<MusicPick | null>(initialMusic ?? null)
  const [musicOpen, setMusicOpen] = useState<false | 'list' | 'cut'>(false)
  const [optsOpen, setOptsOpen] = useState(false)
  const [mix, setMix] = useState<Mix>({ music: 100, video: 0 })
  const songPrev = useRef<HTMLAudioElement | null>(null)
  const [closeOpen, setCloseOpen] = useState(false)
  const kind: 'image' | 'video' | null = file ? (file.type.startsWith('video/') ? 'video' : 'image') : null

  useEffect(() => {
    if (!file) { setPreview(''); return }
    const u = URL.createObjectURL(file); setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [file])

  // video preview: your balance of the video's sound and the song is heard while you play it
  useEffect(() => { const v = pv.current; if (v) { v.muted = false; v.volume = music ? mix.video / 100 : 1 } }, [mix.video, music, file, preview])
  useEffect(() => {
    const v = pv.current
    if (!music || kind !== 'video' || !v) return
    const url = music.kind === 'file' ? URL.createObjectURL(music.file) : music.url
    const a = new Audio(url); a.loop = true; a.volume = mix.music / 100; songPrev.current = a
    const play = () => { a.currentTime = 0; void a.play().catch(() => undefined) }; const pause = () => a.pause()
    v.addEventListener('play', play); v.addEventListener('pause', pause)
    if (!v.paused) play()
    return () => { v.removeEventListener('play', play); v.removeEventListener('pause', pause); a.pause(); songPrev.current = null; if (music.kind === 'file') URL.revokeObjectURL(url) }
  }, [music, kind, preview]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (songPrev.current) songPrev.current.volume = mix.music / 100 }, [mix.music])

  function choose(f?: File) {
    if (!f) return
    const isVid = f.type.startsWith('video/')
    if (f.size > (isVid ? 500 : 50) * 1024 * 1024) { toast.error(isVid ? 'الفيديو كبير جداً (الحد 500 ميغابايت)' : 'الصورة أكبر من 50 ميغابايت'); return }
    if (!f.type.startsWith('image/') && !f.type.startsWith('video/')) { toast.error('اختار صورة أو فيديو'); return }
    setFile(f); setOrig(f); setLayer(EMPTY_LAYER)
  }

  /** put the drawing / text / emoji into the picture (or video) itself */
  async function applyLayer(l: Layer) {
    setEditTool(null); setLayer(l)
    if (!orig) return
    if (layerEmpty(l)) { setFile(orig); return }
    try {
      if (orig.type.startsWith('video/')) { setBurn(0); setFile(await burnVideo(orig, l, setBurn)) }
      else setFile(await burnImage(orig, l))
    } catch (e) { toastErr(e); setFile(orig) }
    setBurn(null)
  }

  async function post() {
    if (busy) return
    if (!file && !text.trim()) return
    setBusy(true)
    // quick checks first, while the composer is still open
    if (file && kind === 'video') {
      const dur = await new Promise<number>(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => { void realDuration(v).then(res) }; v.onerror = () => res(0); v.src = preview })
      if (dur > 121) { toast.error('الفيديو أطول من دقيقتين — قصّه الأول'); setBusy(false); return }
      if (file.size > 50 * 1024 * 1024) { toast.error('الحجم أكبر من 50 ميغابايت — اضغط «قص / ضغط» الأول'); setBusy(false); return }
    }
    const job = { file, kind, body: text.trim(), bgv: String(bg), aud, allowRepost, music, mix }
    try { localStorage.setItem(AUD_KEY, JSON.stringify(aud)) } catch { /* ignore */ }
    const upId = startUpload(job.file ? (job.kind === 'video' ? 'جاري رفع الفيديو' : 'جاري رفع الصورة') : 'جاري نشر حالتك')
    onClose() // the composer closes now; the upload keeps running in the background
    void (async () => {
      try {
        let media_path: string | null = null; let media_kind: 'image' | 'video' | null = null
        if (job.file && job.kind) {
          const up = await uploadMedia(job.file, me, undefined, 'statuses', pct => setUploadPct(upId, pct))
          if (!up.path) throw new Error(`فشل الرفع: ${up.error ?? ''}`)
          media_path = up.path; media_kind = job.kind
        }
        let music_ref: string | null = null
        if (job.music) {
          if (job.music.kind === 'url') music_ref = job.music.url
          else { const mu = await uploadMedia(job.music.file, me, undefined, 'statuses'); if (!mu.path) throw new Error(`فشل رفع الأغنية: ${mu.error ?? ''}`); music_ref = mu.path }
        }
        const body = job.body || (media_kind === 'video' ? '🎬' : media_kind === 'image' ? '📷' : '')
        const base = { ...(job.aud.mode === 'all' ? {} : { audience_mode: job.aud.mode, audience_ids: job.aud.ids }), ...(job.allowRepost ? {} : { allow_repost: false }), ...(music_ref && job.music ? { music_ref, music_title: job.music.title } : {}) }
        // cover / artist / volumes need the v14 SQL; without it the story is still posted (song only)
        const more = music_ref && job.music ? { ...(job.music.cover ? { music_cover: job.music.cover } : {}), ...(job.music.artist ? { music_artist: job.music.artist } : {}), music_vol: job.mix.music, ...(job.kind === 'video' ? { video_vol: job.mix.video } : {}) } : {}
        let r = await supabase.from('statuses').insert({ user_id: me, body, media_path, media_kind, bg: job.file ? null : job.bgv, ...base, ...more } as never)
        if (r.error && Object.keys(more).length && /music_(cover|artist|vol)|video_vol/.test(r.error.message)) r = await supabase.from('statuses').insert({ user_id: me, body, media_path, media_kind, bg: job.file ? null : job.bgv, ...base } as never)
        if (r.error) throw new Error(/music_/.test(r.error.message) ? 'شغّل ملف SQL الجديد (v13) الأول عشان الأغنية تشتغل' : r.error.message)
        endUpload(upId, true); toast.success('تم نشر حالتك — هتختفي بعد 24 ساعة'); onPosted()
      } catch (e) { const msg = e instanceof Error ? e.message : 'حصل خطأ'; endUpload(upId, false, msg); toast.error(msg) }
    })()
  }

  return <div className="fx-compose" dir="rtl" role="dialog" aria-label="حالة جديدة">
    <header>
      <button type="button" aria-label="إغلاق" onClick={onClose}><X size={22} /></button>
      <b>حالة جديدة</b>
      <span className="fx-compose-ttl"><Clock size={13} /> 24 ساعة</span>
    </header>
    {file && kind === 'video' && preview && <VideoTrimmer key={`${file.name}-${file.size}`} file={file} src={preview} onTrimmed={f => { setFile(f); setOrig(f); setLayer(EMPTY_LAYER) }}
      onSeek={t => { if (pv.current) pv.current.currentTime = t }} onRange={(a, b) => { range.current = { a, b } }} />}
    <div className="fx-compose-stage" style={{ position: 'relative', ...(!file ? { background: STORY_BGS[bg] ?? STORY_BGS[0]! } : {}) }}>
      {file && kind === 'image' && preview && <img src={preview} alt="" />}
      {file && kind === 'video' && preview && <FxVideoPreview src={preview} videoRef={pv} rangeRef={range} />}
      {music && <MusicChip title={music.title} cover={music.cover} top={12} onClick={() => setOptsOpen(true)} />}
      {!file && <textarea autoFocus maxLength={700} value={text} onChange={e => setText(e.target.value)} placeholder="اكتب حالتك…" />}
    </div>
    {file && <input className="fx-compose-caption" maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="أضف تعليقاً (اختياري)…" />}
    <footer>
      {!file && <div className="fx-compose-bgs">{STORY_BGS.map((g, k) => <button type="button" key={k} aria-label={`خلفية ${k + 1}`} className={bg === k ? 'on' : ''} style={{ background: g }} onClick={() => setBg(k)} />)}</div>}
      <div className="fx-compose-tools">
<div style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', flex: 1, minWidth: 0, paddingBottom: 2, WebkitOverflowScrolling: 'touch' }}>
        <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onPointerDown={() => { pickLong.current = false; window.clearTimeout(pickTimer.current); pickTimer.current = window.setTimeout(() => { pickLong.current = true; const el = pick.current; if (el) { el.accept = ''; el.click() } }, 450) }} onPointerUp={() => window.clearTimeout(pickTimer.current)} onPointerLeave={() => window.clearTimeout(pickTimer.current)} onContextMenu={e => e.preventDefault()}
          onClick={() => { if (pickLong.current) { pickLong.current = false; return } const el = pick.current; if (el) { el.accept = 'image/*,video/*'; el.click() } }}><ImageIcon size={15} /> {file ? 'غيّر' : 'صورة / فيديو'}</button>
        {file && <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => { setFile(null); setOrig(null); setLayer(EMPTY_LAYER) }}><Type size={15} /> نص فقط</button>}
        {file && orig && <>
          <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setEditTool('draw')}><PenIcon size={15} /> رسم</button>
          <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setEditTool('text')}><Type size={15} /> كتابة</button>
          <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setEditTool('emoji')}><SmileIcon size={15} /> ملصقات</button>
        </>}
        <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} aria-pressed={!!music} onClick={() => { if (music) setOptsOpen(true); else setMusicOpen('list') }}><Music size={15} /> {music ? 'الأغنية ✓' : 'أغنية'}</button>
        <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} aria-pressed={aud.mode === 'only'} onClick={() => setCloseOpen(true)}><Star size={15} /> المقربون</button>
        <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setAudOpen(true)}><Lock size={15} /> {audLabel(aud.mode, aud.ids.length)}</button>
        <button type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} aria-pressed={allowRepost} onClick={() => setAllowRepost(v => !v)}><Repeat2 size={15} /> {allowRepost ? 'الريبوست مسموح' : 'الريبوست ممنوع'}</button>
</div>
        <button type="button" className="fx-primary" style={{ flexShrink: 0 }} disabled={busy || (!file && !text.trim())} onClick={() => void post()}>{busy ? <Loader2 size={16} className="spin" /> : <Send size={16} />} نشر</button>
</div>
    </footer>
    {editTool && orig && <StoryEditor file={orig} initial={layer} tool={editTool} onCancel={() => setEditTool(null)} onDone={l => void applyLayer(l)} />}
    <BurnBar pct={burn} />
    {closeOpen && <CloseFriendsSheet me={me} friends={friends} avatars={avatars} onApply={ids => { setAud({ mode: 'only', ids }); toast.success('الحالة هتظهر للمقربين بس') }} onClose={() => setCloseOpen(false)} />}
    {musicOpen && <MusicSheet current={music?.title ?? null} pick={music} startCut={musicOpen === 'cut'} onPick={setMusic} onClear={() => setMusic(null)} onClose={() => setMusicOpen(false)} />}
    {optsOpen && music && <MusicOptions pick={music} isVideo={kind === 'video'} mix={mix} onMix={setMix} onCut={() => { setOptsOpen(false); setMusicOpen('cut') }} onChange={() => { setOptsOpen(false); setMusicOpen('list') }} onRemove={() => { setMusic(null); setOptsOpen(false) }} onClose={() => setOptsOpen(false)} />}
    {audOpen && <AudienceSheet mode={aud.mode} ids={aud.ids} friends={friends} avatars={avatars} onSave={(m, ids) => setAud({ mode: m, ids })} onClose={() => setAudOpen(false)} onCloseFriends={() => setCloseOpen(true)} />}
    <input ref={pick} hidden type="file" accept="image/*,video/*" onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} />
  </div>
}
