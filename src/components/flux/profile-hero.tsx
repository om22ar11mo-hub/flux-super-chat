import { useEffect, useRef, type ReactNode } from 'react'
import { Camera } from 'lucide-react'
import { Avatar } from './primitives'

/* رأس الملف الشخصي.
   - أول ما الصفحة تفتح: الصورة بتنزل كقطرة.
   - مع السكرول لفوق: الصورة بتتمطّط وتنضم كقطرة زجاجية وتختفي ناحية الأعلى.
   - السحب لتحت من أي مكان في الصفحة (حتى من القايمة) وإنت في أولها: الصورة بتكبر لمربع.
   كل الحركة بتتكتب مباشرة على العناصر (من غير ما React يعيد الرسم) عشان تفضل سلسة. */

const CSS = `
.fxp-hero{display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:6px}
.fxp-wrap{--p:0;--ty:0px;--sx:1;--sy:1;--op:1;position:relative;display:grid;place-items:center;transform:translate3d(0,var(--ty),0) scale(var(--sx),var(--sy));transform-origin:50% 0;opacity:var(--op);will-change:transform}
[data-fxp-shift]>.fxp-hero~*{transform:translate3d(0,var(--fxp-dy,0px),0);transition:var(--fxp-tr,none)}
.fxp-box{position:relative;overflow:hidden;border:0;padding:0;background:transparent;display:block;width:96px;height:96px;border-radius:48px;box-shadow:var(--shadow),inset 0 0 0 1px rgba(255,255,255,.22);animation:fxpDrop .75s cubic-bezier(.2,.9,.25,1.15) both;-webkit-tap-highlight-color:transparent;outline:0;background:#000;isolation:isolate}
.fxp-box:focus,.fxp-box:focus-visible{outline:0}
.fxp-box .flux-avatar{display:block;width:100%!important;height:100%!important;border-radius:inherit!important;font-size:calc(var(--s,96) * .4px)!important;border:0!important;box-shadow:none!important;outline:0!important}
.fxp-box .flux-avatar:has(img){background:#000!important}
.fxp-box .flux-avatar img{width:100%;height:100%;object-fit:cover}
.fxp-box::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(120% 90% at 28% 10%,rgba(255,255,255,calc(.16 + var(--p) * .34)),transparent 58%),linear-gradient(to top,rgba(255,255,255,calc(var(--p) * .2)),transparent 40%)}
.fxp-neck{position:absolute;left:50%;bottom:90%;width:70%;height:calc(var(--n,0) * 1px);transform:translateX(-50%);clip-path:polygon(38% 0,62% 0,100% 100%,0 100%);background:var(--fxp-bg,none) center/cover,linear-gradient(to top,color-mix(in srgb,var(--foreground) 30%,transparent),transparent);filter:blur(2.5px);opacity:calc(var(--p) * 1.5);pointer-events:none}
.fxp-cam{position:absolute;bottom:2px;inset-inline-end:2px;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--prim-bg);color:var(--prim-fg);border:2px solid var(--background);transition:opacity .2s,transform .2s}
.fxp-wrap[data-open="1"] .fxp-cam,.fxp-wrap[data-drag="1"] .fxp-cam{opacity:0;pointer-events:none;transform:scale(.6)}
@keyframes fxpDrop{0%{transform:translateY(-34px) scale(.5,.85);opacity:0;border-radius:50% 50% 50% 50%/40% 40% 60% 60%}55%{transform:translateY(5px) scale(1.07,.94);opacity:1}100%{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.fxp-box{animation:none}}
`
const BEZ = 'cubic-bezier(.2,.9,.25,1.12)'
const clampN = (v: number) => Math.min(1, Math.max(0, v))

