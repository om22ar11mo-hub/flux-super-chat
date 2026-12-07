import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

/* منطقة الأرشيف المخفية فوق قايمة المحادثات + التحكم في قصص الهيدر.
   - سحبة قصيرة لتحت وإنت في أول القايمة: القصص (اللي في الهيدر) بتتفرد. --pz-s من 0 لـ 1.
   - كمّل السحب: صف الأرشيف بيظهر (سكرول حقيقي) ودايرته بتتملي. --pz-a من 0 لـ 1.
   - سحبة لفوق أو سكرول القايمة لتحت: القصص بتتضم تاني.
   الـ vars بتتكتب على الـ sidebar فالهيدر والقايمة بيقروها، والحركة كلها transform/opacity. */
const CSS = `
.fxz-scroll{overscroll-behavior-y:contain}
.fxz-arch-ic{position:relative;border-radius:50%!important;box-shadow:0 0 0 2.5px var(--glass-brd)}
.fxz-arch-ic::after{content:'';position:absolute;inset:-4px;border-radius:50%;background:conic-gradient(var(--primary) calc(var(--pz-a,1) * 360deg),transparent 0);-webkit-mask:radial-gradient(circle,transparent calc(50% - 1px),#000 calc(50% - 0px));mask:radial-gradient(circle,transparent calc(50% - 1px),#000 calc(50% - 0px));pointer-events:none}
`

const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const STORY_PULL = 64 // مسافة السحب اللي بتفرد القصص (قصيرة)، والأرشيف بياخد طول صفه
// نابض أسرع من نابض الملف الشخصي: بيرجع في حوالي ثلث ثانية وبارتداد خفيف جداً
const K = 520, C = 2 * Math.sqrt(K) * 0.88
const rubber = (d: number) => d <= STORY_PULL ? d : STORY_PULL + 14 * (1 - Math.exp(-(d - STORY_PULL) / 70))

