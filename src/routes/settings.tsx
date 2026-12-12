import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BadgeCheck, ArrowRight, ChevronLeft, Camera, LogOut, UserRound, KeyRound, Palette, MessageCircle, ShieldCheck, Copy, ArchiveRestore, Headset, Users, Monitor, Crown, HardDrive, QrCode } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from '@/components/flux/primitives'
import { ThemePicker } from '@/components/flux/theme'
import { useChatPrefs } from '@/components/flux/overlays'
import { usernameSchema, isReservedName } from '@/lib/flux/rules'
import { usePrivacy, fetchVerified } from '@/lib/flux/privacy'
import { PresencePrivacy } from '@/components/flux/presence-privacy'
import { VName, VerifiedBadge } from '@/components/flux/verified'
import type { PhotoVis } from '@/lib/flux/privacy'
import { FxSwitch, FxLoading } from '@/components/flux/fx-ui'
import { useViewPrefs, setViewPrefs } from '@/lib/flux/viewprefs'
import { signedUrl } from '@/lib/flux/media'
import { useI18n } from '@/lib/flux/i18n'
import { SupportSheet } from '@/components/flux/inbox'
import { AccountsList } from '@/components/flux/accounts-sheet'
import { signOutLogged } from '@/lib/flux/signout-log'
import { photoToWallpaper, setAppearance, useAppearance } from '@/lib/flux/appearance'
import { BIO_ID, lockHasBiometric, readLock, removeLock, setDelay, setPin } from '@/lib/flux/applock'
import { biometricSupported, enrollBiometric, removeBiometric } from '@/lib/flux/biometric'
import { DeviceLinkPanel } from '@/components/flux/device-link'
import { ParentalPanel } from '@/components/flux/parental'
import { DeletedMessagesPanel, useDeletedFeature } from '@/components/flux/deleted-messages'
import { PowerPanel, MessageLookPanel, AutoDownloadPanel } from '@/components/flux/settings-extras'
import { ProfileHero } from '@/components/flux/profile-hero'
import { FoldersPanel } from '@/components/flux/folders-panel'
import { GateSheet } from '@/components/flux/folder-lock'
import { AccountQrSheet } from '@/components/flux/account-qr'
import { StoragePanel } from '@/components/flux/storage-panel'
import { VerifyRequestPanel } from '@/components/flux/verify-request'

