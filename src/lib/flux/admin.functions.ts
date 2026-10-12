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
  const reportsRaw=canAdmin(role,'reports')?await context.supabase.from('reports').select('*').order('created_at',{ascending:false}):null
  // Sign media in frozen report snapshots so moderators can play voice/images.
  const reports=reportsRaw?{data:await Promise.all((reportsRaw.data??[]).map(async r=>({...r,snapshot:Array.isArray(r.snapshot)?await Promise.all((r.snapshot as Record<string,string|null>[]).map(async (m):Promise<Record<string,string|null>>=>{const p=typeof m?.['attachment_path']==='string'?m['attachment_path'] as string:null;if(!p)return m;const s=await supabaseAdmin.storage.from('attachments').createSignedUrl(p,3600);return {...m,url:s.data?.signedUrl??null}})):[] as Record<string,string|null>[]})))}:null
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
export const adminSetRole=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({handle:z.string().trim().min(1).max(60),role:z.enum(['none','support','content','operations','general_manager'])}).parse(data)).handler(async({context,data})=>{
  // The database function re-checks general_manager + AAL2 and writes the audit row atomically.
  const r=await context.supabase.rpc('flux_admin_set_role' as never,{handle:data.handle,new_role:data.role} as never)
  if(r.error)throw new Error(r.error.message)
  return {ok:true}
})
