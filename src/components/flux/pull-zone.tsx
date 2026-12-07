import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

/* سحبة واحدة متصلة زي تليجرام، بالترتيب:
   1) البحث بينزل (0 إلى D1). لو سبت إصبعك قبل القصص بيرجع يتخبّى.
   2) القصص بتتفرد في الهيدر (D1 إلى D1+D2) وبتفضل مفتوحة.
   3) كمّل السحب: شريط "اسحب لعرض الأرشيف" وبعدها "أفلت لرؤية الأرشيف" (سكرول حقيقي).
   الهيدر والقايمة بينزلوا مع إصبعك فعلاً (ارتفاع الهيدر بيتغير)، والرجوع بنابض سريع.
   المتغيرات بتتكتب على الـ sidebar: --pz-s1 (البحث) و --pz-s2 (القصص) و --pz-a (الأرشيف) 0 إلى 1. */
export const SEARCH_H = 48 // ارتفاع صف البحث
export const STORIES_H = 96 // ارتفاع صف القصص

const CSS = `
.fxz-scroll{overscroll-behavior-y:contain}
.fxz-search{overflow:hidden;height:calc(var(--pz-s1,1) * var(--sf-h,48px));opacity:var(--pz-s1,1);contain:layout paint}
.fxz-search[data-force="1"]{height:var(--sf-h,48px)!important;opacity:1!important;transition:height .2s ease}
.fxz-search .search-field{transform:translate3d(0,calc((1 - var(--pz-s1,1)) * -14px),0)}
.fxz-arch-wrap{position:relative}
.fxz-arch-ic{position:relative;border-radius:50%!important;box-shadow:0 0 0 2.5px var(--glass-brd)}
.fxz-bar{position:absolute;inset:0;z-index:2;display:flex;align-items:center;gap:12px;padding:0 18px;border-radius:18px;color:#fff;font-weight:700;font-size:14px;pointer-events:none;opacity:0;background:color-mix(in srgb,var(--primary) calc(var(--pz-a,0) * 100%),var(--secondary))}
.conversation-sidebar[data-pull="1"] .fxz-bar{opacity:min(1,calc(var(--pz-a,0) * 2.2))}
.fxz-bar i{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.25);transform:rotate(calc(var(--pz-a,0) * 180deg))}
.fxz-bar .t-rel{display:none}
.conversation-sidebar[data-ready="1"] .fxz-bar .t-rel{display:inline}
.conversation-sidebar[data-ready="1"] .fxz-bar .t-pull{display:none}
`

const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const RMAX = SEARCH_H + STORIES_H
const K = 460, C = 2 * Math.sqrt(K) * 0.86 // نابض سريع بارتداد خفيف جداً

