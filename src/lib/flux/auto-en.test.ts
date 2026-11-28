// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { installAutoEnglish, toEnglish } from '@/lib/flux/auto-en'
import { EN_SIMPLE, EN_TMPL } from '@/lib/flux/en-dict'

describe('English mode', () => {
  it('translates exact texts and keeps the spaces around them', () => {
    expect(toEnglish('إضافة حساب')).toBe('Add account')
    expect(toEnglish('  الإعدادات ')).toBe('  Settings ')
    expect(toEnglish('Hello')).toBe('Hello')
  })
  it('translates sentences with variables, including an Arabic word inside them', () => {
    expect(toEnglish('تعذر التحميل: timeout')).toBe("Couldn't load: timeout")
    expect(toEnglish('الرقم غلط. باقي 3 محاولات')).toBe('Wrong code. 3 attempts left')
    expect(toEnglish('منذ 5 د')).toBe('5 min ago')
  })
  it('has English for every entry and no Arabic left in the answers', () => {
    const arabic = /[\u0600-\u06FF]/
    const bad = [...Object.entries(EN_SIMPLE).filter(([, v]) => arabic.test(v)), ...EN_TMPL.filter(([, v]) => arabic.test(v))]
    expect(bad).toEqual([])
  })
  it('translates the page, new elements and attributes once English is on', async () => {
    localStorage.setItem('flux-lang', 'en')
    document.body.innerHTML = '<div dir="rtl"><button>تسجيل الدخول</button><input placeholder="كلمة المرور"></div>'
    const off = installAutoEnglish()
    expect(document.querySelector('button')?.textContent).toBe('Sign in')
    expect(document.querySelector('input')?.getAttribute('placeholder')).toBe('Password')
    expect(document.querySelector('div')?.getAttribute('dir')).toBe('ltr')
    const p = document.createElement('p'); p.textContent = 'جاري التحميل…'; document.body.appendChild(p)
    await Promise.resolve()
    expect(p.textContent).toBe('Loading…')
    off()
  })
})
