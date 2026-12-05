import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Download, Crop, Smile, Type, Pencil, RotateCw, Send, Loader2, Check, SlidersHorizontal } from 'lucide-react'
import { PhotoEditor } from './photo-editor'
import { toast } from 'sonner'
import { StoryEditor, BurnBar, burnImage, burnVideo, layerEmpty, EMPTY_LAYER, toastErr, type Layer } from './story-editor'
import { VideoTrimmer } from './trimmer'
import { FxVideoPreview } from './story-tools'

/* ------------------------------------------------------------------ */
/* Before a photo / video goes into a chat: preview, crop, draw, write, */
/* add a caption and only then send.                                    */
/* ------------------------------------------------------------------ */

/** Shrink a photo before sending. HD keeps more detail. */
export async function compressImage(file: File, hd: boolean): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('x')); i.src = url })
    const max = hd ? 2560 : 1280; const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    if (sc === 1 && file.size < 600 * 1024) return file
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const blob: Blob | null = await new Promise(res => c.toBlob(b => res(b), 'image/jpeg', hd ? 0.92 : 0.8))
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file
  } catch { return file } finally { URL.revokeObjectURL(url) }
}

type R = { x: number; y: number; w: number; h: number }
const ASPECTS: { label: string; v: number | null }[] = [{ label: 'حر', v: null }, { label: '1:1', v: 1 }, { label: '4:5', v: 4 / 5 }, { label: '16:9', v: 16 / 9 }, { label: '9:16', v: 9 / 16 }]

export type CropState = { rot: number; asp: number | null; r: R }
const FULL: CropState = { rot: 0, asp: null, r: { x: 0, y: 0, w: 1, h: 1 } }

