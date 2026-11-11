import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Pause, Trash2, Send } from 'lucide-react'
import { signedUrl } from '@/lib/flux/media'

const BARS = 32
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function shape(seed: string) {
  let h = 2166136261
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) }
  return Array.from({ length: BARS }, (_, i) => { h = Math.imul(h ^ (h >>> 13), 1274126177); return 0.25 + ((h >>> (i % 7)) & 255) / 255 * 0.75 })
}

/** Glass voice-message player: waveform that fills with the theme gradient as it plays. */
export function VoiceBubble({ path, mine }: { path: string; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [url, setUrl] = useState('')
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [rate, setRate] = useState(1)
  const bars = useMemo(() => shape(path), [path])
  useEffect(() => { if (path.startsWith('blob:')) { setUrl(path); return } void signedUrl('attachments', path).then(setUrl) }, [path])
  const progress = dur > 0 ? cur / dur : 0

  function toggle() { const a = audio.current; if (!a) return; if (a.paused) void a.play(); else a.pause() }
  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const a = audio.current; if (!a || !dur) return
    const r = e.currentTarget.getBoundingClientRect(); const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const f = Math.min(1, Math.max(0, rtl ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width)); a.currentTime = f * dur
  }
  return <div className={`fx-voice ${mine ? 'mine' : ''}`} dir="ltr">
    {url && <audio ref={audio} src={url} preload="metadata"
      onLoadedMetadata={e => { const a = e.currentTarget; if (a.duration === Infinity) { a.currentTime = 1e101 } else setDur(a.duration) }}
      onTimeUpdate={e => { const a = e.currentTarget; if (a.duration === Infinity || Number.isNaN(a.duration)) { setCur(a.currentTime); return } if (!dur || dur !== a.duration) { setDur(a.duration); if (a.currentTime > a.duration) a.currentTime = 0 } setCur(a.currentTime) }}
      onDurationChange={e => { if (Number.isFinite(e.currentTarget.duration)) setDur(e.currentTarget.duration) }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setCur(0) }} />}
    <button type="button" className="fx-voice-btn" onClick={toggle} aria-label={playing ? 'pause' : 'play'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
    <div className="fx-wave" onClick={seek}>{bars.map((b, i) => <i key={i} className={i / BARS < progress ? 'on' : ''} style={{ height: `${Math.round(b * 100)}%` }} />)}</div>
    <span className="fx-voice-time">{fmt(playing || cur > 0 ? cur : dur)}</span>
    <button type="button" className="fx-voice-rate" onClick={() => { const n = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(n); if (audio.current) audio.current.playbackRate = n }}>{rate}x</button>
  </div>
}

/** Recording bar: bars react to the live mic level and shift colour (calm → loud) in the theme palette. */
export function RecorderBar({ seconds, levels, onCancel, onSend, cancelLabel, sendLabel }: { seconds: number; levels: number[]; onCancel: () => void; onSend: () => void; cancelLabel: string; sendLabel: string }) {
  const padded = [...Array(Math.max(0, BARS - levels.length)).fill(0), ...levels].slice(-BARS) as number[]
  return <div className="fx-recorder" dir="ltr">
    <button type="button" className="fx-rec-cancel" onClick={onCancel} aria-label={cancelLabel}><Trash2 size={18} /></button>
    <span className="fx-rec-dot" /><span className="fx-voice-time">{fmt(seconds)}</span>
    <div className="fx-rec-wave">{padded.map((l, i) => <i key={i} style={{ height: `${10 + l * 90}%`, background: `color-mix(in srgb, var(--primary) ${Math.round(100 - l * 100)}%, #ff4d6d)`, opacity: 0.45 + l * 0.55 }} />)}</div>
    <button type="button" className="fx-rec-send" onClick={onSend} aria-label={sendLabel}><Send size={18} /></button>
  </div>
}
