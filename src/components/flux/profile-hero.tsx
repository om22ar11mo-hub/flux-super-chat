import { useEffect, useRef, type ReactNode } from 'react'
import { Camera } from 'lucide-react'
import { Avatar } from './primitives'

/* رأس الملف الشخصي.
   - أول ما الصفحة تفتح: الصورة بتنزل كقطرة.
   - مع السكرول لفوق: الصورة بتتمطّط وتنضم كقطرة زجاجية وتختفي ناحية الأعلى.
   - السحب لتحت من أي مكان في الصفحة (حتى من القايمة) وإنت في أولها: الصورة بتكبر لمربع.
   الحركة كلها transform (GPU) بنابض فيزيائي، ومفيش margin ولا تغيير أبعاد وقت السحب. كل الحركة بتتكتب مباشرة على العناصر (من غير ما React يعيد الرسم) عشان تفضل سلسة. */

const CSS = `
.fxp-hero{display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:6px}
.fxp-wrap{--p:0;--ty:0px;--sx:1;--sy:1;--op:1;--nn:0;position:relative;width:96px;transform:translate3d(0,var(--ty),0) scale(var(--sx),var(--sy));transform-origin:50% 0;opacity:var(--op);will-change:transform,opacity;backface-visibility:hidden}
.fxp-drop{position:relative;width:96px;height:96px;animation:fxpDrop .75s cubic-bezier(.2,.9,.25,1.15) both}
.fxp-box{position:absolute;top:0;left:50%;overflow:hidden;border:0;padding:0;background:transparent;display:block;width:96px;height:96px;margin-left:-48px;border-radius:48px;transform-origin:50% 0;will-change:transform;box-shadow:var(--shadow),inset 0 0 0 1px rgba(255,255,255,.22);-webkit-tap-highlight-color:transparent;outline:0;background:#000;isolation:isolate}
.fxp-box:focus,.fxp-box:focus-visible{outline:0}
.fxp-box .flux-avatar{display:block;width:100%!important;height:100%!important;border-radius:inherit!important;font-size:calc(var(--s,96) * .4px)!important;border:0!important;box-shadow:none!important;outline:0!important}
.fxp-box .flux-avatar:has(img){background:#000!important}
.fxp-box .flux-avatar img{width:100%;height:100%;object-fit:cover}
.fxp-box::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(120% 90% at 28% 10%,rgba(255,255,255,.5),transparent 58%),linear-gradient(to top,rgba(255,255,255,.2),transparent 40%);opacity:calc(.32 + var(--p) * .68)}
.fxp-neck{position:absolute;left:50%;bottom:90%;width:70%;height:90px;transform:translateX(-50%) scaleY(var(--nn,0));transform-origin:50% 100%;clip-path:polygon(38% 0,62% 0,100% 100%,0 100%);background:var(--fxp-bg,none) center/cover,linear-gradient(to top,color-mix(in srgb,var(--foreground) 30%,transparent),transparent);opacity:calc(var(--p) * 1.5);pointer-events:none}
.fxp-cam{position:absolute;bottom:2px;inset-inline-end:2px;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--prim-bg);color:var(--prim-fg);border:2px solid var(--background);transition:opacity .2s,transform .2s}
.fxp-wrap[data-open="1"] .fxp-cam,.fxp-wrap[data-drag="1"] .fxp-cam{opacity:0;pointer-events:none;transform:scale(.6)}
@keyframes fxpDrop{0%{transform:translateY(-34px) scale(.5,.85);opacity:0}55%{transform:translateY(5px) scale(1.07,.94);opacity:1}100%{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.fxp-drop{animation:none}}
`
const clampN = (v: number) => Math.min(1, Math.max(0, v))
const SIZE = 96

