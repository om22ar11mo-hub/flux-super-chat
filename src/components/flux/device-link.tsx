import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FxLoading } from './fx-ui'
import { Camera, KeyRound, Laptop, Lock, QrCode, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { pairCreate, pairPoll, pairApprove, pairDeny, pairPreview, lockStatus, lockSet, lockDisable } from '@/lib/flux/pairing.functions'
import { qrSvg } from '@/lib/flux/qr'
import { Sheet } from './overlays'

// device_pairings is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('')
const msg = (e: unknown) => (e instanceof Error ? e.message : 'حصل خطأ، جرّب تاني')

function deviceLabel(): string {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'متصفح'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} على ${os}` : browser
}

/** What the QR contains: a normal link, so even the phone's own camera app opens FLUX at the approval screen. */
export const pairUrl = (id: string, scan: string) => `${window.location.origin}/settings?section=devices&pi=${id}&ps=${scan}`
export function parsePairPayload(text: string): { id: string; scan: string } | null {
  const t = text.trim()
  const m = /[?&]pi=([0-9a-f-]{36})&ps=([0-9a-f]{32})/i.exec(t)
  return m ? { id: m[1]!, scan: m[2]! } : null
}
const lockMsg = (m: string) => m === 'LOCK_REQUIRED' ? 'اكتب كلمة مرور «قفل حسابي»' : m === 'LOCK_WRONG' ? 'كلمة مرور القفل غلط' : m === 'LOCK_TEMP' ? 'اتقفل مؤقتاً بسبب محاولات غلط. جرّب بعد 15 دقيقة' : m

/* ------------------------------------------------------------------ */
/* New device: shows a QR / a code and waits for the owner to approve  */
/* ------------------------------------------------------------------ */

type Sess = { id: string; claim: string; exp: number; scan?: string; code?: string }

function usePairPoll(sess: Sess | null, onLinked: () => void) {
  const [status, setStatus] = useState<'pending' | 'denied' | 'expired' | 'approved'>('pending')
  const [left, setLeft] = useState(0)
  const linked = useRef(onLinked)
  linked.current = onLinked // the latest callback, without restarting the polling every time the parent re-renders
  // countdown: its own light timer, so it never waits for (or slows down) the network polling
  useEffect(() => {
    if (!sess) return
    const tick = () => setLeft(Math.max(0, Math.round((sess.exp - Date.now()) / 1000)))
    tick()
    const t = window.setInterval(tick, 1000)
    return () => window.clearInterval(t)
  }, [sess])
  useEffect(() => {
    if (!sess) return
    setStatus('pending')
    let alive = true; let busy = false
    const t = window.setInterval(async () => {
      if (busy || !alive || document.visibilityState === 'hidden') return
      busy = true
      try {
        const r = await pairPoll({ data: { id: sess.id, claim: sess.claim } })
        if (!alive) return
        if (r.status === 'approved') {
          alive = false; window.clearInterval(t)
          const v = await supabase.auth.verifyOtp({ token_hash: r.tokenHash, type: 'magiclink' })
          if (v.error) { setStatus('expired'); toast.error('تعذر إكمال الدخول. اعمل ربط جديد'); return }
          setStatus('approved'); linked.current()
        } else if (r.status !== 'pending') { setStatus(r.status); window.clearInterval(t) }
      } catch { /* network hiccup: keep polling */ } finally { busy = false }
    }, 1500)
    return () => { alive = false; window.clearInterval(t) }
  }, [sess])
  return { status, left }
}

/** The QR picture. It is built once per code and never redrawn by the countdown. */
const QrImage = memo(function QrImage({ text }: { text: string }) {
  const qr = useMemo(() => qrSvg(text, 'M'), [text])
  return <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width={224} height={224} role="img" aria-label="QR لربط الجهاز" style={{ borderRadius: 12, background: '#fff' }} shapeRendering="crispEdges">
    <rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" />
  </svg>
})

function QrTab({ onLinked }: { onLinked: () => void }) {
  const [sess, setSess] = useState<Sess | null>(null)
  const [err, setErr] = useState('')
  const start = useCallback(async () => {
    setErr(''); setSess(null)
    try {
      const claim = rand(32)
      const r = await pairCreate({ data: { mode: 'qr', claim, label: deviceLabel() } })
      setSess({ id: r.id, claim, exp: new Date(r.expiresAt).getTime(), scan: r.scan! })
    } catch (e) { setErr(msg(e)) }
  }, [])
  useEffect(() => { void start() }, [start])
  const { status, left } = usePairPoll(sess, onLinked)
  const qrText = sess?.scan ? pairUrl(sess.id, sess.scan) : ''
  const dead = status === 'expired' || status === 'denied'
  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
    <ol className="fx-vault-text" style={{ margin: 0, paddingInlineStart: 18, alignSelf: 'stretch', lineHeight: 1.9 }}>
      <li>افتح FLUX على جهازك اللي مسجّل دخول.</li>
      <li>روح <b>الإعدادات ← ربط جهاز</b> واختار «مسح QR».</li>
      <li>وجّه الكاميرا على الكود ده ووافق.</li>
    </ol>
    {err && <p role="alert" style={{ color: '#e5484d' }}>{err}</p>}
    {qrText && !dead && <QrImage text={qrText} />}
    {!qrText && !err && <FxLoading text="جارٍ تجهيز الكود…" size={34} />}
    {sess && !dead && <small className="subtle">الكود صالح لمدة {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · بيتفعّل مرة واحدة بس</small>}
    {status === 'denied' && <p role="alert" style={{ color: '#e5484d' }}>الطلب اتلغى من الجهاز التاني.</p>}
    {status === 'expired' && <p className="subtle">الكود انتهى.</p>}
    {(dead || err) && <button type="button" className="fx-primary wide" onClick={() => void start()}><RefreshCw size={15} /> كود جديد</button>}
  </div>
}

function CodeTab({ onLinked }: { onLinked: () => void }) {
  const [ident, setIdent] = useState('')
  const [sess, setSess] = useState<Sess | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { status, left } = usePairPoll(sess, onLinked)

  async function go() {
    if (!ident.trim() || busy) return
    setBusy(true); setErr('')
    try {
      const claim = rand(32)
      const r = await pairCreate({ data: { mode: 'code', claim, label: deviceLabel(), identifier: ident.trim() } })
      setSess({ id: r.id, claim, exp: new Date(r.expiresAt).getTime(), code: r.code! })
    } catch (e) { setErr(msg(e)) } finally { setBusy(false) }
  }
  const dead = status === 'expired' || status === 'denied'

  if (sess && !dead) return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', textAlign: 'center' }}>
    <p className="fx-vault-text">افتح FLUX على جهازك المسجّل دخول، وروح <b>الإعدادات ← ربط جهاز</b>، واكتب الكود ده هناك:</p>
    <div dir="ltr" style={{ fontSize: 38, fontWeight: 800, letterSpacing: 8, padding: '10px 18px', borderRadius: 14, background: 'rgba(127,127,127,.14)' }}>{sess.code}</div>
    <small className="subtle">صالح لمدة {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}. الكود ما بيتبعتش لحسابك، إنت اللي بتكتبه هناك.</small>
    <small className="subtle">لو حد طلب منك تقوله الكود ده، ما تقولوش. الكود بيتكتب على جهازك إنت بس.</small>
  </div>

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <p className="fx-vault-text">مفيش كاميرا؟ اكتب الإيميل أو اسم المستخدم بتاعك، وهيظهرلك كود تكتبه من جهازك التاني.</p>
    <div className="fx-pw"><input dir="ltr" autoComplete="username" placeholder="الإيميل أو @username" value={ident} maxLength={255} onChange={e => setIdent(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void go() }} /></div>
    {err && <p role="alert" style={{ color: '#e5484d' }}>{err}</p>}
    {status === 'denied' && <p role="alert" style={{ color: '#e5484d' }}>الطلب اتلغى من الجهاز التاني.</p>}
    {status === 'expired' && sess && <p className="subtle">الكود انتهى. اعمل واحد جديد.</p>}
    <button type="button" className="fx-primary wide" disabled={busy || !ident.trim()} onClick={() => void go()}>{busy ? 'جارٍ…' : 'اعرض الكود'}</button>
  </div>
}

/** Opened from the ⋮ menu on the login screen. */
export function LinkDeviceSheet({ onClose, onLinked }: { onClose: () => void; onLinked: () => void }) {
  const [tab, setTab] = useState<'qr' | 'code'>('qr')
  return <Sheet title="ربط جهاز" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="fx-chip" aria-pressed={tab === 'qr'} style={{ flex: 1, justifyContent: 'center', outline: tab === 'qr' ? '2px solid currentColor' : undefined }} onClick={() => setTab('qr')}><QrCode size={15} /> QR</button>
        <button type="button" className="fx-chip" aria-pressed={tab === 'code'} style={{ flex: 1, justifyContent: 'center', outline: tab === 'code' ? '2px solid currentColor' : undefined }} onClick={() => setTab('code')}><KeyRound size={15} /> كود</button>
      </div>
      {tab === 'qr' ? <QrTab onLinked={onLinked} /> : <CodeTab onLinked={onLinked} />}
    </div>
  </Sheet>
}

/* ------------------------------------------------------------------ */
/* Signed-in device: scan / type the code / manage                     */
/* ------------------------------------------------------------------ */

type BarcodeDetectorLike = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type BDCtor = new (o?: { formats: string[] }) => BarcodeDetectorLike

export function QrScanner({ onResult, onClose, hint }: { onResult: (text: string) => void; onClose: () => void; hint?: string }) {
  const vid = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const result = useRef(onResult)
  result.current = onResult // a new callback from the parent must not restart the camera
  useEffect(() => {
    const BD = (window as unknown as { BarcodeDetector?: BDCtor }).BarcodeDetector
    if (!BD) { setErr('المتصفح ده مش بيدعم مسح QR جوه التطبيق. افتح كاميرا الموبايل العادية ووجّهها على الكود، أو استخدم «كتابة الكود».'); return }
    let stream: MediaStream | null = null; let alive = true; let timer = 0
    const det = new BD({ formats: ['qr_code'] })
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (!alive) { stream.getTracks().forEach(t => t.stop()); return }
        const v = vid.current; if (!v) return
        v.srcObject = stream; await v.play()
        let scanning = false
        timer = window.setInterval(async () => {
          if (scanning || !alive || v.readyState < 2) return
          scanning = true
          try { const f = await det.detect(v); const raw = f[0]?.rawValue; if (raw && alive) { alive = false; result.current(raw) } } catch { /* frame not ready */ } finally { scanning = false }
        }, 250)
      } catch { setErr('مقدرتش أفتح الكاميرا. اسمح للموقع باستخدام الكاميرا، أو استخدم «كتابة الكود».') }
    })()
    return () => { alive = false; window.clearInterval(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [])
  return <Sheet title="مسح QR" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {err ? <p role="alert" className="fx-vault-text">{err}</p> : <video ref={vid} muted playsInline style={{ width: '100%', borderRadius: 14, background: '#000', aspectRatio: '1 / 1', objectFit: 'cover' }} />}
      <small className="subtle">{hint ?? 'وجّه الكاميرا على الـQR اللي ظاهر في شاشة الدخول على الجهاز الجديد.'}</small>
    </div>
  </Sheet>
}

type Pending = { id: string; device_label: string; created_at: string; expires_at: string }
type Linked = { id: string; name: string; created_at: string }

export function DeviceLinkPanel({ uid, initial }: { uid: string; initial?: { id: string; scan: string } | undefined }) {
  const [scanning, setScanning] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending[]>([])
  const [linked, setLinked] = useState<Linked[]>([])
  const [lockOn, setLockOn] = useState(false)
  const [lockPw, setLockPw] = useState('')
  const [confirm, setConfirm] = useState<{ id: string; scan: string; label: string } | null>(null)
  const [newLock, setNewLock] = useState(''); const [curLock, setCurLock] = useState('')

  const loadLinked = useCallback(async () => {
    const r = await db.from('linked_devices').select('id,name,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(20)
    const next = (r.data ?? []) as Linked[]
    setLinked(prev => prev.length === next.length && prev.every((x, i) => x.id === next[i]?.id) ? prev : next)
  }, [uid])
  const loadPending = useCallback(async () => {
    const r = await db.from('device_pairings').select('id,device_label,created_at,expires_at').eq('target_user', uid).eq('status', 'pending').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5)
    const next = (r.data ?? []) as Pending[]
    setPending(prev => prev.length === next.length && prev.every((x, i) => x.id === next[i]?.id) ? prev : next)
  }, [uid])
  useEffect(() => { void loadLinked(); void lockStatus().then(s => setLockOn(s.enabled)).catch(() => undefined) }, [loadLinked])
  useEffect(() => { void loadPending(); const t = window.setInterval(() => void loadPending(), 4000); return () => window.clearInterval(t) }, [loadPending])

  const preview = useCallback(async (p: { id: string; scan: string }) => {
    try { const r = await pairPreview({ data: p }); setConfirm({ ...p, label: r.label }) } catch (e) { toast.error(msg(e)) }
  }, [])
  const initId = initial?.id; const initScan = initial?.scan
  useEffect(() => { if (initId && initScan) void preview({ id: initId, scan: initScan }) }, [initId, initScan, preview])

  const onScan = useCallback((text: string) => {
    setScanning(false)
    const p = parsePairPayload(text)
    if (!p) { toast.error('الكود ده مش من FLUX'); return }
    void preview(p)
  }, [preview])

  async function approve(input: { id: string; scan: string } | { code: string }) {
    if (busy) return
    setBusy(true)
    try {
      const r = await pairApprove({ data: { ...input, ...(lockOn ? { lockPassword: lockPw } : {}) } })
      toast.success(`تم ربط ${r.label}. الجهاز هيدخل خلال ثواني`)
      setConfirm(null); setCode(''); setLockPw(''); void loadPending(); setTimeout(() => void loadLinked(), 4000)
    } catch (e) { toast.error(lockMsg(msg(e))) } finally { setBusy(false) }
  }
  async function deny(id: string) { await pairDeny({ data: { id } }).catch(() => undefined); void loadPending() }

  async function saveLock() {
    if (newLock.length < 6) { toast.error('كلمة المرور 6 حروف على الأقل'); return }
    try { await lockSet({ data: { password: newLock, ...(lockOn ? { current: curLock } : {}) } }); setLockOn(true); setNewLock(''); setCurLock(''); toast.success('اتفعّل قفل حسابك') } catch (e) { toast.error(lockMsg(msg(e))) }
  }
  async function disableLock() {
    try { await lockDisable({ data: { password: curLock } }); setLockOn(false); setCurLock(''); toast.success('اتقفل قفل الحساب') } catch (e) { toast.error(lockMsg(msg(e))) }
  }
  async function signOutOthers() {
    if (!window.confirm('تسجّل خروج من كل الأجهزة التانية؟')) return
    const r = await supabase.auth.signOut({ scope: 'others' })
    if (r.error) { toast.error(r.error.message); return }
    await db.from('linked_devices').delete().eq('user_id', uid); setLinked([]); toast.success('اتسجّل الخروج من الأجهزة التانية')
  }

  const lockField = lockOn && <div className="fx-pw"><input type="password" autoComplete="off" placeholder="كلمة مرور «قفل حسابي»" value={lockPw} onChange={e => setLockPw(e.target.value)} /></div>

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <p className="fx-vault-text">اربط جهاز جديد بحسابك من غير ما تكتب الباسورد عليه.</p>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" className="fx-primary" onClick={() => setScanning(true)}><Camera size={16} /> مسح QR بالكاميرا</button>
    </div>

    {pending.map(p => <div key={p.id} role="alert" style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(255,159,28,.14)', border: '1px solid rgba(255,159,28,.4)' }}>
      <b><Laptop size={15} style={{ verticalAlign: 'middle' }} /> {p.device_label} بيحاول يدخل حسابك</b>
      <p className="fx-vault-text" style={{ margin: '4px 0' }}>لو ده إنت، اكتب الكود الظاهر على الجهاز الجديد تحت. لو مش إنت، ارفض.</p>
      <button type="button" className="fx-chip" onClick={() => void deny(p.id)}>رفض</button>
    </div>)}

    <label className="acct-field">كتابة كود الربط (6 أرقام)
      <input dir="ltr" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
    </label>
    {lockField}
    <button type="button" className="fx-primary wide" disabled={busy || code.length !== 6} onClick={() => void approve({ code })}>ربط الجهاز</button>

    <h4 style={{ margin: '8px 0 0' }}>الأجهزة المرتبطة</h4>
    <p className="subtle">الأجهزة المربوطة: {linked.length} من 4 (الحد الأقصى 4 أجهزة).{linked.length >= 4 ? ' شيل جهاز من القائمة عشان تربط جهاز جديد.' : ''}</p>
    {!linked.length && <p className="subtle">لسه مفيش أجهزة اتربطت بالطريقة دي.</p>}
    {linked.map(l => <div key={l.id} className="acct-line"><span><Laptop size={15} style={{ verticalAlign: 'middle' }} /> {l.name}</span><small>{new Date(l.created_at).toLocaleDateString('ar')}</small>
      <button type="button" aria-label="إزالة من القائمة" onClick={() => { void db.from('linked_devices').delete().eq('id', l.id).then(() => loadLinked()) }}><Trash2 size={15} /></button></div>)}
    <button type="button" className="acct-ghost" onClick={() => void signOutOthers()}>تسجيل الخروج من كل الأجهزة التانية</button>

    <h4 style={{ margin: '8px 0 0' }}><Lock size={15} style={{ verticalAlign: 'middle' }} /> قفل حسابي</h4>
    <p className="fx-vault-text">{lockOn ? 'مفعّل: لازم كلمة المرور دي عشان توافق على ربط أي جهاز جديد.' : 'فعّله عشان أي ربط جهاز يحتاج كلمة مرور إضافية منك.'}</p>
    {lockOn && <div className="fx-pw"><input type="password" autoComplete="off" placeholder="كلمة المرور الحالية" value={curLock} onChange={e => setCurLock(e.target.value)} /></div>}
    <div className="fx-pw"><input type="password" autoComplete="new-password" placeholder={lockOn ? 'كلمة مرور جديدة (اختياري)' : 'كلمة مرور القفل (6 حروف+)'} value={newLock} onChange={e => setNewLock(e.target.value)} /></div>
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="button" className="acct-save" disabled={!newLock || (lockOn && !curLock)} onClick={() => void saveLock()}>{lockOn ? 'تغيير' : 'تفعيل القفل'}</button>
      {lockOn && <button type="button" className="acct-ghost" disabled={!curLock} onClick={() => void disableLock()}>إيقاف القفل</button>}
    </div>

    {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
    {confirm && <Sheet title="ربط جهاز جديد" onClose={() => setConfirm(null)}>
      <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p><b>{confirm.label}</b> عايز يدخل حسابك.</p>
        <p className="fx-vault-text">وافق بس لو إنت اللي فاتح شاشة الدخول على الجهاز ده دلوقتي. لو حد بعتلك الـQR أو طلب منك مسحه، ارفض.</p>
        {lockField}
        <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void approve({ id: confirm.id, scan: confirm.scan })}>موافقة وربط</button>
        <button type="button" className="fx-chip" style={{ justifyContent: 'center' }} onClick={() => setConfirm(null)}>رفض</button>
      </div>
    </Sheet>}
  </div>
}

  