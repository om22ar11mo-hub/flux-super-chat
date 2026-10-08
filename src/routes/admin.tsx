import { createFileRoute, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { createClient } from '@supabase/supabase-js'
import { AdminPanel } from '@/components/flux/admin-panel'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
// The public URL returns an HTTP 404 unless a signed-in administrator cookie is present.
const checkAdminPage = createServerFn({method:'GET'}).handler(async()=>{
 const request=getRequest(); const token=request.headers.get('cookie')?.split(';').map(c=>c.trim()).find(c=>c.startsWith('flux-admin='))?.slice(11)
 const url=process.env['SUPABASE_URL'];const key=process.env['SUPABASE_PUBLISHABLE_KEY'];
 if(!token||!url||!key)return false
 const client=createClient(url,key,{auth:{persistSession:false},global:{headers:{Authorization:`Bearer ${token}`},fetch:(input,init)=>{const headers=new Headers(init?.headers);headers.set('apikey',key);return fetch(input,{...init,headers})}}})
 const user=await client.auth.getUser(token);if(!user.data.user)return false
 const roles=await client.from('user_roles').select('role').eq('user_id',user.data.user.id)
 return !!roles.data?.length
})
export const Route=createFileRoute('/admin')({
 beforeLoad:async()=>{if(!await checkAdminPage())throw notFound()},
 head:()=>({meta:[{title:'إدارة FLUX'},{name:'description',content:'إدارة FLUX الآمنة.'},{property:'og:title',content:'إدارة FLUX'},{property:'og:description',content:'الوصول المصرح لإدارة FLUX.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'}]}),
 component:AdminPanel,
 notFoundComponent:()=> <div className="admin-denied" dir="rtl"><h1>404</h1><h2>الصفحة غير موجودة</h2><Button asChild><Link to="/">العودة إلى FLUX</Link></Button></div>,
})