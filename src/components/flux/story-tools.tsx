import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject, RefObject } from 'react'
import { Play, Pause, Volume2, VolumeX, Music, Search, Smartphone, Loader2, Check, ChevronRight, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { searchMusic, artistTracks, fetchPreviewAudio, type MusicArtist } from '@/lib/flux/music.functions'
import { decodeAudio, cutToWav, type Decoded } from '@/lib/flux/audio-cut'

/* ------------------------------------------------------------------ */
/* FLUX video preview: our own controls instead of the browser's bar    */
/* ------------------------------------------------------------------ */
const mmss = (s: number) => { const t = Math.max(0, Math.floor(s || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }

export function FxVideoPreview({ src, videoRef, rangeRef }: { src: string; videoRef: RefObject<HTMLVideoElement | null>; rangeRef: MutableRefObject<{ a: number; b: number }> }) {
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const [muted, setMuted] = useState(false)

  function toggle() { const v = videoRef.current; if (!v) return; if (v.paused) void v.play().catch(() => undefined); else v.pause() }

  return <div style={{ position: 'relative', width: '100%', height: '100%', background: '#000' }}>
    <video ref={videoRef} src={src} playsInline muted={muted} preload="auto" disablePictureInPicture controlsList="nodownload noremoteplayback"
      style={{ width: '100%', height: '100%', objectFit: 'contain' }} onClick={toggle}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)}
      onTimeUpdate={e => { const v = e.currentTarget; const r = rangeRef.current; if (r.b > 0 && v.currentTime >= r.b) v.currentTime = r.a; setT(v.currentTime) }} />
    {!playing && <button type="button" aria-label="تشغيل" onClick={toggle}
      style={{ position: 'absolute', inset: 0, margin: 'auto', width: 68, height: 68, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(0,0,0,.42)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Play size={30} fill="#fff" /></button>}
    <div dir="ltr" style={{ position: 'absolute', left: 10, right: 10, bottom: 10, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 22, background: 'rgba(0,0,0,.5)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', color: '#fff' }}>
      <button type="button" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={toggle} style={{ background: 'none', border: 0, color: '#fff', display: 'flex', padding: 0, cursor: 'pointer' }}>{playing ? <Pause size={20} fill="#fff" /> : <Play size={20} fill="#fff" />}</button>
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 34 }}>{mmss(t)}</small>
      <input type="range" aria-label="مكان التشغيل" min={0} max={Math.max(0.1, dur)} step={0.05} value={Math.min(t, dur || 0)}
        onChange={e => { const v = videoRef.current; const n = Number(e.target.value); if (v) v.currentTime = n; setT(n) }}
        style={{ flex: 1, minWidth: 0, height: 4, accentColor: '#fff' }} />
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 34, textAlign: 'right' }}>{mmss(dur)}</small>
      <button type="button" aria-label={muted ? 'تشغيل الصوت' : 'كتم'} onClick={() => setMuted(m => !m)} style={{ background: 'none', border: 0, color: '#fff', display: 'flex', padding: 0, cursor: 'pointer' }}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
    </div>
  </div>
}

/* ------------------------------------------------------------------ */
/* Story music: a song from the phone, or a licensed track (Jamendo)    */
/* ------------------------------------------------------------------ */
export type MusicPick = { kind: 'file'; file: File; title: string } | { kind: 'url'; url: string; title: string }
interface Track { id: string; name: string; artist: string; audio: string; image?: string }

const MAX_AUDIO_MB = 10
const MOODS: { label: string; term: string }[] = [
  { label: 'مصري', term: 'اغاني مصرية' }, { label: 'عربي', term: 'اغاني عربية' },
]
const MOOD_CHIPS: { label: string; term: string }[] = [
  { label: 'حزين', term: 'اغاني حزينة' }, { label: 'سعيد', term: 'happy songs' }, { label: 'رومانسي', term: 'اغاني رومانسية' },
  { label: 'حماس', term: 'party hits' }, { label: 'هادي', term: 'chill' }, { label: 'تركيز', term: 'lofi focus' },
]
const GENRE_CHIPS: { label: string; term: string }[] = [
  { label: 'مصري', term: 'اغاني مصرية' }, { label: 'عربي', term: 'اغاني عربية' }, { label: 'مهرجانات', term: 'مهرجانات' },
  { label: 'شعبي', term: 'اغاني شعبية' }, { label: 'Pop', term: 'pop hits' }, { label: 'Rap', term: 'rap' }, { label: 'Rock', term: 'rock' },
]
const TABS: { id: 'sug' | 'mood' | 'genre' | 'star'; label: string }[] = [{ id: 'sug', label: 'مقترح' }, { id: 'mood', label: 'المزاج' }, { id: 'genre', label: 'النوع' }, { id: 'star', label: 'المفضلة' }]
const STAR_KEY = 'flux-music-starred'

