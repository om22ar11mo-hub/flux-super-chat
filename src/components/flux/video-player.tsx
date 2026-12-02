import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Play, Pause, Volume2, VolumeX, X, Loader2, RotateCcw, RotateCw, Maximize2 } from 'lucide-react'
import { useSignedUrl } from '@/lib/flux/media'

/* ------------------------------------------------------------------ */
/* FLUX video player: our own look everywhere, never the browser's bar  */
/* ------------------------------------------------------------------ */
const mmss = (s: number) => { const t = Math.max(0, Math.floor(s || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
const NO_NATIVE = { disablePictureInPicture: true, disableRemotePlayback: true, controlsList: 'nodownload noremoteplayback nofullscreen' } as const

const iconBtn: CSSProperties = { background: 'none', border: 0, color: '#fff', display: 'grid', placeItems: 'center', padding: 8, cursor: 'pointer', borderRadius: '50%' }

/** Upload progress of a message that is still being sent (the chat tells the bubble through this event). */
export const UPLOAD_EVENT = 'fx-upload-progress'
export function reportUpload(id: string, pct: number) {
  try { window.dispatchEvent(new CustomEvent(UPLOAD_EVENT, { detail: { id, pct } })) } catch { /* ignore */ }
}
function useUploadPct(key?: string): number | null {
  const [pct, setPct] = useState<number | null>(null)
  useEffect(() => {
    if (!key) return
    const on = (e: Event) => { const d = (e as CustomEvent<{ id: string; pct: number }>).detail; if (d && d.id === key) setPct(d.pct >= 100 ? null : d.pct) }
    window.addEventListener(UPLOAD_EVENT, on)
    return () => window.removeEventListener(UPLOAD_EVENT, on)
  }, [key])
  return pct
}

/** Full-screen player (WhatsApp style): big play button, one neat bar, double-tap to jump 10 s. */
export function FxVideoViewer({ src, onClose }: { src: string; onClose: () => void }) {
  const v = useRef<HTMLVideoElement>(null)
  const hideT = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const [muted, setMuted] = useState(false)
  const [show, setShow] = useState(true)
  const [wait, setWait] = useState(true)
  const [flash, setFlash] = useState<'back' | 'fwd' | null>(null)
  const lastTap = useRef({ at: 0, x: 0 })

  const poke = useCallback(() => {
    setShow(true); window.clearTimeout(hideT.current)
    hideT.current = window.setTimeout(() => { if (v.current && !v.current.paused) setShow(false) }, 2600)
  }, [])
  useEffect(() => () => window.clearTimeout(hideT.current), [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose])

  function toggle() { const el = v.current; if (!el) return; if (el.paused) void el.play().catch(() => undefined); else el.pause(); poke() }
  function jump(d: number) { const el = v.current; if (!el) return; el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + d)); setFlash(d < 0 ? 'back' : 'fwd'); window.setTimeout(() => setFlash(null), 450); poke() }
  function tap(e: React.PointerEvent) {
    const now = Date.now(); const r = e.currentTarget.getBoundingClientRect(); const x = e.clientX - r.left
    if (now - lastTap.current.at < 320) { jump(x < r.width / 2 ? -10 : 10); lastTap.current.at = 0; return }
    lastTap.current = { at: now, x }
    window.setTimeout(() => { if (lastTap.current.at === now) { lastTap.current.at = 0; if (show && playing) setShow(false); else poke() } }, 330)
  }

  const node = <div dir="ltr" role="dialog" aria-label="مشغل الفيديو" style={{ position: 'fixed', inset: 0, zIndex: 3000, background: '#000', color: '#fff', userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'manipulation' }}>
    <video ref={v} src={src} autoPlay playsInline muted={muted} preload="auto" {...NO_NATIVE}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
      onPlay={() => { setPlaying(true); poke() }} onPause={() => { setPlaying(false); setShow(true) }}
      onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)} onCanPlay={() => setWait(false)} onWaiting={() => setWait(true)} onPlaying={() => setWait(false)}
      onTimeUpdate={e => setT(e.currentTarget.currentTime)} onEnded={() => { setPlaying(false); setShow(true) }} />
    <div onPointerUp={tap} style={{ position: 'absolute', inset: 0 }} />
    {wait && <Loader2 className="spin" size={44} style={{ position: 'absolute', inset: 0, margin: 'auto', opacity: .9, pointerEvents: 'none' }} />}
    {flash && <div style={{ position: 'absolute', top: '50%', [flash === 'back' ? 'left' : 'right']: '14%', transform: 'translateY(-50%)', padding: '12px 16px', borderRadius: 40, background: 'rgba(0,0,0,.55)', fontSize: 14, pointerEvents: 'none' }}>{flash === 'back' ? '« 10' : '10 »'}</div>}

    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 'calc(env(safe-area-inset-top, 0px) + 10px) 12px 24px', background: 'linear-gradient(to bottom, rgba(0,0,0,.65), transparent)', opacity: show ? 1 : 0, pointerEvents: show ? 'auto' : 'none', transition: 'opacity .2s' }}>
      <button type="button" aria-label="إغلاق" onClick={onClose} style={{ ...iconBtn, width: 44, height: 44, background: 'rgba(255,255,255,.14)' }}><X size={22} /></button>
    </div>

    {!wait && <button type="button" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={toggle}
      style={{ position: 'absolute', inset: 0, margin: 'auto', width: 74, height: 74, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(20,20,20,.5)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', opacity: show ? 1 : 0, pointerEvents: show ? 'auto' : 'none', transition: 'opacity .2s, transform .15s' }}>
      {playing ? <Pause size={32} fill="#fff" /> : <Play size={32} fill="#fff" style={{ marginLeft: 4 }} />}
    </button>}

    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '28px 14px calc(env(safe-area-inset-bottom, 0px) + 14px)', background: 'linear-gradient(to top, rgba(0,0,0,.75), transparent)', opacity: show ? 1 : 0, pointerEvents: show ? 'auto' : 'none', transition: 'opacity .2s' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', borderRadius: 26, background: 'rgba(30,30,30,.55)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}>
        <button type="button" aria-label="رجوع 10 ثواني" onClick={() => jump(-10)} style={iconBtn}><RotateCcw size={19} /></button>
        <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 34 }}>{mmss(t)}</small>
        <input type="range" aria-label="مكان التشغيل" min={0} max={Math.max(0.1, dur)} step={0.05} value={Math.min(t, dur || 0)}
          onChange={e => { const n = Number(e.target.value); if (v.current) v.current.currentTime = n; setT(n); poke() }}
          style={{ flex: 1, minWidth: 0, accentColor: '#fff', height: 4 }} />
        <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 34, textAlign: 'right' }}>{mmss(dur)}</small>
        <button type="button" aria-label="تقديم 10 ثواني" onClick={() => jump(10)} style={iconBtn}><RotateCw size={19} /></button>
        <button type="button" aria-label={muted ? 'تشغيل الصوت' : 'كتم'} onClick={() => setMuted(m => !m)} style={iconBtn}>{muted ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
      </div>
    </div>
  </div>
  return createPortal(node, document.body)
}

