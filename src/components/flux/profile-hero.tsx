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
.fxp-wrap{--p:0;--ty:0px;--sx:1;--sy:1;--bl:0px;--op:1;position:relative;display:grid;place-items:center;transform:translate3d(0,var(--ty),0) scale(var(--sx),var(--sy));transform-origin:50% 0;opacity:var(--op);filter:blur(var(--bl));will-change:transform,opacity}
.fxp-box{position:relative;overflow:hidden;border:0;padding:0;background:transparent;display:block;width:96px;height:96px;border-radius:48px;box-shadow:var(--shadow),inset 0 0 0 1px rgba(255,255,255,.22);animation:fxpDrop .75s cubic-bezier(.2,.9,.25,1.15) both;-webkit-tap-highlight-color:transparent}
.fxp-box .flux-avatar{width:100%!important;height:100%!important;border-radius:inherit!important;font-size:calc(var(--s,96) * .4px)!important}
.fxp-box .flux-avatar img{width:100%;height:100%;object-fit:cover}
.fxp-box::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(120% 90% at 28% 10%,rgba(255,255,255,calc(.16 + var(--p) * .34)),transparent 58%),linear-gradient(to top,rgba(255,255,255,calc(var(--p) * .2)),transparent 40%)}
.fxp-neck{position:absolute;left:50%;bottom:94%;width:34%;height:calc(var(--p) * 90px);transform:translateX(-50%);border-radius:50% 50% 0 0/100% 100% 0 0;background:linear-gradient(to top,color-mix(in srgb,var(--foreground) 22%,transparent),transparent);opacity:calc(var(--p) * 1.3);pointer-events:none}
.fxp-cam{position:absolute;bottom:2px;inset-inline-end:2px;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--prim-bg);color:var(--prim-fg);border:2px solid var(--background);transition:opacity .2s,transform .2s}
.fxp-wrap[data-open="1"] .fxp-cam,.fxp-wrap[data-drag="1"] .fxp-cam{opacity:0;pointer-events:none;transform:scale(.6)}
@keyframes fxpDrop{0%{transform:translateY(-34px) scale(.5,.85);opacity:0;border-radius:50% 50% 50% 50%/40% 40% 60% 60%}55%{transform:translateY(5px) scale(1.07,.94);opacity:1}100%{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.fxp-box{animation:none}}
`
const EASE = 'width .5s cubic-bezier(.2,.9,.25,1.12), height .5s cubic-bezier(.2,.9,.25,1.12), border-radius .5s ease'

export function ProfileHero({ name, src, onPick, label, children }: { name: string; src?: string | null | undefined; onPick: () => void; label: string; children?: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLButtonElement>(null)
  const openRef = useRef(false)

  useEffect(() => {
    const wrap = wrapRef.current, box = boxRef.current
    if (!wrap || !box) return
    const html = document.documentElement
    const prevOverscroll = html.style.overscrollBehaviorY
    html.style.overscrollBehaviorY = 'contain'
    const W = () => Math.min(window.innerWidth - 28, 420)
    // t: 0 = دايرة صغيرة ... 1 = مربع كبير
    const setT = (t: number, animate: boolean) => {
      const size = Math.round(96 + t * (W() - 96))
      box.style.transition = animate ? EASE : 'none'
      box.style.width = box.style.height = `${size}px`
      box.style.borderRadius = `${Math.round((size / 2) * (1 - t) + 30 * t)}px`
      box.style.setProperty('--s', String(size))
    }
    const setOpen = (v: boolean) => { openRef.current = v; wrap.setAttribute('data-open', v ? '1' : '0'); setT(v ? 1 : 0, true); if (!v) wrap.style.removeProperty('transform') }

    // ---- السكرول لفوق: تمطّط وانضمام كقطرة زجاجية ----
    let raf = 0, last = -1
    const frame = () => {
      raf = 0
      const y = Math.max(0, window.scrollY)
      if (y > 40 && openRef.current) setOpen(false)
      const p = openRef.current ? 0 : Math.min(1, y / 190)
      if (Math.abs(p - last) < 0.002) return
      last = p
      const bell = Math.sin(p * Math.PI) // أقصى تمطيط في النص
      const s = 1 - p * 0.62
      wrap.style.setProperty('--p', p.toFixed(3))
      wrap.style.setProperty('--ty', `${(-p * 26).toFixed(1)}px`)
      wrap.style.setProperty('--sx', (s * (1 - bell * 0.14)).toFixed(3))
      wrap.style.setProperty('--sy', (s * (1 + bell * 0.24)).toFixed(3))
      wrap.style.setProperty('--op', (1 - Math.pow(p, 3) * 0.9).toFixed(3))
      wrap.style.setProperty('--bl', `${(Math.pow(p, 3) * 3).toFixed(2)}px`)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(frame) }
    window.addEventListener('scroll', onScroll, { passive: true })

    // ---- السحب لتحت من أي مكان وإنت في أول الصفحة ----
    let startY: number | null = null, drag = 0
    const blocked = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,textarea,select,[role="dialog"],.fx-sheet,.fx-modal')
    const ts = (e: TouchEvent) => { startY = window.scrollY <= 0 && !blocked(e.target) ? (e.touches[0]?.clientY ?? null) : null; drag = 0 }
    const tm = (e: TouchEvent) => {
      if (startY == null) return
      const dy = (e.touches[0]?.clientY ?? 0) - startY
      if (openRef.current) { if (dy < -40) { startY = null; setOpen(false) } return }
      if (dy > 8) {
        if (e.cancelable) e.preventDefault()
        drag = Math.min(dy * 0.85, 280)
        wrap.setAttribute('data-drag', '1')
        setT(Math.min(1, drag / 170), false)
      }
    }
    const te = () => {
      const d = drag; startY = null; drag = 0; wrap.setAttribute('data-drag', '0')
      if (d > 90) setOpen(true); else if (d > 0) setT(0, true)
    }
    document.addEventListener('touchstart', ts, { passive: true })
    document.addEventListener('touchmove', tm, { passive: false })
    document.addEventListener('touchend', te); document.addEventListener('touchcancel', te)
    return () => {
      window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf)
      document.removeEventListener('touchstart', ts); document.removeEventListener('touchmove', tm)
      document.removeEventListener('touchend', te); document.removeEventListener('touchcancel', te)
      html.style.overscrollBehaviorY = prevOverscroll
    }
  }, [])

  return (
    <section className="acct-hero fxp-hero">
      <style>{CSS}</style>
      <div className="fxp-wrap" ref={wrapRef} data-open="0" data-drag="0">
        <div className="fxp-neck" aria-hidden />
        <button type="button" className="fxp-box" ref={boxRef} aria-label={label}
          onClick={() => { if (openRef.current) { openRef.current = false; wrapRef.current!.setAttribute('data-open', '0'); const b = boxRef.current!; b.style.transition = EASE; b.style.width = b.style.height = '96px'; b.style.borderRadius = '48px' } else onPick() }}>
          <Avatar name={name} src={src} />
        </button>
        <button type="button" className="fxp-cam" onClick={onPick} aria-label={label}><Camera size={15} /></button>
      </div>
      {children}
    </section>
  )
}
