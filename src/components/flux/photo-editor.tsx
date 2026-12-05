import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Check, Crop, Droplet, FlipHorizontal, RotateCw, SlidersHorizontal, X } from 'lucide-react'

/* محرر الصور: تعديل (إضاءة/تباين/ألوان/دفء/تحسين) + ضبابية (دايرية/طولية) + منحنيات (الكل/أحمر/أخضر/أزرق) + قص وتدوير وقلب وتسوية.
   كل حاجة بتتحسب على كانفس عندك في الجهاز، والصورة الأصلية ما بتتغيرش إلا لما تدوس «تم». */

type Tab = 'adjust' | 'blur' | 'curves' | 'geo'
type Ch = 'all' | 'r' | 'g' | 'b'
type Curve = [number, number, number]
type BlurMode = 'off' | 'radial' | 'linear'
const ADJ0 = { enh: 0, exp: 0, con: 0, sat: 0, warm: 0 }
const CURVE0: Curve = [0.25, 0.5, 0.75]
const ADJ_LABELS: [keyof typeof ADJ0, string][] = [['enh', 'تحسين'], ['exp', 'إضاءة'], ['con', 'تباين'], ['sat', 'تشبّع'], ['warm', 'دفء']]
const ASPECTS: { label: string; v: number | null }[] = [{ label: 'حر', v: null }, { label: '1:1', v: 1 }, { label: '4:3', v: 4 / 3 }, { label: '3:4', v: 3 / 4 }, { label: '16:9', v: 16 / 9 }, { label: '9:16', v: 9 / 16 }]

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (t: number) => t * t * (3 - 2 * t)

/** منحنى بـ 5 نقط (طرفين ثابتين + 3 نقط) على شكل LUT */
function lutFor(c: Curve): Float32Array {
  const xs = [0, 0.25, 0.5, 0.75, 1], ys = [0, c[0], c[1], c[2], 1]
  const out = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    const x = i / 255; let k = 0
    while (k < 3 && x > xs[k + 1]!) k++
    const x0 = xs[k]!, x1 = xs[k + 1]!, y0 = ys[k]!, y1 = ys[k + 1]!
    const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0)
    // Catmull-Rom خفيف: نمزج بين الخطي والـ smooth عشان يطلع منحنى ناعم
    out[i] = clamp(y0 + (y1 - y0) * (t * 0.4 + smooth(t) * 0.6))
  }
  return out
}

function boxBlur(d: Uint8ClampedArray, w: number, h: number, r: number) {
  const tmp = new Uint8ClampedArray(d.length)
  const pass = (src: Uint8ClampedArray, dst: Uint8ClampedArray, horiz: boolean) => {
    const len = horiz ? w : h, lines = horiz ? h : w, stride = horiz ? 4 : w * 4, lineStride = horiz ? w * 4 : 4
    const win = r * 2 + 1
    for (let l = 0; l < lines; l++) {
      const base = l * lineStride
      for (let c = 0; c < 4; c++) {
        let sum = 0
        for (let i = -r; i <= r; i++) sum += src[base + clamp(i, 0, len - 1) * stride + c]!
        for (let i = 0; i < len; i++) {
          dst[base + i * stride + c] = sum / win
          const add = clamp(i + r + 1, 0, len - 1), sub = clamp(i - r, 0, len - 1)
          sum += src[base + add * stride + c]! - src[base + sub * stride + c]!
        }
      }
    }
  }
  for (let n = 0; n < 2; n++) { pass(d, tmp, true); pass(tmp, d, false) }
}

type Params = { adj: typeof ADJ0; curves: Record<Ch, Curve>; blur: { mode: BlurMode; cx: number; cy: number; size: number; angle: number; amt: number }; geo: { rot: number; flip: boolean; angle: number; asp: number | null } }

