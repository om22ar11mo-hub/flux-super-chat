import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { useUploads } from '@/lib/flux/uploads'

/* ------------------------------------------------------------------ */
/* Loaders (from the "20 Loading Animations" list)                      */
/*  #10 Liquid Fill  - uploads with a real percentage                   */
/*  #11 Dot Grid Wave - general "loading" (lists, sheets, pages)        */
/*  #12 Infinity Trail - waiting on a video / media                     */
/*  #15 Typing Dots   - "is typing"                                     */
/* ------------------------------------------------------------------ */

/** #10: a circle filling up like liquid, with the percentage inside. */
export function LiquidFill({ pct, size = 64 }: { pct: number; size?: number }) {
  const id = useId().replace(/:/g, '')
  const p = Math.max(0, Math.min(100, Math.round(pct)))
  const wave = 'M0 6Q12.5 0 25 6T50 6T75 6T100 6T125 6T150 6T175 6T200 6V130H0Z'
  return <svg className="fx-liquid" width={size} height={size} viewBox="0 0 100 100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
    <defs><clipPath id={`lq${id}`}><circle cx="50" cy="50" r="43" /></clipPath></defs>
    <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="3" opacity=".9" />
    <g clipPath={`url(#lq${id})`}>
      <g style={{ transform: `translateY(${100 - p * 0.98}px)`, transition: 'transform .5s cubic-bezier(.22,1,.36,1)' }}>
        <path className="fx-wave b" d={wave} />
        <path className="fx-wave a" d={wave} />
      </g>
    </g>
    <text x="50" y="58" textAnchor="middle" className="fx-liquid-t">{p}%</text>
  </svg>
}

/** #11: 4x4 dots that ripple like a wave. */
export function DotGridWave({ size = 44 }: { size?: number }) {
  return <span className="fx-dotgrid" style={{ width: size, height: size }} role="status" aria-label="جاري التحميل">
    {Array.from({ length: 16 }, (_, i) => <i key={i} style={{ ['--d' as string]: `${((i % 4) + Math.floor(i / 4)) * 0.11}s` }} />)}
  </span>
}

/** #12: a light running along an infinity sign. */
export function InfinityTrail({ size = 56 }: { size?: number }) {
  const d = 'M50 50C50 50 36 26 22 26C8 26 8 74 22 74C36 74 50 50 50 50C50 50 64 26 78 26C92 26 92 74 78 74C64 74 50 50 50 50Z'
  return <svg className="fx-infinity" width={size} height={size * 0.6} viewBox="0 12 100 76" role="status" aria-label="جاري التحميل">
    <path d={d} className="base" pathLength={200} />
    <path d={d} className="run" pathLength={200} />
  </svg>
}

/** #15: three bouncing dots inside a soft bubble. */
export function TypingDots() {
  return <span className="fx-typing" aria-hidden><i /><i /><i /></span>
}

/** Equalizer bars (recording a voice message). */
export function Equalizer({ bars = 5 }: { bars?: number }) {
  return <span className="fx-eq" aria-hidden>{Array.from({ length: bars }, (_, i) => <i key={i} style={{ ['--d' as string]: `${i * 0.13}s` }} />)}</span>
}

/** "Loading…" line used by every sheet / list while data arrives. */
export function FxLoading({ text = 'جاري التحميل…', size = 40 }: { text?: string; size?: number }) {
  return <div className="fx-loading"><DotGridWave size={size} />{text && <small>{text}</small>}</div>
}

/* ------------------------------------------------------------------ */
/* Micro-interactions (from "The ABC of UI")                            */
/* ------------------------------------------------------------------ */

/** Toggle: an iOS-like switch with a springy knob. */
export function FxSwitch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`fx-switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>
}

/** Like Burst: wrap a heart; every time `fire` changes to true the little hearts fly out. */
export function LikeBurst({ fire, children }: { fire: boolean; children: ReactNode }) {
  const [n, setN] = useState(0)
  const prev = useRef(fire)
  useEffect(() => { if (fire && !prev.current) setN(x => x + 1); prev.current = fire }, [fire])
  return <span className="fx-burst-wrap">
    {children}
    {n > 0 && <span key={n} className="fx-burst" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45}deg` }} />)}</span>}
  </span>
}

/** Copy: copies and confirms with a small animated check. */
export async function copyText(text: string, what = 'اتنسخ') {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'
    document.body.appendChild(t); t.select()
    try { document.execCommand('copy') } catch { /* ignore */ }
    t.remove()
  }
  toast.success(what, { icon: <span className="fx-copied"><Check size={14} /></span>, duration: 1800 })
}

/* ------------------------------------------------------------------ */
/* Upload dock: floating progress for background uploads (stories ...) */
/* ------------------------------------------------------------------ */
export function UploadDock() {
  const jobs = useUploads()
  if (!jobs.length) return null
  return <div className="fx-dock-up" dir="rtl" aria-live="polite">
    {jobs.map(j => <div key={j.id} className={`fx-up ${j.state}`}>
      {j.state === 'run' && <LiquidFill pct={j.pct} size={46} />}
      {j.state === 'done' && <span className="fx-up-ok"><Check size={24} /></span>}
      {j.state === 'fail' && <span className="fx-up-bad"><X size={24} /></span>}
      <span className="fx-up-t"><b>{j.label}</b><small>{j.state === 'run' ? 'بيترفع… تقدر تكمل عادي' : j.state === 'done' ? 'تم بنجاح' : (j.note || 'فشل الرفع')}</small></span>
    </div>)}
  </div>
}
