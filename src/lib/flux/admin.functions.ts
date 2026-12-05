import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { ADMIN_SECTION_IDS, roleSections } from './rules'

import { usernameSchema } from './rules'

/** Reads every account page by page (one page holds at most 1000), so nobody is missing once there are more users. */
async function listAllUsers(c: Pick<SupabaseClient, 'auth'>): Promise<User[]> {
  const all: User[] = []
  for (let page = 1; page <= 50; page++) {
    const r = await c.auth.admin.listUsers({ page, perPage: 1000 })
    const batch = r.data?.users ?? []
    all.push(...batch)
    if (batch.length < 1000) break
  }
  return all
}

const RANK = ['general_manager', 'operations', 'content', 'support']
const topRole = (rows?: { role: string }[] | null) => (rows ?? []).map(r => r.role).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0]
/** The one account that owns the admin team. It always needs the authenticator app and is the only one who can add admins. */
const MAIN_ADMIN_EMAIL = 'om22ar11mo@gmail.com'

// tables created by 20261121000000_flux_v4.sql are not in the generated types
type Loose = { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => any } // eslint-disable-line @typescript-eslint/no-explicit-any
const loose = (c: unknown) => c as Loose

type Ctx = { supabase: unknown; userId: string; claims: { aal?: string; email?: string } }

/** Role of the caller if the caller may use the admin panel: needs AAL2 (authenticator app), or "password" mode set by the main admin. */
async function adminAccessBase(context: Ctx): Promise<{ role: string; mode: 'mfa' | 'password' } | null> {
  const roles = await (context.supabase as { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => PromiseLike<{ data: { role: string }[] | null }> } } }).from('user_roles').select('role').eq('user_id', context.userId)
  const role = topRole(roles.data)
  if (!role) return null
  if (context.claims.aal === 'aal2') return { role, mode: 'mfa' }
  if ((context.claims.email ?? '').toLowerCase() === MAIN_ADMIN_EMAIL) return null
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  const m = await loose(supabaseAdmin).from('admin_auth_mode').select('mode').eq('user_id', context.userId).maybeSingle()
  return m.data?.mode === 'password' ? { role, mode: 'password' } : null
}
/** Role, login mode and the sections this admin may use: the main admin gets everything; others get what the main admin ticked for them, or their role's defaults. */
async function adminAccess(context: Ctx): Promise<{ role: string; mode: 'mfa' | 'password'; sections: string[] } | null> {
  const base = await adminAccessBase(context)
  if (!base) return null
  if ((context.claims.email ?? '').toLowerCase() === MAIN_ADMIN_EMAIL) return { ...base, sections: [...ADMIN_SECTION_IDS] }
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
    const r = await loose(supabaseAdmin).from('admin_permissions').select('sections').eq('user_id', context.userId).maybeSingle()
    if (!r.error && Array.isArray(r.data?.sections)) return { ...base, sections: (r.data.sections as string[]).filter(x => (ADMIN_SECTION_IDS as readonly string[]).includes(x)) }
  } catch { /* table not installed yet: use the role defaults */ }
  return { ...base, sections: roleSections(base.role) }
}
const ROLE_AR_SERVER: Record<string, string> = { general_manager: 'مدير عام', operations: 'عمليات', content: 'مراجعة محتوى', support: 'دعم فني' }
const CHIEF_MSG = 'ده الجنرال الرئيس، مينفعش حد يلمسه'
const isMain = (c: Ctx) => (c.claims.email ?? '').toLowerCase() === MAIN_ADMIN_EMAIL && c.claims.aal === 'aal2'

/** Someone who is not on the admin team opened the admin page: keep a record, and tell the general manager (at most one note per person per hour). */
async function logAdminProbe(c: Ctx) {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
    const db = loose(supabaseAdmin)
    const since = new Date(Date.now() - 3600e3).toISOString()
    const recent = await db.from('admin_probe_log').select('id').eq('user_id', c.userId).gte('at', since).limit(1)
    if (recent.error || (recent.data ?? []).length) return // not installed yet, or already logged this hour
    await db.from('admin_probe_log').insert({ user_id: c.userId, email: c.claims.email ?? null, path: '/admin' })
    await db.from('admin_notifications').insert({ kind: 'system', title: 'محاولة دخول للوحة الإدارة', body: `${c.claims.email ?? 'حساب'} فتح صفحة الإدارة وهو مش في فريق الإدارة`, ref: { user_id: c.userId } })
  } catch { /* logging must never break the page */ }
}