/** A video inside a chat bubble: light (first frame only), a play button, tap opens the full-screen player. */
export function FxVideoBubble({ url, uploadKey, width = 280 }: { url: string; uploadKey?: string; width?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [dur, setDur] = useState(0)
  const [open, setOpen] = useState(false)
  const pct = useUploadPct(uploadKey)

  useEffect(() => {
    const el = box.current; if (!el) return
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: '300px' })
    io.observe(el); return () => io.disconnect()
  }, [])

  const sending = pct !== null
  return <>
    <div ref={box} role="button" tabIndex={0} aria-label="تشغيل الفيديو" onClick={() => { if (!sending) setOpen(true) }} onKeyDown={e => { if (e.key === 'Enter' && !sending) setOpen(true) }}
      style={{ position: 'relative', width, maxWidth: '100%', aspectRatio: '3 / 4', maxHeight: 340, borderRadius: 14, overflow: 'hidden', background: '#111', cursor: 'pointer' }}>
      {near && <video src={`${url}${url.startsWith('blob:') || url.includes('#') ? '' : '#t=0.1'}`} muted playsInline preload="metadata" {...NO_NATIVE}
        onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }} />}
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'linear-gradient(to top, rgba(0,0,0,.35), rgba(0,0,0,0) 45%)' }}>
        {sending
          ? <span style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center', color: '#fff', fontSize: 12, fontWeight: 700 }}>
              <svg width="58" height="58" viewBox="0 0 58 58" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}><circle cx="29" cy="29" r="25" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3" /><circle cx="29" cy="29" r="25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeDasharray={157} strokeDashoffset={157 - 157 * Math.min(100, pct) / 100} /></svg>
              {Math.round(pct)}%
            </span>
          : <span style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(20,20,20,.55)', border: '1px solid rgba(255,255,255,.35)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'grid', placeItems: 'center', color: '#fff' }}><Play size={26} fill="#fff" style={{ marginLeft: 3 }} /></span>}
      </div>
      {dur > 0 && !sending && <span style={{ position: 'absolute', bottom: 8, left: 10, fontSize: 12, color: '#fff', background: 'rgba(0,0,0,.5)', padding: '2px 8px', borderRadius: 10, fontVariantNumeric: 'tabular-nums' }}>{mmss(dur)}</span>}
    </div>
    {open && <FxVideoViewer src={url} onClose={() => setOpen(false)} />}
  </>
}