export const Route = createFileRoute('/settings')({
  validateSearch: z.object({ section: z.string().optional(), pi: z.string().regex(/^[0-9a-f-]{36}$/i).optional(), ps: z.string().regex(/^[0-9a-f]{32}$/i).optional() }),
  head: () => ({ meta: [{ title: 'حسابي والإعدادات — FLUX' }, { name: 'description', content: 'إدارة حسابك وتفضيلات الخصوصية والمظهر في FLUX.' }, { property: 'og:title', content: 'حسابي والإعدادات — FLUX' }, { property: 'og:description', content: 'تحكّم في حسابك وتفضيلاتك وإعدادات الخصوصية في FLUX.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: SettingsPage,
})

function Section({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return <section id={`sec-${id}`} className="acct-card"><h3><span><Icon size={17} /></span>{title}</h3><div className="acct-body">{children}</div></section>
}

/** One row of the settings menu (WhatsApp style): tap to open that item on its own page. */
function Row({ icon: Icon, title, hint, onClick, tone }: { icon: LucideIcon; title: string; hint?: string; onClick: () => void; tone?: 'danger' }) {
  return <button type="button" className="acct-menu-row" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '13px 14px', border: 0, background: 'var(--glass, rgba(127,127,127,.12))', borderRadius: 16, color: tone === 'danger' ? '#ef4444' : 'inherit', textAlign: 'start', cursor: 'pointer' }}>
    <span style={{ display: 'grid', placeItems: 'center', width: 38, height: 38, borderRadius: 12, background: 'rgba(127,127,127,.16)' }}><Icon size={19} /></span>
    <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><b style={{ fontSize: 15 }}>{title}</b>{hint && <small style={{ opacity: .65 }}>{hint}</small>}</span>
    <ChevronLeft size={18} style={{ opacity: .5 }} />
  </button>
}

function SettingsPage() {
  const navigate = useNavigate(); const fileRef = useRef<HTMLInputElement>(null); const [qrOpen, setQrOpen] = useState(false)
  const { tr, dir } = useI18n(); const { prefs, toggle } = useChatPrefs()
  const search = Route.useSearch()
  // no section = the menu list; a section = that item alone on its page (a pairing link opens the devices page directly)
  const section = search.section ?? (search.pi && search.ps ? 'devices' : '')
  const deletedOn = useDeletedFeature()
  const [uid, setUid] = useState(''); const [email, setEmail] = useState(''); const [created, setCreated] = useState('')
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [restoreGate, setRestoreGate] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setArmed(true), 450); return () => window.clearTimeout(t) }, [])
  const [supportOpen, setSupportOpen] = useState(false)
  const [p, setP] = useState({ display_name: '', username: '', bio: '', public_id: '', avatar: '' })
  const [verified, setVerified] = useState(false)
  useEffect(() => { void (async () => { const { data } = await supabase.auth.getUser(); if (!data.user) { void navigate({ to: '/auth' }); return } setUid(data.user.id); setEmail(data.user.email ?? ''); setCreated(data.user.created_at); const r = await supabase.from('profiles').select('*').eq('id', data.user.id).single(); if (r.data) setP({ display_name: r.data.display_name, username: r.data.username, bio: r.data.bio, public_id: r.data.public_id, avatar: await signedUrl('avatars', r.data.avatar_url) }) })() }, [navigate])
  useEffect(() => { if (uid) void fetchVerified(uid).then(setVerified) }, [uid])

  async function save() {
    setBusy(true)
    try {
      const username = usernameSchema.parse(p.username.replace(/^@/, ''))
      const cur = await supabase.from('profiles').select('username,display_name').eq('id', uid).maybeSingle()
      if (isReservedName(username) && username !== cur.data?.username) throw new Error('اسم المستخدم ده محجوز (FLUX / رسمي). اختار اسم تاني')
      if (isReservedName(p.display_name) && p.display_name !== cur.data?.display_name) throw new Error('الاسم ده محجوز (FLUX / رسمي / علامة التوثيق). اختار اسم تاني')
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
const open = (id: string) => { void navigate({ to: '/settings', search: { section: id } }) }
  const back = () => { if (section) void navigate({ to: '/settings', search: {} }); else void navigate({ to: '/' }) }
  const titles: Record<string, string> = { profile: tr('acct_profile'), account: tr('acct_account'), look: tr('acct_look'), chats: tr('acct_chats'), accounts: 'الحسابات', devices: 'ربط جهاز', parental: 'الرقابة الأبوية', storage: 'تنظيف المساحة', support: 'الدعم', verify: 'التوثيق والمميزات', security: tr('acct_security'), privacy: 'الخصوصية والأمان', communities: 'مجتمعاتي المعلّقة والمحذوفة', deleted: 'الرسائل المحذوفة', msglook: 'شكل الرسائل والقائمة', folders: 'مجلدات المحادثات', power: 'توفير الطاقة', autodl: 'التنزيل التلقائي' }

  const hero = <ProfileHero name={p.display_name || p.username || 'F'} src={p.avatar} onPick={() => fileRef.current?.click()} label={tr('change_photo')}>
    <h2><VName name={p.display_name || p.username} verified={verified} size={22} /></h2>
    {verified && <span className="fx-official-chip" style={{ alignSelf: 'center' }}><VerifiedBadge size={13} /> حسابك موثّق</span>}
    <p dir="ltr">@{p.username}</p>
    <button type="button" className="fx-chip" style={{ alignSelf: 'center' }} onClick={() => setQrOpen(true)}><QrCode size={15} /> QR حسابي</button>
  </ProfileHero>

  return <main className="profile-page acct-page" dir={dir}>
    {!armed && <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 99999 }} />}
    <header className="acct-top"><button type="button" aria-label={tr('back')} onClick={back}><ArrowRight /></button><h1>{section ? (titles[section] ?? tr('my_account')) : tr('my_account')}</h1></header>

    {!section && <>
      {hero}
      {qrOpen && <AccountQrSheet uid={uid} name={p.display_name || p.username || 'FLUX'} username={p.username} onClose={() => setQrOpen(false)} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
        <Row icon={UserRound} title={tr('acct_profile')} hint="الاسم والنبذة" onClick={() => open('profile')} />
        <Row icon={KeyRound} title={tr('acct_account')} hint="اسم المستخدم والمعرّف" onClick={() => open('account')} />
        <Row icon={Palette} title={tr('acct_look')} hint="الثيمات والمظهر" onClick={() => open('look')} />
        <Row icon={MessageCircle} title={tr('acct_chats')} hint="المخفية والمؤرشفة" onClick={() => open('chats')} />
        <Row icon={Users} title="الحسابات" hint="بدّل بين حتى 3 حسابات" onClick={() => open('accounts')} />
        <Row icon={Monitor} title="ربط جهاز" hint="حتى 4 أجهزة" onClick={() => open('devices')} />
        <Row icon={ShieldCheck} title="الرقابة الأبوية" hint="ربط حساب ولي الأمر" onClick={() => open('parental')} />
        <Row icon={ShieldCheck} title="الخصوصية والأمان" hint="قفل التطبيق وتسجيل الخروج من الأجهزة" onClick={() => open('privacy')} />
        <Row icon={Crown} title="الرسائل المحذوفة" hint={deletedOn ? 'رسايلي + Premium · متفعلة عندك' : 'رسايلي المحذوفة · Premium قريباً'} onClick={() => open('deleted')} />
        <Row icon={Users} title="مجلدات المحادثات" hint="رتب محادثاتك في تبويبات" onClick={() => open('folders')} />
        <Row icon={Palette} title="شكل الرسائل والقائمة" hint="زوايا الرسالة وعرض المحادثات" onClick={() => open('msglook')} />
        <Row icon={HardDrive} title="توفير الطاقة" hint="تلقائي حسب البطارية" onClick={() => open('power')} />
        <Row icon={HardDrive} title="التنزيل التلقائي" hint="حدود الصور والفيديو" onClick={() => open('autodl')} />
        <Row icon={HardDrive} title="تنظيف المساحة" hint="امسح الملفات المؤقتة من جهازك" onClick={() => open('storage')} />
        <Row icon={Users} title="الرومات المعلّقة والمحذوفة" hint="حالتها وطلب المراجعة" onClick={() => open('communities')} />
        <Row icon={BadgeCheck} title="التوثيق والمميزات" hint="Premium مجاني لفترة محدودة · اطلب العلامة الزرقاء" onClick={() => open('verify')} />
        <Row icon={Headset} title="الدعم" hint="كلّم فريق FLUX" onClick={() => open('support')} />
        <Row icon={LogOut} title={tr('acct_security')} hint={tr('sign_out')} onClick={() => open('security')} tone="danger" />
      </div>
    </>}

    {section === 'profile' && <Section id="profile" icon={UserRound} title={tr('acct_profile')}>
      <label className="acct-field">{tr('display_name')}<input value={p.display_name} maxLength={100} onChange={e => setP({ ...p, display_name: e.target.value })} /></label>
      <label className="acct-field">{tr('bio')}<textarea rows={3} maxLength={200} value={p.bio} onChange={e => setP({ ...p, bio: e.target.value })} /></label>
      <button type="button" className="acct-save" disabled={busy} onClick={() => void save()}>{tr('save_changes')}</button>
    </Section>}

    {(section === 'account' || section === 'profile') && <Section id="account" icon={KeyRound} title={tr('acct_account')}>
      <label className="acct-field">{tr('username')}<input dir="ltr" value={p.username} maxLength={24} onChange={e => setP({ ...p, username: e.target.value })} /></label>
      <div className="acct-line"><span>{tr('flux_id')}</span><b dir="ltr">{p.public_id}</b><button type="button" aria-label={tr('copy_id')} onClick={() => { void navigator.clipboard?.writeText(p.public_id); toast.success(tr('copied')) }}><Copy size={15} /></button></div>
      <div className="acct-line"><span>{tr('email')}</span><b dir="ltr">{email}</b></div>
      <div className="acct-line"><span>{tr('member_since')}</span><b>{created ? new Date(created).toLocaleDateString(dir === 'rtl' ? 'ar' : 'en') : '—'}</b></div>
      <button type="button" className="acct-save" disabled={busy} onClick={() => void save()}>{tr('save_changes')}</button>
    </Section>}

    {section === 'look' && <Section id="look" icon={Palette} title={tr('acct_look')}><ThemePicker /><AppearancePanel /></Section>}

    {section === 'chats' && <Section id="chats" icon={MessageCircle} title={tr('acct_chats')}>
      <div className="acct-line"><span>{prefs.hidden.length} {tr('hidden_count')} · {prefs.archived.length} {tr('archived_count')}</span></div>
      <button type="button" className="acct-ghost" disabled={!prefs.hidden.length && !prefs.archived.length} onClick={() => setRestoreGate(true)}><ArchiveRestore size={16} />{tr('restore_chats')}</button>
      {restoreGate && uid && <GateSheet uid={uid} title="تأكيد قبل الاسترجاع" onClose={() => setRestoreGate(false)} onPass={() => { setRestoreGate(false); prefs.hidden.forEach(id => toggle('hidden', id, false)); prefs.archived.forEach(id => toggle('archived', id, false)); toast.success(tr('done')) }} />}
      </Section>}

    {section === 'accounts' && <Section id="accounts" icon={Users} title="الحسابات"><AccountsList /></Section>}

    {section === 'devices' && <Section id="devices" icon={Monitor} title="ربط جهاز">
      {uid && <DeviceLinkPanel uid={uid} initial={search.pi && search.ps ? { id: search.pi, scan: search.ps } : undefined} />}
    </Section>}

    {section === 'parental' && <Section id="parental" icon={ShieldCheck} title="الرقابة الأبوية">
      {uid && <ParentalPanel uid={uid} />}
    </Section>}

    {section === 'folders' && uid && <Section id="folders" icon={Users} title="مجلدات المحادثات"><FoldersPanel uid={uid} /></Section>}
    {section === 'msglook' && <Section id="msglook" icon={Palette} title="شكل الرسائل والقائمة"><MessageLookPanel /></Section>}
    {section === 'power' && <Section id="power" icon={HardDrive} title="توفير الطاقة"><PowerPanel /></Section>}
    {section === 'autodl' && <Section id="autodl" icon={HardDrive} title="التنزيل التلقائي"><AutoDownloadPanel /></Section>}
    {section === 'storage' && <Section id="storage" icon={HardDrive} title="تنظيف المساحة"><StoragePanel /></Section>}
    {section === 'deleted' && <Section id="deleted" icon={Crown} title="الرسائل المحذوفة"><DeletedMessagesPanel /></Section>}

    {section === 'verify' && <Section id="verify" icon={BadgeCheck} title="التوثيق والمميزات">
      {uid && <VerifyRequestPanel uid={uid} verified={!!verified} />}
    </Section>}
    {section === 'support' && <Section id="support" icon={Headset} title="الدعم">
      <div className="acct-line"><span>محتاج مساعدة؟ كلّم فريق الدعم جوه FLUX.</span></div>
      <button type="button" className="acct-save" onClick={() => setSupportOpen(true)}>فتح محادثة الدعم</button>
    </Section>}

    {section === 'privacy' && <Section id="privacy" icon={ShieldCheck} title="الخصوصية والأمان">
      <PrivacyPanel uid={uid} />
    </Section>}

    {section === 'communities' && <Section id="communities" icon={Users} title="الرومات المعلّقة والمحذوفة"><BlockedCommunities /></Section>}

    {section === 'security' && <Section id="security" icon={ShieldCheck} title={tr('acct_security')}>
      <button type="button" className="acct-danger" onClick={async () => { await signOutLogged(); void navigate({ to: '/auth' }) }}><LogOut size={16} />{tr('sign_out')}</button>
    </Section>}

    {supportOpen && uid && <SupportSheet uid={uid} onClose={() => setSupportOpen(false)} />}
    <input hidden ref={fileRef} type="file" accept="image/*" onChange={e => void photo(e.target.files?.[0])} />
  </main>
}


/** App lock (PIN on this device) + sign out of every other device. */
function PrivacyPanel({ uid }: { uid: string }) {
  const { p: priv, update, loaded } = usePrivacy(uid)
  const [lock, setLock] = useState(readLock())
  const [pin, setPinV] = useState('')
  const [pin2, setPin2] = useState('')
  const [busy, setBusy] = useState(false)
  const [bio, setBio] = useState(lockHasBiometric())
  const [bioOk, setBioOk] = useState(false)
  useEffect(() => { void biometricSupported().then(setBioOk) }, [])
  async function toggleBio(v: boolean) {
    if (!v) { removeBiometric(BIO_ID); setBio(false); toast.success('اتقفلت البصمة. هيفتح بالرقم السري'); return }
    const ok = await enrollBiometric(BIO_ID)
    setBio(ok); if (ok) toast.success('اتفعّلت البصمة. هتظهر أول ما تفتح التطبيق'); else toast.error('ماتفعّلتش البصمة. جرّب تاني أو كمّل بالرقم السري')
  }

  async function enable() {
    if (!/^\d{4,6}$/.test(pin)) { toast.error('الرقم السري 4 إلى 6 أرقام'); return }
    if (pin !== pin2) { toast.error('الرقمين مش متطابقين'); return }
    await setPin(pin, lock?.delay ?? 30); setLock(readLock()); setPinV(''); setPin2(''); toast.success('اتفعّل قفل التطبيق')
  }
  async function others() {
    if (!window.confirm('تسجّل خروج من كل الأجهزة التانية؟ جهازك ده هيفضل مفتوح.')) return
    setBusy(true); const r = await supabase.auth.signOut({ scope: 'others' }); setBusy(false)
    if (r.error) toast.error(r.error.message); else toast.success('اتسجّل الخروج من باقي الأجهزة')
  }
  async function setReceipts(v: boolean) {
    const ok = await update({ read_receipts: v })
    if (ok) toast.success(v ? 'إيصالات القراءة شغّالة' : 'إيصالات القراءة اتقفلت'); else toast.error('تعذر الحفظ. اتأكد إنك شغّلت ملف flux_v9.sql')
  }
  async function setPhoto(v: PhotoVis) {
    const ok = await update({ photo_visibility: v })
    if (ok) toast.success('اتحفظ'); else toast.error('تعذر الحفظ. اتأكد إنك شغّلت ملف flux_v9.sql')
  }
  const photoOpts: { id: PhotoVis; label: string }[] = [{ id: 'everyone', label: 'الكل' }, { id: 'contacts', label: 'أصدقائي' }, { id: 'nobody', label: 'لا أحد' }]
  return <>
    {!loaded && uid && <FxLoading text="" size={30} />}
    <div className="fx-switch-row">
      <span><b>إيصالات القراءة</b><small>لو قفلتها محدش هيعرف إنك قرأت رسالته (الصح الأزرق)، وإنت كمان مش هتشوف بتاعتهم. عدّاد الرسائل الجديدة عندك بيفضل شغّال.</small></span>
      <FxSwitch on={priv.read_receipts} label="إيصالات القراءة" onChange={v => void setReceipts(v)} />
    </div>
    <div className="fx-switch-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <span><b>مين يشوف صورتي الشخصية</b><small>اللي مش مسموح له بيشوف الحرف الأول من اسمك بدل صورتك.</small></span>
      <div className="fx-seg" role="radiogroup" aria-label="مين يشوف صورتي">
        {photoOpts.map(o => <button key={o.id} type="button" role="radio" aria-checked={priv.photo_visibility === o.id} className={priv.photo_visibility === o.id ? 'on' : ''} onClick={() => void setPhoto(o.id)}>{o.label}</button>)}
      </div>
    </div>
    <PresencePrivacy uid={uid} />
    <div className="acct-line"><span>قفل التطبيق (رقم سري على الجهاز ده)</span><b>{lock ? 'مفعّل' : 'مقفول'}</b></div>
    {!lock && <>
      <label className="acct-field">رقم سري جديد (4 إلى 6 أرقام)<input dir="ltr" inputMode="numeric" type="password" maxLength={6} autoComplete="off" value={pin} onChange={e => setPinV(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="acct-field">أكّد الرقم السري<input dir="ltr" inputMode="numeric" type="password" maxLength={6} autoComplete="off" value={pin2} onChange={e => setPin2(e.target.value.replace(/\D/g, ''))} /></label>
      <button type="button" className="acct-save" onClick={() => void enable()}>تفعيل القفل</button>
    </>}
    {lock && <>
      <label className="acct-field">يتقفل تاني بعد غياب
        <select value={lock.delay} onChange={e => { setDelay(Number(e.target.value)); setLock(readLock()) }}>
          <option value={0}>فوراً</option><option value={30}>30 ثانية</option><option value={120}>دقيقتين</option><option value={600}>10 دقايق</option>
        </select></label>
      {bioOk && <div className="fx-switch-row"><span><b>فتح بالبصمة</b><small>أول ما تفتح FLUX تظهر البصمة الأول. لو مالزمتش أو ماتقبلتش، تكتب الرقم السري عادي.</small></span><FxSwitch on={bio} label="فتح بالبصمة" onChange={v => void toggleBio(v)} /></div>}
      <button type="button" className="acct-ghost" onClick={() => { if (window.confirm('تشيل قفل التطبيق؟')) { removeLock(); setLock(null); setBio(false) } }}>إلغاء القفل</button>
    </>}
    <hr style={{ opacity: .2, width: '100%' }} />
    <div className="acct-line"><span>لو شكّيت إن حد دخل حسابك، اخرج من كل الأجهزة التانية.</span></div>
    <button type="button" className="acct-danger" disabled={busy} onClick={() => void others()}>تسجيل الخروج من باقي الأجهزة</button>
    <small className="subtle">القفل محفوظ على الجهاز ده بس، ومش بيحمي الحساب من دخوله من جهاز تاني.</small>
  </>
}
/** Text size + chat wallpaper (own photo, blur, dimming, slow motion). Saved on this device. */
function AppearancePanel() {
  const a = useAppearance()
  const vp = useViewPrefs()
  const [busy, setBusy] = useState(false)
  async function pick(f?: File) {
    if (!f) return
    if (!f.type.startsWith('image/')) { toast.error('اختار صورة'); return }
    setBusy(true)
    try { const url = await photoToWallpaper(f); if (!setAppearance({ wallpaper: url })) toast.error('الصورة كبيرة على مساحة الجهاز، جرّب صورة تانية') }
    catch { toast.error('تعذر قراءة الصورة') } finally { setBusy(false) }
  }
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
    <h4 style={{ margin: 0 }}>حجم الخط في المحادثات</h4>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><small>أ</small><input type="range" min={0.85} max={1.4} step={0.05} value={a.fontScale} onChange={e => setAppearance({ fontScale: Number(e.target.value) })} style={{ flex: 1 }} /><b style={{ fontSize: 20 }}>أ</b><small style={{ minWidth: 38 }}>{Math.round(a.fontScale * 100)}%</small></div>
    <h4 style={{ margin: '8px 0 0' }}>شكل قايمة الشاتات</h4>
    <div className="fx-switch-row"><span><b>الحالات كدواير فوق الشاتات</b><small>تظهر حالات أصحابك كدواير صغيرة أعلى قايمة الشاتات (زي إنستجرام). لو قفلتها بتظهر كقايمة.</small></span><FxSwitch on={vp.storyStyle === 'circles'} label="الحالات كدواير فوق الشاتات" onChange={v => setViewPrefs({ storyStyle: v ? 'circles' : 'list' })} /></div>
    <div className="fx-switch-row"><span><b>الأشخاص اللي ضفتهم ولسه ماكلمتهمش</b><small>شريط سريع أعلى الشاتات فيه الناس اللي اتضافوا جديد وطلبات الصداقة، تبدأ معاهم محادثة بضغطة.</small></span><FxSwitch on={!vp.hideSuggest} label="إظهار الأشخاص اللي ضفتهم" onChange={v => setViewPrefs({ hideSuggest: !v })} /></div>
    <div className="fx-switch-row"><span><b>شات FLUX الرسمي</b><small>إظهار محادثة الإدارة الرسمية في قايمة الشاتات. لو قفلتها بترجع لوحدها لما يجيلك رسالة جديدة.</small></span><FxSwitch on={!vp.hideOfficial} label="إظهار شات FLUX الرسمي" onChange={v => setViewPrefs({ hideOfficial: !v })} /></div>
    <h4 style={{ margin: '8px 0 0' }}>خلفية المحادثة</h4>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <label className="acct-save" style={{ cursor: 'pointer', display: 'inline-block', textAlign: 'center' }}>{busy ? 'جاري التجهيز…' : a.wallpaper ? 'تغيير الصورة' : 'اختيار صورة من الجهاز'}<input hidden type="file" accept="image/*" onChange={e => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>
      {a.wallpaper && <button type="button" className="acct-ghost" onClick={() => setAppearance({ wallpaper: '' })}>إزالة الخلفية</button>}
    </div>
    {a.wallpaper && <>
      <div style={{ height: 110, borderRadius: 16, overflow: 'hidden', position: 'relative' }}><div style={{ position: 'absolute', inset: -12, backgroundImage: `url(${a.wallpaper})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: a.blur ? `blur(${a.blur}px)` : undefined }} /><div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${a.dim / 100})` }} /></div>
      <label className="acct-field">ضبابية ({a.blur})<input type="range" min={0} max={16} value={a.blur} onChange={e => setAppearance({ blur: Number(e.target.value) })} /></label>
      <label className="acct-field">تعتيم ({a.dim}%)<input type="range" min={0} max={70} value={a.dim} onChange={e => setAppearance({ dim: Number(e.target.value) })} /></label>
      <label className="acct-field">حركة الخلفية
        <select value={a.motion} onChange={e => setAppearance({ motion: e.target.value as 'none' | 'zoom' | 'tilt' })}>
          <option value="none">ثابتة</option><option value="zoom">تكبير وتصغير بطيء</option><option value="tilt">تتحرك مع هز الموبايل</option>
        </select></label>
    </>}
    <small className="subtle">محفوظة على الجهاز ده بس. حركة هز الموبايل بتشتغل على أغلب أجهزة أندرويد.</small>
  </div>
}


type Blocked = { id: string; name: string; kind: string; status: string; suspended_until: string | null; status_note: string | null; is_owner: boolean; appeal_text: string | null }
/** Suspended / deleted communities: members see "suspended, back soon"; the owner can send a review request. */
function BlockedCommunities() {
  const [rows, setRows] = useState<Blocked[] | null>(null)
  const [text, setText] = useState<Record<string, string>>({})
  const load = async () => {
    const r = await (supabase as unknown as { rpc: (f: string) => PromiseLike<{ data: Blocked[] | null }> }).rpc('flux_my_blocked_communities')
    setRows(r.data ?? [])
  }
  useEffect(() => { void load() }, [])
  async function appeal(id: string) {
    const r = await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> }).rpc('flux_community_appeal', { comm: id, txt: text[id] ?? '' })
    if (r.error) { toast.error(r.error.message); return }
    toast.success('اتبعت طلب المراجعة للإدارة'); void load()
  }
  if (!rows) return <FxLoading />
  if (!rows.length) return <p className="subtle">مفيش رومات معلّقة أو محذوفة.</p>
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{rows.map(c => <div key={c.id} className="acct-line" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
    <b>{c.name} <small style={{ opacity: .7 }}>· {c.kind === 'channel' ? 'قناة' : 'روم'}</small></b>
    {c.status === 'suspended'
      ? <span>🕒 {c.status_note || 'المجموعة معلّقة وهترجع قريباً'}{c.suspended_until ? ` — ترجع بعد ${new Date(c.suspended_until).toLocaleDateString('ar')}` : ''}</span>
      : <span>🗑️ اتحذف{c.status_note ? `: ${c.status_note}` : ''}</span>}
    {c.is_owner && (c.appeal_text
      ? <small className="subtle">طلب المراجعة اتبعت: «{c.appeal_text}». هتتراجع من الإدارة.</small>
      : <><textarea rows={2} maxLength={1000} placeholder="اكتب ليه عايز الإدارة تراجع الطلب…" value={text[c.id] ?? ''} onChange={e => setText({ ...text, [c.id]: e.target.value })} /><button type="button" className="acct-save" onClick={() => void appeal(c.id)}>مراجعة الطلب</button></>)}
  </div>)}</div>
}
