import { describe, expect, it } from 'vitest'
import { qrMatrix, qrSvg } from '@/lib/flux/qr'

describe('qr generator', () => {
  it('uses version 1 (21x21) for short text and grows with the payload', () => {
    expect(qrMatrix('FLUX').length).toBe(21)
    const url = `https://flux-super-chat.lovable.app/settings?section=devices&pi=${'a'.repeat(36)}&ps=${'b'.repeat(32)}`
    const size = qrMatrix(url).length
    expect((size - 17) % 4).toBe(0)
    expect(size).toBeGreaterThan(21)
  })
  it('draws the three finder patterns', () => {
    const m = qrMatrix('FLUX'); const n = m.length
    for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]] as const) {
      expect(m[y]![x]).toBe(true); expect(m[y + 3]![x + 3]).toBe(true); expect(m[y + 1]![x + 1]).toBe(false)
    }
  })
  it('rejects text that does not fit and exposes svg path data', () => {
    expect(() => qrMatrix('x'.repeat(400))).toThrow()
    expect(qrSvg('FLUX').d.startsWith('M')).toBe(true)
  })
})