export const adminData = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const access=await adminAccess(context as unknown as Ctx); if(!access){await logAdminProbe(context as unknown as Ctx);throw new Error('Not found')}
 const role=access.role
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 const usersRaw=(access?.sections.includes('users')??false)?await supabaseAdmin.from('profiles').select('*'):null
 const emailMap:Record<string,string>={};const metaMap:Record<string,{c:string|null;l:string|null;p:string[];ok:boolean}>={}
 if(usersRaw){const lu=await listAllUsers(supabaseAdmin);lu.forEach(u=>{emailMap[u.id]=u.email??'';const ps=(u.app_metadata as {providers?:string[];provider?:string}|undefined);metaMap[u.id]={c:u.created_at??null,l:u.last_sign_in_at??null,p:ps?.providers?.length?ps.providers:ps?.provider?[ps.provider]:['email'],ok:!!u.email_confirmed_at}})}
 const soRaw=usersRaw?await loose(supabaseAdmin).from('signout_log').select('user_id,at').order('at',{ascending:false}).limit(1000):null
 const soMap:Record<string,string>={};((soRaw?.data??[]) as {user_id:string;at:string}[]).forEach(r=>{if(!soMap[r.user_id])soMap[r.user_id]=r.at})
 const avMap:Record<string,string>={}
 if(usersRaw){const rowsAv=(usersRaw.data??[]) as {id:string;avatar_url?:string|null}[];const paths=[...new Set(rowsAv.map(u=>u.avatar_url).filter((x):x is string=>!!x&&!/^https?:/i.test(x)))]
  rowsAv.forEach(u=>{if(u.avatar_url&&/^https?:/i.test(u.avatar_url))avMap[u.id]=u.avatar_url})
  try{for(let i=0;i<paths.length;i+=100){const part=paths.slice(i,i+100);const sg=await supabaseAdmin.storage.from('avatars').createSignedUrls(part,3600);const byPath=new Map<string,string>();(sg.data??[]).forEach(x=>{if(x.path&&x.signedUrl)byPath.set(x.path,x.signedUrl)});rowsAv.forEach(u=>{const sp=u.avatar_url?byPath.get(u.avatar_url):undefined;if(sp)avMap[u.id]=sp})}}catch{/* photos are optional */}}
 const users=usersRaw?{data:(usersRaw.data??[]).map(u=>({...u,last_signout_at:soMap[u.id]??null,avatar_signed:avMap[u.id]??null,email:emailMap[u.id]??'',auth_created_at:metaMap[u.id]?.c??null,last_sign_in_at:metaMap[u.id]?.l??null,providers:metaMap[u.id]?.p??[],email_confirmed:metaMap[u.id]?.ok??false}))}:null
 const aiRaw=(access?.sections.includes('ai')??false)?await (supabaseAdmin as unknown as {from:(t:string)=>{select:(c:string)=>{order:(c:string,o:{ascending:boolean})=>{limit:(n:number)=>PromiseLike<{data:unknown[]|null}>}}}}).from('ai_usage').select('*').order('created_at',{ascending:false}).limit(200):null
 const aiLogs=(aiRaw?.data??[]) as {id:string;user_id:string|null;mode:string;question:string|null;answer:string|null;status:string;error:string|null;created_at:string}[]
  const reportsRaw=(access?.sections.includes('reports')??false)?await supabaseAdmin.from('reports').select('*').order('created_at',{ascending:false}):null
    const reports=reportsRaw?{data:await Promise.all((reportsRaw.data??[]).map(async r=>({...r,snapshot:Array.isArray(r.snapshot)?await Promise.all((r.snapshot as Record<string,string|null>[]).map(async (m):Promise<Record<string,string|null>>=>{const p=typeof m?.['attachment_path']==='string'?m['attachment_path'] as string:null;if(!p)return m;const {data:validMsg}=await supabaseAdmin.from('messages').select('id').eq('attachment_path',p).or(`sender_id.eq.${r.reported_id},sender_id.eq.${r.reporter_id}`).limit(1).maybeSingle();if(!validMsg)return {...m,url:null};const s=await supabaseAdmin.storage.from('attachments').createSignedUrl(p,3600);return {...m,url:s.data?.signedUrl??null}})):[] as Record<string,string|null>[]})))}:null
 const communities=(access?.sections.includes('communities')??false)?await supabaseAdmin.from('communities').select('*'):null
 const logs=(access?.sections.includes('audit')??false)?await supabaseAdmin.from('audit_log').select('*').order('created_at',{ascending:false}).limit(100):null
 const team=(access?.sections.includes('team')??false)?await supabaseAdmin.from('user_roles').select('*'):null
 const permsRaw=(access?.sections.includes('team')??false)?await loose(supabaseAdmin).from('admin_permissions').select('user_id,sections'):null
 const counts=(access?.sections.includes('overview')??false)?await Promise.all([supabaseAdmin.from('profiles').select('id',{count:'exact',head:true}),supabaseAdmin.from('messages').select('id',{count:'exact',head:true}).is('deleted_at',null),supabaseAdmin.from('reports').select('id',{count:'exact',head:true})]):[]
 const since=new Date(Date.now()-14*864e5).toISOString()
 const msgs=(access?.sections.includes('analytics')??false)?await supabaseAdmin.from('messages').select('created_at,kind').gte('created_at',since).limit(20000):null
 const dayMap:Record<string,number>={};const kindMap:Record<string,number>={}
 ;(msgs?.data??[]).forEach(m=>{const d=String(m.created_at).slice(0,10);dayMap[d]=(dayMap[d]??0)+1;kindMap[m.kind]=(kindMap[m.kind]??0)+1})
 const messageDays=Object.entries(dayMap).map(([day,count])=>({day,count}));const kinds=Object.entries(kindMap).map(([kind,count])=>({kind,count}))
 const devRaw=(access?.sections.includes('users')??false)?await loose(supabaseAdmin).from('user_devices').select('user_id,device_key,label,last_seen').order('last_seen',{ascending:false}).limit(5000):null
 const devices=(devRaw?.data??[]) as {user_id:string;device_key:string;label:string|null;last_seen:string}[]
 const modeRaw=role==='general_manager'?await loose(supabaseAdmin).from('admin_auth_mode').select('user_id,mode'):null
 const modes=(modeRaw?.data??[]) as {user_id:string;mode:'mfa'|'password'}[]
 const evRaw=(access?.sections.includes('users')??false)?await loose(supabaseAdmin).from('security_events').select('user_id,kind,label,created_at').order('created_at',{ascending:false}).limit(60):null
 const securityEvents=(evRaw?.data??[]) as {user_id:string;kind:string;label:string|null;created_at:string}[]
 const plRaw=(access?.sections.includes('parental')??false)?await loose(supabaseAdmin).from('parental_links').select('id,parent_id,child_id,status,created_at').order('created_at',{ascending:false}).limit(300):null
 const pvRaw=(access?.sections.includes('parental')??false)?await loose(supabaseAdmin).from('parental_view_log').select('id,parent_id,child_id,kind,at').order('at',{ascending:false}).limit(200):null
 const parentalLinks=(plRaw?.data??[]) as {id:string;parent_id:string;child_id:string;status:string;created_at:string}[]
 const parentalViews=(pvRaw?.data??[]) as {id:string;parent_id:string;child_id:string;kind:string;at:string}[]
 let officialId:string|null=null;let officialStories:{id:string;body:string|null;media_kind:string|null;bg:string|null;created_at:string;expires_at:string;views:{viewer_id:string;viewed_at:string}[]}[]=[]
 if((access?.sections.includes('notifications')??false)){
  const oc=await loose(supabaseAdmin).from('app_config').select('value').eq('key','official_user_id').maybeSingle()
  officialId=(oc.data?.value as string|undefined)||null
  if(officialId){
   const st=await supabaseAdmin.from('statuses').select('id,body,media_kind,bg,created_at,expires_at').eq('user_id',officialId).order('created_at',{ascending:false}).limit(30)
   const ids=(st.data??[]).map(x=>x.id)
   const vw=ids.length?await supabaseAdmin.from('status_views').select('status_id,viewer_id,viewed_at').in('status_id',ids).order('viewed_at',{ascending:false}).limit(5000):{data:[] as {status_id:string;viewer_id:string;viewed_at:string}[]}
   officialStories=(st.data??[]).map(x=>({...x,views:(vw.data??[]).filter(v=>v.status_id===x.id).map(v=>({viewer_id:v.viewer_id,viewed_at:v.viewed_at}))}))
  }
 }
 return {role,mode:access.mode,sections:access.sections,perms:(permsRaw?.data??[]) as {user_id:string;sections:string[]}[],isMain:isMain(context as unknown as Ctx),parentalLinks,parentalViews,securityEvents,devices,modes,officialId,officialStories,messageDays,kinds,aiLogs,users:users?.data??[],reports:reports?.data??[],communities:communities?.data??[],logs:logs?.data??[],team:team?.data??[],counts:counts.map(c=>c.count??0)}
})


