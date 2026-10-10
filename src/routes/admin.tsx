import { createFileRoute } from '@tanstack/react-router'
import { AdminPanel } from '@/components/flux/admin-panel'
// Access is decided client-side from the signed-in session; non-admins see a 404 screen and every server call re-checks role + AAL2.
export const Route=createFileRoute('/admin')({
 ssr:false,
 head:()=>({meta:[{title:'إدارة FLUX'},{name:'description',content:'إدارة FLUX الآمنة.'},{property:'og:title',content:'إدارة FLUX'},{property:'og:description',content:'الوصول المصرح لإدارة FLUX.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'}]}),
 component:AdminPanel,
})
