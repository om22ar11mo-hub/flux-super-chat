import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

/* منطقة مخفية فوق قايمة المحادثات (القصص ثم الأرشيف).
   هي جزء من محتوى السكرول نفسه، والقايمة بتبدأ تحتها، فالسحب لتحت بيظهرها بسكرول المتصفح الطبيعي.
   من غير scroll-snap: أول ما ترفع إصبعك وتقف الحركة، لو المنطقة ظاهرة جزئياً بنكملها (أو بنقفلها)
   بحركة ناعمة بتتوقف فوراً لو لمست الشاشة تاني. */
const CSS = `
.fxz-scroll{overscroll-behavior-y:contain}
`

const ease = (t: number) => 1 - Math.pow(1 - t, 3)

export function PullZone({ scrollRef, children }: { scrollRef: RefObject<HTMLElement | null>; children: ReactNode }) {
  const zRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = scrollRef.current, z = zRef.current
    if (!c || !z) return
    let prev = z.offsetHeight
    c.scrollTop = prev
    let touching = false, idle = 0, raf = 0, animating = false

    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; animating = false }
    const animateTo = (to: number) => {
      stop()
      const from = c.scrollTop, dist = to - from
      if (Math.abs(dist) < 1) return
      const dur = Math.min(380, 200 + Math.abs(dist) * 1.2)
      const t0 = performance.now()
      animating = true
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur)
        c.scrollTop = from + dist * ease(k)
        if (k < 1 && animating) raf = requestAnimationFrame(step); else { raf = 0; animating = false }
      }
      raf = requestAnimationFrame(step)
    }
    // بعد ما الحركة تهدى ومفيش إصبع على الشاشة: لو المنطقة ظاهرة جزئياً كمّلها أو اقفلها
    const settle = () => {
      if (touching || animating) return
      const h = z.offsetHeight
      if (h < 4) return
      const y = c.scrollTop
      if (y < 1 || y > h - 1) return
      animateTo(y < h * 0.5 ? 0 : h)
    }
    const onScroll = () => { if (animating) return; window.clearTimeout(idle); idle = window.setTimeout(settle, 110) }
    const down = () => { touching = true; stop(); window.clearTimeout(idle) }
    const up = () => { touching = false; window.clearTimeout(idle); idle = window.setTimeout(settle, 140) }
    const wheel = () => { stop(); window.clearTimeout(idle); idle = window.setTimeout(settle, 160) }
    c.addEventListener('scroll', onScroll, { passive: true })
    c.addEventListener('touchstart', down, { passive: true })
    c.addEventListener('touchend', up, { passive: true })
    c.addEventListener('touchcancel', up, { passive: true })
    c.addEventListener('wheel', wheel, { passive: true })

    const ro = new ResizeObserver(() => {
      const h = z.offsetHeight
      // لو إنت مستقر عند أول القايمة (المنطقة مخفية) خليها مخفية بعد ما حجمها يتغير
      if (Math.abs(c.scrollTop - prev) < 2) c.scrollTop = h
      prev = h
    })
    ro.observe(z)
    return () => {
      ro.disconnect(); stop(); window.clearTimeout(idle)
      c.removeEventListener('scroll', onScroll); c.removeEventListener('touchstart', down)
      c.removeEventListener('touchend', up); c.removeEventListener('touchcancel', up); c.removeEventListener('wheel', wheel)
    }
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
