import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'
import { canAdmin } from './rules'
export const adminData = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const roles=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId)
 if(!roles.data?.length || context.claims.aal!=='aal2') throw new Error('Not found')
 const role=roles.data[0]?.role; if(!role) throw new Error("Not found")
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 const users=canAdmin(role,'users')?await supabaseAdmin.from('profiles').select('*'):null
 const reports=canAdmin(role,'reports')?await context.supabase.from('reports').select('*').order('created_at',{ascending:false}):null
 const communities=canAdmin(role,'communities')?await supabaseAdmin.from('communities').select('*'):null
 const logs=canAdmin(role,'audit')?await context.supabase.from('audit_log').select('*').order('created_at',{ascending:false}).limit(100):null
 const team=canAdmin(role,'team')?await supabaseAdmin.from('user_roles').select('*'):null
 const counts=canAdmin(role,'overview')?await Promise.all(['profiles','messages','reports'].map(table=>supabaseAdmin.from(table as 'profiles').select('id',{count:'exact',head:true}))):[]
 return {role,users:users?.data??[],reports:reports?.data??[],communities:communities?.data??[],logs:logs?.data??[],team:team?.data??[],counts:counts.map(c=>c.count??0)}
})
export const adminAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({action:z.enum(['ban','freeze','unban','dismiss','suspend','remove','broadcast']),id:z.string().uuid().optional(),body:z.string().trim().max(2000).optional()}).parse(data)).handler(async({context,data})=>{
 const roles=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId)
 const role=roles.data?.[0]?.role; const section=['ban','freeze','unban'].includes(data.action)?'users':data.action==='dismiss'?'reports':data.action==='broadcast'?'notifications':'communities'
 if(!role||!canAdmin(role,section)||context.claims.aal!=='aal2')throw new Error('Not found')
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 // An atomic database RPC performs the mutation and immutable audit together.
 const result=await context.supabase.rpc('flux_admin_action',{action_name:data.action,target:data.id??'00000000-0000-0000-0000-000000000000',body_text:data.body??''})
 if(result.error)throw new Error(result.error.message)
 return {ok:true}
})
