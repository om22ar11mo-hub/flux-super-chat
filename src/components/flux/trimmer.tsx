import { useEffect, useState } from 'react'
import { Scissors, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { trimVideo } from '@/lib/flux/trim'

export const MAX_STORY_SECONDS = 120
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Pick start/end of a story video (max 2 minutes) and cut / compress it inside the site. */
export function VideoTrimmer({ file, src, onTrimmed }: { file: File; src: string; onTrimmed: (f: File) => void }) {
  const [dur, setDur] = useState(0)
  const [a, setA] = useState(0); const [b, setB] = useState(0)
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0)

  useEffect(() => {
    const v = document.createElement('video'); v.preload = 'metadata'
    v.onloadedmetadata = () => { const d = Number.isFinite(v.duration) ? v.duration : 0; setDur(d); setA(0); setB(Math.min(d, MAX_STORY_SECONDS)) }
    v.src = src
  }, [src])

  if (!dur) return null
  const len = b - a
  const tooLong = len > MAX_STORY_SECONDS + 0.5
  const big = file.size > 50 * 1024 * 1024

  async function run() {
    setBusy(true); setProg(0)
    try { onTrimmed(await trimVideo(file, a, b, setProg)); toast.success('تم قص الفيديو') }
    catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر قص الفيديو') }
    finally { setBusy(false) }
  }

  return <div className="fx-trim" dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 12px' }}>
    <small>المدة الأصلية {fmt(dur)} · المقطع المختار {fmt(len)} {tooLong && <b style={{ color: '#e5484d' }}>(الحد الأقصى دقيقتين)</b>}</small>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>البداية
      <input type="range" min={0} max={dur} step={0.1} value={a} disabled={busy} style={{ flex: 1 }}
        onChange={e => { const x = Number(e.target.value); setA(x); if (x > b - 1) setB(Math.min(dur, x + 1)) }} /></label>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>النهاية
      <input type="range" min={0} max={dur} step={0.1} value={b} disabled={busy} style={{ flex: 1 }}
        onChange={e => { const x = Number(e.target.value); setB(x); if (x < a + 1) setA(Math.max(0, x - 1)) }} /></label>
    <button type="button" className="fx-chip" disabled={busy || len < 1} onClick={() => void run()}>
      {busy ? <><Loader2 size={14} className="spin" /> بيتقص… {Math.round(prog * 100)}%</> : <><Scissors size={14} /> {big ? 'قص / ضغط الفيديو (مطلوب)' : 'قص / ضغط الفيديو'}</>}
    </button>
    {busy && <small>سيب الصفحة مفتوحة. القص بياخد نفس مدة المقطع.</small>}
  </div>
}
