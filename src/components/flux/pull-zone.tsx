import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

/* منطقة مخفية فوق قايمة المحادثات (الأرشيف ثم القصص).
   هي جزء من محتوى السكرول نفسه، والقايمة بتبدأ تحتها، فالسحب لتحت بيظهرها بسكرول المتصفح الطبيعي
   (بنفس سلاسته وقصوره الذاتي)، وبتثبت عند أقرب نقطة. القصص بتظهر الأول وبعدها الأرشيف. */
const CSS = `
.fxz-scroll{scroll-snap-type:y proximity;overscroll-behavior-y:contain}
.fxz>*{scroll-snap-align:start}
.fxz+*{scroll-snap-align:start}
`

export function PullZone({ scrollRef, children }: { scrollRef: RefObject<HTMLElement | null>; children: ReactNode }) {
  const zRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = scrollRef.current, z = zRef.current
    if (!c || !z) return
    let prev = z.offsetHeight
    c.scrollTop = prev
    const ro = new ResizeObserver(() => {
      const h = z.offsetHeight
      // لو إنت مستقر عند أول القايمة (المنطقة مخفية) خليها مخفية بعد ما حجمها يتغير
      if (Math.abs(c.scrollTop - prev) < 2) c.scrollTop = h
      prev = h
    })
    ro.observe(z)
    return () => ro.disconnect()
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
