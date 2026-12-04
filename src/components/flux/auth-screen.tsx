import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Eye, EyeOff, ShieldCheck, Mail, Lock, User, Sparkles, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { supabase } from '@/integrations/supabase/client'
import { lovable } from '@/integrations/lovable/index'
import { newUsernameSchema, passwordSchema } from '@/lib/flux/rules'
import { emailProblem } from '@/lib/flux/email-policy'
import { Logo, useTheme, AppMenu } from './primitives'
import { LinkDeviceSheet } from './device-link'
import { ParentalLoginSheet } from './parental'
import { GuestSupportSheet } from './guest-support'

export function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<string>('')
  const [resetMessage, setResetMessage] = useState('')
  const [resetError, setResetError] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const navigate = useNavigate()
  const { dark, toggle } = useTheme()
  const [sheet, setSheet] = useState<'' | 'qr' | 'parental' | 'support'>('')
  const sheetRef = useRef('')
  useEffect(() => { sheetRef.current = sheet }, [sheet])
  const afterLink = useCallback(() => { void navigate({ to: '/', replace: true }) }, [navigate])
  const afterParent = useCallback(() => { void navigate({ to: '/settings', search: { section: 'parental' }, replace: true }) }, [navigate])

  // warm up the chat screen while the person types, so the login opens it without a wait
  useEffect(() => { const t = window.setTimeout(() => { void import('./messenger') }, 400); return () => window.clearTimeout(t) }, [])

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user && sheetRef.current !== 'parental') {
        void navigate({ to: '/', replace: true })
      }
    })
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        void navigate({ to: '/', replace: true })
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [navigate])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)

    try {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('يرجى إدخال بريد إلكتروني صالح')
      }

      passwordSchema.parse(password)

      if (isSignUp) {
        const bad = emailProblem(email)
        if (bad) throw new Error(bad)
        const cleanUsername = newUsernameSchema.parse(username.replace(/^@/, ''))
        const taken = await supabase.rpc('flux_username_taken', { name: cleanUsername })
        if (taken.data) {
          throw new Error('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر')
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username: cleanUsername, display_name: cleanUsername },
            emailRedirectTo: window.location.origin,
          },
        })

        if (signUpError) {
          throw new Error(signUpError.message.includes('registered') ? 'هذا البريد مسجل بالفعل، يمكنك تسجيل الدخول مباشرة' : signUpError.message)
        }

        if (data.session) {
          void navigate({ to: '/', replace: true })
        } else {
          setModal('confirmEmail')
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInError) {
          if (/banned|user_banned/i.test(`${signInError.code ?? ''} ${signInError.message}`)) throw new Error('حسابك محظور من الإدارة. لو شايف إن ده بالغلط تواصل مع الدعم.')
          throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة')
        }
        void navigate({ to: '/', replace: true })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ غير متوقع، يرجى المحاولة لاحقاً')
    } finally {
      setBusy(false)
    }
  }

  async function handleGoogleSignIn() {
  setError('')
  try {
    const result = await lovable.auth.signInWithOAuth('google', {
      redirect_uri: `${window.location.origin}/`,
    })
    if (result.redirected) return
    if (result.error) {
      const msg = result.error.message || ''
      if (/popup|blocked/i.test(msg)) {
        setError('المتصفح منع نافذة جوجل — اسمح بالنوافذ المنبثقة وحاول مجدداً')
      } else if (/cancelled/i.test(msg)) {
        setError('تم إلغاء تسجيل الدخول بجوجل')
      } else {
        setError(`تعذر تسجيل الدخول بجوجل: ${msg}`)
      }
      return
    }
    await navigate({ to: '/', replace: true })
  } catch (e) {
    setError(`تعذر الاتصال بجوجل: ${e instanceof Error ? e.message : ''}`)
  }
  }
  

  return (
    <main className="auth-page min-h-screen w-full flex items-center justify-center p-4 bg-background relative overflow-hidden" dir="rtl">
      <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-primary/20 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-accent/20 blur-3xl pointer-events-none" />

      <div className="absolute top-3 left-3 z-20 flex items-center gap-2" dir="ltr">
        <AppMenu auth dark={dark} toggle={toggle} onSelect={v => { if (v === 'qr') setSheet('qr'); else if (v === 'parental') setSheet('parental'); else if (v === 'help') setSheet('support') }} />
        <button type="button" onClick={() => setSheet('support')} aria-label="مساعدة" style={{ height: 40, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(127,127,127,.35)', background: 'rgba(127,127,127,.16)', backdropFilter: 'blur(10px)', color: 'inherit', fontSize: 13, fontWeight: 700 }}>مساعدة</button>
      </div>

      <div className="auth-shell w-full max-w-md relative z-10">
        <div className="auth-cover text-center mb-6">
          <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-card/60 backdrop-blur-xl border border-border/50 shadow-xl mb-3">
            <Logo mark large />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center justify-center gap-2">
            FLUX <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">سوبر شات</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            {isSignUp ? 'أنشئ حسابك الجديد وتواصل بسهولة' : 'مرحباً بعودتك! سجّل دخولك للمتابعة'}
          </p>
        </div>

        <section className="auth-body p-6 sm:p-8 rounded-3xl bg-card/75 backdrop-blur-2xl border border-border/60 shadow-2xl">
          <Button
            type="button"
            variant="outline"
            className="w-full h-12 rounded-2xl font-semibold border-border/80 hover:bg-muted/60 transition-all flex items-center justify-center gap-3 mb-5 shadow-sm"
            onClick={handleGoogleSignIn}
          >
            <svg width="20" height="20" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            المتابعة باستخدام Google
          </Button>

          <div className="relative flex items-center justify-center my-5">
            <div className="border-t border-border/60 w-full" />
            <span className="bg-card px-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider absolute">
              أو بالبريد الإلكتروني
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <User size={14} className="text-primary" /> اسم المستخدم
                </label>
                <div className="relative">
                  <input
                    type="text"
                    dir="ltr"
                    required
                    placeholder="username"
                    value={username}
                    maxLength={24}
                    onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    className="w-full h-11 px-3.5 pl-8 rounded-xl bg-background/60 border border-border/80 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all text-sm font-mono"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-bold">@</span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Mail size={14} className="text-primary" /> البريد الإلكتروني
              </label>
              <input
                type="email"
                dir="ltr"
                required
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                maxLength={255}
                onChange={e => setEmail(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-background/60 border border-border/80 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Lock size={14} className="text-primary" /> كلمة المرور
                </label>
                {!isSignUp && (
                  <button
                    type="button"
                    onClick={() => { setResetMessage(''); setResetError(''); setModal('forgot') }}
                    className="text-[11px] text-primary hover:underline"
                  >
                    نسيت كلمة المرور؟
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  required
                  minLength={8}
                  maxLength={128}
                  placeholder="••••••••••"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full h-11 px-3.5 pl-10 rounded-xl bg-background/60 border border-border/80 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs leading-relaxed" role="alert">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-md mt-2"
            >
              {busy ? 'جارٍ المعالجة…' : isSignUp ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}
            </Button>
          </form>

          <div className="mt-6 pt-4 border-t border-border/50 text-center">
            <button
              type="button"
              onClick={() => { setIsSignUp(!isSignUp); setError('') }}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              {isSignUp ? (
                <>لديك حساب بالفعل؟ <span className="text-primary font-bold">تسجيل الدخول</span></>
              ) : (
                <>ليس لديك حساب؟ <span className="text-primary font-bold">إنشاء حساب جديد</span></>
              )}
            </button>
          </div>
        </section>

        <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-muted-foreground/80">
          <ShieldCheck size={14} className="text-primary" />
          <span>حسابك محمي وبياناتك خاصة بك</span>
          <span>·</span>
          <Link to="/" className="text-primary hover:underline">استكشاف كزائر</Link>
        </div>
      </div>

      {sheet === 'qr' && <LinkDeviceSheet onClose={() => setSheet('')} onLinked={afterLink} />}
      {sheet === 'parental' && <ParentalLoginSheet onClose={() => setSheet('')} onDone={afterParent} />}
      {sheet === 'support' && <GuestSupportSheet onClose={() => setSheet('')} defaultContact={email} />}

      <Dialog open={!!modal} onOpenChange={() => { setModal(''); setResetMessage(''); setResetError('') }}>
        <DialogContent dir="rtl" className="sm:max-w-md rounded-2xl">
          <DialogTitle>
            {modal === 'confirmEmail' ? 'تحقق من بريدك الإلكتروني' : modal === 'help' ? 'مساعدة' : 'استعادة كلمة المرور'}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            {modal === 'confirmEmail'
              ? `أرسلنا رابط التحقق إلى ${email}. يرجى فتح البريد وتأكيد الحساب لتسجيل الدخول.`
              : modal === 'help' ? 'لو نسيت كلمة المرور استخدم «نسيت كلمة المرور؟». لو عندك جهاز تاني مسجّل دخول، اختار «ربط جهاز» من القائمة (⋮). ولو عايز تراقب حساب ابنك اختار «الرقابة الأبوية».'
              : 'أدخل بريدك الإلكتروني وسنرسل إليك رابط إعادة تعيين كلمة المرور.'}
          </DialogDescription>
          {modal === 'forgot' && (
            <div className="space-y-3 pt-2">
              <input
                type="email"
                dir="ltr"
                placeholder="name@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border text-sm"
              />
              {resetMessage && <p role="status" className="text-xs text-primary">{resetMessage}</p>}
              {resetError && <p role="alert" className="form-error">{resetError}</p>}
              <Button
                className="w-full"
                disabled={resetBusy}
                onClick={async () => {
                  const address = email.trim()
                  if (!address) { setResetError('أدخل بريدك الإلكتروني أولاً.'); return }
                  setResetBusy(true)
                  setResetMessage('')
                  setResetError('')
                  try {
                    const { error: sendError } = await supabase.auth.resetPasswordForEmail(address, {
                      redirectTo: `${window.location.origin}/reset-password`,
                    })
                    if (sendError) throw sendError
                    setResetMessage('إذا كان هذا البريد مسجلاً، فسيصلك رابط الاستعادة. تحقّق من البريد ومجلد الرسائل غير المرغوب فيها.')
                  } catch {
                    setResetError('تعذر إرسال رابط الاستعادة الآن. حاول مرة أخرى بعد قليل.')
                  } finally {
                    setResetBusy(false)
                  }
                }}
              >
                {resetBusy ? 'جارٍ الإرسال…' : 'إرسال الرابط'}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </main>
  )
}
