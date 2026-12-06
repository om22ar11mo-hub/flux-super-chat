import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

/* منطقة مخفية فوق قايمة المحادثات (القصص ثم الأرشيف).
   هي جزء من محتوى السكرول نفسه، والقايمة بتبدأ تحتها، فالسحب لتحت بيظهرها بسكرول المتصفح الطبيعي.
   من غير scroll-snap: أول ما ترفع إصبعك وتقف الحركة، لو المنطقة ظاهرة جزئياً بنكملها (أو بنقفلها)
   بحركة ناعمة بتتوقف فوراً لو لمست الشاشة تاني. */
/* --pz-s: ظهور القصص (0 مخفية، 1 ظاهرة). --pz-a: امتلاء دايرة الأرشيف (0 إلى 1). بيتحطوا على الـ sidebar فالهيدر والقايمة بيقروهم */
const CSS = `
.fxz-scroll{overscroll-behavior-y:contain}
.fxz-stories{opacity:calc(.25 + .75 * var(--pz-s,1));transform:translate3d(0,calc((1 - var(--pz-s,1)) * -14px),0) scale(calc(.92 + .08 * var(--pz-s,1)));transform-origin:50% 100%;will-change:transform,opacity}
.fxz-arch-ic{position:relative;border-radius:50%!important;box-shadow:0 0 0 2.5px var(--glass-brd)}
.fxz-arch-ic::after{content:'';position:absolute;inset:-4px;border-radius:50%;background:conic-gradient(var(--primary) calc(var(--pz-a,1) * 360deg),transparent 0);-webkit-mask:radial-gradient(circle,transparent calc(50% - 1px),#000 calc(50% - 0px));mask:radial-gradient(circle,transparent calc(50% - 1px),#000 calc(50% - 0px));pointer-events:none}
.fxz-chips{display:inline-flex;align-items:center;margin-inline-start:10px;padding:0;border:0;background:none;cursor:pointer;opacity:calc(1 - var(--pz-s,0) * 1.5);transform:scale(calc(.8 + .2 * (1 - var(--pz-s,0))));transition:opacity .12s}
.conversation-sidebar[data-zh="0"] .fxz-chips{pointer-events:none}
.fxz-chip{width:26px;height:26px;border-radius:50%;padding:2px;box-sizing:border-box;display:block;margin-inline-start:-9px}
.fxz-chip:first-child{margin-inline-start:0}
.fxz-chip>span{display:block;width:100%;height:100%;border-radius:50%;overflow:hidden;border:1.5px solid var(--background)}
.fxz-chip .flux-avatar{width:100%!important;height:100%!important;font-size:10px!important;border:0!important;box-shadow:none!important}
@media (prefers-reduced-motion:reduce){.fxz-stories{transform:none}}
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
    const host = (c.closest('.conversation-sidebar') as HTMLElement | null) ?? c
    let vraf = 0
    const publish = () => {
      vraf = 0
      const h = z.offsetHeight, y = Math.min(h, Math.max(0, c.scrollTop))
      const kids = Array.from(z.children) as HTMLElement[]
      const arch = kids.length > 1 ? kids[0]!.offsetHeight : 0
      const sh = Math.max(1, h - arch) // ارتفاع القصص
      const s = h < 4 ? 0 : Math.min(1, Math.max(0, (h - y) / sh))
      const a = arch > 4 ? Math.min(1, Math.max(0, (arch - y) / arch)) : 0
      host.style.setProperty('--pz-s', s.toFixed(3))
      host.style.setProperty('--pz-a', a.toFixed(3))
      host.setAttribute('data-zh', s < 0.15 ? '1' : '0')
    }
    const queue = () => { if (!vraf) vraf = requestAnimationFrame(publish) }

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
    // ثلاث وقفات زي تليجرام: مخفي بالكامل (h)، القصص بس (أرشيف مخفي)، القصص والأرشيف (0).
    // المنطقة: [صف الأرشيف (لو موجود)] ثم [القصص]، فالسحب لتحت بيظهر القصص الأول وبعدين الأرشيف.
    const settle = () => {
      if (touching || animating) return
      const h = z.offsetHeight
      if (h < 4) return
      const y = c.scrollTop
      if (y < 1 || y > h - 1) return
      const kids = Array.from(z.children) as HTMLElement[]
      const arch = kids.length > 1 ? kids[0]!.offsetHeight : 0 // ارتفاع الأرشيف = وقفة "القصص بس"
      const stops = arch > 4 && arch < h - 4 ? [0, arch, h] : [0, h]
      let best = stops[0]!
      for (const sp of stops) if (Math.abs(sp - y) < Math.abs(best - y)) best = sp
      // مقاومة الأرشيف: لازم تسحب أكتر من نص ارتفاعه عشان يتثبّت ظاهر
      if (arch > 4 && best === 0 && y > arch * 0.5) best = arch
      animateTo(best)
    }
    const onScroll = () => { queue(); if (animating) return; window.clearTimeout(idle); idle = window.setTimeout(settle, 110) }
    const down = () => { touching = true; stop(); window.clearTimeout(idle) }
    const up = () => { touching = false; window.clearTimeout(idle); idle = window.setTimeout(settle, 140) }
    const wheel = () => { stop(); window.clearTimeout(idle); idle = window.setTimeout(settle, 160) }
    c.addEventListener('scroll', onScroll, { passive: true })
    publish()
    c.addEventListener('touchstart', down, { passive: true })
    c.addEventListener('touchend', up, { passive: true })
    c.addEventListener('touchcancel', up, { passive: true })
    c.addEventListener('wheel', wheel, { passive: true })

    const ro = new ResizeObserver(() => {
      const h = z.offsetHeight
      // لو إنت مستقر عند أول القايمة (المنطقة مخفية) خليها مخفية بعد ما حجمها يتغير
      if (Math.abs(c.scrollTop - prev) < 2) c.scrollTop = h
      prev = h
      queue()
    })
    ro.observe(z)
    return () => {
      ro.disconnect(); stop(); window.clearTimeout(idle); cancelAnimationFrame(vraf)
      host.style.removeProperty('--pz-s'); host.style.removeProperty('--pz-a'); host.removeAttribute('data-zh')
      c.removeEventListener('scroll', onScroll); c.removeEventListener('touchstart', down)
      c.removeEventListener('touchend', up); c.removeEventListener('touchcancel', up); c.removeEventListener('wheel', wheel)
    }
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
