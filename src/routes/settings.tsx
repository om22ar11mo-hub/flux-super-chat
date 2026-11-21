import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, Camera, LogOut, UserRound, KeyRound, Palette, MessageCircle, ShieldCheck, Copy, ArchiveRestore, Headset, Users, Monitor } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from '@/components/flux/primitives'
import { ThemePicker } from '@/components/flux/theme'
import { useChatPrefs } from '@/components/flux/overlays'
import { usernameSchema } from '@/lib/flux/rules'
import { signedUrl } from '@/lib/flux/media'
import { useI18n } from '@/lib/flux/i18n'
import { SupportSheet } from '@/components/flux/inbox'
import { AccountsSheet } from '@/components/flux/accounts-sheet'
import { DeviceLinkPanel } from '@/components/flux/device-link'
import { ParentalPanel } from '@/components/flux/parental'

export const Route = createFileRoute('/settings')({
  validateSearch: z.object({ section: z.string().optional(), pi: z.string().regex(/^[0-9a-f-]{36}$/i).optional(), ps: z.string().regex(/^[0-9a-f]{32}$/i).optional() }),
  head: () => ({ meta: [{ title: 'حسابي والإعدادات — FLUX' }, { name: 'description', content: 'إدارة حسابك في FLUX.' }, { property: 'og:title', content: 'حسابي — FLUX' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: SettingsPage,
})

function Section({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return <section id={`sec-${id}`} className="acct-card"><h3><span><Icon size={17} /></span>{title}</h3><div className="acct-body">{children}</div></section>
}

function SettingsPage() {
  const navigate = useNavigate(); const fileRef = useRef<HTMLInputElement>(null)
  const { tr, dir } = useI18n(); const { prefs, toggle } = useChatPrefs()
  const search = Route.useSearch()
  const [uid, setUid] = useState(''); const [email, setEmail] = useState(''); const [created, setCreated] = useState('')
  const [busy, setBusy] = useState(false)
  const [supportOpen, setSupportOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [p, setP] = useState({ display_name: '', username: '', bio: '', public_id: '', avatar: '' })
  useEffect(() => { void (async () => { const { data } = await supabase.auth.getUser(); if (!data.user) { void navigate({ to: '/auth' }); return } setUid(data.user.id); setEmail(data.user.email ?? ''); setCreated(data.user.created_at); const r = await supabase.from('profiles').select('*').eq('id', data.user.id).single(); if (r.data) setP({ display_name: r.data.display_name, username: r.data.username, bio: r.data.bio, public_id: r.data.public_id, avatar: await signedUrl('avatars', r.data.avatar_url) }) })() }, [navigate])
  useEffect(() => { if (search.section && p.username) document.getElementById(`sec-${search.section}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [search.section, p.username])

  async function save() {
    setBusy(true)
    try {
      const username = usernameSchema.parse(p.username.replace(/^@/, ''))
      const r = await supabase.from('profiles').update({ display_name: p.display_name, username, bio: p.bio }).eq('id', uid)
      if (r.error) throw new Error(r.error.message.includes('duplicate') ? 'اسم المستخدم مستخدم بالفعل' : r.error.message)
      toast.success(tr('saved'))
    } catch (e) { toast.error(e instanceof Error ? e.message : '—') } finally { setBusy(false) }
  }
  async function photo(file?: File) {
    if (!file) return
    const path = `${uid}/${crypto.randomUUID()}.${file.name.split('.').pop()}`
    const up = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    if (up.error) { toast.error(up.error.message); return }
    await supabase.from('profiles').update({ avatar_url: path }).eq('id', uid)
    void signedUrl('avatars', path).then(a => setP(x => ({ ...x, avatar: a })))
    toast.success(tr('saved'))
  }
  const jump = (id: string) => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const nav: [string, LucideIcon, string][] = [['profile', UserRound, tr('acct_profile')], ['account', KeyRound, tr('acct_account')], ['look', Palette, tr('acct_look')], ['chats', MessageCircle, tr('acct_chats')], ['devices', Monitor, 'ربط جهاز'], ['parental', ShieldCheck, 'الرقابة الأبوية'], ['security', ShieldCheck, tr('acct_security')]]

  return <main className="profile-page acct-page" dir={dir}>
    <header className="acct-top"><button type="button" aria-label={tr('back')} onClick={() => navigate({ to: '/' })}><ArrowRight /></button><h1>{tr('my_account')}</h1></header>

    <section className="acct-hero">
      <button type="button" className="acct-avatar" onClick={() => fileRef.current?.click()} aria-label={tr('change_photo')}><Avatar name={p.display_name || p.username || 'F'} src={p.avatar} /><i><Camera size={15} /></i></button>
      <h2>{p.display_name || p.username}</h2>
      <p dir="ltr">@{p.username}</p>
    </section>

    <nav className="acct-chips">{nav.map(([id, Icon, label]) => <button type="button" key={id} onClick={() => jump(id)}><Icon size={14} />{label}</button>)}</nav>

    <Section id="profile" icon={UserRound} title={tr('acct_profile')}>
      <label className="acct-field">{tr('display_name')}<input value={p.display_name} maxLength={100} onChange={e => setP({ ...p, display_name: e.target.value })} /></label>
      <label className="acct-field">{tr('bio')}<textarea rows={3} maxLength={200} value={p.bio} onChange={e => setP({ ...p, bio: e.target.value })} /></label>
      <button type="button" className="acct-save" disabled={busy} onClick={() => void save()}>{tr('save_changes')}</button>
    </Section>

    <Section id="account" icon={KeyRound} title={tr('acct_account')}>
      <label className="acct-field">{tr('username')}<input dir="ltr" value={p.username} maxLength={24} onChange={e => setP({ ...p, username: e.target.value })} /></label>
      <div className="acct-line"><span>{tr('flux_id')}</span><b dir="ltr">{p.public_id}</b><button type="button" aria-label={tr('copy_id')} onClick={() => { void navigator.clipboard?.writeText(p.public_id); toast.success(tr('copied')) }}><Copy size={15} /></button></div>
      <div className="acct-line"><span>{tr('email')}</span><b dir="ltr">{email}</b></div>
      <div className="acct-line"><span>{tr('member_since')}</span><b>{created ? new Date(created).toLocaleDateString(dir === 'rtl' ? 'ar' : 'en') : '—'}</b></div>
      <button type="button" className="acct-save" disabled={busy} onClick={() => void save()}>{tr('save_changes')}</button>
    </Section>

    <Section id="look" icon={Palette} title={tr('acct_look')}><ThemePicker /></Section>

    <Section id="chats" icon={MessageCircle} title={tr('acct_chats')}>
      <div className="acct-line"><span>{prefs.hidden.length} {tr('hidden_count')} · {prefs.archived.length} {tr('archived_count')}</span></div>
      <button type="button" className="acct-ghost" disabled={!prefs.hidden.length && !prefs.archived.length} onClick={() => { prefs.hidden.forEach(id => toggle('hidden', id, false)); prefs.archived.forEach(id => toggle('archived', id, false)); toast.success(tr('done')) }}><ArchiveRestore size={16} />{tr('restore_chats')}</button>
    </Section>

    <Section id="accounts" icon={Users} title="الحسابات">
      <div className="acct-line"><span>بدّل بين لحد 3 حسابات بإيميلات مختلفة.</span></div>
      <button type="button" className="acct-save" onClick={() => setAccountsOpen(true)}>إدارة الحسابات</button>
    </Section>

    <Section id="devices" icon={Monitor} title="ربط جهاز">
      {uid && <DeviceLinkPanel uid={uid} initial={search.pi && search.ps ? { id: search.pi, scan: search.ps } : undefined} />}
    </Section>

    <Section id="parental" icon={ShieldCheck} title="الرقابة الأبوية">
      {uid && <ParentalPanel uid={uid} />}
    </Section>

    <Section id="support" icon={Headset} title="الدعم">
      <div className="acct-line"><span>محتاج مساعدة؟ كلّم فريق الدعم جوه FLUX.</span></div>
      <button type="button" className="acct-save" onClick={() => setSupportOpen(true)}>فتح محادثة الدعم</button>
    </Section>

    <Section id="security" icon={ShieldCheck} title={tr('acct_security')}>
      <button type="button" className="acct-danger" onClick={async () => { await supabase.auth.signOut(); void navigate({ to: '/auth' }) }}><LogOut size={16} />{tr('sign_out')}</button>
    </Section>
    {accountsOpen && <AccountsSheet onClose={() => setAccountsOpen(false)} />}
    {supportOpen && uid && <SupportSheet uid={uid} onClose={() => setSupportOpen(false)} />}
    <input hidden ref={fileRef} type="file" accept="image/*" onChange={e => void photo(e.target.files?.[0])} />
  </main>
}
