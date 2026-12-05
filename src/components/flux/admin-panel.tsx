import { useEffect, useRef, useState } from 'react'
import { useServerFn } from '@tanstack/react-start'
import { Link } from '@tanstack/react-router'
import { VerifyPanel } from './admin-verify'
import {
  Shield,
  LayoutDashboard,
  UsersRound,
  Flag,
  Radio,
  Bell,
  ChevronRight,
  ChartNoAxesCombined,
  UserCog,
  ScrollText,
  Search,
  Moon,
  Sun,
  Download,
  ArrowUpRight,
  MessageCircle,
  Activity,
  ChevronLeft,
  LogOut,
  LockKeyhole,
  Smartphone,
  BadgeCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { supabase } from '@/integrations/supabase/client'
import {
  adminData,
  adminInsights,
  adminAction,
  adminManageAdmin,
  adminOfficial,
  adminAddMember,
  adminForceLogout,
  adminCommunity,
  adminDeleteAccount,
} from '@/lib/flux/admin.functions'
import { ADMIN_SECTION_IDS, roleSections } from '@/lib/flux/rules'
import { Logo, Avatar, IconButton, useTheme } from './primitives'
import { AdminCharts } from './admin-charts'
import { ThemePicker } from './theme'
import { AdminSupport, AdminBroadcast, AdminAi } from './admin-extra'
import { AdminFeatures } from './admin-features'
import { AdminInboxPage } from './admin-inbox'
import { toast } from 'sonner'
import { FxVideoInline } from './video-player'

function UserSince({ c, l, o }: { c: string | null; l: string | null; o?: string | null }) {
  if (!c) return null
  const days = Math.floor((Date.now() - new Date(c).getTime()) / 864e5)
  const age =
    days <= 0
      ? 'النهارده'
      : days === 1
        ? 'من يوم'
        : days < 30
          ? `من ${days} يوم`
          : days < 365
            ? `من ${Math.floor(days / 30)} شهر`
            : `من ${Math.floor(days / 365)} سنة`
  return (
    <small>
      {days < 7 && <b style={{ color: '#34d399', marginInlineEnd: 6 }}>● جديد</b>}سجّل {age} (
      {new Date(c).toLocaleDateString('ar')}) · آخر دخول:{' '}
      {l ? new Date(l).toLocaleString('ar') : 'لم يسجّل دخول'}
      {o && (
        <>
          <br />
          {l && new Date(l) > new Date(o) ? (
            <b style={{ color: '#34d399' }}>↩ سجّل خروج ({new Date(o).toLocaleString('ar')}) ودخل تاني</b>
          ) : (
            <b style={{ color: '#f59e0b' }}>⏻ سجّل خروج ({new Date(o).toLocaleString('ar')}) ولسه ما دخلش</b>
          )}
        </>
      )}
    </small>
  )
}
const sections = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'inbox', label: 'إشعارات الإدارة', icon: Bell },
  { id: 'users', label: 'إدارة المستخدمين', icon: UsersRound },
  { id: 'reports', label: 'البلاغات والمراجعة', icon: Flag },
  { id: 'communities', label: 'المجتمعات والقنوات', icon: Radio },
  { id: 'notifications', label: 'إشعارات عامة', icon: Bell },
  { id: 'official', label: 'حالة FLUX الرسمية', icon: BadgeCheck },
  { id: 'verify', label: 'التوثيق ✔', icon: BadgeCheck },
  { id: 'devices', label: 'الأجهزة المرتبطة', icon: Smartphone },
  { id: 'parental', label: 'الرقابة الأبوية', icon: Shield },
  { id: 'premium', label: 'المميزات والمدد ★', icon: BadgeCheck },
  { id: 'support', label: 'الدعم', icon: MessageCircle },
  { id: 'ai', label: 'الذكاء الاصطناعي', icon: Activity },
  { id: 'analytics', label: 'التحليلات', icon: ChartNoAxesCombined },
  { id: 'appearance', label: 'المظهر والثيم', icon: Sun },
  { id: 'team', label: 'فريق الإدارة', icon: UserCog },
  { id: 'audit', label: 'سجل النشاطات', icon: ScrollText },
]


type Dev = { user_id: string; device_key: string; label: string | null; last_seen: string }

/** Devices that refreshed in the last 3 minutes, i.e. FLUX is open on them right now. */
function LiveDevices({ devices, who }: { devices: Dev[]; who: (id: string) => string }) {
  const now = Date.now()
  const live = devices.filter((d) => now - new Date(d.last_seen).getTime() < 3 * 60_000)
  return (
    <>
      <h2>الأجهزة المفتوحة دلوقتي ({live.length})</h2>
      <p className="subtle">جهاز اتجدّد من آخر 3 دقايق وهو فاتح FLUX. بيتحدّث كل دقيقة.</p>
      {!live.length && <p className="subtle">مفيش جهاز مفتوح حالياً.</p>}
      {live.map((d) => (
        <div className="admin-content-row" key={d.user_id + d.device_key} style={{ gap: 8, alignItems: 'center' }}>
          <Smartphone />
          <span style={{ flex: 1 }}><b>{who(d.user_id)}</b> · {d.label || 'جهاز'}</span>
          <small style={{ opacity: 0.7 }}>من {Math.max(0, Math.round((now - new Date(d.last_seen).getTime()) / 1000))} ث</small>
        </div>
      ))}
    </>
  )
}

function AdminInsightsCard() {
  const fetchIns = useServerFn(adminInsights)
  const [ins, setIns] = useState<Awaited<ReturnType<typeof adminInsights>> | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { let alive = true; fetchIns().then((r) => { if (alive) setIns(r) }).catch(() => { if (alive) setErr('مقدرتش أحمّل التحليل') }); return () => { alive = false } }, [fetchIns])
  return (
    <div className="admin-content-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
      <h2 style={{ margin: 0 }}>أنشط محادثات و الترند (آخر 7 أيام)</h2>
      {err && <p role="alert">{err}</p>}
      {!ins && !err && <p className="subtle">جارٍ التحميل…</p>}
      {ins && (
        <>
          <b>أكتر اتنين بيتكلموا مع بعض</b>
          {!ins.pairs.length && <p className="subtle">لسه مفيش بيانات.</p>}
          {ins.pairs.map((p, i) => <div key={i} style={{ display: 'flex', gap: 8 }}><span style={{ flex: 1 }}>{i + 1}. {p.a} ↔ {p.b}</span><small>{p.count} رسالة</small></div>)}
          <b>الكلام المتداول في الجروبات والقنوات</b>
          <small className="subtle">الكلمة لازم تتقال من 3 أشخاص مختلفين على الأقل، والتكرار من شخص واحد مش بيتحسب. المحادثات الخاصة مش بتتقرا.</small>
          {!ins.words.length && <p className="subtle">مفيش ترند واضح دلوقتي.</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{ins.words.map((w) => <span className="pill" key={w.word}>{w.word} · {w.people}</span>)}</div>
        </>
      )}
    </div>
  )
}

