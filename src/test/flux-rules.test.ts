import { describe, it, expect } from 'vitest'
import { reportSnapshot, otpSchema, usernameSchema, canAdmin, isExistingEmailSignup } from '@/lib/flux/rules'
describe('FLUX privacy and access rules', () => {
 it('keeps at most the last 50 report messages', () => expect(reportSnapshot(Array.from({length:60},(_,i)=>i))).toHaveLength(50))
 it('accepts exactly six numeric verification digits', () => { expect(otpSchema.safeParse('123456').success).toBe(true); expect(otpSchema.safeParse('12345').success).toBe(false); expect(otpSchema.safeParse('abcdef').success).toBe(false) })
 it('support cannot manage the administration team', () => { expect(canAdmin('support','team')).toBe(false); expect(canAdmin('support','reports')).toBe(true) })
 it('general manager can manage team and audit', () => { expect(canAdmin('general_manager','team')).toBe(true); expect(canAdmin('general_manager','audit')).toBe(true) })
 it('normal users cannot use administration', () => expect(canAdmin('user','users')).toBe(false))
 it('username is normalized and unique handle compatible', () => { expect(usernameSchema.parse('Omar_1')).toBe('omar_1'); expect(usernameSchema.safeParse('ab').success).toBe(false) })
 it('detects an already-registered email from the empty signup identity list', () => { expect(isExistingEmailSignup({ identities: [] })).toBe(true); expect(isExistingEmailSignup({ identities: [{ provider: 'email' }] })).toBe(false); expect(isExistingEmailSignup(null)).toBe(false) })
})
