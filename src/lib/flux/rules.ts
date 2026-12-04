import { z } from 'zod'

export const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, 'اسم المستخدم من 3 إلى 24 حرفاً إنجليزياً أو رقماً أو _')

/** Names that imitate FLUX / the official badge (check marks, "flux", "official", "رسمي" ...) are reserved. Same rule as the database trigger. */
export function isReservedName(t: string): boolean {
  const s = t.toLowerCase().replace(/[\s_.·•|:-]+/g, '')
  return /[✔✓✅☑🔵🔷]/.test(t) || /(flux|فلكس|فلاكس|official|رسمي|موثق|verified)/.test(s)
}
/** For new accounts: the normal rule plus the reserved-name rule. */
export const newUsernameSchema = usernameSchema.refine(v => !isReservedName(v), 'اسم المستخدم ده محجوز (FLUX / رسمي). اختار اسم تاني')

export const passwordSchema = z.string().min(8, 'كلمة المرور 8 أحرف على الأقل').max(128)
export const otpSchema = z.string().regex(/^\d{6}$/, 'أدخل رمزاً من 6 أرقام')
export const REPORT_MESSAGE_LIMIT = 50

/** Supabase masks signups for an already-registered email with a user that has no identities. */
export function isExistingEmailSignup(user: { identities?: readonly unknown[] | null } | null | undefined): boolean {
  return !!user && Array.isArray(user.identities) && user.identities.length === 0
}

export function reportSnapshot<T>(messages: T[]) {
  return messages.slice(-REPORT_MESSAGE_LIMIT)
}

export const adminPermissions = {
  support: ['reports', 'support', 'appearance', 'inbox'],
  content: ['reports', 'users', 'devices', 'communities', 'support', 'appearance', 'inbox'],
  operations: ['overview', 'users', 'devices', 'parental', 'reports', 'communities', 'notifications', 'official', 'support', 'ai', 'analytics', 'appearance', 'inbox'],
  general_manager: ['overview', 'users', 'devices', 'parental', 'reports', 'communities', 'notifications', 'official', 'support', 'ai', 'analytics', 'appearance', 'team', 'audit', 'verify', 'premium', 'inbox']
} as const

/** Every admin-panel section an admin can be given or denied one by one. */
export const ADMIN_SECTION_IDS = ['overview', 'users', 'devices', 'parental', 'reports', 'communities', 'notifications', 'official', 'support', 'ai', 'analytics', 'appearance', 'team', 'audit', 'verify', 'premium', 'inbox'] as const
/** The sections a role gets when the main admin has not customised that admin. */
export function roleSections(role: string): string[] {
  return [...(((adminPermissions as unknown as Record<string, readonly string[]>)[role]) ?? [])]
}

export function canAdmin(role: string, section: string) {
  return Object.entries(adminPermissions).some(([r, permissions]) => r === role && (permissions as readonly string[]).includes(section))
}