/** The crop always works on the ORIGINAL photo and remembers its frame, so opening it again shows the same frame and it can be widened back or reset. */
function CropSheet({ file, initial, onCancel, onDone, onReset }: { file: File; initial: CropState | null; onCancel: () => void; onDone: (f: File, st: CropState) => void; onReset: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [rot, setRot] = useState(initial?.rot ?? 0)
  const [asp, setAsp] = useState<number | null>(initial?.asp ?? null)
  const [r, setR] = useState<R>(initial?.r ?? FULL.r)
  const keep = useRef<CropState | null>(initial)
  const box = useRef<HTMLDivElement>(null); const cv = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ kind: 'move' | 'c'; fx: number; fy: number; ox: number; oy: number; r0: R } | null>(null)

  useEffect(() => {
    const u = URL.createObjectURL(file); const i = new Image()
    i.onload = () => setImg(i); i.onerror = () => { toast.error('تعذر فتح الصورة'); onCancel() }; i.src = u
    return () => URL.revokeObjectURL(u)
  }, [file]) // eslint-disable-line react-hooks/exhaustive-deps

  const dims = useMemo(() => { if (!img) return { w: 1, h: 1, s: 1 }; const s = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)); const sw = img.naturalWidth * s; const sh = img.naturalHeight * s; return rot % 2 ? { w: sh, h: sw, s } : { w: sw, h: sh, s } }, [img, rot])
  useEffect(() => {
    const c = cv.current; if (!c || !img) return
    c.width = Math.round(dims.w); c.height = Math.round(dims.h)
    const ctx = c.getContext('2d')!; ctx.save(); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rot * Math.PI / 2)
    ctx.drawImage(img, -img.naturalWidth * dims.s / 2, -img.naturalHeight * dims.s / 2, img.naturalWidth * dims.s, img.naturalHeight * dims.s); ctx.restore()
    if (keep.current) { setR(keep.current.r); keep.current = null } else setR(applyAsp({ x: 0, y: 0, w: 1, h: 1 }, asp))
  }, [img, rot]) // eslint-disable-line react-hooks/exhaustive-deps

  function applyAsp(b: R, a: number | null): R {
    if (!a) return b
    const ratioN = dims.h / dims.w // normalized h per w for aspect 1
    let w = b.w; let h = (w / a) * ratioN
    if (h > b.h) { h = b.h; w = (h * a) / ratioN }
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }
  }
  const pt = (e: React.PointerEvent): [number, number] => { const q = box.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))] }
  const corner = (e: React.PointerEvent, cx: 0 | 1, cy: 0 | 1) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { kind: 'c', fx: cx ? r.x : r.x + r.w, fy: cy ? r.y : r.y + r.h, ox: 0, oy: 0, r0: r } }
  const body = (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); const [px, py] = pt(e); drag.current = { kind: 'move', fx: 0, fy: 0, ox: px - r.x, oy: py - r.y, r0: r } }
  function move(e: React.PointerEvent) {
    const d = drag.current; if (!d) return; const [px, py] = pt(e)
    if (d.kind === 'move') { setR(q => ({ ...q, x: Math.min(1 - q.w, Math.max(0, px - d.ox)), y: Math.min(1 - q.h, Math.max(0, py - d.oy)) })); return }
    let w = Math.abs(px - d.fx); let h = Math.abs(py - d.fy)
    if (asp) { h = (w / asp) * (dims.h / dims.w) }
    w = Math.max(.1, w); h = Math.max(.1, h)
    const x = px < d.fx ? d.fx - w : d.fx; const y = py < d.fy ? d.fy - h : d.fy
    if (x < 0 || y < 0 || x + w > 1 || y + h > 1) return
    setR({ x, y, w, h })
  }
  async function done() {
    const c = cv.current; if (!c) return
    const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(r.w * c.width)); o.height = Math.max(1, Math.round(r.h * c.height))
    o.getContext('2d')!.drawImage(c, r.x * c.width, r.y * c.height, o.width, o.height, 0, 0, o.width, o.height)
    const blob: Blob | null = await new Promise(res => o.toBlob(b => res(b), 'image/jpeg', 0.92))
    if (!blob) { toast.error('تعذر القص'); return }
    onDone(new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-crop.jpg`, { type: 'image/jpeg' }), { rot, asp, r })
  }
  const hnd = (cx: 0 | 1, cy: 0 | 1) => <span onPointerDown={e => corner(e, cx, cy)} style={{ position: 'absolute', [cx ? 'right' : 'left']: -14, [cy ? 'bottom' : 'top']: -14, width: 34, height: 34, touchAction: 'none', display: 'grid', placeItems: 'center' }}><i style={{ width: 18, height: 18, borderRadius: 4, background: '#fff', display: 'block' }} /></span>

  return <div dir="rtl" role="dialog" aria-label="قص الصورة" style={{ position: 'fixed', inset: 0, zIndex: 1350, background: '#05080b', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
    <div style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', padding: 24 }}>
      <div ref={box} style={{ position: 'relative', aspectRatio: `${dims.w} / ${dims.h}`, maxWidth: '100%', maxHeight: '100%', height: '100%', touchAction: 'none' }}>
        <canvas ref={cv} style={{ width: '100%', height: '100%', display: 'block' }} />
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.55)', clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${r.x * 100}% ${r.y * 100}%,${r.x * 100}% ${(r.y + r.h) * 100}%,${(r.x + r.w) * 100}% ${(r.y + r.h) * 100}%,${(r.x + r.w) * 100}% ${r.y * 100}%,${r.x * 100}% ${r.y * 100}%)`, pointerEvents: 'none' }} />
        <div onPointerDown={body} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} style={{ position: 'absolute', left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, border: '2px solid #fff', touchAction: 'none' }}>
          {hnd(0, 0)}{hnd(1, 0)}{hnd(0, 1)}{hnd(1, 1)}
        </div>
      </div>
    </div>
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '4px 12px 8px', overflowX: 'auto' }}>
      {ASPECTS.map(a => <button key={a.label} type="button" onClick={() => { setAsp(a.v); setR(applyAsp({ x: 0, y: 0, w: 1, h: 1 }, a.v)) }} style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 17, border: 0, background: asp === a.v ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)', color: '#fff' }}>{a.label}</button>)}
    </div>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 24px 14px' }}>
      <button type="button" onClick={onCancel} style={{ background: 'none', border: 0, color: '#4ade80', fontSize: 16, padding: 8 }}>إلغاء</button>
      <button type="button" aria-label="تدوير" onClick={() => setRot(v => (v + 3) % 4)} style={{ background: 'none', border: 0, color: '#fff', padding: 8 }}><RotateCw size={24} /></button>
      <button type="button" onClick={onReset} style={{ background: 'none', border: 0, color: '#fff', fontSize: 14, padding: 8, opacity: .85 }}>استعادة الأصل</button>
      <button type="button" onClick={() => void done()} style={{ background: 'none', border: 0, color: '#4ade80', fontSize: 16, fontWeight: 700, padding: 8 }}>تم</button>
    </div>
  </div>
}

