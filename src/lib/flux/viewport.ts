/**
 * Keeps two CSS variables equal to the part of the screen that is really visible:
 *   --app-h   = height above the keyboard
 *   --app-top = how far the browser has scrolled the visible part down (phones do this when the keyboard opens)
 * The chat screen uses them, so its top bar (the contact's picture and name) stays in place while typing,
 * and the message field sits right above the keyboard.
 */
export function viewportBox(vv: { height: number; offsetTop: number } | null | undefined, innerHeight: number): { h: number; top: number } {
  return { h: Math.max(200, Math.round(vv ? vv.height : innerHeight)), top: Math.max(0, Math.round(vv ? vv.offsetTop : 0)) }
}

export function startViewportSync(): () => void {
  const vv = window.visualViewport
  const root = document.documentElement
  let raf = 0
  let lastH = -1
  const apply = () => {
    raf = 0
    const { h, top } = viewportBox(vv, window.innerHeight)
    if (h === lastH && root.style.getPropertyValue('--app-top') === `${top}px`) return
    // if the user was reading the newest messages, keep them in view when the height changes
    const area = document.querySelector('.messages-area') as HTMLElement | null
    const stick = !!area && area.scrollHeight - area.scrollTop - area.clientHeight < 140
    lastH = h
    root.style.setProperty('--app-h', `${h}px`)
    root.style.setProperty('--app-top', `${top}px`)
    if (stick && area) requestAnimationFrame(() => { area.scrollTop = area.scrollHeight })
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(apply) }
  apply()
  vv?.addEventListener('resize', schedule)
  vv?.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  return () => {
    if (raf) cancelAnimationFrame(raf)
    vv?.removeEventListener('resize', schedule); vv?.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule); window.removeEventListener('orientationchange', schedule)
    root.style.removeProperty('--app-h'); root.style.removeProperty('--app-top')
  }
}