export const adminAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({action:z.enum(['ban','freeze','unban','restrict','dismiss','suspend','remove','broadcast']),id:z.string().uuid().optional(),body:z.string().trim().max(2000).optional()}).parse(data)).handler(async({context,data})=>{
 const access=await adminAccess(context as unknown as Ctx); const role=access?.role; const section=['ban','freeze','unban','restrict'].includes(data.action)?'users':data.action==='dismiss'?'reports':data.action==='broadcast'?'notifications':'communities'
 if(!role||!(access?.sections.includes(section)??false))throw new Error('Not found')
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 if(['ban','freeze','restrict'].includes(data.action)&&data.id){const tu=await supabaseAdmin.auth.admin.getUserById(data.id);if((tu.data?.user?.email??'').toLowerCase()===MAIN_ADMIN_EMAIL)throw new Error(CHIEF_MSG)}
 const result=await context.supabase.rpc('flux_admin_action',{action_name:data.action,target:data.id??'00000000-0000-0000-0000-000000000000',body_text:data.body??''})
 if(result.error)throw new Error(result.error.message)
  if((data.action==='ban'||data.action==='unban')&&data.id){const b=await supabaseAdmin.auth.admin.updateUserById(data.id,{ban_duration:data.action==='ban'?'876000h':'none'});if(b.error)throw new Error(b.error.message)}
  return {ok:true}
})

