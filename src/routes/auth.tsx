import { createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '@/components/flux/auth-screen'
export const Route = createFileRoute('/auth')({
 head:()=>({meta:[{title:'حسابك — FLUX'},{name:'description',content:'إنشاء حساب FLUX أو تسجيل الدخول بأمان والتحقق بالبريد الإلكتروني.'},{property:'og:title',content:'حسابك — FLUX'},{property:'og:description',content:'مرحباً بك في FLUX. تواصل بأمان.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),
 component:AuthScreen,
})