function geometry(img: CanvasImageSource & { width: number; height: number }, g: Params['geo'], maxSide: number): HTMLCanvasElement {
  const iw = img.width, ih = img.height
  const odd = g.rot % 2 === 1
  const rw = odd ? ih : iw, rh = odd ? iw : ih
  const sc = Math.min(1, maxSide / Math.max(rw, rh))
  const cw = Math.max(1, Math.round(rw * sc)), ch = Math.max(1, Math.round(rh * sc))
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch
  const ctx = cv.getContext('2d')!
  const th = (g.angle * Math.PI) / 180
  const zoom = Math.cos(Math.abs(th)) + Math.sin(Math.abs(th)) * (Math.max(cw, ch) / Math.min(cw, ch))
  ctx.translate(cw / 2, ch / 2)
  ctx.rotate((g.rot * Math.PI) / 2 + th)
  ctx.scale((g.flip ? -1 : 1) * zoom, zoom)
  ctx.drawImage(img, (-iw * sc) / 2, (-ih * sc) / 2, iw * sc, ih * sc)
  if (!g.asp) return cv
  let tw = cw, thh = ch
  if (cw / ch > g.asp) tw = Math.round(ch * g.asp); else thh = Math.round(cw / g.asp)
  const out = document.createElement('canvas'); out.width = tw; out.height = thh
  out.getContext('2d')!.drawImage(cv, (cw - tw) / 2, (ch - thh) / 2, tw, thh, 0, 0, tw, thh)
  return out
}

function colorAndBlur(cv: HTMLCanvasElement, p: Params) {
  const w = cv.width, h = cv.height
  const ctx = cv.getContext('2d')!
  const im = ctx.getImageData(0, 0, w, h), d = im.data
  const { adj, curves } = p
  const L = { r: lutFor(curves.r), g: lutFor(curves.g), b: lutFor(curves.b), all: lutFor(curves.all) }
  const exp = 1 + (adj.exp / 100) * 0.8
  const con = 1 + adj.con / 100 + (adj.enh / 100) * 0.18
  const sat = 1 + adj.sat / 100 + (adj.enh / 100) * 0.22
  const warm = (adj.warm / 100) * 0.09
  const id = adj.exp === 0 && adj.con === 0 && adj.sat === 0 && adj.warm === 0 && adj.enh === 0
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]! / 255, g = d[i + 1]! / 255, b = d[i + 2]! / 255
    if (!id) {
      r *= exp; g *= exp; b *= exp
      r = (r - 0.5) * con + 0.5; g = (g - 0.5) * con + 0.5; b = (b - 0.5) * con + 0.5
      const gray = 0.299 * r + 0.587 * g + 0.114 * b
      r = gray + (r - gray) * sat; g = gray + (g - gray) * sat; b = gray + (b - gray) * sat
      r += warm; b -= warm
    }
    r = clamp(r); g = clamp(g); b = clamp(b)
    r = L.all[Math.round(L.r[Math.round(r * 255)]! * 255)]!
    g = L.all[Math.round(L.g[Math.round(g * 255)]! * 255)]!
    b = L.all[Math.round(L.b[Math.round(b * 255)]! * 255)]!
    d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255
  }
  const bl = p.blur
  if (bl.mode !== 'off') {
    const bd = new Uint8ClampedArray(d)
    boxBlur(bd, w, h, Math.max(2, Math.round(Math.max(w, h) * 0.006 * (0.4 + bl.amt * 2.2))))
    const ar = w / h, th = (bl.angle * Math.PI) / 180, nx = Math.cos(th + Math.PI / 2), ny = Math.sin(th + Math.PI / 2)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ux = x / w - bl.cx, uy = y / h - bl.cy
      const dist = bl.mode === 'radial' ? Math.hypot(ux * ar, uy) / bl.size : Math.abs(ux * ar * nx + uy * ny) / bl.size
      const m = smooth(clamp((dist - 1) / 0.6)); if (m <= 0) continue
      const i = (y * w + x) * 4
      d[i] = d[i]! + (bd[i]! - d[i]!) * m; d[i + 1] = d[i + 1]! + (bd[i + 1]! - d[i + 1]!) * m; d[i + 2] = d[i + 2]! + (bd[i + 2]! - d[i + 2]!) * m
    }
  }
  ctx.putImageData(im, 0, 0)
}

