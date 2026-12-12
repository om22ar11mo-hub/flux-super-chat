import { useEffect, useRef, type ReactNode, type RefObject } from 'react'

/* سحبة واحدة متصلة زي تليجرام (فيديو + صور المستخدم)، بالترتيب:
   1) البحث بينزل (0 إلى SEARCH_H). لو سبت قبل القصص بيرجع يتخبّى.
   2) القصص بتتفرد في الهيدر (لحد SEARCH_H + STORIES_H) وبتفضل مفتوحة.
   3) كمّل: شريط "اسحب لعرض الأرشيف" وبعدين "أفلت لرؤية الأرشيف". لو سبت وهو جاهز صف الأرشيف بيتثبّت.
   كل حاجة بتتحكم فيها قيمة واحدة R (بكسل) وبتتحول لمتغيرات على الـ sidebar:
   --pz-s1 البحث و --pz-s2 القصص و --pz-s3 الأرشيف (0 إلى 1)، و --ah ارتفاع صف الأرشيف.
   مفيش أي اعتماد على موضع السكرول (ده كان سبب إن السحبة بتعلق): "أول القايمة" = scrollTop صفر. */
export const SEARCH_H = 48
export const STORIES_H = 104
const RS = SEARCH_H + STORIES_H // الحالة "القصص مفتوحة"

const CSS = `
.fxz-scroll{overscroll-behavior-y:contain}
.fxz{height:calc(var(--pz-s3,0) * var(--ah,0px));overflow:hidden}
.fxz-search{overflow:hidden;height:calc(var(--pz-s1,0) * var(--sf-h,48px));opacity:var(--pz-s1,0);contain:layout paint}
.fxz-search[data-force="1"]{height:var(--sf-h,48px)!important;opacity:1!important;transition:height .2s ease}
.fxz-search .search-field{transform:translate3d(0,calc((1 - var(--pz-s1,0)) * -14px),0)}
.fxz-arch-wrap{position:relative;display:flow-root}
.fxz-arch-ic{border-radius:50%!important;background:var(--primary)!important;color:var(--primary-foreground,#fff)!important}
.fxz-bar{position:absolute;inset:0;z-index:2;display:flex;align-items:center;gap:12px;padding:0 18px;color:var(--foreground);font-weight:700;font-size:14.5px;pointer-events:none;opacity:0;background:var(--secondary);transition:background .16s,color .16s}
.conversation-sidebar[data-bar="1"] .fxz-bar{opacity:1}
.fxz-bar i{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--foreground) 85%,transparent);color:var(--background);transform:rotate(calc(var(--pz-s3,0) * 180deg));transition:background .16s}
.fxz-bar span{flex:1;text-align:center}
.fxz-bar .t-rel{display:none}
.conversation-sidebar[data-ready="1"] .fxz-bar{background:var(--primary);color:#fff}
.conversation-sidebar[data-ready="1"] .fxz-bar i{background:rgba(255,255,255,.3);color:#fff}
.conversation-sidebar[data-ready="1"] .fxz-bar .t-rel{display:inline}
.conversation-sidebar[data-ready="1"] .fxz-bar .t-pull{display:none}
`

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const K = 460, C = 2 * Math.sqrt(K) * 0.86 // نابض سريع بارتداد خفيف جداً

