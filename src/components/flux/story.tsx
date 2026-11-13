import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Eye, Volume2, VolumeX, Type, Image as ImageIcon, Send, Clock, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { signedUrl, useSignedUrl, agoLabel, uploadMedia } from '@/lib/flux/media'
import { Avatar } from './primitives'
import { VideoTrimmer } from './trimmer'

export interface SStatus { id: string; user_id: string; body: string; media_path: string | null; media_kind: string | null; created_at: string; expires_at?: string | null; bg?: string | null }
interface SPerson { id: string; username: string; display_name: string | null }
const pname = (p?: SPerson) => (p ? p.display_name || p.username : 'مستخدم')

export const STORY_BGS = [
  'linear-gradient(135deg,#7c6df2,#c084fc)', 'linear-gradient(135deg,#f97316,#ec4899)', 'linear-gradient(135deg,#0ea5e9,#22d3ee)',
  'linear-gradient(135deg,#10b981,#84cc16)', 'linear-gradient(135deg,#111827,#4b5563)', 'linear-gradient(135deg,#e11d48,#f59e0b)',
]
const IMG_MS = 5000
const TEXT_MS = 6500

/* ------------------------------------------------------------------ */
/* Viewer: real progress, hold-to-pause, tap prev/next, real view log  */
/* ------------------------------------------------------------------ */
export function StatusViewer({ list, index, people, avatars, me, onClose, onViewed }: {
  list: SStatus[]; index: number; people: Record<string, SPerson>; avatars: Record<string, string>; me: string
  onClose: () => void; onViewed?: (id: string) => void
}) {
  const [i, setI] = useState(index)
  const [p, setP] = useState(0)
  const [ready, setReady] = useState(false)
  const [holding, setHolding] = useState(false)
  const [panel, setPanel] = useState(false)
  const [muted, setMuted] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [viewers, setViewers] = useState<{ viewer_id: string; viewed_at: string }[]>([])
  const [extra, setExtra] = useState<Record<string, SPerson>>({})
  const vid = useRef<HTMLVideoElement>(null)
  const elapsed = useRef(0)
  const iRef = useRef(i); iRef.current = i
  const seen = useRef(new Set<string>())
  const ptr = useRef({ t: 0, x: 0, y: 0, hold: 0, fired: false })

  const s = list[i]
  const isVideo = s?.media_kind === 'video'
  const url = useSignedUrl('statuses', s?.media_path)
  const mine = !!s && s.user_id === me
  const paused = holding || panel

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

  // owner: live viewer list
  useEffect(() => {
    if (!s || !mine) { setViewers([]); return }
    let alive = true
    const load = async () => {
      const r = await supabase.from('status_views').select('viewer_id,viewed_at').eq('status_id', s.id).order('viewed_at', { ascending: false })
      if (!alive) return
      const rows = (r.data ?? []) as { viewer_id: string; viewed_at: string }[]
      setViewers(rows)
      const missing = rows.map(x => x.viewer_id).filter(id => !people[id] && !extra[id])
      if (missing.length) { const pr = await supabase.from('profiles').select('id,username,display_name').in('id', missing); if (alive && pr.data) setExtra(e => ({ ...e, ...Object.fromEntries(pr.data.map(x => [x.id, x as SPerson])) })) }
    }
    void load(); const t = window.setInterval(() => void load(), 6000)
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
    ptr.current = { t: Date.now(), x: e.clientX, y: e.clientY, hold: window.setTimeout(() => { ptr.current.fired = true; setHolding(true) }, 220), fired: false }
  }
  const up = (e: React.PointerEvent) => {
    const c = ptr.current; window.clearTimeout(c.hold)
    if (c.fired) { setHolding(false); return }
    const dy = e.clientY - c.y; const dx = Math.abs(e.clientX - c.x)
    if (dy > 110 && dx < 60) { onClose(); return }
    if (dx > 30 || Math.abs(dy) > 30) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    if (e.clientX - r.left < r.width * 0.33) goPrev(); else goNext()
  }
  const cancel = () => { window.clearTimeout(ptr.current.hold); if (ptr.current.fired) setHolding(false) }

  return <div className="fx-story" role="dialog" aria-label="حالة" dir="rtl">
    <div className="fx-story-stage">
      <div className="fx-story-bars">{list.map((_, k) => <i key={k}><b style={{ width: k < i ? '100%' : k === i ? `${p * 100}%` : '0%' }} /></i>)}</div>
      <div className="fx-story-head">
        <Avatar name={pname(person)} src={avatars[s.user_id]} small />
        <div className="fx-story-who"><b>{mine ? 'حالتي' : pname(person)}</b><small>{agoLabel(s.created_at)}{left !== null && ` · تنتهي بعد ${left || 1} س`}</small></div>
        {isVideo && <button type="button" aria-label="الصوت" onClick={() => { setMuted(m => !m) }}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>}
        <button type="button" aria-label="إغلاق" onClick={onClose}><X size={22} /></button>
      </div>

      <div className="fx-story-body" onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={cancel}
        style={!s.media_path ? { background: STORY_BGS[Number(s.bg ?? 0) % STORY_BGS.length] ?? STORY_BGS[0]! } : undefined}>
        {s.media_kind === 'image' && url && <img src={url} alt="" draggable={false} onLoad={() => { setReady(true); setBuffering(false) }} />}
        {isVideo && url && <video ref={vid} src={url} playsInline autoPlay muted={muted} preload="auto" disablePictureInPicture controlsList="nodownload noremoteplayback"
          onLoadedData={() => { setReady(true) }} onPlaying={() => setBuffering(false)} onWaiting={() => setBuffering(true)}
          onTimeUpdate={e => { const v = e.currentTarget; if (v.duration) { elapsed.current = v.currentTime * 1000; setP(v.currentTime / v.duration) } }}
          onEnded={goNext} />}
        {(buffering && s.media_path) && <div className="fx-story-spin"><Loader2 className="spin" size={34} /></div>}
        {!s.media_path && <p className="fx-story-text">{s.body}</p>}
        {s.media_path && s.body !== '📷' && s.body !== '🎬' && <p className="fx-story-caption">{s.body}</p>}
        {holding && <span className="fx-story-paused">مُوقّف مؤقتاً</span>}
      </div>

      {mine && <button type="button" className="fx-story-views" onClick={() => setPanel(true)}><Eye size={16} /> {viewers.length} مشاهدة</button>}
      {panel && <div className="fx-story-panel" onClick={() => setPanel(false)}>
        <div onClick={e => e.stopPropagation()}>
          <header><b><Eye size={15} /> المشاهدات ({viewers.length})</b><button type="button" aria-label="إغلاق" onClick={() => setPanel(false)}><X size={18} /></button></header>
          {viewers.length === 0 && <p className="fx-empty">لسه محدش شاف الحالة دي.</p>}
          {viewers.map(v => { const pp = people[v.viewer_id] ?? extra[v.viewer_id]; return <div className="fx-row" key={v.viewer_id}>
            <Avatar name={pname(pp)} src={avatars[v.viewer_id]} small /><span className="grow"><span>{pname(pp)}</span><small>{agoLabel(v.viewed_at)}</small></span></div> })}
        </div>
      </div>}
    </div>
  </div>
}

/* ------------------------------------------------------------------ */
/* Composer: text story (coloured) or photo/video with caption         */
/* ------------------------------------------------------------------ */
export function StatusComposer({ me, initialFile, onClose, onPosted }: { me: string; initialFile?: File | null; onClose: () => void; onPosted: () => void }) {
  const [file, setFile] = useState<File | null>(initialFile ?? null)
  const [preview, setPreview] = useState('')
  const [text, setText] = useState('')
  const [bg, setBg] = useState(0)
  const [busy, setBusy] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const kind: 'image' | 'video' | null = file ? (file.type.startsWith('video/') ? 'video' : 'image') : null

  useEffect(() => {
    if (!file) { setPreview(''); return }
    const u = URL.createObjectURL(file); setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [file])

  function choose(f?: File) {
    if (!f) return
    const isVid = f.type.startsWith('video/')
    if (f.size > (isVid ? 500 : 50) * 1024 * 1024) { toast.error(isVid ? 'الفيديو كبير جداً (الحد 500 ميغابايت)' : 'الصورة أكبر من 50 ميغابايت'); return }
    if (!f.type.startsWith('image/') && !f.type.startsWith('video/')) { toast.error('اختار صورة أو فيديو'); return }
    setFile(f)
  }

  async function post() {
    if (busy) return
    if (!file && !text.trim()) return
    setBusy(true)
    try {
      let media_path: string | null = null; let media_kind: 'image' | 'video' | null = null
      if (file && kind) {
        if (kind === 'video') {
          const dur = await new Promise<number>(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => res(v.duration); v.onerror = () => res(0); v.src = preview })
          if (dur > 121) { toast.error('الفيديو أطول من دقيقتين — قصّه الأول'); setBusy(false); return }
          if (file.size > 50 * 1024 * 1024) { toast.error('الحجم أكبر من 50 ميغابايت — اضغط «قص / ضغط» الأول'); setBusy(false); return }
        }
        const up = await uploadMedia(file, me, undefined, 'statuses')
        if (!up.path) { toast.error(`فشل الرفع: ${up.error ?? ''}`); setBusy(false); return }
        media_path = up.path; media_kind = kind
      }
      const body = text.trim() || (media_kind === 'video' ? '🎬' : media_kind === 'image' ? '📷' : '')
      const r = await supabase.from('statuses').insert({ user_id: me, body, media_path, media_kind, bg: file ? null : String(bg) } as never)
      if (r.error) { toast.error(r.error.message); setBusy(false); return }
      toast.success('تم نشر حالتك — هتختفي بعد 24 ساعة'); onPosted(); onClose()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ'); setBusy(false) }
  }

  return <div className="fx-compose" dir="rtl" role="dialog" aria-label="حالة جديدة">
    <header>
      <button type="button" aria-label="إغلاق" onClick={onClose}><X size={22} /></button>
      <b>حالة جديدة</b>
      <span className="fx-compose-ttl"><Clock size={13} /> 24 ساعة</span>
    </header>
    <div className="fx-compose-stage" style={!file ? { background: STORY_BGS[bg] ?? STORY_BGS[0]! } : undefined}>
      {file && kind === 'image' && preview && <img src={preview} alt="" />}
      {file && kind === 'video' && preview && <video src={preview} controls playsInline />}
      {!file && <textarea autoFocus maxLength={700} value={text} onChange={e => setText(e.target.value)} placeholder="اكتب حالتك…" />}
    </div>
    {file && kind === 'video' && preview && <VideoTrimmer key={`${file.name}-${file.size}`} file={file} src={preview} onTrimmed={setFile} />}
    {file && <input className="fx-compose-caption" maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="أضف تعليقاً (اختياري)…" />}
    <footer>
      {!file && <div className="fx-compose-bgs">{STORY_BGS.map((g, k) => <button type="button" key={k} aria-label={`خلفية ${k + 1}`} className={bg === k ? 'on' : ''} style={{ background: g }} onClick={() => setBg(k)} />)}</div>}
      <div className="fx-compose-tools">
        <button type="button" className="fx-chip" onClick={() => pick.current?.click()}><ImageIcon size={15} /> {file ? 'غيّر' : 'صورة / فيديو'}</button>
        {file && <button type="button" className="fx-chip" onClick={() => setFile(null)}><Type size={15} /> نص</button>}
        <button type="button" className="fx-primary" disabled={busy || (!file && !text.trim())} onClick={() => void post()}>{busy ? <Loader2 size={16} className="spin" /> : <Send size={16} />} نشر</button>
      </div>
    </footer>
    <input ref={pick} hidden type="file" accept="image/*,video/*" onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} />
  </div>
}