/** Permanent account deletion (not ban/freeze): removes the sign-in account, the profile and everything tied to it, so the same email and username can sign up again right away. General manager only. */
export const adminDeleteAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({id:z.string().uuid()}).parse(data)).handler(async({context,data})=>{
 const access=await adminAccess(context as unknown as Ctx)
 if(!access||access.role!=='general_manager'||!(access?.sections.includes('users')??false))throw new Error('Not found')
 if(data.id===context.userId)throw new Error('مينفعش تحذف حسابك من هنا')
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
 const db=loose(supabaseAdmin)
 const tr=await db.from('user_roles').select('role').eq('user_id',data.id)
 if((tr.data??[]).length)throw new Error('ده حساب إداري. شيله من فريق الإدارة الأول وبعدين احذفه')
 const found=await supabaseAdmin.auth.admin.getUserById(data.id)
 const target=found.data?.user
 if(!target)throw new Error('الحساب مش موجود')
 if((target.email??'').toLowerCase()===MAIN_ADMIN_EMAIL||(target.app_metadata as {official?:boolean}|undefined)?.official)throw new Error((target.email??'').toLowerCase()===MAIN_ADMIN_EMAIL?CHIEF_MSG:'الحساب ده محمي ومينفعش يتحذف')
 try{const l=await supabaseAdmin.storage.from('avatars').list(data.id);const files=(l.data??[]).map(f=>`${data.id}/${f.name}`);if(files.length)await supabaseAdmin.storage.from('avatars').remove(files)}catch{/* photo cleanup is best effort */}
 let d=await supabaseAdmin.auth.admin.deleteUser(data.id)
 if(d.error){await supabaseAdmin.from('profiles').delete().eq('id',data.id);d=await supabaseAdmin.auth.admin.deleteUser(data.id)}
 if(d.error)throw new Error('تعذر حذف الحساب: '+d.error.message)
 await supabaseAdmin.from('profiles').delete().eq('id',data.id)
 try{await db.from('audit_log').insert({actor_id:context.userId,action:'delete_account',target_id:null,details:{deleted_user:data.id,email:target.email??null}})}catch{/* the audit row must not undo the deletion */}
 return {ok:true}
})

