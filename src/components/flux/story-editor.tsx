import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Check, Pencil, Type, Smile, Undo2, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { silentAudio, realDuration } from '@/lib/flux/trim'
import { supabase } from '@/integrations/supabase/client'
import { useSignedUrl } from '@/lib/flux/media'

/* ------------------------------------------------------------------ */
/* Story editor: draw, write and add emoji on top of a photo / video.   */
/* Everything is kept in 0..1 coordinates so it can be burned into the  */
/* picture (or video) at any size.                                      */
/* ------------------------------------------------------------------ */
export type Stroke = { pts: [number, number][]; color: string; w: number }
export type Overlay =
  | { id: string; t: 'text'; x: number; y: number; text: string; color: string; size: number; bg: boolean; font: number }
  | { id: string; t: 'emoji'; x: number; y: number; e: string; size: number }
  | { id: string; t: 'img'; x: number; y: number; size: number; src: string; ratio: number } // one of the person's own stickers
export type Layer = { strokes: Stroke[]; items: Overlay[] }
export const EMPTY_LAYER: Layer = { strokes: [], items: [] }
export const layerEmpty = (l: Layer) => !l.strokes.length && !l.items.length

const FONTS = ['system-ui, "Segoe UI", Tahoma, sans-serif', 'Georgia, "Times New Roman", serif', '"Courier New", monospace']
const EMOJIS = ['😂', '😍', '🔥', '❤️', '😭', '😎', '🥹', '👏', '🙏', '💯', '✨', '🎉', '😡', '🤔', '👀', '💔', '🌹', '⭐', '☕', '🎧', '📚', '🌙', '☀️', '⚽', '🚀', '👑', '🤝', '😴', '🤯', '🥳']
const hue = (v: number) => v >= 100 ? '#ffffff' : v <= 0 ? '#000000' : `hsl(${Math.round(v * 3.6)} 95% 55%)`
const uid = () => Math.random().toString(36).slice(2, 9)

const imgs = new Map<string, HTMLImageElement>()
/** sticker pictures must be loaded before they can be drawn into a photo / video */
export async function preloadLayer(l: Layer): Promise<void> {
  await Promise.all(l.items.filter(i => i.t === 'img').map(i => i.t === 'img' && !imgs.has(i.src) ? new Promise<void>(res => { const im = new Image(); im.onload = () => { imgs.set(i.src, im); res() }; im.onerror = () => res(); im.src = i.src }) : Promise.resolve()))
}

/** shared by the live editor's export and the burn functions */
export function drawLayer(ctx: CanvasRenderingContext2D, W: number, H: number, l: Layer) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  for (const s of l.strokes) {
    if (!s.pts.length) continue
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = s.w * W
    const p0 = s.pts[0]!
    if (s.pts.length === 1) { ctx.beginPath(); ctx.arc(p0[0] * W, p0[1] * H, s.w * W / 2, 0, Math.PI * 2); ctx.fill(); continue }
    ctx.beginPath(); ctx.moveTo(p0[0] * W, p0[1] * H)
    for (const p of s.pts.slice(1)) ctx.lineTo(p[0] * W, p[1] * H)
    ctx.stroke()
  }
  for (const it of l.items) {
    if (it.t === 'img') { const im = imgs.get(it.src); if (im) { const w = it.size * W; const h = w / it.ratio; ctx.drawImage(im, it.x * W - w / 2, it.y * H - h / 2, w, h) } continue }
    if (it.t === 'emoji') { ctx.font = `${it.size * W}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.e, it.x * W, it.y * H); continue }
    const fs = it.size * W; ctx.font = `700 ${fs}px ${FONTS[it.font] ?? FONTS[0]}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const lines = it.text.split('\n'); const lh = fs * 1.25; const y0 = it.y * H - ((lines.length - 1) * lh) / 2
    lines.forEach((ln, i) => {
      const y = y0 + i * lh; const w = ctx.measureText(ln).width
      if (it.bg) { ctx.fillStyle = 'rgba(0,0,0,.55)'; const r = fs * .3; const x = it.x * W - w / 2 - fs * .3; ctx.beginPath(); ctx.roundRect(x, y - lh / 2, w + fs * .6, lh, r); ctx.fill() }
      ctx.lineWidth = fs * .12; ctx.strokeStyle = it.bg ? 'transparent' : 'rgba(0,0,0,.6)'; if (!it.bg) ctx.strokeText(ln, it.x * W, y)
      ctx.fillStyle = it.color; ctx.fillText(ln, it.x * W, y)
    })
  }
}

