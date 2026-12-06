import { useCallback, useEffect, useRef, useState } from 'react'
import { Lock, LockOpen, Eye, EyeOff, ShieldCheck, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Avatar } from './primitives'
import { Sheet } from './overlays'
import { biometricSupported, enrollBiometric, hasBiometric, removeBiometric, verifyBiometric } from '@/lib/flux/biometric'
import { useVaultEntryVisible } from '@/lib/flux/vault-entry'
import { Fingerprint } from 'lucide-react'
import { derive, deriveAnswer, newSalt, loadVault, saveVault, destroyVault, type VaultRow } from '@/lib/flux/vault'

const IDLE_MS = 2 * 60 * 1000
const QUESTIONS = ['اسم أول مدرسة ليك؟', 'اسم أحسن صاحب ليك؟', 'اسم البلد اللي اتولدت فيها؟', 'سؤال خاص بيا']
type QA = { q: string; a: string }

export function useVault(uid: string | null) {
  const [row, setRow] = useState<VaultRow | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [ready, setReady] = useState(false)
  const idle = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!uid) return
    let alive = true
    void loadVault(uid).then(r => { if (alive) { setRow(r); setReady(true) } })
    return () => { alive = false }
  }, [uid])

  const lock = useCallback(() => setUnlocked(false), [])
  // auto-lock when the app goes to background or after 2 idle minutes
  useEffect(() => {
    if (!unlocked) return
    const bump = () => { window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setUnlocked(false), IDLE_MS) }
    const vis = () => { if (document.visibilityState === 'hidden') setUnlocked(false) }
    bump()
    window.addEventListener('pointerdown', bump); window.addEventListener('keydown', bump); document.addEventListener('visibilitychange', vis)
    return () => { window.clearTimeout(idle.current); window.removeEventListener('pointerdown', bump); window.removeEventListener('keydown', bump); document.removeEventListener('visibilitychange', vis) }
  }, [unlocked])

  const hidden = row?.hidden ?? []
  const hasPassword = !!row
  const hasQuestion = !!(row?.q && row.aSalt && row.aHash)
  const question = row?.q ?? ''

  // الحفظ المحلي بيحصل دايماً. لو المزامنة مع السيرفر فشلت (نت ضعيف مثلاً) بنعيدها في الخلفية من غير ما نزعج المستخدم.
  const latest = useRef<VaultRow | null>(null)
  const retry = useRef<number | undefined>(undefined)
  const sync = useCallback(async (next: VaultRow, attempt = 0) => {
    if (!uid) return false
    window.clearTimeout(retry.current)
    const ok = await saveVault(uid, next)
    if (!ok && attempt < 4 && latest.current === next) {
      retry.current = window.setTimeout(() => { if (latest.current === next) void sync(next, attempt + 1) }, 4000 * (attempt + 1))
    }
    return ok
  }, [uid])
  useEffect(() => {
    const online = () => { if (latest.current) void sync(latest.current, 2) }
    window.addEventListener('online', online)
    return () => { window.removeEventListener('online', online); window.clearTimeout(retry.current) }
  }, [sync])
  const persist = useCallback(async (next: VaultRow) => {
    if (!uid) return false
    latest.current = next
    setRow(next)
    return sync(next)
  }, [uid, sync])

  const setup = useCallback(async (password: string, hideId?: string, qa?: QA) => {
    const salt = newSalt()
    const hash = await derive(password, salt)
    let aSalt: string | undefined; let aHash: string | undefined
    if (qa) { aSalt = newSalt(); aHash = await deriveAnswer(qa.a, aSalt) }
    await persist({
      salt, hash, iterations: 150000, q: qa?.q, aSalt, aHash,
      hidden: hideId ? [...new Set([...(row?.hidden ?? []), hideId])] : (row?.hidden ?? []),
    })
    setUnlocked(true)
  }, [persist, row])

  const unlock = useCallback(async (password: string) => {
    if (!row) return false
    const h = await derive(password, row.salt, row.iterations)
    if (h !== row.hash) return false
    setUnlocked(true); return true
  }, [row])

  /** Opened by the phone's fingerprint / screen lock instead of the password (see biometric.ts). */
  const unlockWithDevice = useCallback(() => { if (row) setUnlocked(true) }, [row])

  const hide = useCallback(async (id: string) => { if (row && !row.hidden.includes(id)) await persist({ ...row, hidden: [...row.hidden, id] }) }, [row, persist])
  const unhide = useCallback(async (id: string) => { if (row) await persist({ ...row, hidden: row.hidden.filter(x => x !== id) }) }, [row, persist])
  const changePassword = useCallback(async (password: string) => {
    if (!row) return
    const salt = newSalt(); const hash = await derive(password, salt)
    await persist({ ...row, salt, hash, iterations: 150000 })
  }, [row, persist])

  /** Add or replace the security question (while unlocked). */
  const setQuestion = useCallback(async (qa: QA) => {
    if (!row) return
    const aSalt = newSalt(); const aHash = await deriveAnswer(qa.a, aSalt)
    await persist({ ...row, q: qa.q, aSalt, aHash })
  }, [row, persist])

  const checkAnswer = useCallback(async (answer: string) => {
    if (!row?.aSalt || !row.aHash) return false
    return (await deriveAnswer(answer, row.aSalt)) === row.aHash
  }, [row])

  /** Forgot the password but remembers the answer: set a new password and keep the hidden chats. */
  const resetWithAnswer = useCallback(async (answer: string, newPassword: string) => {
    if (!row || !(await checkAnswer(answer))) return false
    const salt = newSalt(); const hash = await derive(newPassword, salt)
    await persist({ ...row, salt, hash, iterations: 150000 })
    setUnlocked(true); return true
  }, [row, checkAnswer, persist])

  /** Forgot both: the hidden chats come back to the list EMPTY (messages are hidden for me only), vault is removed. */
  const wipeAndReset = useCallback(async () => {
    if (!uid) return
    for (const cid of row?.hidden ?? []) {
      const r = await supabase.from('messages').select('id').eq('conversation_id', cid).limit(1000)
      const rows = (r.data ?? []).map(x => ({ message_id: x.id }))
      if (rows.length) await supabase.from('message_hidden').upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true })
    }
    await destroyVault(uid); setRow(null); setUnlocked(false)
  }, [uid, row])

  return { ready, hasPassword, hasQuestion, question, hidden, unlocked, setup, unlock, unlockWithDevice, lock, hide, unhide, changePassword, setQuestion, checkAnswer, resetWithAnswer, wipeAndReset }
}
export type Vault = ReturnType<typeof useVault>