export function MediaSendSheet({ file, to, onClose, onSend }: { file: File; to: string; onClose: () => void; onSend: (f: File, caption: string) => void }) {
  const [base] = useState<File>(file) // the untouched original (the crop always starts from it)
  const [cropSt, setCropSt] = useState<CropState | null>(null)
  const [orig, setOrig] = useState<File>(file)
  const [work, setWork] = useState<File>(file)
  const [layer, setLayer] = useState<Layer>(EMPTY_LAYER)
  const [tool, setTool] = useState<'draw' | 'text' | 'emoji' | null>(null)
  const [crop, setCrop] = useState(false)
  const [edit, setEdit] = useState(false)
  const [hd, setHd] = useState(false)
  const [caption, setCaption] = useState('')
  const [burn, setBurn] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const isVideo = work.type.startsWith('video/')
  const src = useMemo(() => URL.createObjectURL(work), [work])
  useEffect(() => () => URL.revokeObjectURL(src), [src])
  const origSrc = useMemo(() => URL.createObjectURL(orig), [orig])
  useEffect(() => () => URL.revokeObjectURL(origSrc), [origSrc])
  const pv = useRef<HTMLVideoElement>(null); const range = useRef({ a: 0, b: 0 })

  async function applyLayer(l: Layer) {
    setTool(null); setLayer(l)
    if (layerEmpty(l)) { setWork(orig); return }
    try {
      if (orig.type.startsWith('video/')) { setBurn(0); setWork(await burnVideo(orig, l, setBurn)) } else setWork(await burnImage(orig, l))
    } catch (e) { toastErr(e); setWork(orig) }
    setBurn(null)
  }
  const fresh = (f: File) => { setOrig(f); setWork(f); setLayer(EMPTY_LAYER) }
  function save() { const a = document.createElement('a'); a.href = src; a.download = work.name; document.body.appendChild(a); a.click(); a.remove() }
  async function send() { if (busy) return; setBusy(true); try { onSend(isVideo ? work : await compressImage(work, hd), caption.trim()) } finally { setBusy(false) } }

  const top = (label: string, I: typeof X, on: () => void, opt?: { on?: boolean; off?: boolean }) => <button type="button" aria-label={label} onClick={on} disabled={opt?.off} style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', border: 0, background: opt?.on ? '#fff' : 'rgba(255,255,255,.14)', color: opt?.on ? '#000' : '#fff', display: 'grid', placeItems: 'center', opacity: opt?.off ? .35 : 1, backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' }}><I size={20} /></button>

  return <div dir="rtl" role="dialog" aria-label="إرسال" style={{ position: 'fixed', inset: 0, zIndex: 1250, background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
    <div style={{ display: 'flex', gap: 8, padding: '10px 12px', overflowX: 'auto' }}>
      {top('إغلاق', X, onClose)}
      <span style={{ flex: 1 }} />
      {top('حفظ في الجهاز', Download, save)}
      {!isVideo && <button type="button" aria-label="جودة عالية" aria-pressed={hd} onClick={() => { setHd(v => !v); toast(hd ? 'الجودة العادية' : 'جودة عالية HD') }} style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', border: 0, background: hd ? '#fff' : 'rgba(255,255,255,.14)', color: hd ? '#000' : '#fff', fontWeight: 800, fontSize: 13 }}>HD</button>}
      {!isVideo && top('قص وتدوير', Crop, () => setCrop(true))}
      {!isVideo && top('تعديل الصورة', SlidersHorizontal, () => setEdit(true))}
      {top('ملصقات', Smile, () => setTool('emoji'))}
      {top('كتابة', Type, () => setTool('text'))}
      {top('رسم', Pencil, () => setTool('draw'))}
    </div>
    {isVideo && <VideoTrimmer key={`${orig.name}-${orig.size}`} file={orig} src={origSrc} onTrimmed={fresh} onBusy={b => { if (b) pv.current?.pause() }} onSeek={t => { if (pv.current) pv.current.currentTime = t }} onRange={(a, b) => { range.current = { a, b } }} />}
    <div style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', background: '#000' }}>
      {isVideo ? <FxVideoPreview src={src} videoRef={pv} rangeRef={range} /> : <img src={src} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
    </div>
    <div style={{ padding: '8px 12px 6px' }}>
      <input value={caption} onChange={e => setCaption(e.target.value)} maxLength={300} placeholder="أضف تعليقاً…" style={{ width: '100%', height: 48, borderRadius: 24, border: 0, padding: '0 18px', background: 'rgba(255,255,255,.14)', color: '#fff', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
    </div>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '4px 12px 12px' }}>
      <span style={{ maxWidth: '65%', height: 38, padding: '0 16px', borderRadius: 19, background: 'rgba(255,255,255,.12)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><Check size={14} /> {to}</span>
      <button type="button" aria-label="إرسال" disabled={busy || burn !== null} onClick={() => void send()} style={{ width: 56, height: 56, borderRadius: '50%', border: 0, background: '#22c55e', color: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 6px 18px rgba(34,197,94,.45)' }}>{busy ? <Loader2 className="spin" size={22} /> : <Send size={22} style={{ transform: 'scaleX(-1)' }} />}</button>
    </div>
    {tool && <StoryEditor file={orig} initial={layer} tool={tool} onCancel={() => setTool(null)} onDone={l => void applyLayer(l)} />}
    {edit && <PhotoEditor file={work} onCancel={() => setEdit(false)} onDone={f => { setEdit(false); fresh(f) }} />}
    {crop && <CropSheet file={base} initial={cropSt} onCancel={() => setCrop(false)} onDone={(f, st) => { setCrop(false); setCropSt(st); fresh(f) }} onReset={() => { setCrop(false); setCropSt(null); fresh(base); toast('رجعت الصورة الأصلية') }} />}
    <BurnBar pct={burn} />
  </div>
}