export const adminManageAdmin=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({
  handle:z.string().trim().max(120).optional(),
  role:z.enum(['none','support','content','operations','general_manager']),
  mode:z.enum(['mfa','password']).default('mfa'),
  password:z.string().min(8).max(128).optional(),
  create:z.object({email:z.string().trim().toLowerCase().email().max(200),username:usernameSchema,display_name:z.string().trim().max(60).optional()}).optional(),
  sections:z.array(z.enum(ADMIN_SECTION_IDS)).max(40).optional(),
  reset_mfa:z.boolean().optional(),
}).parse(data)).handler(async({context,data})=>{
  // only the main admin (signed in with the authenticator app) can add, edit, promote or remove admins
  if(!isMain(context as unknown as Ctx)){
    const other=await adminAccess(context as unknown as Ctx)
    throw new Error(other?CHIEF_MSG+'. إدارة الفريق ليه هو بس':'Not found')
  }
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const db=loose(supabaseAdmin)
  let target='';
  if(data.create){
    if(!data.password)throw new Error('اكتب باسورد للحساب الجديد (8 أحرف على الأقل)')
    const taken=await supabaseAdmin.from('profiles').select('id').eq('username',data.create.username).maybeSingle()
    if(taken.data)throw new Error('اسم المستخدم مستخدم بالفعل')
    const made=await supabaseAdmin.auth.admin.createUser({email:data.create.email,password:data.password,email_confirm:true,user_metadata:{username:data.create.username,display_name:data.create.display_name||data.create.username}})
    if(made.error||!made.data.user)throw new Error(made.error?.message??'تعذر إنشاء الحساب')
    target=made.data.user.id
    // the sign-up trigger normally creates the profile; make sure it exists either way
    const pr=await supabaseAdmin.from('profiles').select('id').eq('id',target).maybeSingle()
    if(!pr.data){const ins=await supabaseAdmin.from('profiles').insert({id:target,username:data.create.username,display_name:data.create.display_name||data.create.username} as never);if(ins.error)throw new Error(ins.error.message)}
  }else{
    const h=(data.handle??'').replace(/^@/,'').trim()
    if(!h)throw new Error('اكتب اسم المستخدم أو الإيميل')
    if(h.includes('@')){
      const lu=await listAllUsers(supabaseAdmin)
      const u=lu.find(x=>(x.email??'').toLowerCase()===h.toLowerCase())
      if(!u)throw new Error('مفيش حساب بالإيميل ده')
      target=u.id
    }else{
      const u=await supabaseAdmin.from('profiles').select('id').or(`username.eq.${h.toLowerCase().replace(/[^a-z0-9_]/g,'')},public_id.eq.${h.replace(/[^A-Za-z0-9_-]/g,'')}`).limit(1).maybeSingle()
      if(!u.data)throw new Error('المستخدم غير موجود')
      target=u.data.id
    }
  }
  if(target===context.userId)throw new Error('لا يمكنك تعديل صلاحياتك')
  const prevRows=await supabaseAdmin.from('user_roles').select('role').eq('user_id',target)
  const prev=topRole(prevRows.data)??'none'
  await supabaseAdmin.from('user_roles').delete().eq('user_id',target)
  if(data.role==='none'){
    await db.from('admin_auth_mode').delete().eq('user_id',target)
    await db.from('admin_permissions').delete().eq('user_id',target)
  }else{
    const ins=await supabaseAdmin.from('user_roles').insert({user_id:target,role:data.role} as never)
    if(ins.error)throw new Error(ins.error.message)
    const up=await db.from('admin_auth_mode').upsert({user_id:target,mode:data.mode,updated_by:context.userId,updated_at:new Date().toISOString()})
    if(up.error)throw new Error(up.error.message)
    if(data.mode==='password'&&data.password&&!data.create){
      const pw=await supabaseAdmin.auth.admin.updateUserById(target,{password:data.password})
      if(pw.error)throw new Error(pw.error.message)
    }
    // section-by-section permissions: stored only when they differ from the role's defaults
    if(data.sections){
      const mine=[...new Set(data.sections)]
      const same=[...roleSections(data.role)].sort().join(',')===[...mine].sort().join(',')
      if(same)await db.from('admin_permissions').delete().eq('user_id',target)
      else{
        const sp=await db.from('admin_permissions').upsert({user_id:target,sections:mine,updated_by:context.userId,updated_at:new Date().toISOString()})
        if(sp.error)throw new Error('شغّل ملف SQL الخاص بصلاحيات الأدمن الأول: '+sp.error.message)
      }
    }else if(prev!==data.role)await db.from('admin_permissions').delete().eq('user_id',target)
    // lost phone / new device: remove the authenticator so a new QR shows at the next entry
    if(data.reset_mfa){
      const fl=await supabaseAdmin.auth.admin.mfa.listFactors({userId:target})
      for(const f of fl.data?.factors??[]){const del=await supabaseAdmin.auth.admin.mfa.deleteFactor({userId:target,id:f.id});if(del.error)throw new Error(del.error.message)}
    }
  }
  // tell the person: «تم ترقيتك من كذا إلى كذا» (an official FLUX message to that one person)
  if(prev!==data.role){
    const rank=(r:string)=>r==='none'?99:RANK.indexOf(r)
    const body=prev==='none'?`تم تعيينك ${ROLE_AR_SERVER[data.role]} في فريق إدارة FLUX`
      :data.role==='none'?'تم إنهاء مهامك في فريق إدارة FLUX'
      :rank(data.role)<rank(prev)?`تم ترقيتك من ${ROLE_AR_SERVER[prev]} إلى ${ROLE_AR_SERVER[data.role]} 🎉`
      :`تم تغيير دورك من ${ROLE_AR_SERVER[prev]} إلى ${ROLE_AR_SERVER[data.role]}`
    try{await supabaseAdmin.from('broadcasts').insert({actor_id:context.userId,body,audience:[target]} as never)}catch{/* the note must never undo the change */}
  }
  await supabaseAdmin.from('audit_log').insert({actor_id:context.userId,action:'set_role',target_id:target,details:{from:prev,role:data.role,mode:data.mode,created:!!data.create,sections:data.sections??null,reset_mfa:!!data.reset_mfa}} as never)
  return {ok:true}
})