/** Same bubble, but gets its URL from a storage path (chat attachments). */
export function FxVideoFromPath({ bucket, path, local, uploadKey }: { bucket: string; path: string; local?: string | undefined; uploadKey?: string | undefined }) {
  const url = useSignedUrl(bucket, path, local ?? null)
  if (!url) return <div className="media-placeholder">🎬</div>
  return <FxVideoBubble url={url} {...(uploadKey ? { uploadKey } : {})} />
}

/** A small inline player with our own controls (reports, announcements, sticker maker preview). */
export function FxVideoInline({ src, videoRef, maxHeight = 320, loop = false }: { src: string; videoRef?: React.RefObject<HTMLVideoElement | null>; maxHeight?: number | string; loop?: boolean }) {
  const own = useRef<HTMLVideoElement>(null)
  const ref = videoRef ?? own
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  function toggle() { const el = ref.current; if (!el) return; if (el.paused) void el.play().catch(() => undefined); else el.pause() }
  return <div dir="ltr" style={{ position: 'relative', width: '100%', background: '#000', borderRadius: 12, overflow: 'hidden', maxHeight }}>
    <video ref={ref} src={src} playsInline loop={loop} muted={muted} preload="metadata" {...NO_NATIVE}
      style={{ width: '100%', maxHeight, objectFit: 'contain', display: 'block' }} onClick={toggle}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)} onTimeUpdate={e => setT(e.currentTarget.currentTime)} />
    {!playing && <button type="button" aria-label="تشغيل" onClick={toggle} style={{ position: 'absolute', inset: 0, margin: 'auto', width: 56, height: 56, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(20,20,20,.55)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Play size={24} fill="#fff" style={{ marginLeft: 3 }} /></button>}
    <div style={{ position: 'absolute', left: 8, right: 8, bottom: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', borderRadius: 20, background: 'rgba(0,0,0,.55)', color: '#fff' }}>
      <button type="button" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={toggle} style={{ ...iconBtn, padding: 4 }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 30 }}>{mmss(t)}</small>
      <input type="range" aria-label="مكان التشغيل" min={0} max={Math.max(0.1, dur)} step={0.05} value={Math.min(t, dur || 0)} onChange={e => { const n = Number(e.target.value); if (ref.current) ref.current.currentTime = n; setT(n) }} style={{ flex: 1, minWidth: 0, height: 4, accentColor: '#fff' }} />
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 30, textAlign: 'right' }}>{mmss(dur)}</small>
      <button type="button" aria-label={muted ? 'تشغيل الصوت' : 'كتم'} onClick={() => setMuted(m => !m)} style={{ ...iconBtn, padding: 4 }}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
      <button type="button" aria-label="ملء الشاشة" onClick={() => setFull(true)} style={{ ...iconBtn, padding: 4 }}><Maximize2 size={15} /></button>
    </div>
    {full && <FxVideoViewer src={src} onClose={() => setFull(false)} />}
  </div>
}

/** An animated sticker: a tiny silent video that loops by itself (and rests while it is off-screen). */
export function FxAnimSticker({ url, radius = '11%', onTap }: { url: string; radius?: string; onTap?: () => void }) {
  const v = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = v.current; if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) void el.play().catch(() => undefined); else el.pause() } }, { threshold: 0.15 })
    io.observe(el); return () => io.disconnect()
  }, [url])
  return <video ref={v} src={url} autoPlay loop muted playsInline preload="auto" {...NO_NATIVE} onClick={onTap}
    style={{ display: 'block', width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: radius, background: 'transparent', cursor: onTap ? 'pointer' : 'default' }} />
}