/** Photo: draw the layer on the picture and return a new image file. */
export async function burnImage(file: File, l: Layer): Promise<File> {
  await preloadLayer(l)
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('تعذر فتح الصورة')); i.src = url })
    const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    const W = Math.round(img.naturalWidth * sc); const H = Math.round(img.naturalHeight * sc)
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, W, H); drawLayer(ctx, W, H, l)
    const blob: Blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('تعذر حفظ الصورة')), 'image/jpeg', 0.9))
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'story'}-edit.jpg`, { type: 'image/jpeg' })
  } finally { URL.revokeObjectURL(url) }
}

/** Video: play it into a canvas with the layer on top and record that (sound kept). Takes as long as the video. */
export async function burnVideo(file: File, l: Layer, onProgress?: (p: number) => void): Promise<File> {
  await preloadLayer(l)
  const url = URL.createObjectURL(file)
  const v = document.createElement('video'); v.src = url; v.playsInline = true; v.preload = 'auto'
  let sil: ReturnType<typeof silentAudio> | null = null
  try {
    await new Promise<void>((res, rej) => { v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error('تعذر قراءة الفيديو')) })
    if (typeof MediaRecorder === 'undefined') throw new Error('المتصفح ده مش بيدعم حفظ الكتابة على الفيديو')
    const sc = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight, 1) * (v.videoWidth >= v.videoHeight ? 1.78 : 1)); const W = Math.max(2, Math.round(v.videoWidth * Math.min(1, sc))); const H = Math.max(2, Math.round(v.videoHeight * Math.min(1, sc)))
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d')!
    const total = await realDuration(v)
    sil = silentAudio(v) // sound is recorded silently: nothing plays over the preview
    const stream = c.captureStream(30); sil.tracks.forEach(t => stream.addTrack(t))
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2_000_000 } : { videoBitsPerSecond: 2_000_000 })
    const chunks: Blob[] = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise<void>(r => { rec.onstop = () => r() })
    rec.start(500); await v.play()
    await new Promise<void>(res => {
      const frame = () => {
        ctx.drawImage(v, 0, 0, W, H); drawLayer(ctx, W, H, l); onProgress?.(Math.min(1, v.currentTime / Math.max(0.1, total)))
        if (v.ended || v.paused) { res(); return }
        requestAnimationFrame(frame)
      }
      v.onended = () => res(); frame()
    })
    v.pause(); rec.stop(); await stopped; stream.getTracks().forEach(t => t.stop())
    const type = (rec.mimeType || mime || 'video/webm').split(';')[0] ?? 'video/webm'
    return new File(chunks, `${file.name.replace(/\.[^.]+$/, '') || 'story'}-edit.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type })
  } finally { sil?.close(); URL.revokeObjectURL(url) }
}

type MyS = { id: string; path: string }
function MyStickerThumb({ s, onPick }: { s: MyS; onPick: (s: MyS) => void }) {
  const url = useSignedUrl('stickers', s.path)
  return <button type="button" aria-label="ملصق" onClick={() => onPick(s)} style={{ flexShrink: 0, width: 56, height: 56, borderRadius: 12, border: 0, background: 'rgba(255,255,255,.1)', padding: 4 }}>{url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <Loader2 size={16} className="spin" />}</button>
}
/** The person's own saved stickers (still pictures), to put on a photo / video instead of emoji. */
function MyStickers({ onAdd }: { onAdd: (src: string, ratio: number) => void }) {
  const [list, setList] = useState<MyS[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (supabase as any).from('user_stickers').select('id,path').order('created_at', { ascending: false }).limit(80).then((r: { data: MyS[] | null }) => { if (alive) setList((r.data ?? []).filter(x => !/\.(webm|mp4|m4v|mov)(\?|$)/i.test(x.path))) })
    return () => { alive = false }
  }, [])
  async function pick(s: MyS) {
    if (busy) return; setBusy(true)
    try {
      const dl = await supabase.storage.from('stickers').download(s.path)
      if (dl.error || !dl.data) { toast.error('تعذر تحميل الملصق'); return }
      const src = URL.createObjectURL(dl.data) // kept for as long as the edit lives
      const ratio = await new Promise<number>(res => { const im = new Image(); im.onload = () => res((im.naturalWidth / Math.max(1, im.naturalHeight)) || 1); im.onerror = () => res(1); im.src = src })
      onAdd(src, ratio)
    } finally { setBusy(false) }
  }
  if (list === null) return <div style={{ padding: 10 }}><Loader2 size={18} className="spin" /></div>
  if (!list.length) return <small style={{ opacity: .7, padding: '8px 4px' }}>لسه معندكش ملصقات. اعمل ملصق من أيقونة الإيموجي في الشات وهتلاقيه هنا.</small>
  return <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>{list.map(s => <MyStickerThumb key={s.id} s={s} onPick={x => void pick(x)} />)}</div>
}