export function PullZone({ scrollRef, children }: { scrollRef: RefObject<HTMLElement | null>; children?: ReactNode }) {
  const zRef = useRef<HTMLDivElement>(null)
  // useEffect مش useLayoutEffect: الحاوية (الأب) بتتربط بعد الأبناء، فوقت layout effect بتبقى لسه null والكود كان بيطلع من غير ما يشتغل (ده كان السبب الأساسي في إن السحبة ما بتشتغلش أول ما الشاشة تفتح)
  useEffect(() => {
    const c = scrollRef.current, z = zRef.current
    if (!c || !z) return
    const host = (c.closest('.conversation-sidebar') as HTMLElement | null) ?? c
    // IMPORTANT for smoothness: a CSS variable changed on `host` makes the browser re-calculate the style of EVERY chat row
    // under it, 60 times a second (that was the slow, jumpy pull). So the animated variables are written only on the header
    // (search + stories) and on the archive row, which are the only places that read them.
    const top = (host.querySelector('.sidebar-header') as HTMLElement | null) ?? host
    let R = 0, AH = 0, archKept = false, pulling = false
    let rraf = 0
    const put = (() => {
      const last = new Map<string, string>()
      return (el: HTMLElement, k: string, v: string) => { const key = (el === z ? 'z' : 't') + k; if (last.get(key) === v) return; last.set(key, v); el.style.setProperty(k, v) }
    })()
    const putAttr = (() => {
      const last = new Map<string, string>()
      return (k: string, v: string) => { if (last.get(k) === v) return; last.set(k, v); host.setAttribute(k, v) }
    })()

    const measure = () => {
      const kid = z.firstElementChild as HTMLElement | null
      AH = kid ? kid.offsetHeight : 0
      put(z, '--ah', `${AH}px`)
    }
    const maxR = () => RS + AH
    const setR = (r: number) => {
      R = clamp(r, 0, maxR() + 14)
      const s3 = AH > 0 ? clamp((R - RS) / AH) : 0
      put(top, '--pz-s1', clamp(R / SEARCH_H).toFixed(3))
      put(top, '--pz-s2', clamp((R - SEARCH_H) / STORIES_H).toFixed(3))
      put(z, '--pz-s3', s3.toFixed(3))
      putAttr('data-sx', R > SEARCH_H + STORIES_H * 0.5 ? '1' : '0')
      putAttr('data-bar', s3 > 0.001 && !archKept ? '1' : '0')
      putAttr('data-ready', AH > 0 && pulling && R >= RS + AH * 0.9 ? '1' : '0')
    }
    put(top, '--sf-h', `${SEARCH_H}px`)
    put(top, '--sr-h', `${STORIES_H}px`)
    measure(); setR(0)

    const stopSpring = () => { if (rraf) cancelAnimationFrame(rraf); rraf = 0 }
    const springR = (to: number, v0 = 0) => {
      stopSpring()
      let x = R, v = v0, last = performance.now()
      const step = (now: number) => {
        let dt = Math.min(0.05, (now - last) / 1000); last = now
        while (dt > 0) { const h = Math.min(dt, 1 / 240); v += (-K * (x - to) - C * v) * h; x += v * h; dt -= h }
        if (Math.abs(x - to) < 0.4 && Math.abs(v) < 8) { setR(to); rraf = 0; return }
        setR(x); rraf = requestAnimationFrame(step)
      }
      rraf = requestAnimationFrame(step)
    }
    const collapse = () => { archKept = false; springR(0) }
    // أقرب وضع مستقر: 0 / القصص مفتوحة / الأرشيف متثبّت. بنستخدمه كشبكة أمان عشان الحركة ما تقفش في النص أبداً
    const settleNearest = (vy = 0) => {
      let target: number
      if (AH > 0 && R >= RS + AH * 0.9) { archKept = true; target = maxR() }
      else if (archKept && R > RS + 2) target = maxR()
      else { archKept = false; target = R > SEARCH_H + STORIES_H * 0.4 || vy > 1.1 ? RS : 0 }
      pulling = false
      if (Math.abs(R - target) < 0.5 && !rraf) { setR(target); return }
      springR(target, vy * 400)
    }

    const atTop = () => c.scrollTop <= 1

    // ---- لمس: الـ listeners بتتحط على العنصر اللي اتلمس نفسه، فحتى لو اتعاد رسمه وطلع من الـ DOM رفع الإصبع بيوصل ----
    let g: { x0: number; y0: number; R0: number; mode: 'idle' | 'pull' | 'no'; tgt: EventTarget | null } | null = null
    let lastY = 0, lastT = 0, vy = 0
    const detach = () => {
      if (!g?.tgt) return
      g.tgt.removeEventListener('touchend', te as EventListener)
      g.tgt.removeEventListener('touchcancel', te as EventListener)
    }
    const finish = () => {
      const was = g?.mode
      detach(); g = null
      if (was === 'pull') settleNearest(vy)
      else { pulling = false; if (!rraf && ![0, RS, maxR()].some(v => Math.abs(R - v) < 0.5)) settleNearest(); else if (!rraf) setR(R) }
    }
    const ts = (e: TouchEvent) => {
      if (g) finish() // لمسة قديمة ما خلصتش: أنهيها الأول
      const t = e.touches[0]
      measure()
      g = { x0: t?.clientX ?? 0, y0: t?.clientY ?? 0, R0: R, mode: e.touches.length === 1 && atTop() ? 'idle' : 'no', tgt: e.target }
      vy = 0; lastY = t?.clientY ?? 0; lastT = performance.now()
      g.tgt?.addEventListener('touchend', te as EventListener, { passive: true })
      g.tgt?.addEventListener('touchcancel', te as EventListener, { passive: true })
    }
    const tm = (e: TouchEvent) => {
      if (!g) return
      const t = e.touches[0]; if (!t) return
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0
      if (g.mode === 'no') { if (R > 0.5 && dy < -26 && atTop()) { g.mode = 'no'; collapse() } return }
      if (g.mode === 'idle') {
        if (Math.abs(dx) > Math.abs(dy) * 1.2 && Math.abs(dx) > 5) { g.mode = 'no'; return }
        if (dy < -4) { if (R > 0.5) collapse(); g.mode = 'no'; return }
        if (dy < 1) return
        if (g.R0 >= maxR() - 0.5) { g.mode = 'no'; return } // مفيش حاجة تانية تتفتح
        g.mode = 'pull'; pulling = true; stopSpring(); g.R0 = R // بنمسك السحبة من أول بكسل لتحت
      }
      if (e.cancelable) e.preventDefault()
      const now = performance.now()
      if (now - lastT >= 6) { vy = 0.7 * vy + 0.3 * ((t.clientY - lastY) / (now - lastT)); lastY = t.clientY; lastT = now } // px/ms، بنتجاهل أحداث متلاصقة
      const over = g.R0 + Math.max(0, dy - 1)
      setR(over > maxR() ? maxR() + 14 * (1 - Math.exp(-(over - maxR()) / 60)) : over)
    }
    const te = () => finish()
    host.addEventListener('touchstart', ts, { passive: true })
    host.addEventListener('touchmove', tm, { passive: false }) // ثابت من أول ما الشاشة تفتح: عشان المتصفح يسمح بمنع السكرول/الريفريش
    host.addEventListener('touchend', te, { passive: true })
    host.addEventListener('touchcancel', te, { passive: true })

    // ماوس/تراكباد: لفة لفوق وإنت في الأول بتفتح القصص
    const wheel = (e: WheelEvent) => { if (e.deltaY < -20 && R < RS - 1 && atTop()) { if (e.cancelable) e.preventDefault(); springR(RS) } }
    // سكرول القايمة لتحت بيقفل كله (زي تليجرام)
    const onScroll = () => { if (R > 0.5 && c.scrollTop > 40 && !g) collapse() }
    c.addEventListener('scroll', onScroll, { passive: true })
    c.addEventListener('wheel', wheel, { passive: false })
    const ro = new ResizeObserver(() => { measure(); setR(R) })
    ro.observe(z)
    if (z.firstElementChild) ro.observe(z.firstElementChild)
    return () => {
      ro.disconnect(); stopSpring(); detach()
      c.removeEventListener('scroll', onScroll); c.removeEventListener('wheel', wheel); host.removeEventListener('touchstart', ts)
      host.removeEventListener('touchmove', tm); host.removeEventListener('touchend', te); host.removeEventListener('touchcancel', te)
      for (const k of ['--pz-s1', '--pz-s2', '--sf-h', '--sr-h']) top.style.removeProperty(k)
      for (const k of ['--pz-s3', '--ah']) z.style.removeProperty(k)
      for (const k of ['data-sx', 'data-bar', 'data-ready']) host.removeAttribute(k)
    }
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