type VChat = { id: string; name: string; lastBody: string; avatar?: string | undefined }
type Mode = 'main' | 'change' | 'forgot' | 'newpw' | 'wipe' | 'question'

export function VaultModal({ vault, chats, pendingHide, onOpen, onClose, onWiped, extra }: {
  extra?: React.ReactNode; vault: Vault; chats: VChat[]; pendingHide?: string | null; onOpen: (id: string) => void; onClose: () => void; onWiped?: () => void
}) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('main')
  const [qSel, setQSel] = useState(QUESTIONS[0]!); const [qCustom, setQCustom] = useState(''); const [ans, setAns] = useState('')
  const [fails, setFails] = useState(0); const [blockedUntil, setBlockedUntil] = useState(0)
  const needSetup = !vault.hasPassword
  const [entryVisible, setEntryVisible] = useVaultEntryVisible()
  const [bioOk, setBioOk] = useState(false); const [bioOn, setBioOn] = useState(false)
  const [uidB, setUidB] = useState('')
  useEffect(() => {
    let alive = true
    void supabase.auth.getUser().then(async r => { const id = r.data.user?.id ?? ''; if (!alive) return; setUidB(id); setBioOn(id ? hasBiometric(id) : false); const ok = await biometricSupported(); if (alive) setBioOk(ok) })
    return () => { alive = false }
  }, [])
  async function doBio() {
    if (!uidB) return
    const ok = await verifyBiometric(uidB)
    if (ok) { vault.unlockWithDevice(); clearForm() } else setErr('البصمة / قفل الشاشة ماتأكدش. اكتب الباسورد.')
  }
  async function toggleBio() {
    if (!uidB) return
    if (bioOn) { removeBiometric(uidB); setBioOn(false); toast.success('اتلغى الفتح بالبصمة'); return }
    const ok = await enrollBiometric(uidB)
    if (ok) { setBioOn(true); toast.success('اتفعّل الفتح بالبصمة أو قفل الشاشة') } else toast.error('مقدرتش أفعّل البصمة على الجهاز ده')
  }
  const qText = qSel === QUESTIONS[3] ? qCustom.trim() : qSel

  function clearForm() { setPw(''); setPw2(''); setAns(''); setErr('') }
  function blocked() {
    const left = Math.ceil((blockedUntil - Date.now()) / 1000)
    if (left > 0) { setErr(`استنى ${left} ثانية وحاول تاني`); return true }
    return false
  }
  function failed() {
    const n = fails + 1; setFails(n)
    if (n >= 5) { setBlockedUntil(Date.now() + 30000); setFails(0) }
  }

  async function doSetup() {
    if (pw.length < 4) { setErr('الباسورد لازم 4 أحرف أو أرقام على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    if (qText.length < 3) { setErr('اكتب سؤال الأمان'); return }
    if (normLen(ans) < 2) { setErr('اكتب إجابة سؤال الأمان'); return }
    setBusy(true); await vault.setup(pw, pendingHide ?? undefined, { q: qText, a: ans }); setBusy(false)
    toast.success(pendingHide ? 'اتعمل الباسورد واتخبّت المحادثة' : 'اتعمل باسورد الشات المخفي'); clearForm()
    if (pendingHide) onClose()
  }
  async function doUnlock() {
    if (blocked()) return
    setBusy(true); const ok = await vault.unlock(pw); setBusy(false)
    if (!ok) { failed(); setErr('الباسورد غلط'); return }
    clearForm()
  }
  async function doChange() {
    if (pw.length < 4) { setErr('الباسورد لازم 4 على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    setBusy(true); await vault.changePassword(pw); setBusy(false)
    toast.success('اتغيّر الباسورد'); clearForm(); setMode('main')
  }
  async function doSaveQuestion() {
    if (qText.length < 3 || normLen(ans) < 2) { setErr('اكتب السؤال والإجابة'); return }
    setBusy(true); await vault.setQuestion({ q: qText, a: ans }); setBusy(false)
    toast.success('اتحفظ سؤال الأمان'); clearForm(); setMode('main')
  }
  async function doResetWithAnswer() {
    if (blocked()) return
    if (pw.length < 4) { setErr('الباسورد الجديد لازم 4 على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    setBusy(true); const ok = await vault.resetWithAnswer(ans, pw); setBusy(false)
    if (!ok) { failed(); setErr('الإجابة غلط'); return }
    toast.success('اتغيّر الباسورد ومحادثاتك لسه مخفية'); clearForm(); setMode('main')
  }
  async function doWipe() {
    setBusy(true); await vault.wipeAndReset(); setBusy(false)
    toast.success('رجعت المحادثات فاضية. تقدر تعمل باسورد جديد'); clearForm(); setMode('main'); onWiped?.()
  }

  const pwInput = (value: string, set: (v: string) => void, ph: string, enter?: () => void) => (
    <div className="fx-pw">
      <input dir="ltr" type={show ? 'text' : 'password'} inputMode="text" autoComplete="off" value={value} placeholder={ph}
        onChange={e => { set(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') enter?.() }} />
      <button type="button" aria-label="إظهار" onClick={() => setShow(s => !s)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
    </div>)
  const textInput = (value: string, set: (v: string) => void, ph: string, enter?: () => void) => (
    <div className="fx-pw">
      <input autoComplete="off" value={value} placeholder={ph}
        onChange={e => { set(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') enter?.() }} />
    </div>)
  const questionPicker = <>
    <p className="fx-vault-text">اختار سؤال أمان (هتحتاجه لو نسيت الباسورد):</p>
    <div className="fx-vault-actions" style={{ flexWrap: 'wrap' }}>
      {QUESTIONS.map(q => <button key={q} type="button" className="fx-chip" aria-pressed={qSel === q}
        style={qSel === q ? { outline: '2px solid currentColor' } : undefined} onClick={() => { setQSel(q); setErr('') }}>{q}</button>)}
    </div>
    {qSel === QUESTIONS[3] && textInput(qCustom, setQCustom, 'اكتب سؤالك')}
    {textInput(ans, setAns, 'الإجابة')}
  </>

  const hiddenChats = chats.filter(c => vault.hidden.includes(c.id))
  return <Sheet title="المحادثات المخفية" onClose={() => { vault.lock(); onClose() }}>
    <div className="fx-vault">
      <div className="fx-vault-ico">{vault.unlocked ? <LockOpen /> : <Lock />}</div>

      {needSetup && <>
        <p className="fx-vault-text">{pendingHide ? 'اعمل باسورد عشان تخبّي المحادثة. هتحتاجه كل مرة تفتح المحادثات المخفية.' : 'اعمل باسورد للمحادثات المخفية.'}</p>
        {pwInput(pw, setPw, 'الباسورد الجديد')}
        {pwInput(pw2, setPw2, 'تأكيد الباسورد')}
        {questionPicker}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy || !pw} onClick={() => void doSetup()}><ShieldCheck size={16} /> حفظ</button>
      </>}

      {!needSetup && !vault.unlocked && mode === 'main' && <>
        <p className="fx-vault-text">اكتب الباسورد عشان تفتح المحادثات المخفية.</p>
        {pwInput(pw, setPw, 'الباسورد', () => void doUnlock())}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy || !pw} onClick={() => void doUnlock()}><KeyRound size={16} /> فتح</button>
        {bioOk && bioOn && <button type="button" className="fx-primary wide" onClick={() => void doBio()}><Fingerprint size={16} /> فتح بالبصمة أو قفل الشاشة</button>}
        <button type="button" className="fx-link" onClick={() => { setMode('forgot'); clearForm() }}>نسيت الباسورد؟</button>
      </>}

      {!needSetup && !vault.unlocked && mode === 'forgot' && <>
        {vault.hasQuestion ? <>
          <p className="fx-vault-text">جاوب على سؤال الأمان: <b>{vault.question}</b></p>
          {textInput(ans, setAns, 'الإجابة')}
          {pwInput(pw, setPw, 'الباسورد الجديد')}
          {pwInput(pw2, setPw2, 'تأكيد الباسورد الجديد', () => void doResetWithAnswer())}
          {err && <p className="form-error" role="alert">{err}</p>}
          <button type="button" className="fx-primary wide" disabled={busy || !ans || !pw} onClick={() => void doResetWithAnswer()}>تغيير الباسورد</button>
        </> : <p className="fx-vault-text">مفيش سؤال أمان متسجّل للقفل ده.</p>}
        <button type="button" className="fx-link" onClick={() => { setMode('wipe'); clearForm() }}>نسيت الإجابة كمان؟</button>
        <button type="button" className="fx-link" onClick={() => { setMode('main'); clearForm() }}>رجوع</button>
      </>}

      {!needSetup && !vault.unlocked && mode === 'wipe' && <>
        <p className="fx-vault-text">هترجع المحادثات المخفية تظهر في القائمة <b>فاضية</b>. الرسايل هتتمسح من عندك إنت بس، والطرف التاني مش هيتأثر. وبعدها تقدر تعمل باسورد جديد.</p>
        <button type="button" className="fx-primary wide danger" disabled={busy} onClick={() => void doWipe()}>مسح الرسايل وإزالة القفل</button>
        <button type="button" className="fx-link" onClick={() => setMode('forgot')}>رجوع</button>
      </>}

      {!needSetup && vault.unlocked && mode === 'main' && <>
        {extra}
        {hiddenChats.length === 0 && <p className="fx-vault-text">مفيش محادثات مخفية. اضغط مطوّلاً على أي محادثة واختار «إخفاء».</p>}
        {hiddenChats.map(c => <div key={c.id} className="fx-row">
          <button type="button" className="fx-row clickable grow-btn" onClick={() => { onOpen(c.id) }}>
            <Avatar name={c.name} src={c.avatar} small /><span className="grow"><span>{c.name}</span><small>{c.lastBody}</small></span>
          </button>
          <button type="button" className="fx-chip" onClick={() => void vault.unhide(c.id)}>إظهار</button>
        </div>)}
        <div className="fx-vault-actions">
          <button type="button" className="fx-chip" onClick={() => { setMode('change'); clearForm() }}>تغيير الباسورد</button>
          <button type="button" className="fx-chip" onClick={() => { setMode('question'); clearForm() }}>{vault.hasQuestion ? 'تغيير سؤال الأمان' : 'إضافة سؤال أمان'}</button>
          <button type="button" className="fx-chip" onClick={() => setEntryVisible(!entryVisible)}>{entryVisible ? 'إخفاء من القايمة الخارجية' : 'إظهار في القايمة الخارجية'}</button>
          {bioOk && <button type="button" className="fx-chip" onClick={() => void toggleBio()}><Fingerprint size={13} /> {bioOn ? 'إلغاء الفتح بالبصمة' : 'فتح بالبصمة / قفل الشاشة'}</button>}
          <button type="button" className="fx-chip" onClick={() => { vault.lock(); onClose() }}><Lock size={13} /> قفل</button>
        </div>
      </>}

      {!needSetup && vault.unlocked && mode === 'change' && <>
        {pwInput(pw, setPw, 'الباسورد الجديد')}
        {pwInput(pw2, setPw2, 'تأكيد الباسورد', () => void doChange())}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy || !pw} onClick={() => void doChange()}>تغيير</button>
        <button type="button" className="fx-link" onClick={() => setMode('main')}>رجوع</button>
      </>}

      {!needSetup && vault.unlocked && mode === 'question' && <>
        {questionPicker}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void doSaveQuestion()}>حفظ</button>
        <button type="button" className="fx-link" onClick={() => setMode('main')}>رجوع</button>
      </>}
    </div>
  </Sheet>
}

const normLen = (s: string) => s.trim().length
