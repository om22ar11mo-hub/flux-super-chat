// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { viewportBox, startViewportSync } from './viewport'

describe('viewportBox', () => {
  it('uses the visible part of the screen when a keyboard is open', () => {
    expect(viewportBox({ height: 420.4, offsetTop: 36.2 }, 800)).toEqual({ h: 420, top: 36 })
  })
  it('falls back to the window when the browser has no visualViewport', () => {
    expect(viewportBox(null, 800)).toEqual({ h: 800, top: 0 })
  })
  it('never returns a tiny or negative box', () => {
    expect(viewportBox({ height: 10, offsetTop: -5 }, 800)).toEqual({ h: 200, top: 0 })
  })
})

describe('startViewportSync', () => {
  let stop: (() => void) | undefined
  afterEach(() => { stop?.(); stop = undefined })

  it('publishes --app-h / --app-top and follows keyboard resizes', async () => {
    const listeners: Record<string, () => void> = {}
    const vv = { height: 800, offsetTop: 0, addEventListener: (t: string, f: () => void) => { listeners[t] = f }, removeEventListener: () => undefined }
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
    stop = startViewportSync()
    expect(document.documentElement.style.getPropertyValue('--app-h')).toBe('800px')
    vv.height = 430; vv.offsetTop = 24; listeners['resize']?.()
    await new Promise(r => requestAnimationFrame(() => r(null)))
    expect(document.documentElement.style.getPropertyValue('--app-h')).toBe('430px')
    expect(document.documentElement.style.getPropertyValue('--app-top')).toBe('24px')
    stop(); stop = undefined
    expect(document.documentElement.style.getPropertyValue('--app-h')).toBe('')
  })
})