export function MusicSheet({ current, onPick, onClear, onClose }: { current?: string | null; onPick: (m: MusicPick) => void; onClear: () => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState<string | null>(null)
  const [artists, setArtists] = useState<MusicArtist[]>([])
  const [tab, setTab] = useState<'sug' | 'mood' | 'genre' | 'star'>('sug')
  const [chip, setChip] = useState('')
  const [starred, setStarred] = useState<Track[]>(() => { try { return JSON.parse(localStorage.getItem(STAR_KEY) ?? '[]') as Track[] } catch { return [] } })
  const [artist, setArtist] = useState<MusicArtist | null>(null)
  const [cutting, setCutting] = useState<{ title: string; dec: Decoded } | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const au = useRef<HTMLAudioElement | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => () => { au.current?.pause() }, [])

  useEffect(() => {
    if (artist || (tab === 'star' && !q.trim())) return
    let alive = true
    const term = q.trim() || chip || MOODS[0]!.term
    const h = window.setTimeout(async () => {
      setBusy(true)
      try { const r = await searchMusic({ data: { q: term } }); if (alive) { setTracks(r.tracks); setArtists(r.artists) } }
      catch { if (alive) { setTracks([]); setArtists([]); toast.error('تعذر البحث عن الأغاني، جرّب تاني') } }
      if (alive) setBusy(false)
    }, q ? 450 : 0)
    return () => { alive = false; window.clearTimeout(h) }
  }, [q, artist, chip, tab])

  const isStar = (id: string) => starred.some(x => x.id === id)
  function flipStar(t: Track) { setStarred(l => { const n = l.some(x => x.id === t.id) ? l.filter(x => x.id !== t.id) : [t, ...l].slice(0, 100); try { localStorage.setItem(STAR_KEY, JSON.stringify(n)) } catch { /* ignore */ } return n }) }
  const shown = tab === 'star' && !artist && !q.trim() ? starred : tracks

  async function openArtist(a: MusicArtist) {
    au.current?.pause(); setPlaying(null); setArtist(a); setBusy(true)
    try { setTracks(await artistTracks({ data: { id: a.id } })) } catch { setTracks([]); toast.error('تعذر تحميل أغاني الفنان') }
    setBusy(false)
  }

  /** download the track (through our server), decode it, then let the person choose which part */
  async function choose(t: Track) {
    au.current?.pause(); setPlaying(null); setLoadingId(t.id)
    try {
      const r = await fetchPreviewAudio({ data: { url: t.audio } })
      const bin = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))
      setCutting({ title: `${t.name} — ${t.artist}`.slice(0, 80), dec: await decodeAudio(bin.buffer) })
    } catch { toast.error('تعذر تحميل الأغنية، جرّب تانية') }
    setLoadingId(null)
  }

  function preview(t: Track) {
    if (playing === t.id) { au.current?.pause(); setPlaying(null); return }
    au.current?.pause()
    const a = new Audio(t.audio); au.current = a
    a.onended = () => setPlaying(null)
    void a.play().then(() => setPlaying(t.id)).catch(() => toast.error('تعذر تشغيل المعاينة'))
  }

  async function fromPhone(f?: File) {
    if (!f) return
    if (!f.type.startsWith('audio/')) { toast.error('اختار ملف صوت'); return }
    if (f.size > MAX_AUDIO_MB * 1024 * 1024) { toast.error(`الملف أكبر من ${MAX_AUDIO_MB} ميغابايت`); return }
    setLoadingId('phone')
    try { setCutting({ title: f.name.replace(/\.[^.]+$/, '').slice(0, 60), dec: await decodeAudio(await f.arrayBuffer()) }) }
    catch { toast.error('تعذر قراءة الملف الصوتي') }
    setLoadingId(null)
  }

  return <Sheet title="أضف أغنية" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <button type="button" className="fx-chip" style={{ justifyContent: 'center', padding: '12px 14px' }} onClick={() => file.current?.click()}>{loadingId === 'phone' ? <Loader2 size={16} className="spin" /> : <Smartphone size={16} />} اختار أغنية من موبايلك</button>
      {current && <button type="button" className="fx-chip" style={{ justifyContent: 'center', padding: '10px 14px' }} onClick={() => { onClear(); onClose() }}>إزالة الأغنية: {current}</button>}
      <>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', height: 44, borderRadius: 22, background: 'var(--glass)', border: '1px solid var(--glass-brd)' }}>
          <Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث عن أغنية أو فنان…" style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: 'inherit', fontSize: 15 }} />
          {busy && <Loader2 size={16} className="spin" />}
        </label>
        {artist ? <button type="button" className="fx-chip" style={{ alignSelf: 'flex-start' }} onClick={() => setArtist(null)}><ChevronRight size={15} /> {artist.name}: رجوع للبحث</button> : <>
          {artists.length > 0 && <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 2 }}>{artists.map(a => <button key={a.id} type="button" onClick={() => void openArtist(a)} style={{ flex: '0 0 auto', width: 64, background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0 }}>
            <span style={{ display: 'block', width: 56, height: 56, margin: '0 auto 4px', borderRadius: '50%', background: a.image ? `center/cover url(${a.image})` : 'var(--primary)' }} />
            <small style={{ display: 'block', fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</small></button>)}</div>}
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>{TABS.map(x => <button key={x.id} type="button" className="fx-chip" aria-pressed={tab === x.id} style={{ flexShrink: 0, whiteSpace: 'nowrap', ...(tab === x.id ? { outline: '2px solid currentColor' } : {}) }} onClick={() => { setTab(x.id); setChip(''); setQ('') }}>{x.id === 'star' ? '⭐ ' : ''}{x.label}</button>)}</div>
        {(tab === 'mood' || tab === 'genre') && <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>{(tab === 'mood' ? MOOD_CHIPS : GENRE_CHIPS).map(m => <button key={m.label} type="button" className="fx-chip" aria-pressed={chip === m.term} style={{ flexShrink: 0, whiteSpace: 'nowrap', ...(chip === m.term ? { outline: '2px solid currentColor' } : {}) }} onClick={() => { setQ(''); setChip(m.term) }}>{m.label}</button>)}</div>}
        </>}
        <div style={{ maxHeight: '42vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!busy && shown.length === 0 && <p className="fx-empty">{tab === 'star' && !q.trim() ? 'لسه مفيش أغاني مفضلة. دوس على النجمة جنب أي أغنية.' : tab === 'mood' && !chip ? 'اختار مزاج من فوق.' : 'مفيش نتائج'}</p>}
          {shown.map(t => <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 16, background: 'var(--glass)' }}>
            <button type="button" aria-label="معاينة" onClick={() => preview(t)} style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: t.image ? `center/cover url(${t.image})` : 'var(--primary)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0 }}>{playing === t.id ? <Pause size={18} fill="#fff" /> : <Play size={18} fill="#fff" />}</button>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</b><small style={{ opacity: .7 }}>{t.artist}</small></span>
            <button type="button" aria-label="مفضلة" onClick={() => flipStar(t)} style={{ background: 'none', border: 0, color: 'inherit', display: 'flex', padding: 4, cursor: 'pointer' }}><Star size={18} fill={isStar(t.id) ? '#f5b301' : 'none'} color={isStar(t.id) ? '#f5b301' : 'currentColor'} /></button>
            <button type="button" className="fx-chip" aria-label="اختيار" disabled={!!loadingId} onClick={() => void choose(t)}>{loadingId === t.id ? <Loader2 size={15} className="spin" /> : <Check size={15} />} اختار</button>
          </div>)}
        </div>
        <small style={{ opacity: .6, textAlign: 'center' }}>الأغاني من Deezer و iTunes: مقطع معاينة 30 ثانية. الأغنية من موبايلك تقدر تختار منها أي جزء</small>
      </>
    </div>
    {cutting && <MusicCutSheet title={cutting.title} dec={cutting.dec} onClose={() => setCutting(null)} onDone={f => { onPick({ kind: 'file', file: f, title: cutting.title }); setCutting(null); onClose() }} />}
    <input ref={file} hidden type="file" accept="audio/*" onChange={e => { void fromPhone(e.target.files?.[0]); e.target.value = '' }} />
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Choose WHICH part of the song goes with the story                    */
/* ------------------------------------------------------------------ */
function MusicCutSheet({ title, dec, onClose, onDone }: { title: string; dec: Decoded; onClose: () => void; onDone: (f: File) => void }) {
  const total = dec.buf.duration
  const [len, setLen] = useState(() => Math.min(15, total))
  const [start, setStart] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const ctxRef = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode } | null>(null)

  const stop = () => { try { ctxRef.current?.src.stop() } catch { /* ignore */ } void ctxRef.current?.ctx.close().catch(() => undefined); ctxRef.current = null; setPlaying(false) }
  useEffect(() => stop, [])
  const maxStart = Math.max(0, total - len)
  useEffect(() => { setStart(s => Math.min(s, maxStart)) }, [maxStart])

  function play() {
    if (playing) { stop(); return }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC(); const src = ctx.createBufferSource(); src.buffer = dec.buf; src.connect(ctx.destination)
    src.start(0, start, len); src.onended = () => stop(); ctxRef.current = { ctx, src }; setPlaying(true)
  }
  function moveTo(clientX: number) {
    const el = bar.current; if (!el) return
    const r = el.getBoundingClientRect(); const t = ((clientX - r.left) / r.width) * total - len / 2
    setStart(Math.min(maxStart, Math.max(0, t)))
    if (playing) stop()
  }
  function done() { setBusy(true); try { onDone(new File([cutToWav(dec.buf, start, len)], 'story-music.wav', { type: 'audio/wav' })) } finally { setBusy(false) } }

  const pa = (start / total) * 100; const pw = (len / total) * 100
  return <Sheet title="اختار الجزء من الأغنية" onClose={() => { stop(); onClose() }}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <b style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</b>
      <div ref={bar} dir="ltr" style={{ position: 'relative', height: 84, borderRadius: 14, background: 'var(--glass)', display: 'flex', alignItems: 'center', gap: 1, padding: '0 4px', touchAction: 'none', userSelect: 'none', overflow: 'hidden' }}
        onPointerDown={e => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); moveTo(e.clientX) }}
        onPointerMove={e => { if (dragging.current) moveTo(e.clientX) }} onPointerUp={() => { dragging.current = false }} onPointerCancel={() => { dragging.current = false }}>
        {dec.peaks.map((p, i) => <span key={i} style={{ flex: 1, height: `${Math.max(8, p * 90)}%`, borderRadius: 2, background: (i / dec.peaks.length) * 100 >= pa && (i / dec.peaks.length) * 100 <= pa + pw ? 'var(--primary, #7c5cff)' : 'rgba(127,127,127,.45)' }} />)}
        <span style={{ position: 'absolute', top: 0, bottom: 0, left: `${pa}%`, width: `${pw}%`, border: '3px solid #fff', borderRadius: 12, pointerEvents: 'none', boxShadow: '0 0 0 100vmax rgba(0,0,0,.18)' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontVariantNumeric: 'tabular-nums' }}><small>من {mmss(start)}</small><small>إلى {mmss(start + len)}</small><small>المدة {Math.round(len)} ث</small></div>
      <div style={{ display: 'flex', gap: 8 }}>{[10, 15, 30].filter(n => n <= total + 0.5).map(n => <button key={n} type="button" className="fx-chip" aria-pressed={Math.round(len) === n} style={Math.round(len) === n ? { outline: '2px solid currentColor' } : undefined} onClick={() => { stop(); setLen(Math.min(n, total)) }}>{n} ث</button>)}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="fx-chip" style={{ flex: 1, justifyContent: 'center', padding: '12px 14px' }} onClick={play}>{playing ? <Pause size={16} /> : <Play size={16} />} {playing ? 'إيقاف' : 'سمّع الجزء'}</button>
        <button type="button" className="fx-primary" style={{ flex: 1 }} disabled={busy} onClick={done}>{busy ? <Loader2 size={16} className="spin" /> : <Check size={16} />} استخدم الجزء ده</button>
      </div>
      {total <= 31 && <small style={{ opacity: .65 }}>الأغاني الجاهزة بتيجي 30 ثانية معاينة بس. عشان تختار أي جزء من الأغنية كاملة، اختار الأغنية من موبايلك.</small>}
    </div>
  </Sheet>
}
