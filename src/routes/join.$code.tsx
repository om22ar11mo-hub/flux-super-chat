import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ArrowRight, Radio, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/integrations/supabase/client'
import { rpcLoose } from '@/lib/flux/rpc'
import { FxLoading } from '@/components/flux/fx-ui'
import { VName } from '@/components/flux/verified'

export const Route = createFileRoute('/join/$code')({
  head: () => ({ meta: [
    { title: 'دعوة للانضمام — FLUX' },
    { name: 'description', content: 'انضم إلى روم أو قناة على FLUX من خلال دعوة خاصة.' },
    { property: 'og:title', content: 'دعوة للانضمام — FLUX' },
    { property: 'og:description', content: 'افتح دعوة FLUX وانضم إلى المحادثة أو القناة.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: JoinPage,
})

type Preview = { id: string; name: string; description: string; kind: string; visibility: string; members: number; is_member: boolean; verified: boolean }
export const PENDING_JOIN_KEY = 'flux-join-code'

function JoinPage() {
  const { code } = Route.useParams()
  const navigate = useNavigate()
  const [info, setInfo] = useState<Preview | null | 'none'>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const { data } = await supabase.auth.getUser()
      if (!data.user) { try { sessionStorage.setItem(PENDING_JOIN_KEY, code) } catch { /* ignore */ } void navigate({ to: '/auth' }); return }
      const r = await rpcLoose('flux_room_preview', { code })
      if (!alive) return
      const row = ((r.data ?? []) as Preview[])[0]
      setInfo(!r.error && row ? row : 'none')
    })()
    return () => { alive = false }
  }, [code, navigate])

  async function join() {
    setBusy(true)
    const r = await rpcLoose('flux_join_by_code', { code })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    toast.success(info && info !== 'none' && info.is_member ? 'فتحنا لك المحادثة' : 'اتضفت بنجاح')
    void navigate({ to: '/' })
  }

  const channel = info && info !== 'none' && info.kind === 'channel'
  return <main className="profile-page" dir="rtl">
    <header className="profile-top"><Button variant="ghost" size="icon" aria-label="رجوع" onClick={() => void navigate({ to: '/' })}><ArrowRight /></Button><h1>دعوة للانضمام</h1></header>
    {info === null && <FxLoading />}
    {info === 'none' && <section className="profile-card" style={{ textAlign: 'center' }}><p>اللينك ده مش شغّال أو اتجدّد. اطلب لينك جديد من صاحب {`الروم أو القناة`}.</p></section>}
    {info && info !== 'none' && <>
      <section className="profile-hero">
        <span className="profile-avatar" style={{ display: 'grid', placeItems: 'center' }}>{channel ? <Radio size={40} /> : <UsersRound size={40} />}</span>
        <h2><VName name={info.name} verified={info.verified} size={22} /></h2>
        <p>{channel ? 'قناة' : 'روم'} · {info.visibility === 'private' ? 'خاص' : 'عام'} · {info.members} {channel ? 'مشترك' : 'عضو'}</p>
        {info.description && <p style={{ opacity: .8 }}>{info.description}</p>}
      </section>
      <section className="profile-card profile-actions"><Button disabled={busy} onClick={() => void join()}>{info.is_member ? 'فتح' : channel ? 'اشترك' : 'انضم للروم'}</Button></section>
    </>}
  </main>
}
