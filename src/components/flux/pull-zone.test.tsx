// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, createRef } from 'react'
import { PullZone, SEARCH_H, STORIES_H } from './pull-zone'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
beforeAll(() => {
  ;(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} }
  ;(globalThis as any).requestAnimationFrame = (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 8) as unknown as number
  ;(globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id)
})
const RS = SEARCH_H + STORIES_H
// بدل الانتظار بزمن ثابت (بيبقى متقطع لو الجهاز مشغول): بنستنى لحد ما الشرط يتحقق أو 4 ثواني
const until = async (cond: () => boolean, ms = 4000) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await act(async () => { await new Promise(r => setTimeout(r, 25)) }) }
const tick = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)) })
const touch = (el: Element, type: string, y: number, x = 100) => {
  const e = new Event(type, { bubbles: true, cancelable: true }) as any
  e.touches = type === 'touchend' ? [] : [{ clientX: x, clientY: y }]
  el.dispatchEvent(e); return e as Event
}
async function setup(archiveH: number) {
  const host = document.createElement('div'); host.className = 'conversation-sidebar'
  const header = document.createElement('header'); header.className = 'sidebar-header'; host.appendChild(header) // الهيدر الحقيقي: هو اللي بيستلم متغيرات البحث والقصص
  const c = document.createElement('div'); host.appendChild(c); document.body.appendChild(host)
  const row = document.createElement('div'); row.id = 'row'; host.appendChild(row) // عنصر بيتلمس (زي صف في القايمة)
  const ref = createRef<HTMLElement>(); (ref as any).current = c
  await act(async () => { createRoot(c).render(<PullZone scrollRef={ref}><div id="arch" /></PullZone>) })
  const arch = c.querySelector('#arch') as HTMLElement
  Object.defineProperty(arch, 'offsetHeight', { get: () => archiveH, configurable: true })
  return { host, c, row, header }
}
const v = (h: HTMLElement, k: string) => Number(h.style.getPropertyValue(k))
// المتغيرات المتحركة بتتكتب على الهيدر (--pz-s1/--pz-s2) وعلى صف الأرشيف (--pz-s3) بس، مش على الـ sidebar كله
const vz = (host: HTMLElement, k: string) => v(host.querySelector('.fxz') as HTMLElement, k)
// بيبدأ اللمس على `on` وبيكمّل الحركة على نفس العنصر (زي المتصفح الحقيقي: الأحداث بتروح للعنصر اللي اتلمس)
const pull = (on: Element, to: number, from = 200, steps = 8) => {
  touch(on, 'touchstart', from)
  for (let i = 1; i <= steps; i++) touch(on, 'touchmove', from + (to * i) / steps)
}

