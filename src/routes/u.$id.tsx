import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ArrowRight, MessageCircle, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from '@/components/flux/primitives'
import { signedUrl } from '@/lib/flux/media'

export const Route = createFileRoute('/u/$id')({
  head: () => ({ meta: [{ title: 'الملف الشخصي — FLUX' }, { name: 'description', content: 'الملف الشخصي لمستخدم في FLUX.' }, { property: 'og:title', content: 'الملف الشخصي — FLUX' }, { property: 'og:description', content: 'تواصل مع أصدقائك على FLUX.' }, { property: 'og:type', content: 'profile' }, { name: 'twitter:card', content: 'summary' }] }),
  component: UserPage,
})

function UserPage() {
  const { id } = Route.useParams(); const navigate = useNavigate()
  const [p, setP] = useState<{ display_name: string; username: string; bio: string; public_id: string } | null>(null); const [avatar, setAvatar] = useState(''); const [friend, setFriend] = useState('')
  useEffect(() => { void (async () => { const { data } = await supabase.auth.getUser(); if (!data.user) { void navigate({ to: '/auth' }); return } const r = await supabase.from('profiles').select('*').eq('id', id).single(); if (r.data) { setP(r.data); setAvatar(await signedUrl('avatars', r.data.avatar_url)) } const f = await supabase.from('friendships').select('status').or(`requester_id.eq.${id},addressee_id.eq.${id}`).maybeSingle(); setFriend(f.data?.status ?? '') })() }, [id, navigate])
  async function chat() { const r = await supabase.rpc('start_flux_conversation', { peer: id }); if (r.error) toast.error(r.error.message); else void navigate({ to: '/' }) }
  async function add() { if (!p) return; const r = await supabase.rpc('flux_add_friend', { handle: p.username }); if (r.error) toast.error(r.error.message); else { setFriend('pending'); toast.success('تم إرسال طلب الصداقة') } }
  return <main className="profile-page" dir="rtl"><header className="profile-top"><Button variant="ghost" size="icon" aria-label="رجوع" onClick={() => window.history.length > 1 ? window.history.back() : navigate({ to: '/' })}><ArrowRight /></Button><h1>الملف الشخصي</h1></header>
    {p ? <><section className="profile-hero"><span className="profile-avatar"><Avatar name={p.display_name || p.username} src={avatar} /></span><h2>{p.display_name || p.username}</h2><p dir="ltr">@{p.username} · ID {p.public_id}</p>{p.bio && <p className="profile-bio">{p.bio}</p>}</section>
      <section className="profile-card profile-actions"><Button onClick={() => void chat()}><MessageCircle /> مراسلة</Button>{friend !== 'accepted' && <Button variant="outline" disabled={friend === 'pending'} onClick={() => void add()}><UserPlus /> {friend === 'pending' ? 'بانتظار القبول' : 'إضافة صديق'}</Button>}</section></> : <p className="subtle">جارٍ التحميل…</p>}</main>
}
