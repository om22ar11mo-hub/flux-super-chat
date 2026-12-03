import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Scissors, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { trimVideo, realDuration } from '@/lib/flux/trim'

export const MAX_STORY_SECONDS = 120
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** WhatsApp-style trimmer: a strip of video frames with two drag handles (start / end), max 2 minutes. */
export function VideoTrimmer({ file, src, onTrimmed, onSeek, onRange, onBusy, maxSeconds = MAX_STORY_SECONDS, hideCut = false }: {
  file: File; src: string; onTrimmed: (f: File) => void; onSeek?: (t: number) => void; onRange?: (a: number, b: number) => void; onBusy?: (b: boolean) => void; maxSeconds?: number; hideCut?: boolean
}) {
  const MAXS = maxSeconds
  const [dur, setDur] = useState(0)
  const [failed, setFailed] = useState(false)
  const [a, setA] = useState(0); const [b, setB] = useState(0)
  const [thumbs, setThumbs] = useState<string[]>([])
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0)
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<'a' | 'b' | null>(null)
  const rng = useRef({ a: 0, b: 0 })

  useEffect(() => {
    let alive = true
    const v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src
    void (async () => {
      await new Promise<void>(res => { v.onloadedmetadata = () => res(); v.onerror = () => res() })
      const d = await realDuration(v) // a WebM video says "endless" until we ask for its real length
      if (!alive) return
      if (!d) { setFailed(true); return }
      const end = Math.min(d, MAXS)
      setDur(d); setA(0); setB(end); rng.current = { a: 0, b: end }; onRange?.(0, end)
      const N = 10; const W = 72; const H = 96
      const c = document.createElement('canvas'); c.width = W; c.height = H
      const ctx = c.getContext('2d'); const out: string[] = []
      for (let k = 0; k < N; k++) {
        if (!alive) return
        await new Promise<void>(res => { v.onseeked = () => res(); v.currentTime = Math.min(Math.max(0, d - 0.05), (d * (k + 0.5)) / N) })
        const sw = v.videoWidth || W; const sh = v.videoHeight || H
        const sc = Math.max(W / sw, H / sh)
        ctx?.drawImage(v, (W - sw * sc) / 2, (H - sh * sc) / 2, sw * sc, sh * sc)
        out.push(c.toDataURL('image/jpeg', 0.5))
        if (k % 3 === 2) setThumbs([...out])
      }
      if (alive) setThumbs(out)
    })()
    return () => { alive = false; v.removeAttribute('src'); v.load() }
  }, [src]) // eslint-disable-line react-hooks/exhaustive-deps

  function move(clientX: number) {
    const el = bar.current; const which = drag.current
    if (!el || !which || !dur) return
    const r = el.getBoundingClientRect()
    const t = Math.min(dur, Math.max(0, ((clientX - r.left) / r.width) * dur))
    let na = rng.current.a; let nb = rng.current.b
    if (which === 'a') { na = Math.min(t, nb - 1); if (nb - na > MAXS) na = nb - MAXS; na = Math.max(0, na) }
    else { nb = Math.max(t, na + 1); if (nb - na > MAXS) nb = na + MAXS; nb = Math.min(dur, nb) }
    rng.current = { a: na, b: nb }; setA(na); setB(nb); onRange?.(na, nb); onSeek?.(which === 'a' ? na : nb)
  }

  if (failed) return null
  if (!dur) return <div className="fx-trim" style={{ padding: 12 }}><Loader2 size={16} className="spin" /></div>
  const len = b - a
  const big = file.size > 50 * 1024 * 1024
  const pa = (a / dur) * 100; const pb = (b / dur) * 100

  async function run() {
    setBusy(true); setProg(0); onBusy?.(true)
    try { onTrimmed(await trimVideo(file, a, b, setProg)); toast.success('تم قص الفيديو') }
    catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر قص الفيديو') }
    finally { setBusy(false); onBusy?.(false) }
  }

  const handle = (which: 'a' | 'b', left: number): CSSProperties => ({
    position: 'absolute', top: -4, bottom: -4, width: 18, left: `calc(${left}% - ${which === 'a' ? 0 : 18}px)`,
    background: '#fff', borderRadius: which === 'a' ? '8px 0 0 8px' : '0 8px 8px 0', touchAction: 'none', cursor: 'ew-resize',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3,
  })
  const grip = <span style={{ width: 3, height: 20, borderRadius: 2, background: '#555' }} />

  return <div className="fx-trim" style={{ padding: '10px 14px 6px', display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div ref={bar} dir="ltr" style={{ position: 'relative', height: 56, display: 'flex', borderRadius: 8, overflow: 'visible', userSelect: 'none', touchAction: 'none' }}>
      <div style={{ display: 'flex', width: '100%', height: '100%', borderRadius: 8, overflow: 'hidden', background: '#222' }}>
        {Array.from({ length: 10 }).map((_, k) => <div key={k} style={{ flex: 1, backgroundImage: thumbs[k] ? `url(${thumbs[k]})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }} />)}
      </div>
      <div style={{ position: 'absolute', inset: 0, left: 0, width: `${pa}%`, background: 'rgba(0,0,0,.65)', borderRadius: '8px 0 0 8px', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pb}%`, right: 0, background: 'rgba(0,0,0,.65)', borderRadius: '0 8px 8px 0', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: -2, bottom: -2, left: `${pa}%`, width: `${pb - pa}%`, borderTop: '3px solid #fff', borderBottom: '3px solid #fff', pointerEvents: 'none', zIndex: 2 }} />
      <div role="slider" aria-label="بداية المقطع" aria-valuenow={Math.round(a)} style={handle('a', pa)}
        onPointerDown={e => { drag.current = 'a'; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={e => { if (drag.current === 'a') move(e.clientX) }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>{grip}</div>
      <div role="slider" aria-label="نهاية المقطع" aria-valuenow={Math.round(b)} style={handle('b', pb)}
        onPointerDown={e => { drag.current = 'b'; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={e => { if (drag.current === 'b') move(e.clientX) }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>{grip}</div>
    </div>
    <div dir="rtl" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <small>المقطع {fmt(len)} من {fmt(dur)}{len > MAXS + 0.5 ? ' (الحد الأقصى ' + fmt(MAXS) + ')' : ''}</small>
      {!hideCut && <button type="button" className="fx-chip" disabled={busy || len < 1} onClick={() => void run()}>
        {busy ? <><Loader2 size={14} className="spin" /> {Math.round(prog * 100)}%</> : <><Scissors size={14} /> {big ? 'قص / ضغط (مطلوب)' : 'قص'}</>}
      </button>}
    </div>
    {busy && <small dir="rtl">سيب الصفحة مفتوحة. القص بياخد نفس مدة المقطع.</small>}
  </div>
}
