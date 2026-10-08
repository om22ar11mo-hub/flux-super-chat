import { createServerFn } from '@tanstack/react-start'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { otpSchema, passwordSchema } from './rules'
function authClient() {
 const url = process.env['SUPABASE_URL']; const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
 if (!url || !key) throw new Error('خدمة الحسابات غير متاحة')
 return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers }) } } })
}
export const beginLogin = createServerFn({ method: 'POST' }).inputValidator((data) => z.object({ email: z.string().email().max(255), password: passwordSchema, redirect: z.string().url() }).parse(data)).handler(async ({ data }) => {
 const client = authClient(); const login = await client.auth.signInWithPassword({ email: data.email, password: data.password });
 if (login.error || !login.data.user) throw new Error('البريد أو كلمة المرور غير صحيحة')
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const profile = await supabaseAdmin.from('profiles').select('status').eq('id', login.data.user.id).single();
 if (profile.data?.status !== 'active') throw new Error('هذا الحساب غير متاح')
 const send = await client.auth.signInWithOtp({ email: data.email, options: { shouldCreateUser: false, emailRedirectTo: data.redirect } });
 if (send.error) throw new Error(send.error.message)
 const challenge = await supabaseAdmin.from('login_challenges').insert({ user_id: login.data.user.id, email: data.email }).select('id').single();
 if (challenge.error || !challenge.data) throw new Error('تعذر إرسال رمز التحقق')
 return { challengeId: challenge.data.id }
})
export const finishLogin = createServerFn({ method: 'POST' }).inputValidator((data) => z.object({ challengeId: z.string().uuid(), code: otpSchema }).parse(data)).handler(async ({ data }) => {
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const challenge = await supabaseAdmin.from('login_challenges').select('*').eq('id', data.challengeId).eq('consumed', false).single();
 if (!challenge.data || Date.parse(challenge.data.expires_at) < Date.now()) throw new Error('انتهت صلاحية الرمز؛ أعد تسجيل الدخول')
 const result = await authClient().auth.verifyOtp({ email: challenge.data.email, token: data.code, type: 'email' });
 if (result.error || !result.data.session || result.data.user?.id !== challenge.data.user_id) throw new Error('رمز التحقق غير صحيح')
 const used = await supabaseAdmin.from('login_challenges').update({ consumed: true }).eq('id', data.challengeId).eq('consumed', false).select('id').single();
 if (!used.data) throw new Error('تم استخدام الرمز بالفعل')
 return { access_token: result.data.session.access_token, refresh_token: result.data.session.refresh_token }
})
