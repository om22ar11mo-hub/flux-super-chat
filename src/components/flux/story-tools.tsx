import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject, RefObject } from 'react'
import { Play, Pause, Volume2, VolumeX, Music, Search, Smartphone, Loader2, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { searchMusic } from '@/lib/flux/music.functions'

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
  { label: 'مصري', term: 'اغاني مصرية' }, { label: 'عربي', term: 'اغاني عربية' }, { label: 'مهرجانات', term: 'مهرجانات' },
  { label: 'Pop', term: 'pop hits' }, { label: 'Rap', term: 'rap' }, { label: 'Chill', term: 'chill' },
]

export function MusicSheet({ current, onPick, onClear, onClose }: { current?: string | null; onPick: (m: MusicPick) => void; onClear: () => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState<string | null>(null)
  const au = useRef<HTMLAudioElement | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => () => { au.current?.pause() }, [])

  useEffect(() => {
    let alive = true
    const term = q.trim() || MOODS[0]!.term
    const h = window.setTimeout(async () => {
      setBusy(true)
      try { const r = await searchMusic({ data: { q: term } }); if (alive) setTracks(r.tracks) }
      catch { if (alive) { setTracks([]); toast.error('تعذر البحث عن الأغاني، جرّب تاني') } }
      if (alive) setBusy(false)
    }, q ? 450 : 0)
    return () => { alive = false; window.clearTimeout(h) }
  }, [q])

  function preview(t: Track) {
    if (playing === t.id) { au.current?.pause(); setPlaying(null); return }
    au.current?.pause()
    const a = new Audio(t.audio); au.current = a
    a.onended = () => setPlaying(null)
    void a.play().then(() => setPlaying(t.id)).catch(() => toast.error('تعذر تشغيل المعاينة'))
  }

  function fromPhone(f?: File) {
    if (!f) return
    if (!f.type.startsWith('audio/')) { toast.error('اختار ملف صوت'); return }
    if (f.size > MAX_AUDIO_MB * 1024 * 1024) { toast.error(`الملف أكبر من ${MAX_AUDIO_MB} ميغابايت`); return }
    onPick({ kind: 'file', file: f, title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) })
    onClose()
  }

  return <Sheet title="أضف أغنية" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <button type="button" className="fx-chip" style={{ justifyContent: 'center', padding: '12px 14px' }} onClick={() => file.current?.click()}><Smartphone size={16} /> اختار أغنية من موبايلك</button>
      {current && <button type="button" className="fx-chip" style={{ justifyContent: 'center', padding: '10px 14px' }} onClick={() => { onClear(); onClose() }}>إزالة الأغنية: {current}</button>}
      <>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', height: 44, borderRadius: 22, background: 'var(--glass)', border: '1px solid var(--glass-brd)' }}>
          <Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث عن أغنية أو فنان…" style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: 'inherit', fontSize: 15 }} />
          {busy && <Loader2 size={16} className="spin" />}
        </label>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>{MOODS.map(m => <button key={m.label} type="button" className="fx-chip" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setQ(m.term)}>{m.label}</button>)}</div>
        <div style={{ maxHeight: '42vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!busy && tracks.length === 0 && <p className="fx-empty">مفيش نتائج</p>}
          {tracks.map(t => <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 16, background: 'var(--glass)' }}>
            <button type="button" aria-label="معاينة" onClick={() => preview(t)} style={{ width: 40, height: 40, borderRadius: 12, border: 0, background: t.image ? `center/cover url(${t.image})` : 'var(--primary)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0 }}>{playing === t.id ? <Pause size={18} fill="#fff" /> : <Play size={18} fill="#fff" />}</button>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</b><small style={{ opacity: .7 }}>{t.artist}</small></span>
            <button type="button" className="fx-chip" aria-label="اختيار" onClick={() => { au.current?.pause(); onPick({ kind: 'url', url: t.audio, title: `${t.name} — ${t.artist}`.slice(0, 80) }); onClose() }}><Check size={15} /> اختار</button>
          </div>)}
        </div>
        <small style={{ opacity: .6, textAlign: 'center' }}>مقاطع معاينة 30 ثانية من iTunes و Deezer</small>
      </>
    </div>
    <input ref={file} hidden type="file" accept="audio/*" onChange={e => { fromPhone(e.target.files?.[0]); e.target.value = '' }} />
  </Sheet>
}