export function ProfileHero({ name, src, onPick, label, children }: { name: string; src?: string | null | undefined; onPick: () => void; label: string; children?: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLButtonElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)
  const ctl = useRef<{ close: () => void; isOpen: () => boolean } | null>(null)

  useEffect(() => {
    const wrap = wrapRef.current, box = boxRef.current, drop = dropRef.current
    const hero = wrap?.closest('.fxp-hero') as HTMLElement | null
    if (!wrap || !box || !drop || !hero) return
    let mode: 'closed' | 'open' | 'busy' = 'closed'
    const html = document.documentElement
    const prevOverscroll = html.style.overscrollBehaviorY
    html.style.overscrollBehaviorY = 'contain'
    const W = () => Math.min(window.innerWidth - 28, 420)
    let T0 = 0
    const measure = () => { T0 = hero.getBoundingClientRect().top + window.scrollY + 6 }
    measure()
    const onResize = () => { measure(); if (mode === 'busy') return; sizeBox(); if (mode === 'open') restOpen(); else restClosed() }
    window.addEventListener('resize', onResize)
    let closingUntil = 0
    const timers: number[] = []
    const later = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)) }

    // الصورة بترسم دايماً بالحجم الكبير (W) وبتتصغّر بالـ transform: كده بتفضل نضيفة وحادة بدل ما تتكبّر من 96px
    let bw = 0
    const sizeBox = () => {
      bw = W()
      box.style.width = box.style.height = `${bw}px`; box.style.marginLeft = `${-bw / 2}px`; box.style.setProperty('--s', String(bw))
    }
    sizeBox()
    const bsAt = (t: number) => SIZE / bw + t * (1 - SIZE / bw)
    const restClosed = () => { box.style.transform = `scale(${bsAt(0)})`; box.style.borderRadius = `${bw / 2}px`; drop.style.height = '' }
    const restOpen = () => { box.style.transform = 'scale(1)'; box.style.borderRadius = '30px'; drop.style.height = `${bw}px` }
    restClosed()
    const setOpenAttr = (v: boolean) => wrap.setAttribute('data-open', v ? '1' : '0')

    // كل اللي تحت الصورة (الاسم والقايمة) بينزل بـ transform بس، من غير أي margin ولا إعادة حساب للصفحة
    let pushed: HTMLElement[] = []
    const collect = () => {
      const list: HTMLElement[] = []
      for (let n = wrap.nextElementSibling; n; n = n.nextElementSibling) if (n instanceof HTMLElement) list.push(n)
      for (let n = hero.nextElementSibling; n; n = n.nextElementSibling) if (n instanceof HTMLElement && n.tagName !== 'STYLE') list.push(n)
      pushed = list
    }
    const setPush = (px: number) => {
      const v = Math.abs(px) < 0.05 ? '' : `translate3d(0,${px.toFixed(2)}px,0)`
      for (const el of pushed) { el.style.transform = v; el.style.willChange = v ? 'transform' : '' }
    }

    // ---- فيزياء: t = 0 دايرة صغيرة، t = 1 مربع كبير ----
    const render = (t: number) => {
      const bs = bsAt(t)
      box.style.transform = `scale(${bs.toFixed(4)})`
      setPush(bw * bs - SIZE)
      const tt = clampN(t)
      box.style.borderRadius = `${((48 * (1 - tt) + 30 * tt) / bs).toFixed(1)}px`
    }
    let sraf = 0
    const stopSpring = () => { if (sraf) cancelAnimationFrame(sraf); sraf = 0 }
    // نابض بتخميد خفيف: بيعدّي الهدف شوية ويرجع زي تليجرام
    const spring = (from: number, to: number, v0: number, done: () => void) => {
      stopSpring()
      let x = from, v = v0, last = performance.now()
      const K = 190, C = 2 * Math.sqrt(K) * 0.78
      const step = (now: number) => {
        let dt = Math.min(0.05, (now - last) / 1000); last = now
        while (dt > 0) { const h = Math.min(dt, 1 / 240); v += (-K * (x - to) - C * v) * h; x += v * h; dt -= h }
        render(x)
        if (Math.abs(x - to) < 0.0015 && Math.abs(v) < 0.02) { sraf = 0; render(to); done(); return }
        sraf = requestAnimationFrame(step)
      }
      sraf = requestAnimationFrame(step)
    }
    const reset = () => { setPush(0); pushed = [] }

    let curT = 0
    const cancelDrag = (vel: number) => {
      mode = 'busy'
      spring(curT, 0, vel, () => { reset(); restClosed(); mode = 'closed' })
    }
    const commitOpen = (vel: number) => {
      mode = 'busy'; setOpenAttr(true)
      spring(curT, 1, vel, () => {
        // نفس الشكل بالظبط لكن بحجم حقيقي (مرة واحدة بس في الآخر)، من غير أي قفزة
        reset(); restOpen(); mode = 'open'
      })
    }
    const closeAnimated = () => {
      if (mode !== 'open') return
      mode = 'busy'; closingUntil = performance.now() + 700
      collect()
      drop.style.height = ''; render(1)
      spring(1, 0, 0, () => { reset(); restClosed(); setOpenAttr(false); mode = 'closed'; onScroll() })
    }
    ctl.current = { close: closeAnimated, isOpen: () => mode === 'open' }

    // ---- السكرول لفوق: تمطّط وانضمام كقطرة زجاجية ----
    let raf = 0, last = -1
    const frame = () => {
      raf = 0
      const y = Math.max(0, window.scrollY)
      if (y > 40 && mode === 'open') { closeAnimated(); return }
      const p = mode !== 'closed' || performance.now() < closingUntil ? 0 : Math.min(1, y / 200)
      if (Math.abs(p - last) < 0.002 && p !== 0) return
      last = p
      // الصورة بتطلع لحافة الشاشة العلوية وتتحوّل لقطرة مغبشة وبعدين تختفي (زي تليجرام)
      const e = p * p * (3 - 2 * p)
      const bell = Math.sin(p * Math.PI)
      const sc = 1 - 0.74 * e
      const fade = clampN((p - 0.82) / 0.18)
      wrap.style.setProperty('--p', p.toFixed(3))
      wrap.style.setProperty('--ty', `${(mode === 'closed' ? y - e * (T0 + 16) : 0).toFixed(1)}px`)
      wrap.style.setProperty('--sx', (sc * (1 - 0.32 * bell)).toFixed(3))
      wrap.style.setProperty('--sy', (sc * (1 + 0.55 * bell)).toFixed(3))
      wrap.style.setProperty('--op', (1 - fade * fade * (3 - 2 * fade)).toFixed(3))
      wrap.style.setProperty('--nn', bell.toFixed(3))
    }
    function onScroll() { if (!raf) raf = requestAnimationFrame(frame) }
    window.addEventListener('scroll', onScroll, { passive: true })

    // ---- اللمس: السحب لتحت من أي مكان وإنت في أول الصفحة ----
    const RANGE = 170
    // مقاومة مطاطية: أول 170px بتتبع إصبعك، وبعدها بتتقاوم وبتقف عند حد صغير
    const rubber = (d: number) => d <= RANGE ? d : RANGE + 10 * (1 - Math.exp(-(d - RANGE) / 60))
    let startY: number | null = null, drag = 0, lastY = 0, lastTs = 0, vel = 0
    const blocked = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,textarea,select,[role="dialog"],.fx-sheet,.fx-modal')
    const ts = (e: TouchEvent) => {
      startY = mode !== 'busy' && window.scrollY <= 0 && !blocked(e.target) ? (e.touches[0]?.clientY ?? null) : null
      drag = 0; vel = 0; lastY = startY ?? 0; lastTs = performance.now()
    }
    const tm = (e: TouchEvent) => {
      if (startY == null || mode === 'busy') return
      const y = e.touches[0]?.clientY ?? 0
      const dy = y - startY
      if (mode === 'open') { if (dy < -40) { startY = null; closeAnimated() } return }
      if (dy > 8) {
        if (e.cancelable) e.preventDefault()
        if (!drag) collect()
        const now = performance.now()
        if (now > lastTs) vel = 0.7 * vel + 0.3 * ((y - lastY) / (now - lastTs)) // px/ms
        lastY = y; lastTs = now
        drag = rubber(Math.max(0, dy - 8))
        wrap.setAttribute('data-drag', '1')
        curT = drag / RANGE
        render(curT)
      }
    }
    const te = () => {
      const d = drag, v = vel; startY = null; drag = 0; wrap.setAttribute('data-drag', '0')
      if (mode !== 'closed' || d <= 0) return
      const tv = (v * 1000) / RANGE // سرعة الإفلات بوحدة t/ثانية
      if (d > 80 || v > 0.9) commitOpen(tv); else cancelDrag(tv)
    }
    document.addEventListener('touchstart', ts, { passive: true })
    document.addEventListener('touchmove', tm, { passive: false })
    document.addEventListener('touchend', te); document.addEventListener('touchcancel', te)
    return () => {
      window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); cancelAnimationFrame(raf); stopSpring(); timers.forEach(clearTimeout)
      document.removeEventListener('touchstart', ts); document.removeEventListener('touchmove', tm)
      document.removeEventListener('touchend', te); document.removeEventListener('touchcancel', te)
      setPush(0)
      html.style.overscrollBehaviorY = prevOverscroll
    }
  }, [])

  return (
    <section className="acct-hero fxp-hero">
      <style>{CSS}</style>
      <div className="fxp-wrap" ref={wrapRef} data-open="0" data-drag="0" style={{ ['--fxp-bg' as string]: src ? `url("${src}")` : 'none' }}>
        <div className="fxp-neck" aria-hidden />
        <div className="fxp-drop" ref={dropRef}>
          <button type="button" className="fxp-box" ref={boxRef} aria-label={label}
            onClick={() => { if (ctl.current?.isOpen()) ctl.current.close(); else onPick() }}>
            <Avatar name={name} src={src} />
          </button>
        </div>
        <button type="button" className="fxp-cam" onClick={onPick} aria-label={label}><Camera size={15} /></button>
      </div>
      {children}
    </section>
  )
}