const chip = (on: boolean): React.CSSProperties => ({ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 99, border: 0, background: on ? '#fff' : 'rgba(255,255,255,.14)', color: on ? '#000' : '#fff', fontSize: 14 })

export function PhotoEditor({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (f: File) => void }) {
  const [img, setImg] = useState<(CanvasImageSource & { width: number; height: number }) | null>(null)
  const [tab, setTab] = useState<Tab>('adjust')
  const [adj, setAdj] = useState({ ...ADJ0 })
  const [ch, setCh] = useState<Ch>('all')
  const [curves, setCurves] = useState<Record<Ch, Curve>>({ all: [...CURVE0], r: [...CURVE0], g: [...CURVE0], b: [...CURVE0] })
  const [blur, setBlur] = useState<Params['blur']>({ mode: 'off', cx: 0.5, cy: 0.5, size: 0.28, angle: 0, amt: 0.5 })
  const [geo, setGeo] = useState<Params['geo']>({ rot: 0, flip: false, angle: 0, asp: null })
  const [busy, setBusy] = useState(false)
  const view = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); if (alive) setImg(bmp) }
      catch { const u = URL.createObjectURL(file); const i = new Image(); i.onload = () => { if (alive) setImg(i); URL.revokeObjectURL(u) }; i.src = u }
    })()
    return () => { alive = false }
  }, [file])

  const params: Params = useMemo(() => ({ adj, curves, blur, geo }), [adj, curves, blur, geo])
  const raf = useRef(0)
  useEffect(() => {
    if (!img) return
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      const cv = geometry(img, params.geo, 900); colorAndBlur(cv, params)
      const v = view.current; if (!v) return
      v.width = cv.width; v.height = cv.height; v.getContext('2d')!.drawImage(cv, 0, 0)
    })
    return () => cancelAnimationFrame(raf.current)
  }, [img, params])

  async function save() {
    if (!img || busy) return
    setBusy(true)
    try {
      await new Promise(r => setTimeout(r, 30))
      const cv = geometry(img, params.geo, 2048); colorAndBlur(cv, params)
      const blob = await new Promise<Blob | null>(res => cv.toBlob(res, 'image/jpeg', 0.92))
      if (blob) onDone(new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-edit.jpg`, { type: 'image/jpeg' }))
    } finally { setBusy(false) }
  }

  // سحب مركز الضبابية على الصورة
  const dragBlur = useCallback((e: React.PointerEvent) => {
    if (tab !== 'blur' || blur.mode === 'off') return
    const el = view.current; if (!el) return
    const r = el.getBoundingClientRect()
    const mv = (x: number, y: number) => setBlur(b => ({ ...b, cx: clamp((x - r.left) / r.width), cy: clamp((y - r.top) / r.height) }))
    mv(e.clientX, e.clientY)
    const move = (ev: PointerEvent) => mv(ev.clientX, ev.clientY)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }, [tab, blur.mode])

  const slider = (label: string, v: number, set: (n: number) => void, min = -100, max = 100) => <label key={label} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 40px', alignItems: 'center', gap: 10, color: '#fff', fontSize: 13 }}>
    <span>{label}</span><input type="range" min={min} max={max} value={v} onChange={e => set(+e.target.value)} style={{ accentColor: '#4ade80' }} /><span style={{ textAlign: 'end', opacity: 0.7 }}>{v}</span>
  </label>

  const curvePanel = () => {
    const S = 220, c = curves[ch]
    const pts: [number, number][] = [[0, 0], [0.25, c[0]], [0.5, c[1]], [0.75, c[2]], [1, 1]]
    const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x * S},${(1 - y) * S}`).join(' ')
    const colors: Record<Ch, string> = { all: '#fff', r: '#ff5a5a', g: '#4ade80', b: '#60a5fa' }
    const drag = (idx: number) => (e: React.PointerEvent<SVGCircleElement>) => {
      const svg = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
      e.currentTarget.setPointerCapture(e.pointerId)
      const move = (ev: PointerEvent) => setCurves(cs => { const n = [...cs[ch]] as Curve; n[idx] = clamp(1 - (ev.clientY - svg.top) / svg.height); return { ...cs, [ch]: n } })
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
    }
    return <div style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
      <div style={{ display: 'flex', gap: 8 }}>{(['all', 'r', 'g', 'b'] as Ch[]).map(k => <button key={k} type="button" style={chip(ch === k)} onClick={() => setCh(k)}>{{ all: 'الكل', r: 'أحمر', g: 'أخضر', b: 'أزرق' }[k]}</button>)}</div>
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} style={{ background: 'rgba(255,255,255,.08)', borderRadius: 12, touchAction: 'none' }}>
        <path d={`M0,${S} L${S},0`} stroke="rgba(255,255,255,.2)" strokeDasharray="4 4" fill="none" />
        <path d={path} stroke={colors[ch]} strokeWidth={2.5} fill="none" />
        {pts.slice(1, 4).map(([x, y], i) => <circle key={i} cx={x * S} cy={(1 - y) * S} r={11} fill={colors[ch]} stroke="#000" strokeWidth={2} onPointerDown={drag(i)} style={{ cursor: 'ns-resize', touchAction: 'none' }} />)}
      </svg>
    </div>
  }

  const tabs: [Tab, typeof Crop, string][] = [['geo', Crop, 'قص'], ['adjust', SlidersHorizontal, 'تعديل'], ['blur', Droplet, 'ضبابية'], ['curves', Activity, 'منحنيات']]
  const reset = () => { if (tab === 'adjust') setAdj({ ...ADJ0 }); else if (tab === 'curves') setCurves(c => ({ ...c, [ch]: [...CURVE0] })); else if (tab === 'blur') setBlur(b => ({ ...b, mode: 'off' })); else setGeo({ rot: 0, flip: false, angle: 0, asp: null }) }
  const dirty = tab === 'adjust' ? JSON.stringify(adj) !== JSON.stringify(ADJ0) : tab === 'curves' ? curves[ch].join() !== CURVE0.join() : tab === 'blur' ? blur.mode !== 'off' : geo.rot !== 0 || geo.flip || geo.angle !== 0 || geo.asp !== null
  const dim = tab === 'blur' && blur.mode !== 'off'

  return <div dir="rtl" role="dialog" aria-label="تعديل الصورة" style={{ position: 'fixed', inset: 0, zIndex: 10050, background: '#000', display: 'flex', flexDirection: 'column', color: '#fff' }}>
    <div ref={stage} style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', padding: 10, position: 'relative' }}>
      {!img && <small style={{ opacity: 0.7 }}>جارٍ التحميل…</small>}
      <div style={{ position: 'relative', display: img ? 'block' : 'none', maxWidth: '100%', maxHeight: '100%' }} onPointerDown={dragBlur}>
        <canvas ref={view} style={{ maxWidth: '100%', maxHeight: 'calc(100dvh - 330px)', display: 'block', touchAction: dim ? 'none' : 'auto', borderRadius: 4 }} />
        {dim && <div aria-hidden style={{ position: 'absolute', left: `${blur.cx * 100}%`, top: `${blur.cy * 100}%`, width: blur.mode === 'radial' ? `${blur.size * 200}%` : '140%', height: blur.mode === 'radial' ? `${blur.size * 200}%` : `${blur.size * 200}%`, transform: `translate(-50%,-50%) rotate(${blur.mode === 'linear' ? blur.angle : 0}deg)`, border: '2px dashed rgba(255,255,255,.85)', borderRadius: blur.mode === 'radial' ? '50%' : 0, borderLeft: blur.mode === 'linear' ? 0 : undefined, borderRight: blur.mode === 'linear' ? 0 : undefined, pointerEvents: 'none' }}><i style={{ position: 'absolute', left: '50%', top: '50%', width: 14, height: 14, margin: -7, borderRadius: '50%', background: '#fff' }} /></div>}
      </div>
    </div>
    <div style={{ padding: '10px 16px 6px', display: 'grid', gap: 10, minHeight: 150, alignContent: 'center' }}>
      {tab === 'adjust' && ADJ_LABELS.map(([k, l]) => slider(l, adj[k], n => setAdj(a => ({ ...a, [k]: n }))))}
      {tab === 'curves' && curvePanel()}
      {tab === 'blur' && <>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>{([['off', 'إيقاف'], ['radial', 'دايري'], ['linear', 'طولي']] as [BlurMode, string][]).map(([m, l]) => <button key={m} type="button" style={chip(blur.mode === m)} onClick={() => setBlur(b => ({ ...b, mode: m }))}>{l}</button>)}</div>
        {blur.mode !== 'off' && <>{slider('الحجم', Math.round(blur.size * 100), n => setBlur(b => ({ ...b, size: n / 100 })), 8, 70)}{slider('القوة', Math.round(blur.amt * 100), n => setBlur(b => ({ ...b, amt: n / 100 })), 0, 100)}{blur.mode === 'linear' && slider('الزاوية', blur.angle, n => setBlur(b => ({ ...b, angle: n })), -90, 90)}<small style={{ textAlign: 'center', opacity: 0.7 }}>اسحب على الصورة لتحريك مكان الوضوح</small></>}
      </>}
      {tab === 'geo' && <>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', justifyContent: 'center' }}>{ASPECTS.map(a => <button key={a.label} type="button" style={chip(geo.asp === a.v)} onClick={() => setGeo(g => ({ ...g, asp: a.v }))}>{a.label}</button>)}</div>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center' }}>
          <button type="button" aria-label="تدوير" style={chip(false)} onClick={() => setGeo(g => ({ ...g, rot: (g.rot + 3) % 4 }))}><RotateCw size={18} /></button>
          <button type="button" aria-label="قلب" style={chip(geo.flip)} onClick={() => setGeo(g => ({ ...g, flip: !g.flip }))}><FlipHorizontal size={18} /></button>
        </div>
        {slider('تسوية', geo.angle, n => setGeo(g => ({ ...g, angle: n })), -30, 30)}
        <small style={{ textAlign: 'center', opacity: 0.6 }}>القص هنا بيتعمل من النص حسب النسبة. للقص الحر بصابعك استعمل زر المقص في شاشة الإرسال.</small>
      </>}
    </div>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 10px calc(env(safe-area-inset-bottom,0px) + 12px)', gap: 6 }}>
      <button type="button" aria-label="إلغاء" onClick={onCancel} style={{ background: 'none', border: 0, color: '#fff', padding: 10 }}><X size={26} /></button>
      <div style={{ display: 'flex', gap: 4, flex: 1, justifyContent: 'center' }}>{tabs.map(([k, I, l]) => <button key={k} type="button" aria-label={l} onClick={() => setTab(k)} style={{ background: 'none', border: 0, color: tab === k ? '#4ade80' : '#fff', padding: '8px 12px', display: 'grid', justifyItems: 'center', gap: 2, fontSize: 11 }}><I size={22} />{l}</button>)}</div>
      <button type="button" onClick={reset} disabled={!dirty} style={{ background: 'none', border: 0, color: '#fff', opacity: dirty ? 0.9 : 0.3, fontSize: 13, padding: 8 }}>إعادة</button>
      <button type="button" aria-label="تم" disabled={busy || !img} onClick={() => void save()} style={{ width: 48, height: 48, borderRadius: '50%', border: 0, background: '#4ade80', color: '#000', display: 'grid', placeItems: 'center' }}><Check size={24} /></button>
    </div>
  </div>
}