export function ProfileHero({ name, src, onPick, label, children }: { name: string; src?: string | null | undefined; onPick: () => void; label: string; children?: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLButtonElement>(null)
  const ctl = useRef<{ close: () => void; isOpen: () => boolean } | null>(null)

  useEffect(() => {
    const wrap = wrapRef.current, box = boxRef.current
    const hero = wrap?.closest('.fxp-hero') as HTMLElement | null
    const parent = hero?.parentElement
    if (!wrap || !box || !parent) return
    const html = document.documentElement
    const prevOverscroll = html.style.overscrollBehaviorY
    html.style.overscrollBehaviorY = 'contain'
    const W = () => Math.min(window.innerWidth - 28, 420)
    let T0 = 0
    const measure = () => { T0 = hero.getBoundingClientRect().top + window.scrollY + 6 }
    measure(); window.addEventListener('resize', measure)
    let mode: 'closed' | 'open' | 'busy' = 'closed'
    let closingUntil = 0
    const timers: number[] = []
    const later = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)) }

    // المحتوى اللي تحت الصورة بيتحرك بـ transform (من غير إعادة ترتيب الصفحة) أثناء السحب
    const shift = (dy: number, anim: boolean) => {
      if (dy === 0 && !anim) { parent.removeAttribute('data-fxp-shift'); parent.style.removeProperty('--fxp-dy'); parent.style.removeProperty('--fxp-tr'); return }
      parent.setAttribute('data-fxp-shift', '1')
      parent.style.setProperty('--fxp-tr', anim ? `transform .5s ${BEZ}` : 'none')
      parent.style.setProperty('--fxp-dy', `${dy}px`)
    }
    const setSize = (px: number, radius: number) => { box.style.width = box.style.height = `${px}px`; box.style.borderRadius = `${radius}px`; box.style.setProperty('--s', String(px)) }
    const setOpenAttr = (v: boolean) => wrap.setAttribute('data-open', v ? '1' : '0')

    // ---- سحب لتحت: كله transform، من غير layout ----
    let curT = 0, curS = 1
    const dragTo = (t: number) => {
      const s = 1 + t * (W() / 96 - 1); curT = t; curS = s
      wrap.style.transition = 'none'; wrap.style.transform = `scale(${s})`
      box.style.transition = 'none'; box.style.borderRadius = `${48 * (1 - t) + (30 / s) * t}px`
      shift(96 * (s - 1), false)
    }
    const cancelDrag = () => {
      wrap.style.transition = `transform .35s ${BEZ}`; wrap.style.transform = 'scale(1)'
      box.style.transition = 'border-radius .35s ease'; box.style.borderRadius = '48px'
      shift(0, true)
      later(() => { wrap.style.transition = ''; wrap.style.transform = ''; shift(0, false); box.style.transition = 'none'; mode = 'closed' }, 380)
    }
    // ---- سيبتها بعد السحب الكافي: تثبت كمربع من غير ما تقفز ----
    const commitOpen = () => {
      mode = 'busy'
      const w = W(), s = curS, t = curT
      const rVis = (48 * (1 - t) + (30 / s) * t) * s, kk = (96 * s) / w
      box.style.transition = 'none'; setSize(w, rVis / kk)
      wrap.style.transition = 'none'; wrap.style.transform = `scale(${kk})`
      shift(96 * (s - 1) - (w - 96), false)
      void wrap.offsetWidth
      wrap.style.transition = `transform .5s ${BEZ}`; wrap.style.transform = 'scale(1)'
      box.style.transition = 'border-radius .5s ease'; box.style.borderRadius = '30px'
      shift(0, true)
      setOpenAttr(true)
      later(() => { wrap.style.transition = ''; wrap.style.transform = ''; shift(0, false); box.style.transition = 'none'; mode = 'open' }, 540)
    }
    // ---- القفل: ترجع دايرة الأول، وبعدها بس تتشفط ----
    const closeAnimated = () => {
      if (mode !== 'open') return
      mode = 'busy'; closingUntil = performance.now() + 620
      const w = W()
      box.style.transition = 'border-radius .5s ease'; box.style.borderRadius = `${w / 2}px`
      wrap.style.transition = `transform .5s ${BEZ}`; wrap.style.transform = `scale(${96 / w})`
      shift(-(w - 96), true)
      later(() => {
        box.style.transition = 'none'; setSize(96, 48)
        wrap.style.transition = 'none'; wrap.style.transform = ''
        shift(0, false); setOpenAttr(false); mode = 'closed'; onScroll()
      }, 560)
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
      const fade = clampN((p - 0.82) / 0.18), blur = 9 * Math.pow(clampN((p - 0.3) / 0.7), 1.4)
      wrap.style.setProperty('--p', p.toFixed(3))
      wrap.style.setProperty('--ty', `${(mode === 'closed' ? y - e * (T0 + 16) : 0).toFixed(1)}px`)
      wrap.style.setProperty('--sx', (sc * (1 - 0.32 * bell)).toFixed(3))
      wrap.style.setProperty('--sy', (sc * (1 + 0.55 * bell)).toFixed(3))
      wrap.style.setProperty('--op', (1 - fade * fade * (3 - 2 * fade)).toFixed(3))
      wrap.style.setProperty('--n', (90 * bell).toFixed(1))
      wrap.style.filter = blur > 0.2 ? `blur(${blur.toFixed(2)}px)` : 'none'
    }
    function onScroll() { if (!raf) raf = requestAnimationFrame(frame) }
    window.addEventListener('scroll', onScroll, { passive: true })

    // ---- اللمس: السحب لتحت من أي مكان وإنت في أول الصفحة ----
    let startY: number | null = null, drag = 0
    const blocked = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,textarea,select,[role="dialog"],.fx-sheet,.fx-modal')
    const ts = (e: TouchEvent) => { startY = mode !== 'busy' && window.scrollY <= 0 && !blocked(e.target) ? (e.touches[0]?.clientY ?? null) : null; drag = 0 }
    const tm = (e: TouchEvent) => {
      if (startY == null || mode === 'busy') return
      const dy = (e.touches[0]?.clientY ?? 0) - startY
      if (mode === 'open') { if (dy < -40) { startY = null; closeAnimated() } return }
      if (dy > 8) {
        if (e.cancelable) e.preventDefault()
        drag = Math.min(dy * 0.85, 280)
        wrap.setAttribute('data-drag', '1')
        dragTo(Math.min(1, drag / 170))
      }
    }
    const te = () => {
      const d = drag; startY = null; drag = 0; wrap.setAttribute('data-drag', '0')
      if (mode !== 'closed' || d <= 0) return
      if (d > 90) commitOpen(); else cancelDrag()
    }
    document.addEventListener('touchstart', ts, { passive: true })
    document.addEventListener('touchmove', tm, { passive: false })
    document.addEventListener('touchend', te); document.addEventListener('touchcancel', te)
    return () => {
      window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', measure); cancelAnimationFrame(raf); timers.forEach(clearTimeout)
      document.removeEventListener('touchstart', ts); document.removeEventListener('touchmove', tm)
      document.removeEventListener('touchend', te); document.removeEventListener('touchcancel', te)
      parent.removeAttribute('data-fxp-shift'); html.style.overscrollBehaviorY = prevOverscroll
    }
  }, [])

  return (
    <section className="acct-hero fxp-hero">
      <style>{CSS}</style>
      <div className="fxp-wrap" ref={wrapRef} data-open="0" data-drag="0" style={{ ['--fxp-bg' as string]: src ? `url("${src}")` : 'none' }}>
        <div className="fxp-neck" aria-hidden />
        <button type="button" className="fxp-box" ref={boxRef} aria-label={label}
          onClick={() => { if (ctl.current?.isOpen()) ctl.current.close(); else onPick() }}>
          <Avatar name={name} src={src} />
        </button>
        <button type="button" className="fxp-cam" onClick={onPick} aria-label={label}><Camera size={15} /></button>
      </div>
      {children}
    </section>
  )
}
