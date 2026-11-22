import { useEffect, useRef } from 'react'
import { useAppearance } from '@/lib/flux/appearance'

/** Wallpaper behind the messages. Sits as the first child of the scrolling message list and stays pinned to the visible area. */
export function ChatWallpaper() {
  const a = useAppearance()
  const inner = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (a.motion !== 'tilt' || !a.wallpaper) return
    const on = (e: DeviceOrientationEvent) => {
      const x = Math.max(-1, Math.min(1, (e.gamma ?? 0) / 30)); const y = Math.max(-1, Math.min(1, ((e.beta ?? 45) - 45) / 30))
      if (inner.current) inner.current.style.transform = `translate(${-x * 14}px, ${-y * 14}px) scale(1.18)`
    }
    window.addEventListener('deviceorientation', on)
    return () => window.removeEventListener('deviceorientation', on)
  }, [a.motion, a.wallpaper])

  if (!a.wallpaper) return null
  return <div aria-hidden style={{ position: 'sticky', top: 0, height: 0, zIndex: -1, pointerEvents: 'none', alignSelf: 'stretch', flexShrink: 0 }}>
    <style>{`@keyframes fxWpZoom{0%,100%{transform:scale(1.12)}50%{transform:scale(1.3)}}`}</style>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '100dvh', overflow: 'hidden' }}>
      <div ref={inner} style={{ position: 'absolute', inset: 0, backgroundImage: `url(${a.wallpaper})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: a.blur ? `blur(${a.blur}px)` : undefined, transform: 'scale(1.18)', transition: a.motion === 'tilt' ? 'transform .12s linear' : undefined, animation: a.motion === 'zoom' ? 'fxWpZoom 22s ease-in-out infinite' : undefined }} />
      <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${a.dim / 100})` }} />
    </div>
  </div>
}