export function AdminPanel() {
  const { dark, toggle } = useTheme()
  const [state, setState] = useState('loading')
  const [section, setSection] = useState('overview')
  const [home, setHome] = useState(true)
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches)
  useEffect(() => { const mq = window.matchMedia('(max-width: 900px)'); const f = () => setNarrow(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  const [data, setData] = useState<Awaited<ReturnType<typeof adminData>> | null>(null)
  const can = (s: string) => !!data && data.sections.includes(s)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [code, setCode] = useState('')
  const [factor, setFactor] = useState('')
  const [qr, setQr] = useState('')
  const [text, setText] = useState('')
  const [report, setReport] = useState<NonNullable<typeof data>['reports'][number] | null>(null)
  // opened from an admin notification: go straight to the right section (and the exact report)
  const deepLinked = useRef(false)
  useEffect(() => {
    if (!data || deepLinked.current) return
    deepLinked.current = true
    const q = new URLSearchParams(window.location.search)
    const sec = q.get('section')
    if (!sec || !can(sec)) return
    setSection(sec); setHome(false)
    const rid = q.get('rid')
    if (rid) { const r = data.reports.find(x => x.id === rid); if (r) setReport(r) }
  }, [data])
  const fetchData = useServerFn(adminData)
  const perform = useServerFn(adminAction)
  const deleteAccountFn = useServerFn(adminDeleteAccount)
  const manageFn = useServerFn(adminManageAdmin)
  const officialFn = useServerFn(adminOfficial)
  const forceFn = useServerFn(adminForceLogout)
  const commFn = useServerFn(adminCommunity)
  const [commTab, setCommTab] = useState<'active' | 'suspended' | 'deleted' | 'appeals'>('active')
  const [authMode, setAuthMode] = useState<'mfa' | 'password'>('mfa')
  const [adminPw, setAdminPw] = useState('')
  const [newAcc, setNewAcc] = useState(false)
  const [accEmail, setAccEmail] = useState('')
  const [bigPhoto, setBigPhoto] = useState<{ src: string; name: string } | null>(null)
  const [accUser, setAccUser] = useState('')
  const [storyText, setStoryText] = useState('')
  const [storyBg, setStoryBg] = useState('#6d5dfc')
  const [storyFile, setStoryFile] = useState<File | null>(null)
  const [posting, setPosting] = useState(false)
  const [viewersFor, setViewersFor] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const addMemberFn = useServerFn(adminAddMember)
  const [memComm, setMemComm] = useState('')
  const [memHandle, setMemHandle] = useState('')

  async function addMember() {
    try {
      await addMemberFn({ data: { community: memComm, handle: memHandle } })
      toast.success('تمت إضافة العضو وتسجيل الإجراء')
      setMemHandle('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر الإضافة')
    }
  }
  const [newRole, setNewRole] = useState<'none' | 'support' | 'content' | 'operations' | 'general_manager'>(
    'support',
  )
  const ROLE_AR: Record<string, string> = {
    general_manager: 'مدير عام',
    operations: 'عمليات',
    content: 'مراجعة محتوى',
    support: 'دعم فني',
  }
  const STATUS_AR: Record<string, string> = {
    active: 'نشط',
    banned: 'محظور',
    restricted: 'مقيّد',
    suspended: 'موقوف',
    frozen: 'مجمّد',
  }
  const photoOf = (id: string) => (data?.users.find((x) => x.id === id) as { avatar_signed?: string | null } | undefined)?.avatar_signed ?? null
  const whoRow = (id: string) => {
    const u = data?.users.find((x) => x.id === id)
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
        <Avatar name={u ? u.display_name || u.username : '?'} src={photoOf(id)} small />
        <span style={{ display: 'inline-flex', flexDirection: 'column', lineHeight: 1.35 }}>
          <b>{u ? u.display_name || u.username : 'مستخدم'}</b>
          <small dir="ltr">{u ? `@${u.username}${u.email ? ` · ${u.email}` : ''}` : ''}</small>
        </span>
      </span>
    )
  }
  const statusOf = (id: string) => data?.users.find((x) => x.id === id)?.status ?? 'active'
  const who = (id: string) => {
    const u = data?.users.find((x) => x.id === id)
    return u
      ? `${u.display_name || u.username} (@${u.username}${u.email ? ` · ${u.email}` : ''})${(u as { verified?: boolean | null }).verified ? ' ✔ موثّق' : ''}`
      : 'مستخدم'
  }

  // team editor: one admin at a time (role, login method, password, section-by-section permissions)
  const MAIN_EMAIL = 'om22ar11mo@gmail.com'
  const SECTION_AR: Record<string, string> = {
    overview: 'نظرة عامة', users: 'المستخدمون', devices: 'الأجهزة', parental: 'الرقابة الأبوية', reports: 'البلاغات',
    communities: 'المجتمعات', notifications: 'الإشعارات', official: 'الحالات الرسمية', support: 'الدعم', ai: 'الذكاء الاصطناعي',
    analytics: 'التحليلات', appearance: 'المظهر', team: 'الفريق', audit: 'السجل', verify: 'التوثيق', premium: 'المميزة', inbox: 'صندوق الأدمن',
  }
  const [editId, setEditId] = useState<string | null>(null)
  const [eRole, setERole] = useState<'support' | 'content' | 'operations' | 'general_manager'>('support')
  const [eMode, setEMode] = useState<'mfa' | 'password'>('mfa')
  const [ePw, setEPw] = useState('')
  const [eSecs, setESecs] = useState<string[]>([])
  const [eBusy, setEBusy] = useState(false)
  const effectiveSections = (id: string, role: string) => data?.perms.find((x) => x.user_id === id)?.sections ?? roleSections(role)
  function openEdit(id: string, role: string, mode: string | undefined) {
    if (editId === id) { setEditId(null); return }
    setEditId(id)
    setERole((role as typeof eRole) in ROLE_AR ? (role as typeof eRole) : 'support')
    setEMode(mode === 'password' ? 'password' : 'mfa')
    setEPw('')
    setESecs(effectiveSections(id, role))
  }
  /** Anyone except the main admin who tries to change the team gets a message instead of a change. */
  function chiefOnly(isChief: boolean) {
    toast.error(isChief ? 'ده الجنرال الرئيس، مينفعش حد يلمسه' : 'إدارة الفريق للجنرال الرئيس بس')
  }
  async function saveEdit(username: string) {
    if (eBusy) return
    setEBusy(true)
    try {
      await manageFn({ data: { handle: username, role: eRole, mode: eMode, sections: eSecs as never, ...(ePw ? { password: ePw } : {}) } })
      toast.success('تم حفظ التعديل وتسجيله')
      setEditId(null)
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر الحفظ')
    } finally {
      setEBusy(false)
    }
  }
  async function resetMfa(username: string, role: string, id: string) {
    if (!window.confirm('هتتمسح المصادقة الثنائية للأدمن ده، وهيظهر له QR جديد أول ما يدخل. متأكد؟')) return
    try {
      await manageFn({ data: { handle: username, role: role as typeof eRole, mode: 'mfa', reset_mfa: true, sections: effectiveSections(id, role) as never } })
      toast.success('اتصفّرت المصادقة، هيظهر له QR جديد')
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر التصفير')
    }
  }
  async function assignRole(h = handle, r = newRole) {
    try {
      const create = newAcc && r !== 'none' ? { email: accEmail, username: accUser } : undefined
      await manageFn({
        data: {
          handle: create ? undefined : h,
          role: r,
          mode: authMode,
          ...(adminPw ? { password: adminPw } : {}),
          ...(create ? { create } : {}),
        },
      })
      toast.success('تم تحديث الصلاحيات وتسجيلها')
      setHandle('')
      setAdminPw('')
      setAccEmail('')
      setAccUser('')
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر التحديث')
    }
  }
  async function officialPost() {
    if (posting) return
    setPosting(true)
    try {
      let media_path: string | undefined
      let media_kind: 'image' | 'video' | undefined
      if (storyFile) {
        const u = await supabase.auth.getUser()
        const uid = u.data.user?.id
        if (!uid) throw new Error('سجّل دخول تاني')
        const ext = (storyFile.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
        media_path = `${uid}/official-${crypto.randomUUID()}.${ext}`
        media_kind = storyFile.type.startsWith('video') ? 'video' : 'image'
        const up = await supabase.storage
          .from('statuses')
          .upload(media_path, storyFile, { ...(storyFile.type ? { contentType: storyFile.type } : {}) })
        if (up.error) throw new Error(up.error.message)
      }
      await officialFn({
        data: {
          action: 'post',
          ...(storyText.trim() ? { body: storyText.trim() } : {}),
          bg: storyBg,
          ...(media_path ? { media_path, media_kind } : {}),
        },
      })
      toast.success('اتنشرت الحالة الرسمية')
      setStoryText('')
      setStoryFile(null)
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر النشر')
    } finally {
      setPosting(false)
    }
  }
  async function forceLogout(id: string, name: string) {
    if (!window.confirm(`تخرّج ${name} من كل أجهزته؟ هيحتاج يسجّل دخول تاني.`)) return
    try {
      await forceFn({ data: { id } })
      toast.success('اتسجّل خروجه من كل الأجهزة')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر التنفيذ')
    }
  }
  async function commAct(id: string, act: 'suspend' | 'unsuspend' | 'remove' | 'restore' | 'purge') {
    let days: number | undefined
    let note: string | undefined
    if (act === 'suspend') {
      const d = window.prompt('عدد أيام التعليق (سيبها فاضية لو مفتوح لحد ما تفكه)', '')
      if (d === null) return
      if (d.trim()) {
        const n = Math.floor(Number(d))
        if (!n || n < 1 || n > 365) {
          toast.error('اكتب رقم من 1 إلى 365')
          return
        }
        days = n
      }
      const t = window.prompt(
        'رسالة تظهر لأعضاء المجتمع (مثلاً: تم تعليق المجموعة وهترجع قريباً)',
        'تم تعليق هذه المجموعة وستعود قريباً',
      )
      if (t === null) return
      note = t || undefined
    } else if (act === 'remove') {
      const t = window.prompt('سبب الحذف (يظهر للمالك)', '')
      if (t === null) return
      note = t || undefined
    } else if (act === 'purge' && !window.confirm('حذف نهائي ولا يمكن التراجع. متأكد؟')) return
    try {
      await commFn({ data: { id, action: act, ...(days ? { days } : {}), ...(note ? { note } : {}) } })
      toast.success('تم')
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر التنفيذ')
    }
  }
  async function officialDelete(id: string) {
    if (!window.confirm('تحذف الحالة دي؟')) return
    try {
      await officialFn({ data: { action: 'delete', id } })
      toast.success('اتحذفت')
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر الحذف')
    }
  }
  async function load() {
    try {
      setData(await fetchData())
      setState('ready')
    } catch {
      setState('denied')
    }
  }
  useEffect(() => {
    void check()
  }, [])

  async function check() {
    const u = await supabase.auth.getUser()
    if (!u.data.user) {
      setState('denied')
      return
    }
    const r = await supabase.from('user_roles').select('role').eq('user_id', u.data.user.id)
    if (!r.data?.length) {
      setState('denied')
      return
    }
    const mm = await (
      supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => { maybeSingle: () => PromiseLike<{ data: { mode: string } | null }> }
        }
      }
    )
      .from('admin_auth_mode')
      .select('mode')
      .maybeSingle()
    if (mm.data?.mode === 'password' && (u.data.user.email ?? '').toLowerCase() !== 'om22ar11mo@gmail.com') {
      void load()
      return
    }
    const a = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (a.data?.currentLevel === 'aal2') {
      void load()
      return
    }
    const f = await supabase.auth.mfa.listFactors()
    const existing = f.data?.totp.find((x) => x.status === 'verified')
    if (existing) setFactor(existing.id)
    else {
      for (const old of (f.data?.all ?? []).filter(
        (x) => x.factor_type === 'totp' && x.status !== 'verified',
      ))
        await supabase.auth.mfa.unenroll({ factorId: old.id })
      const enrolled = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'FLUX Admin' })
      if (enrolled.data) {
        setFactor(enrolled.data.id)
        setQr(enrolled.data.totp.qr_code)
      }
    }
    setState('mfa')
  }
  async function verify() {
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code })
    if (r.error) toast.error(r.error.message)
    else void load()
  }
  const TYPE_AR: Record<string, string> = {
    user: 'مستخدم',
    message: 'رسالة',
    community: 'مجتمع',
    story: 'حالة',
  }
  async function deleteReport(id: string) {
    const r = await (
      supabase as unknown as {
        rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>
      }
    ).rpc('flux_admin_delete_report', { rid: id })
    if (r.error) {
      toast.error(r.error.message)
      return
    }
    toast.success('اتحذف البلاغ نهائياً')
    setReport(null)
    void load()
  }
  async function deleteAccount(id: string, username: string) {
    const typed = window.prompt(
      `حذف نهائي للحساب @${username} وكل بياناته (رسائل، حالات، جهات اتصال). مش حظر ومش تعليق، ومينفعش التراجع. صاحب الحساب يقدر يسجّل من جديد بعدها.\n\nاكتب اسم المستخدم للتأكيد:`,
      '',
    )
    if (typed === null) return
    if (typed.trim().replace(/^@/, '').toLowerCase() !== username.toLowerCase()) {
      toast.error('اسم المستخدم مش مطابق، اتلغى الحذف')
      return
    }
    try {
      await deleteAccountFn({ data: { id } })
      toast.success('اتحذف الحساب نهائياً')
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر حذف الحساب')
    }
  }
  async function action(
    action: 'ban' | 'freeze' | 'unban' | 'restrict' | 'dismiss' | 'suspend' | 'remove' | 'broadcast',
    id?: string,
  ) {
    try {
      await perform({ data: { action, id, body: action === 'broadcast' ? text : undefined } })
      toast.success(
        action === 'ban'
          ? 'تم حظر المستخدم وإنهاء جلساته على كل أجهزته'
          : action === 'unban'
            ? 'تم فك الحظر وتفعيل حسابه من جديد'
            : 'تم تنفيذ الإجراء وتسجيله',
      )
      if (action !== 'ban' && action !== 'unban') setReport(null)
      void load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر تنفيذ الإجراء')
    }
  }

  if (state === 'loading')
    return (
      <div className="admin-denied" dir="rtl">
        <Shield />
        <p>جارٍ التحقق…</p>
      </div>
    )
  if (state === 'denied')
    return (
      <div className="admin-denied" dir="rtl">
        <h1>404</h1>
        <h2>الصفحة غير موجودة</h2>
        <Button asChild>
          <Link to="/">العودة إلى FLUX</Link>
        </Button>
      </div>
    )
  if (state === 'mfa')
    return (
      <main className="admin-auth" dir="rtl">
        <Logo />
        <span className="admin-caption">
          <Shield size={14} /> لوحة الإدارة
        </span>
        <h2>{qr ? 'ربط تطبيق المصادقة' : 'التحقق بخطوتين'}</h2>
        {qr ? (
          <>
            <p className="subtle">
              أول مرة: امسح الـQR ده بتطبيق المصادقة (Google Authenticator أو Microsoft Authenticator)، وبعدها
              اكتب الكود اللي هيظهر.
            </p>
            <img src={qr} alt="QR المصادقة" />
          </>
        ) : (
          <p className="subtle">اكتب الكود المكوّن من 6 أرقام من تطبيق المصادقة.</p>
        )}
        <label className="field">
          <span>كود التحقق</span>
          <input
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && code.length === 6) void verify()
            }}
          />
        </label>
        <Button disabled={code.length !== 6} onClick={() => void verify()}>
          تأكيد ودخول
        </Button>
        <Button
          variant="ghost"
          onClick={async () => {
            await supabase.auth.signOut()
            setState('denied')
          }}
        >
          <LogOut /> تسجيل الخروج
        </Button>
      </main>
    )
  if (!data) return null
  const PROV_AR: Record<string, string> = {
    email: 'إيميل وباسورد',
    google: 'جوجل',
    apple: 'آبل',
    phone: 'هاتف',
  }
  const keyUsers: Record<string, Set<string>> = {}
  data.devices.forEach((d) => {
    ;(keyUsers[d.device_key] ??= new Set()).add(d.user_id)
  })
  const sharedKeys = Object.entries(keyUsers).filter(([, v]) => v.size > 1)
  const devicesOf = (id: string) => data.devices.filter((d) => d.user_id === id)
  const sharedWith = (id: string) => {
    const o = new Set<string>()
    devicesOf(id).forEach((d) => {
      keyUsers[d.device_key]?.forEach((x) => {
        if (x !== id) o.add(x)
      })
    })
    return [...o]
  }
  const roleOf = (id: string) => data.team.find((t) => t.user_id === id)?.role
  const modeOf = (id: string) => data.modes.find((m) => m.user_id === id)?.mode
  const badges = (u: (typeof data.users)[number]) => {
    const sw = sharedWith(u.id)
    const r = roleOf(u.id)
    return (
      <span className="acct-badges" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
        {u.providers.map((p) => (
          <span key={p} className="pill">
            {PROV_AR[p] ?? p}
          </span>
        ))}
        <span className="pill">{u.email_confirmed ? 'إيميل مؤكد' : 'إيميل غير مؤكد'}</span>
        {r && (
          <span className="pill" style={{ background: '#6d5dfc', color: '#fff' }}>
            {ROLE_AR[r] ?? r}
{modeOf(r ? u.id : '') ? ` · ${modeOf(u.id) === 'password' ? 'إيميل وباسورد' : '2FA'}` : ''}
          </span>
        )}
        <span className="pill">{devicesOf(u.id).length} جهاز</span>
        {sw.length > 0 && (
          <span className="pill" style={{ background: '#f59e0b', color: '#000' }}>
            ⚠ نفس الجهاز مع {sw.map((x) => who(x)).join('، ')}
          </span>
        )}
      </span>
    )
  }
  const isNew = (u: (typeof data.users)[number]) =>
    !!u.auth_created_at && Date.now() - new Date(u.auth_created_at).getTime() < 7 * 864e5
  const openAgainst = (id: string) => data.reports.some((r) => r.reported_id === id && r.status === 'open')
  const badgeOf = (id: string) =>
    id === 'reports'
      ? data.reports.filter((r) => r.status === 'open').length
      : id === 'users'
        ? data.users.filter(isNew).length
        : id === 'parental'
          ? data.parentalViews.filter((v) => Date.now() - new Date(v.at).getTime() < 864e5).length
          : 0
  const current = sections.find((s) => s.id === section) ?? {
    id: 'overview',
    label: 'نظرة عامة',
    icon: LayoutDashboard,
  }
  const permitted = sections.filter((s) => can(s.id))
  function exportCsv() {
    if (!data) return
    const rows = [
      'metric,count',
      `users,${data.counts[0] ?? 0}`,
      `messages,${data.counts[1] ?? 0}`,
      `reports,${data.counts[2] ?? 0}`,
    ]
    const url = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'flux-analytics.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="admin-page" dir="rtl">
      {bigPhoto && (
        <div
          role="dialog"
          aria-label={bigPhoto.name}
          onClick={() => setBigPhoto(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9500, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16, background: 'rgba(0,0,0,.85)' }}
        >
          <img src={bigPhoto.src} alt={bigPhoto.name} style={{ maxWidth: '100%', maxHeight: '80dvh', objectFit: 'contain', borderRadius: 16 }} />
          <b style={{ color: '#fff' }}>{bigPhoto.name}</b>
          <small style={{ color: 'rgba(255,255,255,.7)' }}>اضغط في أي مكان للإغلاق</small>
        </div>
      )}
      <aside className="admin-sidebar">
        <Logo />
        <span className="admin-caption">
          <Shield size={14} /> لوحة الإدارة
        </span>
        <nav>
          {permitted.map((s) => {
            const n = badgeOf(s.id)
            return (
              <Button
                key={s.id}
                variant="ghost"
                className={section === s.id ? 'active' : ''}
                onClick={() => setSection(s.id)}
              >
                <s.icon />
                {s.label}
                {n > 0 && (
                  <b
                    aria-label={`${n} جديد`}
                    style={{
                      marginInlineStart: 'auto',
                      minWidth: 20,
                      height: 20,
                      padding: '0 6px',
                      borderRadius: 10,
                      background: '#e5484d',
                      color: '#fff',
                      fontSize: 11,
                      display: 'inline-grid',
                      placeItems: 'center',
                    }}
                  >
                    {n > 99 ? '99+' : n}
                  </b>
                )}
              </Button>
            )
          })}
        </nav>
        <div className="admin-sidebar-bottom">
          <IconButton label="تبديل المظهر" onClick={toggle}>
            {dark ? <Sun /> : <Moon />}
 </IconButton>
          <Button
            variant="ghost"
            onClick={async () => {
              await supabase.auth.signOut()
              setState('denied')
            }}
          >
            <LogOut /> تسجيل الخروج
          </Button>
        </div>
      </aside>
      <section className="admin-main">
        <header className="admin-header">
          {narrow && !home && <button type="button" className="admin-back" aria-label="رجوع للأقسام" onClick={() => setHome(true)}><ChevronRight size={20} /></button>}
          <div>
            <p>لوحة التحكم / {current.label}</p>
            <h1>{current.label}</h1>
          </div>
          <Shield />
          <span className="admin-role">{data.role}</span>
        </header>
        {narrow && home ? (
          <div className="fx-launch">
            <div className="fx-launch-grid">
              {permitted.map((x) => {
                const n = badgeOf(x.id)
                return (
                  <button type="button" key={x.id} onClick={() => { setSection(x.id); setHome(false) }}>
                    <span className="ic"><x.icon size={21} /></span>
                    {x.label}
                    {n > 0 && <b>{n > 99 ? '99+' : n}</b>}
                  </button>
                )
              })}
            </div>
            <div className="fx-launch-top">
              <IconButton label="تبديل المظهر" onClick={toggle}>{dark ? <Sun /> : <Moon />}</IconButton>
              <Button variant="ghost" onClick={async () => { await supabase.auth.signOut(); setState('denied') }}><LogOut /> تسجيل الخروج</Button>
            </div>
          </div>
        ) : section === 'inbox' ? (
          <AdminInboxPage />
        ) : section === 'overview' ? (
          <>
            <AdminInsightsCard />
            <div className="metrics-grid">
              {[
                { label: 'المستخدمون', value: data.counts[0] ?? 0, icon: UsersRound, color: 0 },
                { label: 'الرسائل', value: data.counts[1] ?? 0, icon: MessageCircle, color: 2 },
                {
                  label: 'البلاغات المفتوحة',
                  value: data.reports.filter((r) => r.status === 'open').length,
                  icon: Flag,
                  color: 1,
                },
                { label: 'المجتمعات', value: data.communities.length, icon: Radio, color: 3 },
              ].map((m) => (
                <div className="metric" key={m.label}>
                  <span className={`setting-icon avatar-${m.color}`}>
                    <m.icon />
                  </span>
                  <p>{m.label}</p>
                  <strong>{m.value.toLocaleString('en')}</strong>
                  <small>
                    <Activity size={12} /> بيانات مباشرة
                  </small>
                </div>
              ))}
            </div>
            <div className="admin-two-col">
              <section>
                <h2>أحدث البلاغات</h2>
                {data.reports.slice(0, 5).map((r) => (
                  <Button
                    variant="ghost"
                    className="admin-report-row"
                    key={r.id}
                    onClick={() => {
                      setReport(r)
                      setSection('reports')
                    }}
                  >
                    <Flag />
                    <span>
                      <b>{r.reason}</b>
                      <small>
                        ضد {who(r.reported_id)} · {new Date(r.created_at).toLocaleString('ar')}
                      </small>
                    </span>
                    <ChevronLeft />
                  </Button>
                ))}
                {!data.reports.length && <p className="subtle">لا توجد بلاغات جديدة.</p>}
              </section>
              <section>
                <h2>حالة النظام</h2>
                <AdminCharts users={data.users} messageDays={data.messageDays} kinds={data.kinds} />
                <div className="server-health">
                  <i /> قاعدة البيانات متصلة
                </div>
                <div className="server-health">
                  <i /> خدمة الحسابات متاحة
                </div>
                <p className="subtle">قياسات الخوادم التفصيلية لم تُربط بعد.</p>
              </section>
            </div>
          </>
        ) : section === 'users' ? (
          <>
            <div className="admin-toolbar">
              <div className="search-field">
                <Search />
                <input
                  placeholder="بحث بالاسم أو اسم المستخدم"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="filter-bar">
                {[
                  ['all', 'الكل'],
                  ['new', 'جديد (7 أيام)'],
                  ['active', 'نشط'],
                  ['banned', 'محظور'],
                  ['reported', 'مبلّغ عنه'],
                  ['restricted', 'مقيّد'],
                ].map(([id = '', label = '']) => (
                  <Button
                    key={id}
                    variant="ghost"
                    className={filter === id ? 'selected' : ''}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="admin-table">
              <div className="admin-table-head">
                <span>المستخدم</span>
                <span>الحالة</span>
                <span>الإجراءات</span>
              </div>
              {[...data.users]
                .sort((a, b) =>
                  String(b.auth_created_at ?? '').localeCompare(String(a.auth_created_at ?? '')),
                )
                .filter(
                  (u) =>
                    (u.display_name.includes(search) ||
                      u.username.includes(search) ||
                      u.email.toLowerCase().includes(search.toLowerCase())) &&
                    (filter === 'all' || filter === 'reported' || filter === 'new'
                      ? (filter !== 'reported' || data.reports.some((r) => r.reported_id === u.id)) &&
                        (filter !== 'new' || isNew(u))
                      : u.status === filter),
                )
                .map((u, i) => (
                  <div className="admin-table-row" key={u.id}>
                    <div>
                      <button
                        type="button"
                        aria-label="عرض الصورة"
                        disabled={!(u as { avatar_signed?: string | null }).avatar_signed}
                        onClick={() => {
                          const src = (u as { avatar_signed?: string | null }).avatar_signed
                          if (src) setBigPhoto({ src, name: u.display_name || u.username })
                        }}
                        style={{ background: 'none', border: 0, padding: 0, cursor: (u as { avatar_signed?: string | null }).avatar_signed ? 'zoom-in' : 'default' }}
                      >
                        <Avatar name={u.display_name || u.username} color={i} src={(u as { avatar_signed?: string | null }).avatar_signed} small />
                      </button>
                      <span>
                        <b>
                          {openAgainst(u.id) && (
                            <span title="عليه بلاغ مفتوح" style={{ marginInlineEnd: 4 }}>
                              🚩
                            </span>
                          )}
                          {u.display_name}
                          {(u as { verified?: boolean | null }).verified && (
                            <span title="موثّق" style={{ marginInlineStart: 4, color: '#3b82f6' }}>
                              ✔
                            </span>
                          )}
                        </b>
                        <small dir="ltr">@{u.username}</small>
                        <small dir="ltr">{u.email}</small>
                        <UserSince
                          c={u.auth_created_at ?? null}
                          l={u.last_sign_in_at ?? null}
                          o={u.last_signout_at ?? null}
                        />
                        {badges(u)}
                      </span>
                    </div>
                    <span className={`status-badge ${u.status}`}>{STATUS_AR[u.status] ?? 'مجمّد'}</span>
                    <div>
                      {u.status === 'active' ? (
                        <>
                          <Button variant="outline" size="sm" onClick={() => void action('freeze', u.id)}>
                            تجميد
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => void action('restrict', u.id)}>
                            تقييد
                          </Button>
                          <Button variant="destructive" size="sm" onClick={() => void action('ban', u.id)}>
                            حظر
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button variant="outline" size="sm" onClick={() => void action('unban', u.id)}>
                            {u.status === 'banned'
                              ? 'فك الحظر'
                              : u.status === 'frozen'
                                ? 'إلغاء التجميد'
                                : u.status === 'restricted'
                                  ? 'إلغاء التقييد'
                                  : 'تفعيل الحساب'}
                          </Button>
                          {u.status !== 'banned' && (
                            <Button variant="destructive" size="sm" onClick={() => void action('ban', u.id)}>
                              حظر
                            </Button>
                          )}
                        </>
                      )}
                      {data.role === 'general_manager' && !roleOf(u.id) && (
                        <Button variant="destructive" size="sm" onClick={() => void deleteAccount(u.id, u.username)}>
                          حذف نهائي
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </>
        ) : section === 'reports' ? (
          <>
            {data.reports.map((r) => (
              <Button variant="ghost" className="admin-report-row" key={r.id} onClick={() => setReport(r)}>
                <Flag />
                <span>
                  <b>{r.reason}</b>
                  <small>
                    {TYPE_AR[(r as { target_type?: string }).target_type ?? 'user'] ?? 'مستخدم'}
                    {(r as { target_label?: string | null }).target_label
                      ? ` «${(r as { target_label?: string | null }).target_label}»`
                      : ''}{' '}
                    · ضد {who(r.reported_id)} · من {who(r.reporter_id)} ·{' '}
                    {new Date(r.created_at).toLocaleString('ar')} ·{' '}
                    {r.status === 'open' ? 'بانتظار المراجعة' : 'تمت المراجعة'}
                    {statusOf(r.reported_id) !== 'active'
                      ? ` · حالة المبلّغ عنه: ${STATUS_AR[statusOf(r.reported_id)] ?? ''}`
                      : ''}
                  </small>
                </span>
                <ChevronLeft />
              </Button>
            ))}
            {!data.reports.length && <p className="subtle">لا توجد بلاغات.</p>}
          </>
        ) : section === 'communities' ? (
          <>
            <form
              className="admin-toolbar"
              onSubmit={(e) => {
                e.preventDefault()
                if (memComm && memHandle.trim()) void addMember()
              }}
            >
              <select className="admin-select" value={memComm} onChange={(e) => setMemComm(e.target.value)}>
                <option value="">اختر مجتمعاً/قناة</option>
                {data.communities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="search-field">
                <UsersRound />
                <input
                  dir="ltr"
                  placeholder="@username أو ID"
                  value={memHandle}
                  onChange={(e) => setMemHandle(e.target.value)}
                />
              </div>
              <Button disabled={!memComm || !memHandle.trim()}>إضافة عضو</Button>
            </form>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
              {(
                [
                  ['active', 'نشطة'],
                  ['suspended', 'معلّقة'],
                  ['deleted', 'المحذوفات'],
                  ['appeals', 'طلبات المراجعة'],
                ] as const
              ).map(([k, l]) => {
                const n =
                  k === 'appeals'
                    ? data.communities.filter(
                        (c) =>
                          (c.status === 'deleted' || c.status === 'suspended') &&
                          (c as unknown as { appeal_text?: string | null }).appeal_text,
                      ).length
                    : data.communities.filter((c) => c.status === k).length
                return (
                  <Button
                    key={k}
                    size="sm"
                    variant={commTab === k ? 'default' : 'outline'}
                    onClick={() => setCommTab(k)}
                  >
                    {l} ({n})
                  </Button>
                )
              })}
            </div>
            {data.communities
              .filter((c) => {
                const ap = (c as unknown as { appeal_text?: string | null }).appeal_text
                return commTab === 'appeals'
                  ? (c.status === 'deleted' || c.status === 'suspended') && !!ap
                  : c.status === commTab
              })
              .map((c) => {
                const x = c as unknown as {
                  suspended_until?: string | null
                  status_note?: string | null
                  appeal_text?: string | null
                  appeal_at?: string | null
                }
                return (
                  <div className="admin-content-row" key={c.id} style={{ flexWrap: 'wrap', gap: 8 }}>
                    <Radio />
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <b>{c.name}</b>
                      <p className="subtle">
                        {c.kind === 'channel' ? 'قناة' : 'مجتمع'} ·{' '}
                        {c.status === 'active'
                          ? 'نشطة'
                          : c.status === 'suspended'
                            ? `معلّقة${x.suspended_until ? ` حتى ${new Date(x.suspended_until).toLocaleDateString('ar')}` : ''}`
                            : 'محذوفة'}
                      </p>
                      {x.status_note && <p className="subtle">الرسالة: {x.status_note}</p>}
                      {x.appeal_text && (
                        <p style={{ background: 'rgba(245,158,11,.15)', padding: 8, borderRadius: 10 }}>
                          <b>طلب مراجعة:</b> {x.appeal_text}
                        </p>
                      )}
                    </div>
                    {c.status === 'active' && (
                      <>
                        <Button variant="outline" onClick={() => void commAct(c.id, 'suspend')}>
                          تعليق
                        </Button>
                        <Button variant="destructive" onClick={() => void commAct(c.id, 'remove')}>
                          حذف
                        </Button>
                      </>
                    )}
                    {c.status === 'suspended' && (
                      <>
                        <Button variant="outline" onClick={() => void commAct(c.id, 'unsuspend')}>
                          فك التعليق
                        </Button>
                        <Button variant="destructive" onClick={() => void commAct(c.id, 'remove')}>
                          حذف
                        </Button>
                      </>
                    )}
                    {c.status === 'deleted' && (
                      <>
                        <Button variant="outline" onClick={() => void commAct(c.id, 'restore')}>
                          فك الحذف (استرجاع)
                        </Button>
                        <Button variant="destructive" onClick={() => void commAct(c.id, 'purge')}>
                          {x.appeal_text ? 'رفض وحذف نهائي' : 'حذف نهائي'}
                        </Button>
                      </>
                    )}
                  </div>
                )
              })}
          </>
        ) : section === 'notifications' ? (
          <AdminBroadcast />
        ) : section === 'devices' ? (
          <>
            <p className="subtle">
              كل جهاز بيتسجّل أول ما الشخص يفتح FLUX. لو نفس الجهاز ظهر على أكتر من حساب، بيظهر هنا وتقدر تحظر
              الحساب المكرر.
            </p>
            <LiveDevices devices={data.devices} who={who} />
            <h2>أجهزة عليها أكتر من حساب ({sharedKeys.length})</h2>
            {!sharedKeys.length && <p className="subtle">مفيش جهاز مشترك بين حسابات.</p>}
            {sharedKeys.map(([k, set]) => (
              <div
                className="admin-content-row"
                key={k}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Smartphone />
                  <b>{data.devices.find((d) => d.device_key === k)?.label || 'جهاز'}</b>
                  <small dir="ltr" style={{ opacity: 0.6 }}>
                    {k.slice(0, 8)}…
                  </small>
                </div>
                {[...set].map((id) => (
                  <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ flex: 1 }}>
                      <b>{who(id)}</b>{' '}
                      <span className={`status-badge ${statusOf(id)}`}>
                        {STATUS_AR[statusOf(id)] ?? 'نشط'}
                      </span>
                    </span>
                    {statusOf(id) === 'banned' ? (
                      <Button variant="outline" size="sm" onClick={() => void action('unban', id)}>
                        فك الحظر
                      </Button>
                    ) : (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={
                          !can('users') ||
                          id === data.team.find((t) => t.role === 'general_manager')?.user_id
                        }
                        onClick={() => void action('ban', id)}
                      >
                        حظر
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ))}
            <h2>دخول من جهاز جديد (آخر {data.securityEvents.length})</h2>
            {!data.securityEvents.length && <p className="subtle">مفيش تنبيهات حالياً.</p>}
            {data.securityEvents.map((e, i) => (
              <div
                className="admin-content-row"
                key={e.user_id + e.created_at + i}
                style={{ gap: 8, flexWrap: 'wrap' }}
              >
                <span style={{ flex: 1 }}>
                  <b>{who(e.user_id)}</b> دخل من جهاز جديد: {e.label || 'جهاز'}
                  <br />
                  <small className="subtle">{new Date(e.created_at).toLocaleString('ar')}</small>
                </span>
                {can('users') && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void forceLogout(e.user_id, who(e.user_id))}
                  >
                    إخراج من كل الأجهزة
                  </Button>
                )}
              </div>
            ))}
            <h2>كل الحسابات وأجهزتها</h2>
            {data.users
              .filter((u) => devicesOf(u.id).length)
              .map((u) => (
                <div
                  className="admin-content-row"
                  key={u.id}
                  style={{ flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b style={{ flex: 1 }}>
                      {u.display_name || u.username} <small dir="ltr">@{u.username}</small>
                    </b>
                    {can('users') && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void forceLogout(u.id, u.display_name || u.username)}
                      >
                        إخراج من كل الأجهزة
                      </Button>
                    )}
                  </div>
                  {devicesOf(u.id).map((d) => (
                    <small key={d.device_key} className="subtle">
                      {d.label || 'جهاز'} · آخر استخدام {new Date(d.last_seen).toLocaleString('ar')}
                    </small>
                  ))}
                </div>
              ))}
          </>
        ) : section === 'verify' ? (
          <VerifyPanel />
        ) : section === 'parental' ? (
          <>
            <p className="subtle">
              كل ربط رقابة أبوية، وكل مرة ولي أمر فتح فيها محادثات ابنه (الابن بيشوف نفس السجل في حسابه).
            </p>
            <h2>الروابط ({data.parentalLinks.length})</h2>
            {!data.parentalLinks.length && <p className="subtle">مفيش روابط رقابة أبوية.</p>}
            {data.parentalLinks.map((l) => (
              <div className="admin-content-row" key={l.id} style={{ gap: 8, flexWrap: 'wrap' }}>
                <span style={{ flex: 1 }}>
                  <b>{who(l.parent_id)}</b> ← يراقب ← <b>{who(l.child_id)}</b>
                  <br />
                  <small className="subtle">
                    {l.status === 'active' ? 'مفعّل' : l.status === 'pending' ? 'بانتظار التأكيد' : l.status} ·{' '}
                    {new Date(l.created_at).toLocaleDateString('ar')} ·{' '}
                    {
                      data.parentalViews.filter(
                        (v) => v.parent_id === l.parent_id && v.child_id === l.child_id,
                      ).length
                    }{' '}
                    فتحة للمحادثات
                  </small>
                </span>
              </div>

            ))}
            <h2>آخر مرات فتح المحادثات ({data.parentalViews.length})</h2>
            {!data.parentalViews.length && <p className="subtle">لسه محدش فتح محادثات حد.</p>}
            {data.parentalViews.slice(0, 80).map((v) => (
              <div className="admin-content-row" key={v.id} style={{ gap: 8, flexWrap: 'wrap' }}>
                <span style={{ flex: 1 }}>
                  <b>{who(v.parent_id)}</b>{' '}
                  {v.kind === 'hidden'
                    ? 'فتح محادثة مخفية عند'
                    : v.kind === 'chat'
                      ? 'فتح محادثة عند'
                      : 'تصفّح محادثات'}{' '}
                  <b>{who(v.child_id)}</b>
                  <br />
                  <small className="subtle">{new Date(v.at).toLocaleString('ar')}</small>
                </span>
              </div>
            ))}
          </>
        ) : section === 'official' ? (
          <>
            <p className="subtle">
              حالة من حساب FLUX الرسمي. محدش يقدر يرد عليها ولا يعمل لايك، وانت تشوف مين شافها فعلاً.
            </p>
            <div className="broadcast-form" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="field">
                نص الحالة
                <textarea
                  value={storyText}
                  maxLength={700}
                  onChange={(e) => setStoryText(e.target.value)}
                  placeholder="اكتب نص الحالة…"
                />
              </label>
              <label className="field">
                لون الخلفية (للحالة النصية)
                <input type="color" value={storyBg} onChange={(e) => setStoryBg(e.target.value)} />
              </label>
              <label className="field">
                صورة أو فيديو (اختياري)
                <input
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => setStoryFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <Button
                disabled={posting || (!storyText.trim() && !storyFile)}
                onClick={() => void officialPost()}
              >
                {posting ? 'جاري النشر…' : 'نشر الحالة الرسمية'}
              </Button>
            </div>
            <h2>الحالات المنشورة ({data.officialStories.length})</h2>
            {!data.officialStories.length && <p className="subtle">لسه ما نشرتش حالة رسمية.</p>}
            {data.officialStories.map((st) => (
              <div
                className="admin-content-row"
                key={st.id}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BadgeCheck />
                  <b style={{ flex: 1 }}>{st.body || (st.media_kind === 'video' ? '🎬 فيديو' : '🖼️ صورة')}</b>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setViewersFor(viewersFor === st.id ? null : st.id)}
                  >
                    {st.views.length} مشاهدة
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => void officialDelete(st.id)}>
                    حذف
                  </Button>
                </div>
                <small className="subtle">
                  {new Date(st.created_at).toLocaleString('ar')} · تنتهي{' '}
                  {new Date(st.expires_at).toLocaleString('ar')}
                </small>
                {viewersFor === st.id && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {st.views.map((v) => (
                      <small key={v.viewer_id + v.viewed_at}>
                        {who(v.viewer_id)} · {new Date(v.viewed_at).toLocaleString('ar')}
                      </small>
                    ))}
                    {!st.views.length && <small className="subtle">محدش شافها لسه.</small>}
                  </div>
                )}
              </div>
            ))}
          </>
        ) : section === 'premium' ? (
          <AdminFeatures />
        ) : section === 'support' ? (
          <AdminSupport />
        ) : section === 'ai' ? (
          <AdminAi
            rows={data.aiLogs}
            names={Object.fromEntries(data.users.map((u) => [u.id, u.display_name || u.username]))}
          />
        ) : section === 'old_broadcast' ? (
          <div className="broadcast-form">
            <Bell />
            <h2>إرسال إشعار عام</h2>
            <label className="field">
              نص الإشعار
              <textarea
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                placeholder="اكتب إشعاراً لكل المستخدمين…"
              />
            </label>
            <Button disabled={!text.trim()} onClick={() => void action('broadcast')}>
              إرسال إلى جميع المستخدمين
            </Button>
          </div>
        ) : section === 'analytics' ? (
          <>
            <div className="admin-toolbar">
              <h2>إحصائيات الاستخدام</h2>
              <Button variant="outline" onClick={exportCsv}>
                <Download /> تصدير CSV
              </Button>
            </div>
            <div className="metrics-grid">
              {['المستخدمون', 'الرسائل', 'البلاغات'].map((t, i) => (
                <div className="metric" key={t}>
                  <p>{t}</p>
                  <strong>{data.counts[i] ?? 0}</strong>
                </div>
              ))}
            </div>
            <AdminCharts users={data.users} messageDays={data.messageDays} kinds={data.kinds} />
          </>
        ) : section === 'appearance' ? (
          <section className="profile-card">
            <ThemePicker />
          </section>
        ) : section === 'team' ? (
          <>
            <h2>فريق الإدارة</h2>
            {data.isMain && (
              <form
                className="admin-toolbar"
                style={{ flexWrap: 'wrap', gap: 8 }}
                onSubmit={(e) => {
                  e.preventDefault()
                  if (newAcc ? accEmail.trim() && accUser.trim() && adminPw : handle.trim()) void assignRole()
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                  <input type="checkbox" checked={newAcc} onChange={(e) => setNewAcc(e.target.checked)} />{' '}
                  إنشاء حساب جديد للأدمن (بدل حساب موجود)
                </label>
                {newAcc ? (
                  <>
                    <div className="search-field">
                      <UserCog />
                      <input
                        dir="ltr"
                        type="email"
                        placeholder="الإيميل"
                        value={accEmail}
                        onChange={(e) => setAccEmail(e.target.value)}
                      />
                    </div>
                    <div className="search-field">
                      <UserCog />
                      <input
                        dir="ltr"
                        placeholder="username"
                        value={accUser}
                        onChange={(e) => setAccUser(e.target.value)}
                      />
                    </div>
                  </>
                ) : (
                  <div className="search-field">
                    <UserCog />
                    <input
                      dir="ltr"
                      placeholder="@username أو الإيميل"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                    />
                  </div>
                )}
                <select
                  className="admin-select"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as typeof newRole)}
                >
                  {Object.entries(ROLE_AR).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  className="admin-select"
                  value={authMode}
                  onChange={(e) => setAuthMode(e.target.value as typeof authMode)}
                >
                  <option value="mfa">يدخل بمصادقة ثنائية (2FA)</option>
                  <option value="password">يدخل بالإيميل والباسورد فقط</option>
                </select>
                <div className="search-field">
                  <LockKeyhole />
                  <input
                    dir="ltr"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      newAcc
                        ? 'باسورد الحساب الجديد'
                        : authMode === 'password'
                          ? 'باسورد جديد (اختياري)'
                          : 'باسورد (اختياري)'
                    }
                    value={adminPw}
                    onChange={(e) => setAdminPw(e.target.value)}
                  />
                </div>
                <Button
                  disabled={
                    newAcc ? !(accEmail.trim() && accUser.trim() && adminPw.length >= 8) : !handle.trim()
                  }
                >
                  إضافة / تعديل
                </Button>
                <small className="subtle" style={{ width: '100%' }}>
                  الأدمن الجديد بالـ2FA هيظهر له QR أول ما يدخل لوحة الإدارة، يصوّره بتطبيق المصادقة (زي Google
                  Authenticator) ويكتب الكود. الدخول بالإيميل والباسورد أقل حماية، فيفضّل لأدوار محدودة (مثل
                  الدعم).
                </small>
              </form>
            )}
            <div className="role-guide">
              {[
                ['مدير عام', 'كل الأقسام وإدارة الفريق والسجل'],
                ['عمليات', 'المستخدمون، المجتمعات، الإشعارات والتحليلات'],
                ['مراجعة محتوى', 'البلاغات، المستخدمون والمجتمعات'],
                ['دعم فني', 'البلاغات فقط'],
              ].map(([a, b]) => (
                <p key={a} className="subtle">
                  <b>{a}:</b> {b}
                </p>
              ))}
            </div>
            {data.team.map((t) => {
              const u = data.users.find((x) => x.id === t.user_id)
              const isChief = (u?.email ?? '').toLowerCase() === MAIN_EMAIL
              const open = editId === t.user_id
              return (
                <div key={t.id}>
                  <div className="admin-content-row">
                    <UserCog />
                    <div>
                      <b>{u?.display_name || u?.username || 'مستخدم'}</b>
                      <p className="subtle" dir="ltr">
                        @{u?.username}
                      </p>
                    </div>
                    {isChief && <span className="pill">الجنرال الرئيس</span>}
                    <span className="pill">{ROLE_AR[t.role] ?? t.role}</span>
                    <span className="pill">{modeOf(t.user_id) === 'password' ? 'إيميل وباسورد' : '2FA'}</span>
                    {u && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => (data.isMain && !isChief ? openEdit(t.user_id, t.role, modeOf(t.user_id)) : chiefOnly(isChief))}
                        >
                          {open ? 'إغلاق' : 'تعديل'}
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => (data.isMain && !isChief ? void assignRole(u.username, 'none') : chiefOnly(isChief))}
                        >
                          إزالة
                        </Button>
                      </>
                    )}
                  </div>
                  {open && u && data.isMain && (
                    <div className="admin-content-row" style={{ display: 'grid', gap: 10 }}>
                      <select className="admin-select" value={eRole} onChange={(e) => { const r = e.target.value as typeof eRole; setERole(r); setESecs(roleSections(r)) }}>
                        {Object.entries(ROLE_AR).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                      <select className="admin-select" value={eMode} onChange={(e) => setEMode(e.target.value as typeof eMode)}>
                        <option value="mfa">يدخل بمصادقة ثنائية (QR وكود)</option>
                        <option value="password">يدخل بالإيميل والباسورد فقط</option>
                      </select>
                      <div className="search-field">
                        <LockKeyhole />
                        <input dir="ltr" type="password" autoComplete="new-password" placeholder="باسورد جديد (اختياري)" value={ePw} onChange={(e) => setEPw(e.target.value)} />
                      </div>
                      <b>الأقسام المسموحة</b>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {ADMIN_SECTION_IDS.map((k) => (
                          <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="checkbox"
                              checked={eSecs.includes(k)}
                              onChange={(e) => setESecs((cur) => (e.target.checked ? [...cur, k] : cur.filter((x) => x !== k)))}
                            />
                            {SECTION_AR[k] ?? k}
                          </label>
                        ))}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <Button disabled={eBusy || (eMode === 'password' && !!ePw && ePw.length < 8)} onClick={() => void saveEdit(u.username)}>
                          حفظ التعديل
                        </Button>
                        <Button variant="outline" onClick={() => void resetMfa(u.username, t.role, t.user_id)}>
                          تصفير المصادقة الثنائية
                        </Button>
                      </div>
                      <small className="subtle">
                        لو غيّرت الدور هيوصله إشعار «تم ترقيتك من كذا إلى كذا». لو رجّعت الأقسام زي الدور بالظبط، بيرجع للإعداد الافتراضي للدور.
                      </small>
                    </div>
                  )}
                </div>
              )
            })}
          </>
        ) : section === 'audit' ? (
          <>
            <p className="subtle">كل إجراء إداري موثّق تلقائياً ولا يمكن تعديل هذا السجل.</p>
            {data.logs.map((l) => (
              <div className="audit-row" key={l.id}>
                <i />
                <div>
                  <b>{l.action}</b>
                  <small>{l.target_id}</small>
                  <time>{new Date(l.created_at).toLocaleString('ar')}</time>
                </div>
              </div>
            ))}
          </>
        ) : null}
      </section>
      <Dialog open={!!report} onOpenChange={() => setReport(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>تفاصيل البلاغ</DialogTitle>
          <DialogDescription>{report?.reason}</DialogDescription>
          {report && (
            <p className="subtle">
              النوع: <b>{TYPE_AR[(report as { target_type?: string }).target_type ?? 'user'] ?? 'مستخدم'}</b>
              {(report as { target_label?: string | null }).target_label ? (
                <> · «{(report as { target_label?: string | null }).target_label}»</>
              ) : null}
            </p>
          )}
          {report && (
            <p className="subtle">
              المبلَّغ عنه: {whoRow(report.reported_id)} · المبلِّغ: {whoRow(report.reporter_id)}
            </p>
          )}
          {report && (
            <p className="subtle">
              حالة المبلَّغ عنه الآن:{' '}
              <span className={`status-badge ${statusOf(report.reported_id)}`}>
                {STATUS_AR[statusOf(report.reported_id)] ?? 'نشط'}
              </span>
            </p>
          )}
          <h3>سياق المحادثة وقت البلاغ</h3>
          <div className="report-thread">
            {report &&
              Array.isArray(report.snapshot) &&
              (report.snapshot as Record<string, unknown>[]).map((m, i) => {
                const kind = String(m?.['kind'] ?? 'text')
                const url = typeof m?.['url'] === 'string' ? (m['url'] as string) : ''
                const sid = String(m?.['sender_id'] ?? '')
                return (
                  <div className={`report-message ${sid === report.reported_id ? 'reported' : ''}`} key={i}>
                    <small>
                      {who(sid)} ·{' '}
                      {m?.['created_at'] ? new Date(String(m['created_at'])).toLocaleString('ar') : ''}
                    </small>
                    {url && kind === 'voice' ? (
                      <audio controls src={url} preload="metadata" />
                    ) : url && kind === 'image' ? (
                      <img src={url} alt="مرفق" className="report-media" />
                    ) : url && kind === 'video' ? (
                      <FxVideoInline src={url} />
                    ) : url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {String(m?.['body'] ?? '')}
                      </a>
                    ) : (
                      <span>{String(m?.['body'] ?? '')}</span>
                    )}
                  </div>
                )
              })}
          </div>
          <p className="privacy-caption">
            <LockKeyhole size={13} /> لقطة مجمّدة من آخر 50 رسالة وقت البلاغ
          </p>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => {
                if (report) void action('dismiss', report.id)
              }}
            >
              تجاهل البلاغ
            </Button>
            {report && statusOf(report.reported_id) === 'active' ? (
              <Button
                variant="destructive"
                disabled={!can('users')}
                onClick={() => void action('ban', report.reported_id)}
              >
                حظر المستخدم
              </Button>
            ) : (
              <Button
                variant="default"
                disabled={!can('users')}
                onClick={() => {
                  if (report) void action('unban', report.reported_id)
                }}
              >
                {report && statusOf(report.reported_id) === 'banned' ? 'فك الحظر' : 'تفعيل الحساب'}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                if (report && window.confirm('تحذف البلاغ نهائياً؟ مفيش رجوع.')) void deleteReport(report.id)
              }}
            >
              حذف البلاغ نهائياً
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  )
}