export function FxAnimStickerFromPath({ bucket, path, local, radius, onTap }: { bucket: string; path: string; local?: string | undefined; radius?: string; onTap?: () => void }) {
  const url = useSignedUrl(bucket, path, local ?? null)
  if (!url) return <div className="media-placeholder">🏷️</div>
  return <FxAnimSticker url={url} {...(radius ? { radius } : {})} {...(onTap ? { onTap } : {})} />
}

/** "♪ song name" pill with moving bars, shown on top of a story that has music. */
export function MusicChip({ title, top = 78 }: { title?: string | null | undefined; top?: number | string }) {
  return <div role="note" aria-label="أغنية الحالة" dir="auto" style={{ position: 'absolute', top, insetInline: 0, margin: '0 auto', width: 'fit-content', maxWidth: '78%', zIndex: 5, display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderRadius: 20, background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', color: '#fff', fontSize: 13, fontWeight: 600, pointerEvents: 'none' }}>
    <style>{`@keyframes fxEq{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}`}</style>
    <span aria-hidden style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {[0, 0.25, 0.5].map(d => <i key={d} style={{ width: 3, height: 14, borderRadius: 2, background: '#fff', transformOrigin: 'bottom', animation: `fxEq .9s ${d}s infinite ease-in-out` }} />)}
    </span>
    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title?.trim() || 'أغنية'}</span>
  </div>
}

    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: '300px' })
    io.observe(el); return () => io.disconnect()
  }, [])

  const sending = pct !== null
  return <>
    <div ref={box} role="button" tabIndex={0} aria-label="تشغيل الفيديو" onClick={() => { if (!sending) setOpen(true) }} onKeyDown={e => { if (e.key === 'Enter' && !sending) setOpen(true) }}
      style={{ position: 'relative', width, maxWidth: '100%', aspectRatio: '3 / 4', maxHeight: 340, borderRadius: 14, overflow: 'hidden', background: '#111', cursor: 'pointer' }}>
      {near && <video src={`${url}${url.startsWith('blob:') || url.includes('#') ? '' : '#t=0.1'}`} muted playsInline preload="metadata" {...NO_NATIVE}
        onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }} />}
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'linear-gradient(to top, rgba(0,0,0,.35), rgba(0,0,0,0) 45%)' }}>
        {sending
          ? <span style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center', color: '#fff', fontSize: 12, fontWeight: 700 }}>
              <svg width="58" height="58" viewBox="0 0 58 58" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}><circle cx="29" cy="29" r="25" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3" /><circle cx="29" cy="29" r="25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeDasharray={157} strokeDashoffset={157 - 157 * Math.min(100, pct) / 100} /></svg>
              {Math.round(pct)}%
            </span>
          : <span style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(20,20,20,.55)', border: '1px solid rgba(255,255,255,.35)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'grid', placeItems: 'center', color: '#fff' }}><Play size={26} fill="#fff" style={{ marginLeft: 3 }} /></span>}
      </div>
      {dur > 0 && !sending && <span style={{ position: 'absolute', bottom: 8, left: 10, fontSize: 12, color: '#fff', background: 'rgba(0,0,0,.5)', padding: '2px 8px', borderRadius: 10, fontVariantNumeric: 'tabular-nums' }}>{mmss(dur)}</span>}
    </div>
    {open && <FxVideoViewer src={url} onClose={() => setOpen(false)} />}
  </>
}

/** Same bubble, but gets its URL from a storage path (chat attachments). */
export function FxVideoFromPath({ bucket, path, local, uploadKey }: { bucket: string; path: string; local?: string | undefined; uploadKey?: string | undefined }) {
  const url = useSignedUrl(bucket, path, local ?? null)
  if (!url) return <div className="media-placeholder">🎬</div>
  return <FxVideoBubble url={url} {...(uploadKey ? { uploadKey } : {})} />
}