/** Official FLUX account: stories posted from it cannot be replied to or liked, and the admin sees who watched. */
export const adminOfficial=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({
  action:z.enum(['ensure','post','delete']),
  body:z.string().trim().max(700).optional(),
  bg:z.string().max(40).optional(),
  media_path:z.string().max(300).optional(),
  media_kind:z.enum(['image','video']).optional(),
  id:z.string().uuid().optional(),
}).parse(data)).handler(async({context,data})=>{
  const access=await adminAccess(context as unknown as Ctx)
  if(!access||!(access?.sections.includes('notifications')??false))throw new Error('Not found')
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const db=loose(supabaseAdmin)
  const cfg=await db.from('app_config').select('value').eq('key','official_user_id').maybeSingle()
  let officialId=(cfg.data?.value as string|undefined)||''
  if(officialId){const ok=await supabaseAdmin.from('profiles').select('id').eq('id',officialId).maybeSingle();if(!ok.data)officialId=''}
  if(!officialId){
    const rand=crypto.randomUUID()
    let made=await supabaseAdmin.auth.admin.createUser({email:`flux-official-${rand.slice(0,8)}@flux-official.invalid`,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,app_metadata:{official:true},user_metadata:{username:'flux',display_name:'FLUX'}})
    if(made.error||!made.data.user)made=await supabaseAdmin.auth.admin.createUser({email:`flux-official-${rand.slice(0,8)}@flux-official.invalid`,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,app_metadata:{official:true},user_metadata:{username:'flux_official',display_name:'FLUX'}})
    if(made.error||!made.data.user)made=await supabaseAdmin.auth.admin.createUser({email:`flux-official-${rand.slice(0,8)}@example.com`,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,app_metadata:{official:true},user_metadata:{username:'flux_official',display_name:'FLUX'}})
    if(made.error||!made.data.user)throw new Error(made.error?.message??'تعذر إنشاء الحساب الرسمي')
    officialId=made.data.user.id
    const pr=await supabaseAdmin.from('profiles').select('id').eq('id',officialId).maybeSingle()
    if(!pr.data){const ins=await supabaseAdmin.from('profiles').insert({id:officialId,username:'flux_official',display_name:'FLUX'} as never);if(ins.error)throw new Error(ins.error.message)}
    const up=await db.from('app_config').upsert({key:'official_user_id',value:officialId})
    if(up.error)throw new Error(up.error.message)
  }
  // the real badge comes from the verified flag (never from a tick typed in the name); runs every time so an older account is upgraded too
  await loose(supabaseAdmin).from('profiles').update({display_name:'FLUX',verified:true}).eq('id',officialId)
  if(data.action==='ensure')return {ok:true,officialId}
  if(data.action==='post'){
    if(!data.body&&!data.media_path)throw new Error('اكتب نص الحالة أو اختر صورة/فيديو')
    const ins=await supabaseAdmin.from('statuses').insert({user_id:officialId,body:data.body??'',media_path:data.media_path??null,media_kind:data.media_kind??null,bg:data.media_path?null:(data.bg??'#6d5dfc')} as never)
    if(ins.error)throw new Error(ins.error.message)
    await supabaseAdmin.from('audit_log').insert({actor_id:context.userId,action:'official_story',target_id:officialId} as never)
    return {ok:true,officialId}
  }
  if(!data.id)throw new Error('بيانات ناقصة')
  const st=await supabaseAdmin.from('statuses').select('id,media_path').eq('id',data.id).eq('user_id',officialId).maybeSingle()
  if(!st.data)throw new Error('الحالة مش موجودة')
  await supabaseAdmin.from('statuses').delete().eq('id',data.id)
  if(st.data.media_path)await supabaseAdmin.storage.from('statuses').remove([st.data.media_path])
  return {ok:true,officialId}
})

export const adminAddMember=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({community:z.string().uuid(),handle:z.string().trim().min(1).max(64)}).parse(data)).handler(async({data,context})=>{
  const access=await adminAccess(context as unknown as Ctx); const role=access?.role
  if(!role||!(access?.sections.includes('communities')??false))throw new Error('Not found')
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const h=data.handle.replace(/^@/,'').toLowerCase().replace(/[^a-z0-9_-]/g,'')
  const u=await supabaseAdmin.from('profiles').select('id').or(`username.eq.${h},public_id.eq.${h}`).limit(1).maybeSingle()
  if(!u.data)throw new Error('المستخدم غير موجود')
  const r=await (context.supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> }).rpc('flux_admin_add_member',{comm:data.community,target:u.data.id})
  if(r.error)throw new Error(r.error.message)
  return {ok:true}
})

