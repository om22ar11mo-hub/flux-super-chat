import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, LogIn, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { MAX_ACCOUNTS, addAccount, readAccounts, rememberCurrent } from '@/lib/flux/accounts'
import { isExistingEmailSignup, passwordSchema, usernameSchema } from '@/lib/flux/rules'
import { useIsChild } from '@/lib/flux/parental-state'
import { emailProblem } from '@/lib/flux/email-policy'

export const Route = createFileRoute('/add-account')({
  head: () => ({ meta: [
    { title: 'إضافة حساب — FLUX' },
    { name: 'description', content: 'أضف حساب FLUX آخر إلى هذا الجهاز بتسجيل الدخول أو إنشاء حساب جديد.' },
    { property: 'og:title', content: 'إضافة حساب — FLUX' },
    { property: 'og:description', content: 'أضف حساباً آخر إلى FLUX أو أنشئ حساباً جديداً.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: AddAccountPage,
})

/** Its own page: log in with another account, or create a new one, without losing the current account. */
function AddAccountPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [username, setUsername] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false)
  const [count, setCount] = useState(readAccounts().length)
  // «نسيت كلمة السر»: send a reset link to the email, then the user types the new password in the normal form
  const [forgot, setForgot] = useState(false)
  const [fMsg, setFMsg] = useState(''); const [cool, setCool] = useState(0)

  useEffect(() => {
    if (cool <= 0) return
    const t = setTimeout(() => setCool(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cool])

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getSession()
      if (!data.session) { void navigate({ to: '/auth', replace: true }); return }
      await rememberCurrent(); setCount(readAccounts().length)
    })()
  }, [navigate])

  const isChild = useIsChild()
  const full = count >= MAX_ACCOUNTS || isChild === true

  async function login() {
    if (busy || !email.trim() || !pw) return
    setBusy(true); const r = await addAccount(email, pw); setBusy(false)
    if (!r.ok) { toast.error(r.error ?? 'تعذر إضافة الحساب'); return }
    toast.success('تمت إضافة الحساب'); window.location.assign('/')
  }

  async function sendReset() {
    const em = email.trim().toLowerCase()
    if (busy || cool > 0) return
    if (!em) { toast.error('اكتب الإيميل الأول'); return }
    setBusy(true)
    await rememberCurrent() // keep the current account safe in case the link opens in this browser
    const { error } = await supabase.auth.resetPasswordForEmail(em, { redirectTo: `${window.location.origin}/reset-password` })
    setBusy(false)
    if (error) { toast.error('مقدرناش نبعت دلوقتي. جرّب تاني بعد شوية.'); return }
    setCool(60)
    setFMsg('لو الإيميل ده مسجّل عندنا هيوصلك لينك. افتحه وغيّر كلمة السر، وبعدين ارجع هنا واكتب كلمة السر الجديدة. بص في الـ Spam كمان.')
  }

  async function signup() {
    if (busy) return
    setBusy(true)
    try {
      if (readAccounts().length >= MAX_ACCOUNTS) throw new Error(`وصلت للحد الأقصى (${MAX_ACCOUNTS} حسابات)`)
      const em = email.trim().toLowerCase()
      const bad = emailProblem(em); if (bad) throw new Error(bad)
      if (readAccounts().some(a => a.email.toLowerCase() === em)) throw new Error('هذا البريد الإلكتروني موجود بالفعل. اختر «تسجيل الدخول» لإضافته.')
      const parsed = passwordSchema.safeParse(pw); if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'باسورد ضعيف')
      const u = usernameSchema.safeParse(username.replace(/^@/, '')); if (!u.success) throw new Error(u.error.issues[0]?.message ?? 'اسم مستخدم غير صالح')
      const taken = await supabase.rpc('flux_username_taken', { name: u.data })
      if (taken.data) throw new Error('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر')
      await rememberCurrent() // keep the current account safe before the new one signs in
      const { data, error } = await supabase.auth.signUp({ email: em, password: pw, options: { data: { username: u.data, display_name: u.data }, emailRedirectTo: window.location.origin } })
      if (error) throw new Error(/registered|already/i.test(error.message) ? 'هذا البريد الإلكتروني موجود بالفعل. اختر «تسجيل الدخول» لإضافة الحساب.' : error.message)
      if (isExistingEmailSignup(data.user)) throw new Error('هذا البريد الإلكتروني موجود بالفعل. اختر «تسجيل الدخول» لإضافة الحساب.')
      if (data.session) { await rememberCurrent(); toast.success('تم إنشاء الحساب وإضافته'); window.location.assign('/'); return }
      setSent(true)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'حصل خطأ') } finally { setBusy(false) }
  }

  return <main className="profile-page acct-page" dir="rtl">
    <header className="acct-top"><button type="button" aria-label="رجوع" onClick={() => navigate({ to: '/settings', search: { section: 'accounts' } })}><ArrowRight /></button><h1>إضافة حساب</h1></header>
    <div style={{ display: 'flex', gap: 8, margin: '8px 0 14px' }}>
      <button type="button" className={mode === 'login' ? 'acct-save' : 'acct-ghost'} style={{ flex: 1 }} onClick={() => { setMode('login'); setSent(false) }}><LogIn size={15} style={{ verticalAlign: 'middle' }} /> تسجيل الدخول</button>
      <button type="button" className={mode === 'signup' ? 'acct-save' : 'acct-ghost'} style={{ flex: 1 }} onClick={() => { setMode('signup'); setSent(false) }}><UserPlus size={15} style={{ verticalAlign: 'middle' }} /> إنشاء حساب</button>
    </div>
    {isChild && <p className="subtle">حسابك تحت رقابة أبوية، فمش متاح تضيف حسابات تانية.</p>}
    {!isChild && full && <p className="subtle">وصلت للحد الأقصى ({MAX_ACCOUNTS} حسابات). شيل حساب من صفحة الحسابات الأول.</p>}
    {sent ? <section className="acct-card"><div className="acct-body"><p>بعتنا رسالة تأكيد على <b dir="ltr">{email}</b>. أكّد الإيميل، وبعدها ارجع هنا واختار «تسجيل الدخول» عشان الحساب يتضاف.</p></div></section>
      : <section className="acct-card"><div className="acct-body">
        {mode === 'signup' && <label className="acct-field">اسم المستخدم<input dir="ltr" autoComplete="off" value={username} maxLength={24} onChange={e => setUsername(e.target.value)} /></label>}
        <label className="acct-field">الإيميل<input dir="ltr" type="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="acct-field">الباسورد
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <input dir="ltr" type={showPw ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void (mode === 'login' ? login() : signup()) }} style={{ width: '100%', paddingRight: 42 }} />
            <Button type="button" variant="ghost" size="icon" aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} title={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPw(v => !v)} style={{ position: 'absolute', right: 4, width: 34, height: 34 }}>
              {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
            </Button>
          </div>
        </label>
        <button type="button" className="acct-save" disabled={busy || full || !email.trim() || !pw || (mode === 'signup' && !username.trim())} onClick={() => void (mode === 'login' ? login() : signup())}>{mode === 'login' ? 'دخول وإضافة' : 'إنشاء الحساب'}</button>
        <small>لازم يكون إيميل مختلف عن الحسابات المضافة. الدخول بجوجل في الحسابات الإضافية مش متاح حالياً.</small>
        {mode === 'login' && !full && <button type="button" className="acct-ghost" style={{ marginTop: 6 }} onClick={() => { setForgot(v => !v); setFMsg('') }}>نسيت كلمة السر؟</button>}
        {mode === 'login' && !full && forgot && <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
          <p className="subtle">اكتب إيميل الحساب فوق وهنبعتلك لينك تغيّر منه كلمة السر.</p>
          <button type="button" className="acct-save" disabled={busy || cool > 0 || !email.trim()} onClick={() => void sendReset()}>{cool > 0 ? `إعادة الإرسال بعد ${cool} ث` : 'ابعتلي اللينك'}</button>
          {fMsg && <p role="status" className="subtle">{fMsg}</p>}
        </div>}
      </div></section>}
  </main>
}
