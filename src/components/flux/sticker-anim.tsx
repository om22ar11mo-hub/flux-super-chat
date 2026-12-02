import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as RPointerEvent } from 'react'
import { Loader2, Volume2, VolumeX, Play, Pause } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { VideoTrimmer } from './trimmer'
import { animRadius, type AnimShape } from './msg-extras'
import { SIZE, MAX_ANIM, paintFrame, recordAnimSticker, type AnimPaint } from '@/lib/flux/anim-sticker'
import { extractAudio } from '@/lib/flux/trim'
import type { StickerSnd } from './sticker-sound'

const FONTS: { id: string; name: string; css: string }[] = [
  { id: 'sans', name: 'عادي', css: 'system-ui, "Segoe UI", Tahoma, sans-serif' },
  { id: 'kufi', name: 'كوفي', css: '"Noto Kufi Arabic", "Cairo", "Tajawal", Tahoma, sans-serif' },
  { id: 'impact', name: 'عريض', css: 'Impact, "Arial Black", sans-serif' },
]
const COLORS = ['#ffffff', '#000000', '#ffd400', '#ff3b30', '#34c759', '#0a84ff', '#ff2d92']
const SHAPES: { id: AnimShape; name: string }[] = [{ id: 'round', name: 'مربع مدوّر' }, { id: 'square', name: 'مربع' }, { id: 'circle', name: 'دايرة' }]
const row: CSSProperties = { display: 'flex', gap: 6, overflowX: 'auto', width: '100%', paddingBottom: 2 }

export type AnimResult = { video: File; shape: AnimShape; author: string; snd: StickerSnd | null }

