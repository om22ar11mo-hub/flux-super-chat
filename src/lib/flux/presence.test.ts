import { describe, it, expect } from 'vitest'
import { presenceText } from './presence'

const now = new Date(2026, 11, 12, 18, 0, 0) // 12 Dec 2026, 6:00 pm

describe('presenceText', () => {
  it('shows nothing when the person hides it', () => { expect(presenceText(null, now)).toBeNull() })
  it('online wins over any timestamp', () => { expect(presenceText({ online: true, seenAt: '2026-12-01T00:00:00Z' }, now)).toBe('متصل الآن') })
  it('today / yesterday / older', () => {
    expect(presenceText({ online: false, seenAt: new Date(2026, 11, 12, 15, 20).toISOString() }, now)).toBe('آخر ظهور اليوم 3:20 م')
    expect(presenceText({ online: false, seenAt: new Date(2026, 11, 11, 9, 5).toISOString() }, now)).toBe('آخر ظهور أمس 9:05 ص')
    expect(presenceText({ online: false, seenAt: new Date(2026, 10, 3, 9, 5).toISOString() }, now)).toBe('آخر ظهور 3/11')
  })
  it('a broken date shows nothing instead of "Invalid Date"', () => { expect(presenceText({ online: false, seenAt: 'x' }, now)).toBeNull() })
})

import { presenceBadge } from './presence'

describe('presenceBadge', () => {
  const t0 = new Date(2026, 11, 12, 18, 0, 0).getTime()
  const ago = (m: number) => ({ online: false, seenAt: new Date(t0 - m * 60_000).toISOString() })
  it('nothing for a person who hides it', () => { expect(presenceBadge(null, t0)).toBeNull() })
  it('green dot while online', () => { expect(presenceBadge({ online: true, seenAt: null }, t0)).toEqual({ kind: 'dot' }) })
  it('minutes up to an hour', () => {
    expect(presenceBadge(ago(0.2), t0)).toEqual({ kind: 'text', text: '1 د' })
    expect(presenceBadge(ago(20), t0)).toEqual({ kind: 'text', text: '20 د' })
    expect(presenceBadge(ago(41), t0)).toEqual({ kind: 'text', text: '41 د' })
    expect(presenceBadge(ago(59), t0)).toEqual({ kind: 'text', text: '59 د' })
  })
  it('+1 hour between one and two hours', () => {
    expect(presenceBadge(ago(60), t0)).toEqual({ kind: 'text', text: '+1 س' })
    expect(presenceBadge(ago(119), t0)).toEqual({ kind: 'text', text: '+1 س' })
  })
  it('after two hours only the picture', () => {
    expect(presenceBadge(ago(120), t0)).toBeNull()
    expect(presenceBadge(ago(900), t0)).toBeNull()
  })
})