/** A small inline player with our own controls (reports, announcements, sticker maker preview). */
export function FxVideoInline({ src, videoRef, maxHeight = 320, loop = false }: { src: string; videoRef?: React.RefObject<HTMLVideoElement | null>; maxHeight?: number | string; loop?: boolean }) {
  const own = useRef<HTMLVideoElement>(null)
  const ref = videoRef ?? own
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  function toggle() { const el = ref.current; if (!el) return; if (el.paused) void el.play().catch(() => undefined); else el.pause() }
  return <div dir="ltr" style={{ position: 'relative', width: '100%', background: '#000', borderRadius: 12, overflow: 'hidden', maxHeight }}>
    <video ref={ref} src={src} playsInline loop={loop} muted={muted} preload="metadata" {...NO_NATIVE}
      style={{ width: '100%', maxHeight, objectFit: 'contain', display: 'block' }} onClick={toggle}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={e => setDur(e.currentTarget.duration || 0)} onTimeUpdate={e => setT(e.currentTarget.currentTime)} />
    {!playing && <button type="button" aria-label="تشغيل" onClick={toggle} style={{ position: 'absolute', inset: 0, margin: 'auto', width: 56, height: 56, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(20,20,20,.55)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Play size={24} fill="#fff" style={{ marginLeft: 3 }} /></button>}
    <div style={{ position: 'absolute', left: 8, right: 8, bottom: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', borderRadius: 20, background: 'rgba(0,0,0,.55)', color: '#fff' }}>
      <button type="button" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={toggle} style={{ ...iconBtn, padding: 4 }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 30 }}>{mmss(t)}</small>
      <input type="range" aria-label="مكان التشغيل" min={0} max={Math.max(0.1, dur)} step={0.05} value={Math.min(t, dur || 0)} onChange={e => { const n = Number(e.target.value); if (ref.current) ref.current.currentTime = n; setT(n) }} style={{ flex: 1, minWidth: 0, height: 4, accentColor: '#fff' }} />
      <small style={{ fontVariantNumeric: 'tabular-nums', minWidth: 30, textAlign: 'right' }}>{mmss(dur)}</small>
      <button type="button" aria-label={muted ? 'تشغيل الصوت' : 'كتم'} onClick={() => setMuted(m => !m)} style={{ ...iconBtn, padding: 4 }}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
      <button type="button" aria-label="ملء الشاشة" onClick={() => setFull(true)} style={{ ...iconBtn, padding: 4 }}><Maximize2 size={15} /></button>
    </div>
    {full && <FxVideoViewer src={src} onClose={() => setFull(false)} />}
  </div>
}

/** An animated sticker: a tiny silent video that loops by itself (and rests while it is off-screen). */
export function FxAnimSticker({ url, radius = '11%', onTap }: { url: string; radius?: string; onTap?: () => void }) {
  const v = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = v.current; if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) void el.play().catch(() => undefined); else el.pause() } }, { threshold: 0.15 })
    io.observe(el); return () => io.disconnect()
  }, [url])
  return <video ref={v} src={url} autoPlay loop muted playsInline preload="auto" {...NO_NATIVE} onClick={onTap}
    style={{ display: 'block', width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: radius, background: 'transparent', cursor: onTap ? 'pointer' : 'default' }} />
}

export function FxAnimStickerFromPath({ bucket, path, local, radius, onTap }: { bucket: string; path: string; local?: string | undefined; radius?: string; onTap?: () => void }) {
  const url = useSignedUrl(bucket, path, local ?? null)
  if (!url) return <div className="media-placeholder">🏷️</div>
  return <FxAnimSticker url={url} {...(radius ? { radius } : {})} {...(onTap ? { onTap } : {})} />
}

/** "♪ song name" pill with moving bars, shown on top of a story that has music. */
export function MusicChip({ title, top = 78 }: { title?: string | null | undefined; top?: number | string }) {
  return <div role="note" aria-label="أغنية الحالة" dir="auto" style={{ position: 'absolute', top, insetInline: 0, margin: '0 auto', width: 'fit-content', maxWidth: '78%', zIndex: 5, display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderRadius: 20, background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', color: '#fff', fontSize: 13, fontWeight: 600, pointerEvents: 'none' }}>
    <style>{`@keyframes fxEq{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}`}</style>
    <span aria-hidden style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {[0, 0.25, 0.5].map(d => <i key={d} style={{ width: 3, height: 14, borderRadius: 2, background: '#fff', transformOrigin: 'bottom', animation: `fxEq .9s ${d}s infinite ease-in-out` }} />)}
    </span>
    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title?.trim() || 'أغنية'}</span>
  </div>
}