describe('PullZone: search -> stories -> archive', () => {
  it('search shows first, retracts if you let go before stories', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 30)
    expect(v(header, '--pz-s1')).toBeGreaterThan(0.4); expect(v(header, '--pz-s2')).toBe(0)
    touch(row, 'touchend', 230); await tick(800)
    expect(v(header, '--pz-s1')).toBe(0)
  })
  it('pull past search opens stories and they stay open', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 120)
    expect(v(header, '--pz-s1')).toBe(1); expect(v(header, '--pz-s2')).toBeGreaterThan(0.4)
    touch(row, 'touchend', 320); await tick(800)
    expect(v(header, '--pz-s2')).toBe(1); expect(host.getAttribute('data-sx')).toBe('1'); expect(vz(host, '--pz-s3')).toBe(0)
  })
  it('stops halfway between search and stories -> retracts', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 70); touch(row, 'touchend', 270); await tick(800)
    expect(v(header, '--pz-s2')).toBe(0)
  })
  it('keeps pulling: bar shows, "release" state when ready, archive row stays', async () => {
    const { host, row, header } = await setup(72)
    pull(row, RS + 40); expect(host.getAttribute('data-bar')).toBe('1'); expect(host.getAttribute('data-ready')).toBe('0')
    pull(row, RS + 80); expect(host.getAttribute('data-ready')).toBe('1')
    touch(row, 'touchend', 200 + RS + 80); await tick(900)
    expect(vz(host, '--pz-s3')).toBe(1); expect(host.getAttribute('data-bar')).toBe('0'); expect(host.getAttribute('data-sx')).toBe('1')
  })
  it('partial archive pull goes back to stories-open', async () => {
    const { host, row, header } = await setup(72)
    pull(row, RS + 25); touch(row, 'touchend', 200 + RS + 25); await tick(900)
    expect(vz(host, '--pz-s3')).toBe(0); expect(v(header, '--pz-s2')).toBe(1)
  })
  it('second pull (after stories are already open) reaches the archive', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 130); touch(row, 'touchend', 330); await tick(800)
    expect(v(header, '--pz-s2')).toBe(1)
    pull(row, 100); expect(host.getAttribute('data-ready')).toBe('1'); touch(row, 'touchend', 300); await tick(900)
    expect(vz(host, '--pz-s3')).toBe(1)
  })
  it('swipe up collapses everything; scrolling the list down collapses too', async () => {
    const { host, c, row, header } = await setup(72)
    pull(row, RS + 80); touch(row, 'touchend', 400); await tick(900)
    touch(row, 'touchstart', 300); touch(row, 'touchmove', 250); touch(row, 'touchend', 250); await tick(900)
    expect(vz(host, '--pz-s3')).toBe(0); expect(host.getAttribute('data-sx')).toBe('0')
    pull(row, 130); touch(row, 'touchend', 330); await tick(800)
    c.scrollTop = 200; c.dispatchEvent(new Event('scroll')); await tick(900)
    expect(host.getAttribute('data-sx')).toBe('0')
  })
  it('does not hijack a normal scroll away from the top', async () => {
    const { host, c, row, header } = await setup(72)
    c.scrollTop = 300
    touch(row, 'touchstart', 200); const mv = touch(row, 'touchmove', 260); touch(row, 'touchend', 260)
    expect(mv.defaultPrevented).toBe(false); expect(host.getAttribute('data-sx')).toBe('0')
  })
  it('grabs the gesture on the very first downward pixels', async () => {
    const { row } = await setup(72)
    touch(row, 'touchstart', 200)
    expect(touch(row, 'touchmove', 203).defaultPrevented).toBe(true)
  })
  it('horizontal swipes are left alone', async () => {
    const { row } = await setup(72)
    touch(row, 'touchstart', 200, 100)
    expect(touch(row, 'touchmove', 202, 140).defaultPrevented).toBe(false)
  })
  it('works with no archive row', async () => {
    const { host, row, header } = await setup(0)
    pull(row, 130); touch(row, 'touchend', 330); await tick(800)
    expect(host.getAttribute('data-sx')).toBe('1'); expect(vz(host, '--pz-s3')).toBe(0)
  })
  it('REGRESSION: finger lifted on a row that was removed from the DOM still finishes (no stuck state)', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 70); row.remove() // اتعاد رسمه وراح
    touch(row, 'touchend', 270)
    await until(() => v(header, '--pz-s1') === 0 || v(header, '--pz-s2') === 1)
    expect(v(header, '--pz-s1') === 0 || v(header, '--pz-s2') === 1).toBe(true) // مش واقف في النص
  })
  it('REGRESSION: a tap mid-animation never leaves it half open', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 130); touch(row, 'touchend', 330); await tick(60) // لسه بيتحرك
    touch(row, 'touchstart', 300); touch(row, 'touchend', 300)
    await until(() => v(header, '--pz-s2') === 1)
    expect(v(header, '--pz-s2')).toBe(1)
  })
  it('REGRESSION: a new touch while the previous one never ended recovers', async () => {
    const { host, row, header } = await setup(72)
    pull(row, 60) // مفيش touchend (ضاع)
    touch(row, 'touchstart', 200); touch(row, 'touchend', 200)
    await until(() => v(header, '--pz-s1') === 0)
    expect(v(header, '--pz-s1')).toBe(0)
  })

  it('the animated variables never touch the sidebar itself (that restyled every chat row on each frame)', async () => {
    const { host, row } = await setup(72)
    pull(row, RS + 40)
    for (const k of ['--pz-s1', '--pz-s2', '--pz-s3', '--ah']) expect(host.style.getPropertyValue(k)).toBe('')
  })
})
