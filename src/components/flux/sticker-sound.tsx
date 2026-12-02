import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Play, Pause, Trash2, FileAudio, Volume2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { signedUrl } from '@/lib/flux/media'

/** A sticker's sound is short: at most 10 seconds. */
export const MAX_SND = 10
export type StickerSnd = { blob: Blob; secs: number }

export const sndExt = (type: string): string => /mp4|m4a|aac/.test(type) ? 'm4a' : /mpeg|mp3/.test(type) ? 'mp3' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm'

/** Record (up to 10 s) or pick a short sound for the sticker, listen to it, remove it. */
export function StickerSoundPicker({ value, onChange }: { value: StickerSnd | null; onChange: (v: StickerSnd | null) => void }) {
  const [rec, setRec] = useState(false)
  const [secs, setSecs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const mr = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const timer = useRef(0)
  const started = useRef(0)
  const au = useRef<HTMLAudioElement | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    window.clearInterval(timer.current); au.current?.pause()
    try { if (mr.current && mr.current.state !== 'inactive') mr.current.stop() } catch { /* ignore */ }
    stream.current?.getTracks().forEach(t => t.stop())
  }, [])

  function stop() { try { if (mr.current && mr.current.state !== 'inactive') mr.current.stop() } catch { /* ignore */ } }

  async function start() {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) { toast.error('التسجيل مش مدعوم على الجهاز ده'); return }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true }); stream.current = s
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) ?? ''
      const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined); mr.current = r
      const chunks: Blob[] = []
      r.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      r.onstop = () => {
        window.clearInterval(timer.current); s.getTracks().forEach(t => t.stop()); setRec(false)
        const took = (Date.now() - started.current) / 1000
        if (took < 1) { toast.error('التسجيل قصير جداً'); return }
        onChange({ blob: new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' }), secs: Math.min(MAX_SND, Math.round(took)) })
      }
      started.current = Date.now(); setSecs(0); setRec(true); r.start()
      timer.current = window.setInterval(() => { const t = (Date.now() - started.current) / 1000; setSecs(Math.floor(t)); if (t >= MAX_SND) stop() }, 150)
    } catch { toast.error('اسمح للمايك عشان تسجّل') }
  }

  function fromFile(f?: File) {
    if (!f) return
    if (!f.type.startsWith('audio/')) { toast.error('اختار ملف صوت'); return }
    if (f.size > 2 * 1024 * 1024) { toast.error('ملف الصوت كبير (الحد 2 ميغابايت)'); return }
    const u = URL.createObjectURL(f); const a = new Audio(u)
    a.onloadedmetadata = () => {
      URL.revokeObjectURL(u)
      if (!isFinite(a.duration) || a.duration > MAX_SND + 0.5) { toast.error(`الصوت أطول من ${MAX_SND} ثواني`); return }
      onChange({ blob: f, secs: Math.max(1, Math.round(a.duration)) })
    }
    a.onerror = () => { URL.revokeObjectURL(u); toast.error('تعذر قراءة الصوت') }
  }

  function preview() {
    if (!value) return
    if (playing) { au.current?.pause(); setPlaying(false); return }
    const u = URL.createObjectURL(value.blob); const a = new Audio(u); au.current = a
    a.onended = () => { setPlaying(false); URL.revokeObjectURL(u) }
    void a.play().then(() => setPlaying(true)).catch(() => toast.error('تعذر تشغيل الصوت'))
  }

  return <div dir="rtl" style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', flexWrap: 'wrap' }}>
    {rec ? <>
      <button type="button" className="fx-chip" onClick={stop} style={{ color: '#ff4d4f' }}><Square size={15} fill="#ff4d4f" /> إيقاف ({secs}/{MAX_SND} ث)</button>
      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff4d4f' }} />
    </> : value ? <>
      <button type="button" className="fx-chip" onClick={preview}>{playing ? <Pause size={15} /> : <Play size={15} />} صوت الاستيكر ({value.secs} ث)</button>
      <button type="button" className="fx-chip" aria-label="حذف الصوت" onClick={() => { au.current?.pause(); setPlaying(false); onChange(null) }}><Trash2 size={15} /></button>
    </> : <>
      <button type="button" className="fx-chip" onClick={() => void start()}><Mic size={15} /> سجّل صوت (لحد {MAX_SND} ث)</button>
      <button type="button" className="fx-chip" onClick={() => file.current?.click()}><FileAudio size={15} /> ملف صوت</button>
    </>}
    <input ref={file} hidden type="file" accept="audio/*" onChange={e => { fromFile(e.target.files?.[0]); e.target.value = '' }} />
  </div>
}

/** The little speaker on a sticker inside a chat: tap to hear it. */
export function StickerSoundButton({ path }: { path: string }) {
  const [state, setState] = useState<'idle' | 'load' | 'play'>('idle')
  const a = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => { a.current?.pause() }, [])
  async function toggle(e: React.SyntheticEvent) {
    e.stopPropagation()
    if (state === 'play') { a.current?.pause(); setState('idle'); return }
    setState('load')
    const u = await signedUrl('attachments', path)
    if (!u) { setState('idle'); toast.error('تعذر تحميل الصوت'); return }
    const el = new Audio(u); a.current = el; el.onended = () => setState('idle')
    void el.play().then(() => setState('play')).catch(() => { setState('idle'); toast.error('تعذر تشغيل الصوت') })
  }
  return <button type="button" aria-label="تشغيل صوت الاستيكر" onClick={e => void toggle(e)} onPointerDown={e => e.stopPropagation()}
    style={{ position: 'absolute', bottom: 4, insetInlineEnd: 4, width: 34, height: 34, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
    {state === 'load' ? <Loader2 size={16} className="spin" /> : state === 'play' ? <Pause size={16} fill="#fff" /> : <Volume2 size={17} />}
  </button>
}
