import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera } from 'lucide-react'
import { Avatar } from './primitives'

/* رأس الملف الشخصي: الصورة بتنزل كقطرة لما تفتح الصفحة، بتصغر مع السكرول،
   ولو سحبت لتحت جامد بتتحول لمربع كبير في النص والمحتوى بيتزاح تحتها. */

const CSS = `
.fxp-hero{display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:6px;touch-action:pan-y}
.fxp-wrap{position:relative;display:grid;place-items:center;will-change:transform,opacity}
.fxp-box{position:relative;overflow:hidden;box-shadow:var(--shadow);border:0;padding:0;background:transparent;display:block;animation:fxpDrop .7s cubic-bezier(.2,.9,.25,1.15) both}
.fxp-box .flux-avatar{width:100%!important;height:100%!important;border-radius:inherit!important;font-size:calc(var(--s) * .4px)!important}
.fxp-box .flux-avatar img{width:100%;height:100%;object-fit:cover}
.fxp-cam{position:absolute;bottom:2px;inset-inline-end:2px;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--prim-bg);color:var(--prim-fg);border:2px solid var(--background);transition:opacity .2s,transform .2s}
.fxp-cam.hide{opacity:0;pointer-events:none;transform:scale(.6)}
@keyframes fxpDrop{0%{transform:translateY(-34px) scale(.5,.85);opacity:0;border-radius:50% 50% 50% 50%/40% 40% 60% 60%}55%{transform:translateY(5px) scale(1.07,.94);opacity:1}100%{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.fxp-box{animation:none}}
`

export function ProfileHero({ name, src, onPick, label, children }: { name: string; src?: string | null | undefined; onPick: () => void; label: string; children?: ReactNode }) {
  const heroRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState(0)
  const [p, setP] = useState(0)
  const dragRef = useRef(0)
  const startY = useRef<number | null>(null)
  const openRef = useRef(false)
  openRef.current = open

  // الصورة تصغر وتطلع لفوق مع السكرول، ولو نزلت تحت تاني ترجع
  useEffect(() => {
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const y = window.scrollY; setP(Math.min(1, Math.max(0, y / 150))); if (y > 40) setOpen(false) }) }
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf) }
  }, [])

  // السحب لتحت من أول الصفحة
  useEffect(() => {
    const el = heroRef.current; if (!el) return
    const html = document.documentElement; const prev = html.style.overscrollBehaviorY
    html.style.overscrollBehaviorY = 'contain'
    const ts = (e: TouchEvent) => { startY.current = window.scrollY <= 0 ? (e.touches[0]?.clientY ?? null) : null }
    const tm = (e: TouchEvent) => {
      if (startY.current == null) return
      const dy = (e.touches[0]?.clientY ?? 0) - startY.current
      if (openRef.current) { if (dy < -40) { setOpen(false); startY.current = null } return }
      if (dy > 0) { if (e.cancelable) e.preventDefault(); dragRef.current = Math.min(dy * 0.85, 280); setDrag(dragRef.current) }
    }
    const te = () => {
      const d = dragRef.current; dragRef.current = 0; startY.current = null
      if (d > 90) setOpen(true)
      setDrag(0)
    }
    el.addEventListener('touchstart', ts, { passive: true }); el.addEventListener('touchmove', tm, { passive: false })
    el.addEventListener('touchend', te); el.addEventListener('touchcancel', te)
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); html.style.overscrollBehaviorY = prev }
  }, [])

  const W = Math.min((typeof window === 'undefined' ? 400 : window.innerWidth) - 28, 420)
  const t = open ? 1 : Math.min(1, drag / 170)
  const size = Math.round(96 + t * (W - 96))
  const radius = Math.round((size / 2) * (1 - t) + 30 * t)
  const shrink = open ? 0 : p
  const dragging = drag > 0
  return (
    <section className="acct-hero fxp-hero" ref={heroRef}>
      <style>{CSS}</style>
      <div className="fxp-wrap" style={{ transform: `translateY(${-shrink * 16}px) scale(${1 - shrink * 0.4})`, opacity: 1 - shrink * 0.35, transition: dragging ? 'none' : 'transform .25s ease-out' }}>
        <button type="button" className="fxp-box" aria-label={open ? 'تصغير الصورة' : label}
          onClick={() => { if (open) setOpen(false); else onPick() }}
          style={{ width: size, height: size, borderRadius: radius, ['--s' as string]: size, transition: dragging ? 'none' : 'width .5s cubic-bezier(.2,.9,.25,1.12), height .5s cubic-bezier(.2,.9,.25,1.12), border-radius .5s ease' }}>
          <Avatar name={name} src={src} />
        </button>
        <button type="button" className={`fxp-cam${open || dragging ? ' hide' : ''}`} onClick={onPick} aria-label={label}><Camera size={15} /></button>
      </div>
      {children}
    </section>
  )
}