/** Ends every login of one account on all its devices (the person has to sign in again). */
export const adminForceLogout=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({id:z.string().uuid()}).parse(data)).handler(async({context,data})=>{
  const access=await adminAccess(context as unknown as Ctx)
  if(!access||!(access?.sections.includes('users')??false))throw new Error('Not found')
  if(data.id===context.userId)throw new Error('لا يمكنك تنفيذ ذلك على حسابك من هنا')
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const r=await loose(supabaseAdmin).rpc('flux_force_logout',{target:data.id})
  if(r.error)throw new Error(r.error.message)
  await supabaseAdmin.from('audit_log').insert({actor_id:context.userId,action:'force_logout',target_id:data.id} as never)
  return {ok:true}
})

/** Community lifecycle: suspend (with optional days + note), lift, delete, restore, delete for good. */
export const adminCommunity=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({
  id:z.string().uuid(),
  action:z.enum(['suspend','unsuspend','remove','restore','purge']),
  days:z.number().int().min(1).max(365).optional(),
  note:z.string().trim().max(300).optional(),
}).parse(data)).handler(async({context,data})=>{
  const access=await adminAccess(context as unknown as Ctx)
  if(!access||!(access?.sections.includes('communities')??false))throw new Error('Not found')
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server')
  const db=loose(supabaseAdmin)
  const cur=await db.from('communities').select('id,status').eq('id',data.id).maybeSingle()
  if(!cur.data)throw new Error('المجتمع غير موجود')
  let r
  if(data.action==='suspend'){
    const until=data.days?new Date(Date.now()+data.days*86400000).toISOString():null
    r=await db.from('communities').update({status:'suspended',suspended_until:until,status_note:data.note??null,appeal_text:null,appeal_at:null}).eq('id',data.id)
  }else if(data.action==='unsuspend'||data.action==='restore'){
    r=await db.from('communities').update({status:'active',suspended_until:null,status_note:null,appeal_text:null,appeal_at:null}).eq('id',data.id)
  }else if(data.action==='remove'){
    r=await db.from('communities').update({status:'deleted',suspended_until:null,status_note:data.note??null,appeal_text:null,appeal_at:null}).eq('id',data.id)
  }else{
    if(cur.data.status!=='deleted')throw new Error('الحذف النهائي للمجتمعات المحذوفة فقط')
    r=await db.from('communities').delete().eq('id',data.id)
  }
  if(r.error)throw new Error(r.error.message)
  await supabaseAdmin.from('audit_log').insert({actor_id:context.userId,action:`community_${data.action}`,target_id:data.id,details:{days:data.days??null,note:data.note??null}} as never)
  return {ok:true}
})

/** Verify / un-verify a person, group, channel or community (main admin only). Search and list are included. */
export const adminVerify = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    action: z.enum(['list', 'search', 'groups', 'set']),
    q: z.string().trim().max(60).optional(),
    kind: z.enum(['user', 'conversation']).optional(),
    id: z.string().uuid().optional(),
    value: z.boolean().optional()
  }).parse(d))
  .handler(async ({ data, context }) => {
    const access = await adminAccess(context as unknown as Ctx)
    if (!access || !(access?.sections.includes('verify')??false)) throw new Error('Not found')
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
    const db = loose(supabaseAdmin)
    const cols = { users: 'id,username,display_name,public_id,verified', convs: 'id,title,kind,verified' }
    if (data.action === 'set') {
      if (!data.kind || !data.id || typeof data.value !== 'boolean') throw new Error('بيانات ناقصة')
      const r = await db.from(data.kind === 'user' ? 'profiles' : 'conversations').update({ verified: data.value }).eq('id', data.id)
      if (r.error) throw new Error(r.error.message.includes('verified') ? 'شغّل ملف flux_v9.sql الأول' : r.error.message)
      await db.from('audit_log').insert({ actor_id: context.userId, action: data.value ? 'verify' : 'unverify', target_id: data.id, details: { kind: data.kind } })
      return { ok: true }
    }
    if (data.action === 'list') {
      const u = await db.from('profiles').select(cols.users).eq('verified', true).order('username').limit(200)
      const g = await db.from('conversations').select(cols.convs).eq('verified', true).limit(200)
      if (u.error) throw new Error('شغّل ملف flux_v9.sql الأول')
      return { users: (u.data ?? []) as Row[], groups: (g.data ?? []) as Row[] }
    }
    if (data.action === 'groups') {
      const g = await db.from('conversations').select(cols.convs).neq('kind', 'direct').order('title').limit(300)
      return { users: [] as Row[], groups: (g.data ?? []) as Row[] }
    }
    const q = (data.q ?? '').replace(/[^\p{L}\p{N}_@.\- ]/gu, '').replace(/^@/, '').trim()
    if (q.length < 2) return { users: [] as Row[], groups: [] as Row[] }
    const u = await db.from('profiles').select(cols.users).or(`username.ilike.%${q}%,display_name.ilike.%${q}%,public_id.eq.${q}`).limit(25)
    return { users: (u.data ?? []) as Row[], groups: [] as Row[] }
  })
