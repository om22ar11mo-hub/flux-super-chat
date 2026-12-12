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
