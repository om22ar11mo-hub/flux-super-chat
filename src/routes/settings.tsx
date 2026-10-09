import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Camera, LogOut, Moon, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { supabase } from '@/integrations/supabase/client'
import { Avatar, useTheme } from '@/components/flux/primitives'
import { usernameSchema } from '@/lib/flux/rules'
import { signedUrl } from '@/lib/flux/media'

export const Route = createFileRoute('/settings')({
  validateSearch: z.object({ section: z.string().optional() }),
  head: () => ({ meta: [{ title: 'حسابي والإعدادات — FLUX' }, { name: 'description', content: 'إدارة حسابك في FLUX: الاسم واسم المستخدم والمعرّف والصورة.' }, { property: 'og:title', content: 'حسابي — FLUX' }, { property: 'og:description', content: 'إعدادات حسابك في FLUX.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: SettingsPage,
})

function SettingsPage() {
  const navigate = useNavigate(); const { dark, toggle } = useTheme(); const fileRef = useRef<HTMLInputElement>(null)
  const [uid, setUid] = useState(''); const [email, setEmail] = useState(''); const [created, setCreated] = useState('')
  const [p, setP] = useState({ display_name: '', username: '', bio: '', public_id: '', avatar: '' })
  useEffect(() => { void (async () => { const { data } = await supabase.auth.getUser(); if (!data.user) { void navigate({ to: '/auth' }); return } setUid(data.user.id); setEmail(data.user.email ?? ''); setCreated(data.user.created_at); const r = await supabase.from('profiles').select('*').eq('id', data.user.id).single(); if (r.data) setP({ display_name: r.data.display_name, username: r.data.username, bio: r.data.bio, public_id: r.data.public_id, avatar: await signedUrl('avatars', r.data.avatar_url) }) })() }, [navigate])
  async function save() { try { const username = usernameSchema.parse(p.username.replace(/^@/, '')); const r = await supabase.from('profiles').update({ display_name: p.display_name, username, bio: p.bio }).eq('id', uid); if (r.error) throw new Error(r.error.message.includes('duplicate') ? 'اسم المستخدم مستخدم بالفعل' : r.error.message); toast.success('تم حفظ التغييرات') } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر الحفظ') } }
  async function photo(file?: File) { if (!file) return; const path = `${uid}/${crypto.randomUUID()}.${file.name.split('.').pop()}`; const up = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type }); if (up.error) { toast.error(up.error.message); return } await supabase.from('profiles').update({ avatar_url: path }).eq('id', uid); setP(x => ({ ...x, avatar: '' })); setP(x => ({ ...x })); signedUrl('avatars', path).then(a => setP(x => ({ ...x, avatar: a }))); toast.success('تم تحديث الصورة') }
  return <main className="profile-page" dir="rtl"><header className="profile-top"><Button variant="ghost" size="icon" aria-label="رجوع" onClick={() => navigate({ to: '/' })}><ArrowRight /></Button><h1>حسابي</h1></header>
    <section className="profile-hero"><button type="button" className="profile-avatar" onClick={() => fileRef.current?.click()} aria-label="تغيير الصورة"><Avatar name={p.display_name || p.username || 'أ'} src={p.avatar} /><Camera /></button><h2>{p.display_name || p.username}</h2><p dir="ltr">@{p.username} · ID {p.public_id}</p></section>
    <section className="profile-card"><label className="field">الاسم<input value={p.display_name} maxLength={100} onChange={e => setP({ ...p, display_name: e.target.value })} /></label><label className="field">اسم المستخدم<input dir="ltr" value={p.username} maxLength={24} onChange={e => setP({ ...p, username: e.target.value })} /></label><label className="field">نبذة<textarea maxLength={200} value={p.bio} onChange={e => setP({ ...p, bio: e.target.value })} /></label><label className="field">المعرّف (ID)<input dir="ltr" readOnly value={p.public_id} /></label><label className="field">البريد الإلكتروني<input dir="ltr" readOnly value={email} /></label><Button onClick={() => void save()}>حفظ التغييرات</Button></section>
    <section className="profile-card"><Button variant="ghost" onClick={toggle}>{dark ? <Sun /> : <Moon />} {dark ? 'الوضع النهاري' : 'الوضع الليلي'}</Button><p className="subtle">تاريخ الإنشاء: {created ? new Date(created).toLocaleDateString('ar') : '—'}</p><Button variant="destructive" onClick={async () => { await supabase.auth.signOut(); void navigate({ to: '/auth' }) }}><LogOut /> تسجيل الخروج</Button></section>
    <input hidden ref={fileRef} type="file" accept="image/*" onChange={e => void photo(e.target.files?.[0])} /></main>
}