export function PullZone({ scrollRef, children }: { scrollRef: RefObject<HTMLElement | null>; children?: ReactNode }) {
  const zRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = scrollRef.current, z = zRef.current
    if (!c || !z) return
    const host = (c.closest('.conversation-sidebar') as HTMLElement | null) ?? c
    let H = z.offsetHeight
    c.scrollTop = H
    let touching = false, idle = 0, raf = 0, animating = false, vraf = 0, rraf = 0
    let R = 0, open = false

    host.style.setProperty('--sf-h', `${SEARCH_H}px`)
    host.style.setProperty('--sr-h', `${STORIES_H}px`)
    const setR = (r: number) => {
      R = r
      host.style.setProperty('--pz-s1', clamp(r / SEARCH_H).toFixed(3))
      host.style.setProperty('--pz-s2', clamp((r - SEARCH_H) / STORIES_H).toFixed(3))
      host.setAttribute('data-sx', r > SEARCH_H + STORIES_H * 0.5 ? '1' : '0')
    }
    setR(0)
    const springR = (to: number, v0 = 0) => {
      cancelAnimationFrame(rraf)
      open = to > SEARCH_H + 1
      let x = R, v = v0, last = performance.now()
      const step = (now: number) => {
        let dt = Math.min(0.05, (now - last) / 1000); last = now
        while (dt > 0) { const h = Math.min(dt, 1 / 240); v += (-K * (x - to) - C * v) * h; x += v * h; dt -= h }
        if (Math.abs(x - to) < 0.4 && Math.abs(v) < 8) { setR(to); rraf = 0; return }
        setR(x); rraf = requestAnimationFrame(step)
      }
      rraf = requestAnimationFrame(step)
    }

    const publish = () => {
      vraf = 0
      H = z.offsetHeight
      const y = clamp(c.scrollTop, 0, H)
      const a = H > 4 ? clamp((H - y) / H) : 0
      host.style.setProperty('--pz-a', a.toFixed(3))
      host.setAttribute('data-ready', a > 0.85 ? '1' : '0')
    }
    const queue = () => { if (!vraf) vraf = requestAnimationFrame(publish) }

    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; animating = false }
    const animateTo = (to: number) => {
      stop()
      const from = c.scrollTop, dist = to - from
      if (Math.abs(dist) < 1) return
      const dur = Math.min(260, 140 + Math.abs(dist) * 0.9)
      const t0 = performance.now()
      animating = true
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur)
        c.scrollTop = from + dist * ease(k)
        if (k < 1 && animating) raf = requestAnimationFrame(step); else { raf = 0; animating = false }
      }
      raf = requestAnimationFrame(step)
    }
    // الأرشيف بيتثبّت ظاهر بس لو السحبة وصلت لحالة "أفلت لرؤية الأرشيف"، غير كده بيرجع يتخبّى
    const settle = () => {
      if (touching || animating) return
      H = z.offsetHeight
      if (H < 4) return
      const y = c.scrollTop
      if (y < 1 || y > H - 1) return
      animateTo(y < H * 0.15 ? 0 : H)
    }
    // "في أول القايمة" بتسامح بسيط عشان العدّاد ما يفوتش السحبة (ده كان سبب إن الحركة ساعات ما بتشتغلش)
    const atTop = () => c.scrollTop >= z.offsetHeight - 3 && c.scrollTop <= z.offsetHeight + 8

    // ---- لمس (على الـ sidebar كله: الهيدر والقايمة) ----
    let g: { x0: number; y0: number; mode: 'idle' | 'pull' | 'no' } | null = null
    let lastD = 0, lastY = 0, lastT = 0, vy = 0
    const ts = (e: TouchEvent) => {
      const t = e.touches[0]
      touching = true; stop(); window.clearTimeout(idle)
      g = e.touches.length === 1 && t ? { x0: t.clientX, y0: t.clientY, mode: !open && atTop() ? 'idle' : 'no' } : null
      lastD = 0; vy = 0; lastY = t?.clientY ?? 0; lastT = performance.now()
      if (g?.mode === 'idle') cancelAnimationFrame(rraf)
    }
    const tm = (e: TouchEvent) => {
      if (!g) return
      const t = e.touches[0]; if (!t) return
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0
      if (open) { if (dy < -26 && c.scrollTop <= z.offsetHeight + 10) springR(0); return }
      if (g.mode === 'no') return
      if (g.mode === 'idle') {
        if (Math.abs(dx) > Math.abs(dy) * 1.2 && Math.abs(dx) > 5) { g.mode = 'no'; return }
        if (dy < -4) { g.mode = 'no'; return }
        if (dy < 1) return
        g.mode = 'pull' // بنمسك السحبة من أول بكسل لتحت، عشان المتصفح ما يلحقش يبدأ سكرول/ريفريش
      }
      if (e.cancelable) e.preventDefault()
      const now = performance.now()
      // السرعة: بنتجاهل أحداث وصلت ورا بعض أقل من 6ms (أندرويد بيجمّعها) عشان ما تطلعش سرعة وهمية
      if (now - lastT >= 6) { vy = 0.7 * vy + 0.3 * ((t.clientY - lastY) / (now - lastT)); lastY = t.clientY; lastT = now } // px/ms
      const d = Math.max(0, dy - 1)
      lastD = d
      setR(Math.min(d, RMAX + 12))
      const Hn = z.offsetHeight
      if (Hn > 0) c.scrollTop = Math.max(0, Hn - Math.max(0, d - RMAX) * 0.9) // بعد القصص: الأرشيف
      queue()
    }
    const up = () => {
      touching = false
      if (g?.mode === 'pull') {
        const target = R > SEARCH_H + STORIES_H * 0.4 || vy > 1.1 ? RMAX : 0
        springR(target, vy * 1000 * 0.4)
      }
      g = null
      window.clearTimeout(idle); idle = window.setTimeout(settle, 120)
    }
    // ماوس/تراكباد: لفة لفوق وإنت في الأول بتفتح القصص والبحث
    const wheel = (e: WheelEvent) => {
      stop(); window.clearTimeout(idle)
      if (e.deltaY < -20 && !open && atTop()) { if (e.cancelable) e.preventDefault(); springR(RMAX) }
      idle = window.setTimeout(settle, 160)
    }
    const onScroll = () => {
      queue()
      if (open && c.scrollTop > z.offsetHeight + 40) springR(0) // سكرول القايمة لتحت بيقفل كله
      if (animating) return
      window.clearTimeout(idle); idle = window.setTimeout(settle, 110)
    }
    // علامة "بيتسحب" عشان شريط الأرشيف يظهر بس وقت السحب
    const pullFlag = () => host.setAttribute('data-pull', touching && c.scrollTop < z.offsetHeight - 1 ? '1' : '0')
    const flag = () => { pullFlag(); queue() }
    c.addEventListener('scroll', onScroll, { passive: true })
    c.addEventListener('scroll', flag, { passive: true })
    host.addEventListener('touchstart', ts, { passive: true })
    host.addEventListener('touchmove', tm, { passive: false })
    host.addEventListener('touchend', up, { passive: true })
    host.addEventListener('touchcancel', up, { passive: true })
    host.addEventListener('touchend', pullFlag, { passive: true })
    c.addEventListener('wheel', wheel, { passive: false })
    publish()

    const ro = new ResizeObserver(() => {
      const h = z.offsetHeight
      if (Math.abs(c.scrollTop - H) < 3) c.scrollTop = h // لو إنت مستقر في الأول، سيب الأرشيف مخفي
      H = h
      queue()
    })
    ro.observe(z)
    return () => {
      ro.disconnect(); stop(); window.clearTimeout(idle); cancelAnimationFrame(vraf); cancelAnimationFrame(rraf)
      c.removeEventListener('scroll', onScroll); c.removeEventListener('scroll', flag); c.removeEventListener('wheel', wheel)
      host.removeEventListener('touchstart', ts); host.removeEventListener('touchmove', tm); host.removeEventListener('touchend', up)
      host.removeEventListener('touchcancel', up); host.removeEventListener('touchend', pullFlag)
      for (const k of ['--pz-s1', '--pz-s2', '--pz-a', '--sf-h', '--sr-h']) host.style.removeProperty(k)
      for (const k of ['data-sx', 'data-pull', 'data-ready']) host.removeAttribute(k)
    }
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