export function PullZone({ scrollRef, children }: { scrollRef: RefObject<HTMLElement | null>; children?: ReactNode }) {
  const zRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = scrollRef.current, z = zRef.current
    if (!c || !z) return
    const host = (c.closest('.conversation-sidebar') as HTMLElement | null) ?? c
    let H = z.offsetHeight
    c.scrollTop = H
    let touching = false, idle = 0, raf = 0, animating = false, vraf = 0
    let sOpen = false, sVal = 0

    const setS = (v: number) => { sVal = v; host.style.setProperty('--pz-s', v.toFixed(3)); host.setAttribute('data-sx', v > 0.5 ? '1' : '0') }
    setS(0)
    // القايمة كلها بتنزل مع إصبعك (transform بس، من غير layout) وبترجع بنابض
    let tyVal = 0
    const setTy = (v: number) => { tyVal = v; c.style.transform = Math.abs(v) < 0.05 ? '' : `translate3d(0,${v.toFixed(2)}px,0)`; c.style.willChange = v ? 'transform' : '' }
    const springs = new Map<string, number>()
    const spring = (name: string, from: number, to: number, v0: number, apply: (x: number) => void, done?: () => void) => {
      const old = springs.get(name); if (old) cancelAnimationFrame(old)
      let x = from, v = v0, last = performance.now()
      const step = (now: number) => {
        let dt = Math.min(0.05, (now - last) / 1000); last = now
        while (dt > 0) { const h = Math.min(dt, 1 / 240); v += (-K * (x - to) - C * v) * h; x += v * h; dt -= h }
        if (Math.abs(x - to) < 0.002 * (Math.abs(to - from) || 1) && Math.abs(v) < 0.05) { springs.delete(name); apply(to); done?.(); return }
        apply(x); springs.set(name, requestAnimationFrame(step))
      }
      springs.set(name, requestAnimationFrame(step))
    }
    const animS = (to: number) => { sOpen = to > 0.5; spring('s', sVal, to, 0, setS) }
    const releaseTy = () => { if (Math.abs(tyVal) > 0.05) spring('ty', tyVal, 0, 0, setTy) }
    const publish = () => {
      vraf = 0
      H = z.offsetHeight
      const y = clamp(c.scrollTop, 0, H)
      host.style.setProperty('--pz-a', (H > 4 ? clamp((H - y) / H) : 0).toFixed(3))
    }
    const queue = () => { if (!vraf) vraf = requestAnimationFrame(publish) }

    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; animating = false }
    const animateTo = (to: number) => {
      stop()
      const from = c.scrollTop, dist = to - from
      if (Math.abs(dist) < 1) return
      const dur = Math.min(280, 150 + Math.abs(dist) * 0.9)
      const t0 = performance.now()
      animating = true
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur)
        c.scrollTop = from + dist * ease(k)
        if (k < 1 && animating) raf = requestAnimationFrame(step); else { raf = 0; animating = false }
      }
      raf = requestAnimationFrame(step)
    }
    // الأرشيف: إما مخفي (H) أو ظاهر (0)، وبيحتاج سحبة أكتر من نص صفه عشان يتثبّت ظاهر
    const settle = () => {
      if (touching || animating) return
      H = z.offsetHeight
      if (H < 4) return
      const y = c.scrollTop
      if (y < 1 || y > H - 1) return
      animateTo(y < H * 0.5 ? 0 : H)
    }
    // "في أول القايمة" = واقف بالظبط عند وقفة الأرشيف المخفي. لو نزلت في القايمة، السحب لتحت لازم يسكرول عادي
    const atTop = () => Math.abs(c.scrollTop - z.offsetHeight) <= 3

    // ---- لمس ----
    let g: { x0: number; y0: number; mode: 'idle' | 'pull' | 'no' } | null = null
    let lastD = 0
    const ts = (e: TouchEvent) => {
      touching = true; stop(); window.clearTimeout(idle)
      const t = e.touches[0]
      g = e.touches.length === 1 && t ? { x0: t.clientX, y0: t.clientY, mode: !sOpen && atTop() ? 'idle' : 'no' } : null
      lastD = 0
    }
    const tm = (e: TouchEvent) => {
      if (!g) return
      const t = e.touches[0]; if (!t) return
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0
      if (sOpen) { if (dy < -26 && c.scrollTop <= z.offsetHeight + 10) animS(0); return }
      if (g.mode === 'no') return
      if (g.mode === 'idle') {
        if (dy > 8 && Math.abs(dx) < dy) g.mode = 'pull'
        else { if (dy < -8 || Math.abs(dx) > 10) g.mode = 'no'; return }
      }
      if (e.cancelable) e.preventDefault()
      const d = Math.max(0, dy - 8)
      lastD = d
      for (const n of ['s', 'ty']) { const id = springs.get(n); if (id) { cancelAnimationFrame(id); springs.delete(n) } }
      setS(clamp(d / STORY_PULL))
      const extra = Math.max(0, d - STORY_PULL)
      if (z.offsetHeight > 0) { c.scrollTop = Math.max(0, z.offsetHeight - extra * 0.85); setTy(Math.min(d, STORY_PULL)) } // بعد ما القصص تتفرد، الأرشيف بيظهر بسكرول حقيقي
      else setTy(rubber(d))
    }
    const up = () => {
      touching = false
      if (g?.mode === 'pull') { animS(lastD > STORY_PULL * 0.5 ? 1 : 0); releaseTy() }
      g = null
      window.clearTimeout(idle); idle = window.setTimeout(settle, 140)
    }
    // ماوس/تراكباد: لفة لفوق وإنت في الأول بتفرد القصص
    const wheel = (e: WheelEvent) => {
      stop(); window.clearTimeout(idle)
      if (e.deltaY < -20 && !sOpen && atTop()) { if (e.cancelable) e.preventDefault(); animS(1) }
      idle = window.setTimeout(settle, 160)
    }
    const onScroll = () => {
      queue()
      if (sOpen && c.scrollTop > z.offsetHeight + 40) animS(0) // سكرول القايمة لتحت بيضم القصص
      if (animating) return
      window.clearTimeout(idle); idle = window.setTimeout(settle, 110)
    }
    c.addEventListener('scroll', onScroll, { passive: true })
    c.addEventListener('touchstart', ts, { passive: true })
    c.addEventListener('touchmove', tm, { passive: false })
    c.addEventListener('touchend', up, { passive: true })
    c.addEventListener('touchcancel', up, { passive: true })
    c.addEventListener('wheel', wheel, { passive: false })
    publish()

    const ro = new ResizeObserver(() => {
      const h = z.offsetHeight
      if (Math.abs(c.scrollTop - H) < 2) c.scrollTop = h // لو إنت مستقر عند الأول، سيب الأرشيف مخفي
      H = h
      queue()
    })
    ro.observe(z)
    return () => {
      ro.disconnect(); stop(); window.clearTimeout(idle); cancelAnimationFrame(vraf); springs.forEach(id => cancelAnimationFrame(id)); c.style.transform = ''; c.style.willChange = ''
      c.removeEventListener('scroll', onScroll); c.removeEventListener('touchstart', ts); c.removeEventListener('touchmove', tm)
      c.removeEventListener('touchend', up); c.removeEventListener('touchcancel', up); c.removeEventListener('wheel', wheel)
      host.style.removeProperty('--pz-s'); host.style.removeProperty('--pz-a'); host.removeAttribute('data-sx')
    }
  }, [scrollRef])
  return <><style>{CSS}</style><div className="fxz" ref={zRef}>{children}</div></>
}
