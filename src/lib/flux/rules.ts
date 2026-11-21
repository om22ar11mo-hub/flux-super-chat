import { z } from 'zod'

export const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, 'اسم المستخدم من 3 إلى 24 حرفاً إنجليزياً أو رقماً أو _')
export const passwordSchema = z.string().min(8, 'كلمة المرور 8 أحرف على الأقل').max(128)
export const otpSchema = z.string().regex(/^\d{6}$/, 'أدخل رمزاً من 6 أرقام')
export const REPORT_MESSAGE_LIMIT = 50

export function reportSnapshot<T>(messages: T[]) {
  return messages.slice(-REPORT_MESSAGE_LIMIT)
}

export const adminPermissions = {
  support: ['reports', 'support', 'appearance'],
  content: ['reports', 'users', 'devices', 'communities', 'support', 'appearance'],
  operations: ['overview', 'users', 'devices', 'reports', 'communities', 'notifications', 'official', 'support', 'ai', 'analytics', 'appearance'],
  general_manager: ['overview', 'users', 'devices', 'reports', 'communities', 'notifications', 'official', 'support', 'ai', 'analytics', 'appearance', 'team', 'audit']
} as const

export function canAdmin(role: string, section: string) {
  return Object.entries(adminPermissions).some(([r, permissions]) => r === role && (permissions as readonly string[]).includes(section))
}