type Tool = 'draw' | 'text' | 'emoji'

export function StoryEditor({ file, initial, tool: first = 'draw', onCancel, onDone }: { file: File; initial: Layer; tool?: Tool; onCancel: () => void; onDone: (l: Layer) => void }) {
  const isVideo = file.type.startsWith('video/')
  const src = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(src), [src])
  const [tool, setTool] = useState<Tool>(first)
  const [strokes, setStrokes] = useState<Stroke[]>(initial.strokes)
  const [items, setItems] = useState<Overlay[]>(initial.items)
  const [ratio, setRatio] = useState(9 / 16)
  const [col, setCol] = useState(0); const [sw, setSw] = useState(0.012)
  const [draft, setDraft] = useState('')
  const [bg, setBg] = useState(false); const [font, setFont] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [emTab, setEmTab] = useState<'mine' | 'emoji'>('mine')
  const [sel, setSel] = useState<string | null>(null)
  const stage = useRef<HTMLDivElement>(null); const cur = useRef<Stroke | null>(null); const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const color = hue(col)

  const redraw = (list: Stroke[]) => { const c = cv.current; if (!c) return; const ctx = c.getContext('2d')!; ctx.clearRect(0, 0, c.width, c.height); drawLayer(ctx, c.width, c.height, { strokes: list, items: [] }) }
  useEffect(() => { const c = cv.current; const s = stage.current; if (!c || !s) return; const r = s.getBoundingClientRect(); c.width = Math.round(r.width * 2); c.height = Math.round(r.height * 2); redraw(strokes) }, [ratio]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => redraw(strokes), [strokes])

  const rel = (e: { clientX: number; clientY: number }): [number, number] => { const r = stage.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] }

  function down(e: React.PointerEvent) {
    if (tool !== 'draw') return
    e.currentTarget.setPointerCapture(e.pointerId)
    cur.current = { pts: [rel(e)], color, w: sw }; redraw([...strokes, cur.current])
  }
  function move(e: React.PointerEvent) {
    if (!cur.current) return
    cur.current.pts.push(rel(e)); redraw([...strokes, cur.current])
  }
  function up() { if (cur.current) { const s = cur.current; cur.current = null; setStrokes(x => [...x, s]) } }

  function addText() {
    const t = draft.trim(); if (!t) return
    if (editing) setItems(x => x.map(i => i.id === editing && i.t === 'text' ? { ...i, text: t, color, bg, font } : i))
    else setItems(x => [...x, { id: uid(), t: 'text', x: .5, y: .45, text: t, color, size: .07, bg, font }])
    setDraft(''); setEditing(null)
  }
  const itemDown = (e: React.PointerEvent, it: Overlay) => { e.stopPropagation(); setSel(it.id); e.currentTarget.setPointerCapture(e.pointerId); const [px, py] = rel(e); drag.current = { id: it.id, dx: it.x - px, dy: it.y - py } }
  const itemMove = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; const [px, py] = rel(e); setItems(x => x.map(i => i.id === d.id ? { ...i, x: Math.min(1, Math.max(0, px + d.dx)), y: Math.min(1, Math.max(0, py + d.dy)) } : i)) }
  const resize = (id: string, k: number) => setItems(x => x.map(i => i.id === id ? { ...i, size: i.t === 'img' ? Math.min(.95, Math.max(.08, i.size * k)) : Math.min(.25, Math.max(.03, i.size * k)) } : i))
  const target = () => (sel && items.some(i => i.id === sel) ? sel : items[items.length - 1]?.id ?? null)
  function undo() { if (items.length && (!strokes.length || tool !== 'draw')) setItems(x => x.slice(0, -1)); else setStrokes(x => x.slice(0, -1)) }

  const btn = (t: Tool, I: typeof Pencil, label: string) => <button type="button" onClick={() => setTool(t)} aria-pressed={tool === t} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '8px 0', border: 0, borderRadius: 14, background: tool === t ? 'rgba(255,255,255,.2)' : 'transparent', color: '#fff', cursor: 'pointer', fontSize: 12 }}><I size={20} />{label}</button>

  return <div dir="rtl" role="dialog" aria-label="تعديل الحالة" style={{ position: 'fixed', inset: 0, zIndex: 1300, background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px' }}>
      <button type="button" aria-label="إلغاء" onClick={onCancel} style={{ width: 42, height: 42, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,.14)', color: '#fff', display: 'grid', placeItems: 'center' }}><X size={20} /></button>
      <button type="button" aria-label="تراجع" onClick={undo} disabled={!strokes.length && !items.length} style={{ width: 42, height: 42, borderRadius: '50%', border: 0, background: 'rgba(255,255,255,.14)', color: '#fff', display: 'grid', placeItems: 'center', opacity: !strokes.length && !items.length ? .4 : 1 }}><Undo2 size={20} /></button>
      <button type="button" onClick={() => onDone({ strokes, items })} style={{ height: 42, padding: '0 18px', borderRadius: 21, border: 0, background: '#22c55e', color: '#fff', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}><Check size={18} /> تم</button>
    </div>
    <div style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', padding: '0 8px' }}>
      <div ref={stage} style={{ position: 'relative', aspectRatio: String(ratio), maxWidth: '100%', maxHeight: '100%', height: '100%', borderRadius: 14, overflow: 'hidden', touchAction: 'none', background: '#111' }}>
        {isVideo
          ? <video src={src} autoPlay loop muted playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' }} onLoadedMetadata={e => setRatio((e.currentTarget.videoWidth / e.currentTarget.videoHeight) || 9 / 16)} />
          : <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' }} onLoad={e => setRatio((e.currentTarget.naturalWidth / e.currentTarget.naturalHeight) || 9 / 16)} />}
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', pointerEvents: tool === 'draw' ? 'auto' : 'none' }} />
        {items.map(it => <div key={it.id} onPointerDown={e => itemDown(e, it)} onPointerMove={itemMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
          onDoubleClick={() => { if (it.t === 'text') { setTool('text'); setEditing(it.id); setDraft(it.text); setCol(0); setBg(it.bg); setFont(it.font) } }}
          style={{ position: 'absolute', left: `${it.x * 100}%`, top: `${it.y * 100}%`, transform: 'translate(-50%,-50%)', touchAction: 'none', cursor: 'grab', textAlign: 'center', whiteSpace: 'pre', lineHeight: 1.25, userSelect: 'none', outline: sel === it.id && tool === 'emoji' ? '2px dashed rgba(255,255,255,.7)' : undefined, outlineOffset: 4,
            fontSize: `calc(${it.size} * ${stage.current?.clientWidth ?? 300}px)`, ...(it.t === 'text' ? { color: it.color, fontWeight: 700, fontFamily: FONTS[it.font], background: it.bg ? 'rgba(0,0,0,.55)' : 'transparent', padding: it.bg ? '0 .3em' : 0, borderRadius: '.3em', textShadow: it.bg ? 'none' : '0 1px 4px rgba(0,0,0,.7)' } : {}) }}>
          {it.t === 'text' ? it.text : it.t === 'emoji' ? it.e : <img src={it.src} alt="" draggable={false} style={{ display: 'block', width: `calc(${it.size} * ${stage.current?.clientWidth ?? 300}px)`, pointerEvents: 'none' }} />}
        </div>)}
      </div>
    </div>
    <div style={{ padding: '8px 12px 10px', display: 'flex', flexDirection: 'column', gap: 8, background: 'rgba(0,0,0,.6)' }}>
      {(tool === 'draw' || tool === 'text') && <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input type="range" aria-label="اللون" min={0} max={100} value={col} onChange={e => setCol(Number(e.target.value))} style={{ flex: 1, height: 12, borderRadius: 6, appearance: 'none', background: 'linear-gradient(90deg,#000,hsl(0 95% 55%),hsl(60 95% 55%),hsl(120 95% 55%),hsl(180 95% 55%),hsl(240 95% 55%),hsl(300 95% 55%),#fff)' }} />
        <span style={{ width: 26, height: 26, borderRadius: '50%', background: color, border: '2px solid #fff' }} />
      </div>}
      {tool === 'draw' && <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>{[0.006, 0.012, 0.024].map(w => <button key={w} type="button" aria-label="سمك القلم" onClick={() => setSw(w)} style={{ width: 54, height: 36, borderRadius: 18, border: 0, background: sw === w ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.1)', display: 'grid', placeItems: 'center' }}><span style={{ width: 30, height: Math.max(3, w * 500), borderRadius: 4, background: '#fff' }} /></button>)}</div>}
      {tool === 'text' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={draft} maxLength={80} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addText() }} placeholder="اكتب هنا…" style={{ flex: 1, minWidth: 0, height: 42, borderRadius: 21, border: 0, padding: '0 16px', background: 'rgba(255,255,255,.16)', color: '#fff', fontSize: 16, outline: 'none' }} />
          <button type="button" onClick={addText} disabled={!draft.trim()} style={{ height: 42, padding: '0 16px', borderRadius: 21, border: 0, background: '#fff', color: '#000', fontWeight: 700, opacity: draft.trim() ? 1 : .5 }}>{editing ? 'حفظ' : 'أضف'}</button>
        </div>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
          {FONTS.map((f, k) => <button key={k} type="button" onClick={() => setFont(k)} style={{ flexShrink: 0, minWidth: 48, height: 34, borderRadius: 17, border: 0, background: font === k ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)', color: '#fff', fontFamily: f, fontWeight: 700 }}>Aa</button>)}
          <button type="button" onClick={() => setBg(v => !v)} aria-pressed={bg} style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 17, border: 0, background: bg ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)', color: '#fff' }}>خلفية</button>
          {items.length > 0 && <><button type="button" onClick={() => { const l = [...items].reverse().find(i => i.t === 'text'); if (l) resize(l.id, 1.15) }} style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 17, border: 0, background: 'rgba(255,255,255,.1)', color: '#fff' }}>أكبر</button><button type="button" onClick={() => { const l = [...items].reverse().find(i => i.t === 'text'); if (l) resize(l.id, 1 / 1.15) }} style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 17, border: 0, background: 'rgba(255,255,255,.1)', color: '#fff' }}>أصغر</button></>}
        </div>
        <small style={{ opacity: .6 }}>اسحب الكتابة لتحريكها. دوس مرتين على الكتابة لتعديلها.</small>
      </div>}
      {tool === 'emoji' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {([['mine', 'ملصقاتي'], ['emoji', 'إيموجي']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setEmTab(k)} aria-pressed={emTab === k} style={{ height: 34, padding: '0 14px', borderRadius: 17, border: 0, background: emTab === k ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)', color: '#fff' }}>{l}</button>)}
          <span style={{ flex: 1 }} />
          {items.length > 0 && <>
            <button type="button" onClick={() => { const t = target(); if (t) resize(t, 1 / 1.2) }} style={{ height: 34, padding: '0 12px', borderRadius: 17, border: 0, background: 'rgba(255,255,255,.1)', color: '#fff' }}>أصغر</button>
            <button type="button" onClick={() => { const t = target(); if (t) resize(t, 1.2) }} style={{ height: 34, padding: '0 12px', borderRadius: 17, border: 0, background: 'rgba(255,255,255,.1)', color: '#fff' }}>أكبر</button>
            <button type="button" aria-label="حذف" onClick={() => { const t = target(); if (t) { setItems(x => x.filter(i => i.id !== t)); setSel(null) } }} style={{ width: 34, height: 34, borderRadius: 17, border: 0, background: 'rgba(255,255,255,.1)', color: '#fff', display: 'grid', placeItems: 'center' }}><Trash2 size={16} /></button>
          </>}
        </div>
        {emTab === 'mine'
          ? <MyStickers onAdd={(src, ratio) => { const id = uid(); setItems(x => [...x, { id, t: 'img', x: .5, y: .5, size: .4, src, ratio }]); setSel(id) }} />
          : <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>{EMOJIS.map(e => <button key={e} type="button" onClick={() => { const id = uid(); setItems(x => [...x, { id, t: 'emoji', x: .5, y: .5, e, size: .16 }]); setSel(id) }} style={{ flexShrink: 0, width: 48, height: 48, borderRadius: 14, border: 0, background: 'rgba(255,255,255,.1)', fontSize: 28 }}>{e}</button>)}</div>}
        <small style={{ opacity: .6 }}>اسحب الملصق لتحريكه. اضغط عليه عشان تحدده وبعدين أكبر / أصغر / حذف.</small>
      </div>}
      <div style={{ display: 'flex', gap: 6 }}>{btn('draw', Pencil, 'رسم')}{btn('text', Type, 'كتابة')}{btn('emoji', Smile, 'ملصقات')}</div>
    </div>
  </div>
}

export function BurnBar({ pct }: { pct: number | null }) {
  if (pct === null) return null
  return <div dir="rtl" style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(0,0,0,.7)', color: '#fff', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
    <div><Loader2 className="spin" size={32} /><p style={{ margin: '10px 0 2px' }}>جاري تثبيت التعديلات على الفيديو… {Math.round(pct * 100)}%</p><small style={{ opacity: .7 }}>سيب الصفحة مفتوحة. بياخد نفس مدة الفيديو.</small></div>
  </div>
}
export const toastErr = (e: unknown) => toast.error(e instanceof Error ? e.message : 'حصل خطأ')