/** Make an animated sticker from a video: trim (max 8 s), cut to a shape, add text, keep the video's sound or not. */
export function AnimStickerSheet({ file, initialAuthor, onClose, onSave }: { file: File; initialAuthor: string; onClose: () => void; onSave: (r: AnimResult) => Promise<string | null> }) {
  const [src] = useState(() => URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(src), [src])
  const vid = useRef<HTMLVideoElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const range = useRef({ a: 0, b: 0 })
  const [r, setR] = useState({ a: 0, b: 0 })
  const [shape, setShape] = useState<AnimShape>('round')
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const [text, setText] = useState('')
  const [fontId, setFontId] = useState('sans')
  const [color, setColor] = useState('#ffffff')
  const [tsize, setTsize] = useState(64)
  const [tpos, setTpos] = useState({ x: SIZE / 2, y: 430 })
  const [moveText, setMoveText] = useState(false)
  const [withSound, setWithSound] = useState(true)
  const [author, setAuthor] = useState(initialAuthor)
  const [playing, setPlaying] = useState(true)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState(0)
  const [step, setStep] = useState<'film' | 'sound'>('film')
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const paintRef = useRef<AnimPaint>({ zoom: 1, off: { x: 0, y: 0 }, text: '', fontCss: FONTS[0]!.css, color: '#fff', tsize: 64, outline: true, tpos: { x: SIZE / 2, y: 430 } })
  paintRef.current = { zoom, off, text, fontCss: FONTS.find(f => f.id === fontId)?.css ?? FONTS[0]!.css, color, tsize, outline: true, tpos }

  // live preview: the clip loops inside [a, b] and is painted into the canvas exactly like it will be recorded
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const c = cv.current; const v = vid.current
      if (c && v) {
        const ctx = c.getContext('2d')
        const { a, b } = range.current
        if (b > a && (v.currentTime >= b || v.currentTime < a - 0.3)) v.currentTime = a
        if (ctx && v.readyState >= 2) paintFrame(ctx, v, paintRef.current)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  useEffect(() => { void vid.current?.play().catch(() => undefined) }, [src])

  const pt = (e: RPointerEvent<HTMLCanvasElement>) => { const b = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - b.left) * SIZE / b.width, y: (e.clientY - b.top) * SIZE / b.height } }
  function down(e: RPointerEvent<HTMLCanvasElement>) { e.currentTarget.setPointerCapture(e.pointerId); const p = pt(e); const base = moveText ? tpos : off; drag.current = { x: p.x, y: p.y, ox: base.x, oy: base.y } }
  function move(e: RPointerEvent<HTMLCanvasElement>) {
    const d = drag.current; if (!d) return
    const p = pt(e); const n = { x: d.ox + p.x - d.x, y: d.oy + p.y - d.y }
    if (moveText) setTpos({ x: Math.max(0, Math.min(SIZE, n.x)), y: Math.max(0, Math.min(SIZE, n.y)) }); else setOff(n)
  }
  const up = useCallback(() => { drag.current = null }, [])

  function toggle() { const v = vid.current; if (!v) return; if (v.paused) { void v.play().catch(() => undefined); setPlaying(true) } else { v.pause(); setPlaying(false) } }

  async function save() {
    const { a, b } = range.current
    const len = Math.min(b, a + MAX_ANIM) - a
    if (len < 1) { toast.error('اختار مقطع ثانية على الأقل'); return }
    if (busy) return
    setBusy(true); setProg(0); setStep('film'); vid.current?.pause(); setPlaying(false)
    try {
      const end = a + len
      // the picture and (optionally) the sound are recorded at the same time, so it takes about as long as the clip
      const [video, snd] = await Promise.all([
        recordAnimSticker(file, a, end, paintRef.current, x => setProg(x)),
        withSound
          ? extractAudio(file, a, end, () => undefined).then<StickerSnd | null>(blob => ({ blob, secs: Math.max(1, Math.round(len)) })).catch(() => { toast('الفيديو ده مفيهوش صوت، هيتحفظ الملصق من غير صوت'); return null })
          : Promise.resolve<StickerSnd | null>(null),
      ])
      setStep('sound')
      const err = await onSave({ video, shape, author: author.trim().slice(0, 30), snd })
      if (err) { toast.error(err); return }
      toast.success('اتعمل الملصق المتحرك')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر عمل الملصق المتحرك') }
    finally { setBusy(false) }
  }

  const on = (v: boolean): CSSProperties | undefined => v ? { outline: '2px solid currentColor' } : undefined
  return <Sheet title="ملصق متحرك" onClose={busy ? () => undefined : onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <video ref={vid} src={src} muted playsInline loop preload="auto" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
        onLoadedMetadata={e => { const d = e.currentTarget.duration; if (Number.isFinite(d) && range.current.b === 0) range.current = { a: 0, b: Math.min(d, MAX_ANIM) } }} />
      <div style={{ position: 'relative', width: 'min(300px, 78vw)' }}>
        <canvas ref={cv} width={SIZE} height={SIZE} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          style={{ width: '100%', aspectRatio: '1', borderRadius: animRadius(shape), touchAction: 'none', cursor: 'grab', background: '#000', display: 'block' }} />
        <button type="button" aria-label={playing ? 'إيقاف' : 'تشغيل'} onClick={toggle} style={{ position: 'absolute', bottom: 8, insetInlineEnd: 8, width: 36, height: 36, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
      </div>
      <small style={{ opacity: .75 }}>{moveText ? 'اسحب الكتابة لتحريكها.' : 'اسحب الفيديو جوه الشكل لتظبيطه.'}</small>

      <VideoTrimmer file={file} src={src} maxSeconds={MAX_ANIM} hideCut onTrimmed={() => undefined}
        onSeek={t => { if (vid.current) vid.current.currentTime = t }} onRange={(a, b) => { range.current = { a, b }; setR({ a, b }) }} />
      <small style={{ opacity: .75 }}>أقصى مدة للملصق {MAX_ANIM} ثواني — اسحب الطرفين لاختيار الجزء.</small>

      <div style={row}>{SHAPES.map(s => <button type="button" key={s.id} className="fx-chip" style={{ flexShrink: 0, ...on(shape === s.id) }} onClick={() => setShape(s.id)}>{s.name}</button>)}</div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}><small>تكبير</small><input type="range" min={1} max={3} step={0.05} value={zoom} onChange={e => setZoom(Number(e.target.value))} style={{ flex: 1 }} /></label>

      <div className="fx-pw" style={{ width: '100%' }}><input value={text} maxLength={40} placeholder="اكتب على الملصق (اختياري)" onChange={e => setText(e.target.value)} /></div>
      {text.trim() && <>
        <div style={row}>
          {FONTS.map(f => <button type="button" key={f.id} className="fx-chip" style={{ flexShrink: 0, fontFamily: f.css, ...on(fontId === f.id) }} onClick={() => setFontId(f.id)}>{f.name}</button>)}
          <button type="button" className="fx-chip" style={{ flexShrink: 0, ...on(moveText) }} onClick={() => setMoveText(v => !v)}>✋ تحريك الكتابة</button>
        </div>
        <div style={row}>{COLORS.map(c => <button type="button" key={c} aria-label={c} onClick={() => setColor(c)} style={{ flexShrink: 0, width: 30, height: 30, borderRadius: '50%', background: c, border: color === c ? '3px solid #7c6df2' : '2px solid rgba(127,127,127,.5)', cursor: 'pointer' }} />)}</div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}><small>الحجم</small><input type="range" min={24} max={140} value={tsize} onChange={e => setTsize(Number(e.target.value))} style={{ flex: 1 }} /></label>
      </>}

      <button type="button" className="fx-chip" aria-pressed={withSound} style={{ width: '100%', justifyContent: 'center', ...on(withSound) }} onClick={() => setWithSound(v => !v)}>
        {withSound ? <><Volume2 size={16} /> بصوت الفيديو (اضغط عليه في الشات تسمعه)</> : <><VolumeX size={16} /> من غير صوت</>}
      </button>
      <div className="fx-pw" style={{ width: '100%' }}><input value={author} maxLength={30} placeholder="اسم صانع الملصق (لو فاضي هيظهر FLUX)" onChange={e => setAuthor(e.target.value)} /></div>
      <button type="button" className="fx-primary wide" disabled={busy || r.b - r.a < 1} onClick={() => void save()}>
        {busy ? <><Loader2 size={15} className="spin" /> {step === 'film' ? `بنجهّز الملصق… ${Math.round(prog * 100)}%` : 'بنحفظه…'}</> : `حفظ الملصق المتحرك (${Math.round(Math.min(MAX_ANIM, r.b - r.a))} ث)`}
      </button>
      {busy && <small style={{ opacity: .75 }}>سيب الصفحة مفتوحة، التجهيز بياخد نفس مدة المقطع.</small>}
    </div>
  </Sheet>
}