type Row = { id: string; username?: string; display_name?: string | null; public_id?: string | null; title?: string | null; kind?: string; verified?: boolean }

const STOP = new Set('في من على الى إلى عن هو هي ده دي دا اللي ان إن انا انت انتي احنا هو ما لا مش لو كده كدا بس يا او أو مع كان كانت ايه إيه ازاي ليه فين هل تم قد كل لقد the and for are you that this with have not but was what your from they will just like get got can its our out all one has had who how why when where لكن ثم حتى عشان علشان برضه كمان اوي جدا'.split(/\s+/))
const tokens = (t: string) => t.toLowerCase().replace(/https?:\/\/\S+/g, ' ').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length >= 3 && w.length <= 20 && !STOP.has(w) && !/^\d+$/.test(w))

/** Admin only. Counts only: who talks most (direct chats, message counts, no text) and what is trending in groups and channels (public-ish spaces only, never in 1:1 chats). */
export const adminInsights = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const access = await adminAccess(context as unknown as Ctx)
  if (!access) throw new Error('Not found')
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  const db = loose(supabaseAdmin)
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const convs = await db.from('conversations').select('id,kind,title').limit(5000)
  const kindOf = new Map<string, { kind: string; title: string | null }>(((convs.data ?? []) as { id: string; kind: string; title: string | null }[]).map(c => [c.id, { kind: c.kind, title: c.title }]))
  const msgs = await db.from('messages').select('conversation_id,sender_id,body,kind').gte('created_at', since).is('deleted_at', null).order('created_at', { ascending: false }).limit(8000)
  const rows = (msgs.data ?? []) as { conversation_id: string; sender_id: string; body: string; kind: string }[]
  const perConv = new Map<string, number>()
  const wordUsers = new Map<string, Set<string>>()
  const wordCount = new Map<string, number>()
  for (const m of rows) {
    const c = kindOf.get(m.conversation_id); if (!c) continue
    if (c.kind === 'direct') { perConv.set(m.conversation_id, (perConv.get(m.conversation_id) ?? 0) + 1); continue }
    if (m.kind !== 'text' || !m.body) continue
    for (const w of new Set(tokens(m.body))) { // a word counts once per message
      let u = wordUsers.get(w); if (!u) { u = new Set(); wordUsers.set(w, u) }
      u.add(m.sender_id); wordCount.set(w, (wordCount.get(w) ?? 0) + 1)
    }
  }
  const topConvs = [...perConv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  const ids = topConvs.map(([id]) => id)
  const mem = ids.length ? await db.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids) : { data: [] }
  const memRows = (mem.data ?? []) as { conversation_id: string; user_id: string }[]
  const uids = [...new Set(memRows.map(r => r.user_id))]
  const prof = uids.length ? await db.from('profiles').select('id,display_name,username').in('id', uids) : { data: [] }
  const nameOf = new Map(((prof.data ?? []) as { id: string; display_name: string | null; username: string | null }[]).map(p => [p.id, p.display_name || p.username || 'مستخدم']))
  const pairs = topConvs.map(([id, n]) => ({ a: nameOf.get(memRows.find(r => r.conversation_id === id)?.user_id ?? '') ?? '—', b: nameOf.get(memRows.filter(r => r.conversation_id === id)[1]?.user_id ?? '') ?? '—', count: n }))
  // spam guard: a word must come from at least 3 different people, and one person's repeats never count more than once per message
  const words = [...wordUsers.entries()].filter(([, u]) => u.size >= 3).map(([w, u]) => ({ word: w, people: u.size, count: wordCount.get(w) ?? 0 })).sort((x, y) => y.people - x.people || y.count - x.count).slice(0, 15)
  return { pairs, words, sample: rows.length, days: 7 }
})
