import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'
import { canAdmin } from './rules'

const RANK = ['general_manager', 'operations', 'content', 'support']
const topRole = (rows?: { role: string }[] | null) => (rows ?? []).map(r => r.role).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0]

export const adminData = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const roles=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId)
 if(!roles.data?.length || context.claims.aal!=='aal2') throw new Error('Not found')
 const role=topRole(roles.data); if(!role) throw new Error("Not found")
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 const usersRaw=canAdmin(role,'users')?await supabaseAdmin.from('profiles').select('*'):null
 const emailMap:Record<string,string>={};const metaMap:Record<string,{c:string|null;l:string|null}>={}
 if(usersRaw){const lu=await supabaseAdmin.auth.admin.listUsers({page:1,perPage:1000});(lu.data?.users??[]).forEach(u=>{emailMap[u.id]=u.email??'';metaMap[u.id]={c:u.created_at??null,l:u.last_sign_in_at??null}})}
 const users=usersRaw?{data:(usersRaw.data??[]).map(u=>({...u,email:emailMap[u.id]??'',auth_created_at:metaMap[u.id]?.c??null,last_sign_in_at:metaMap[u.id]?.l??null}))}:null
 const aiRaw=canAdmin(role,'ai')?await (supabaseAdmin as unknown as {from:(t:string)=>{select:(c:string)=>{order:(c:string,o:{ascending:boolean})=>{limit:(n:number)=>PromiseLike<{data:unknown[]|null}>}}}}).from('ai_usage').select('*').order('created_at',{ascending:false}).limit(200):null
 const aiLogs=(aiRaw?.data??[]) as {id:string;user_id:string|null;mode:string;question:string|null;answer:string|null;status:string;error:string|null;created_at:string}[]
  const reportsRaw=canAdmin(role,'reports')?await context.supabase.from('reports').select('*').order('created_at',{ascending:false}):null
    const reports=reportsRaw?{data:await Promise.all((reportsRaw.data??[]).map(async r=>({...r,snapshot:Array.isArray(r.snapshot)?await Promise.all((r.snapshot as Record<string,string|null>[]).map(async (m):Promise<Record<string,string|null>>=>{const p=typeof m?.['attachment_path']==='string'?m['attachment_path'] as string:null;if(!p)return m;const {data:validMsg}=await supabaseAdmin.from('messages').select('id').eq('attachment_path',p).or(`sender_id.eq.${r.reported_id},sender_id.eq.${r.reporter_id}`).limit(1).maybeSingle();if(!validMsg)return {...m,url:null};const s=await supabaseAdmin.storage.from('attachments').createSignedUrl(p,3600);return {...m,url:s.data?.signedUrl??null}})):[] as Record<string,string|null>[]})))}:null
 const communities=canAdmin(role,'communities')?await supabaseAdmin.from('communities').select('*'):null
 const logs=canAdmin(role,'audit')?await context.supabase.from('audit_log').select('*').order('created_at',{ascending:false}).limit(100):null
 const team=canAdmin(role,'team')?await supabaseAdmin.from('user_roles').select('*'):null
 const counts=canAdmin(role,'overview')?await Promise.all([supabaseAdmin.from('profiles').select('id',{count:'exact',head:true}),supabaseAdmin.from('messages').select('id',{count:'exact',head:true}).is('deleted_at',null),supabaseAdmin.from('reports').select('id',{count:'exact',head:true})]):[]
 const since=new Date(Date.now()-14*864e5).toISOString()
 const msgs=canAdmin(role,'analytics')?await supabaseAdmin.from('messages').select('created_at,kind').gte('created_at',since).limit(20000):null
 const dayMap:Record<string,number>={};const kindMap:Record<string,number>={}
 ;(msgs?.data??[]).forEach(m=>{const d=String(m.created_at).slice(0,10);dayMap[d]=(dayMap[d]??0)+1;kindMap[m.kind]=(kindMap[m.kind]??0)+1})
 const messageDays=Object.entries(dayMap).map(([day,count])=>({day,count}));const kinds=Object.entries(kindMap).map(([kind,count])=>({kind,count}))
 return {role,messageDays,kinds,aiLogs,users:users?.data??[],reports:reports?.data??[],communities:communities?.data??[],logs:logs?.data??[],team:team?.data??[],counts:counts.map(c=>c.count??0)}
})

export const adminAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({action:z.enum(['ban','freeze','unban','restrict','dismiss','suspend','remove','broadcast']),id:z.string().uuid().optional(),body:z.string().trim().max(2000).optional()}).parse(data)).handler(async({context,data})=>{
 const roles=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId)
 const role=topRole(roles.data); const section=['ban','freeze','unban','restrict'].includes(data.action)?'users':data.action==='dismiss'?'reports':data.action==='broadcast'?'notifications':'communities'
 if(!role||!canAdmin(role,section)||context.claims.aal!=='aal2')throw new Error('Not found')
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 const result=await context.supabase.rpc('flux_admin_action',{action_name:data.action,target:data.id??'00000000-0000-0000-0000-000000000000',body_text:data.body??''})
 if(result.error)throw new Error(result.error.message)
  if((data.action==='ban'||data.action==='unban')&&data.id){const b=await supabaseAdmin.auth.admin.updateUserById(data.id,{ban_duration:data.action==='ban'?'876000h':'none'});if(b.error)throw new Error(b.error.message)}
  return {ok:true}
})

export const adminSetRole=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({handle:z.string().trim().min(1).max(60),role:z.enum(['none','support','content','operations','general_manager'])}).parse(data)).handler(async({context,data})=>{
  const r=await context.supabase.rpc('flux_admin_set_role',{handle:data.handle,new_role:data.role})
  if(r.error)throw new Error(r.error.message)
  return {ok:true}
})

export const adminAddMember=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({community:z.string().uuid(),handle:z.string().trim().min(1).max(64)}).parse(data)).handler(async({data,context})=>{
  const roles=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId)
  const role=topRole(roles.data)
  if(!role||!canAdmin(role,'communities')||context.claims.aal!=='aal2')throw new Error('Not found')
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const h=data.handle.replace(/^@/,'').toLowerCase().replace(/[^a-z0-9_-]/g,'')
  const u=await supabaseAdmin.from('profiles').select('id').or(`username.eq.${h},public_id.eq.${h}`).limit(1).maybeSingle()
  if(!u.data)throw new Error('المستخدم غير موجود')
  const r=await (context.supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> }).rpc('flux_admin_add_member',{comm:data.community,target:u.data.id})
  if(r.error)throw new Error(r.error.message)
  return {ok:true}
})
