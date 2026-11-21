import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

export type IncomingDetail = { id: string; kind: 'chat' | 'flux' | 'support'; convId?: string; senderId?: string; title?: string; body: string }

/** Top banner for a new message while the app is open (like WhatsApp Web): who sent it, which group, a short preview. Tap to open. */
export function IncomingBanner({ resolve, onOpen, muted }: {
  resolve: (d: IncomingDetail) => { title: string; sub?: string; body: string; avatar?: string | undefined } | null
  onOpen: (d: IncomingDetail) => void
  muted: string[]
}) {
  const [item, setItem] = useState<{ d: IncomingDetail; v: { title: string; sub?: string; body: string } } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const audio = useRef<AudioContext | null>(null)
  const mutedRef = useRef(muted); mutedRef.current = muted
  const resolveRef = useRef(resolve); resolveRef.current = resolve

  useEffect(() => {
    const beep = () => {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctx) return
        audio.current ??= new Ctx()
        const a = audio.current; const o = a.createOscillator(); const g = a.createGain()
        o.type = 'sine'; o.frequency.setValueAtTime(880, a.currentTime); o.frequency.exponentialRampToValueAtTime(1175, a.currentTime + .12)
        g.gain.setValueAtTime(.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(.18, a.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + .28)
        o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .3)
      } catch { /* sound is optional */ }
    }
    const on = (e: Event) => {
      const d = (e as CustomEvent<IncomingDetail>).detail
      if (d.convId && mutedRef.current.includes(d.convId)) return
      const v = resolveRef.current(d)
      if (!v) return
      setItem({ d, v })
      beep()
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setItem(null), 5500)
    }
    window.addEventListener('flux:incoming', on)
    return () => { window.removeEventListener('flux:incoming', on); window.clearTimeout(timer.current) }
  }, [])

  if (!item) return null
  return <div dir="rtl" role="status" aria-live="polite" style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 10px)', insetInline: 10, zIndex: 9000, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
    <style>{`@keyframes fxBannerIn{from{transform:translateY(-120%);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
    <button type="button" onClick={() => { setItem(null); onOpen(item.d) }} style={{ pointerEvents: 'auto', width: 'min(520px, 100%)', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: '1px solid rgba(127,127,127,.25)', borderRadius: 18, background: 'color-mix(in srgb, var(--surface, #1b1b26) 94%, transparent)', color: 'inherit', textAlign: 'start', cursor: 'pointer', boxShadow: '0 10px 34px rgba(0,0,0,.35)', backdropFilter: 'blur(14px)', animation: 'fxBannerIn .28s cubic-bezier(.2,.9,.3,1)' }}>
      <span style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 14, background: 'var(--primary, #6d5dfc)', color: '#fff', fontWeight: 800, flexShrink: 0 }}>{(item.v.title || 'F').slice(0, 1)}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <b style={{ fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.v.title}{item.v.sub ? <small style={{ opacity: .65, fontWeight: 400 }}> · {item.v.sub}</small> : null}</b>
        <span style={{ fontSize: 13.5, opacity: .85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.v.body}</span>
      </span>
      <span role="button" aria-label="إغلاق" onClick={e => { e.stopPropagation(); setItem(null) }} style={{ opacity: .6, display: 'grid', placeItems: 'center', width: 28, height: 28 }}><X size={16} /></span>
    </button>
  </div>
}
