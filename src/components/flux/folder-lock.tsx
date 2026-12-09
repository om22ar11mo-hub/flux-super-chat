import { useEffect, useRef, useState } from 'react'
import { Fingerprint, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import type { Folder } from '@/lib/flux/folders'
import { biometricSupported, enrollBiometric, hasBiometric, removeBiometric, verifyBiometric } from '@/lib/flux/biometric'
import { checkFolderAnswer, checkFolderPassword, bioScope, makeOwnLock, resetOwnPassword, folderSession, type FolderLock } from '@/lib/flux/folder-lock'
import { derive, loadVault } from '@/lib/flux/vault'

const QUESTIONS = ['اسم أول مدرسة ليك؟', 'اسم أحسن صاحب ليك؟', 'اسم البلد اللي اتولدت فيها؟', 'سؤال خاص بيا']
const inp = { width: '100%', padding: '10px 14px', borderRadius: 14, border: '1px solid var(--glass-brd)', background: 'transparent', color: 'inherit', boxSizing: 'border-box' } as const
const err_ = { color: 'var(--destructive,#e5484d)', fontSize: 13 } as const
const norm = (s: string) => s.trim().length

/** عدّاد محاولات غلط: 5 غلطات = استنى 30 ثانية */
function useThrottle() {
  const fails = useRef(0); const until = useRef(0)
  return {
    left: () => Math.ceil((until.current - Date.now()) / 1000),
    fail: () => { fails.current += 1; if (fails.current >= 5) { until.current = Date.now() + 30000; fails.current = 0 } },
    ok: () => { fails.current = 0 },
  }
}

/** إنشاء قفل لمجلد: نفس باسورد الخزنة أو باسورد جديد (بسؤال أمان وتلميح لوحدهم). */
export function FolderLockSetup({ uid, folder, hasVault, onSave, onClose }: { uid: string; folder: Folder; hasVault: boolean; onSave: (l: FolderLock) => Promise<void>; onClose: () => void }) {
  const [choice, setChoice] = useState<'vault' | 'own'>(hasVault ? 'vault' : 'own')
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [qSel, setQSel] = useState(QUESTIONS[0]!); const [qCustom, setQCustom] = useState(''); const [ans, setAns] = useState(''); const [hint, setHint] = useState('')
  const [bio, setBio] = useState(false); const [bioOk, setBioOk] = useState(false)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  useEffect(() => { void biometricSupported().then(setBioOk) }, [])
  const q = qSel === QUESTIONS[3] ? qCustom.trim() : qSel

  async function save() {
    setErr('')
    if (choice === 'vault') {
      setBusy(true); await onSave({ mode: 'vault' }); setBusy(false); onClose(); return
    }
    if (pw.length < 4) { setErr('الباسورد لازم 4 أحرف أو أرقام على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    if (q.length < 3) { setErr('اكتب سؤال الأمان'); return }
    if (norm(ans) < 2) { setErr('اكتب إجابة سؤال الأمان'); return }
    if (norm(hint) < 1) { setErr('اكتب تلميح يفكّرك بالباسورد'); return }
    if (pw.toLowerCase().includes(hint.trim().toLowerCase()) && hint.trim().length > 2) { setErr('التلميح مينفعش يكون فيه الباسورد نفسه'); return }
    setBusy(true)
    if (bio && bioOk) { const ok = await enrollBiometric(uid, `f:${folder.id}`); if (!ok) toast.error('مقدرتش أفعّل البصمة على الجهاز ده') }
    const lock = await makeOwnLock(pw, q, ans, hint.trim())
    await onSave(lock); setBusy(false); onClose()
  }

  const radio = (v: 'vault' | 'own', t: string, sub: string, dis = false) => <button type="button" disabled={dis} onClick={() => setChoice(v)} style={{ textAlign: 'start', padding: '12px 14px', borderRadius: 14, border: `1.5px solid ${choice === v ? 'var(--primary,#7c6df2)' : 'var(--glass-brd)'}`, background: 'var(--glass)', color: 'inherit', opacity: dis ? 0.45 : 1 }}><b>{t}</b><br /><small className="subtle">{sub}</small></button>
  return <Sheet title={`قفل مجلد «${folder.name}»`} onClose={onClose}>
    <div style={{ display: 'grid', gap: 10, paddingBottom: 12 }}>
      {radio('vault', 'نفس باسورد الخزنة', hasVault ? 'مفيش باسورد جديد تحفظه' : 'اعمل باسورد الخزنة الأول من المحادثات المخفية', !hasVault)}
      {radio('own', 'باسورد جديد للمجلد ده', 'باسورد وسؤال أمان وتلميح خاصين بالمجلد')}
      {choice === 'own' && <>
        <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="الباسورد الجديد" autoComplete="new-password" style={inp} />
        <input type="password" value={pw2} onChange={e => setPw2(e.target.value)} placeholder="أعد كتابة الباسورد" autoComplete="new-password" style={inp} />
        <select value={qSel} onChange={e => setQSel(e.target.value)} style={inp}>{QUESTIONS.map(x => <option key={x} value={x} style={{ color: '#000' }}>{x}</option>)}</select>
        {qSel === QUESTIONS[3] && <input value={qCustom} maxLength={80} onChange={e => setQCustom(e.target.value)} placeholder="اكتب سؤالك" style={inp} />}
        <input value={ans} onChange={e => setAns(e.target.value)} placeholder="إجابة سؤال الأمان" style={inp} />
        <input value={hint} maxLength={60} onChange={e => setHint(e.target.value)} placeholder="تلميح بيفكّرك بالباسورد (بيظهر لك لما تفتح)" style={inp} />
        {bioOk && <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={bio} onChange={e => setBio(e.target.checked)} /> <Fingerprint size={16} /> فتح المجلد بالبصمة أو قفل الشاشة</label>}
      </>}
      {err && <div role="alert" style={err_}>{err}</div>}
      <button type="button" className="fx-primary" disabled={busy} onClick={() => void save()}><Lock size={16} /> قفل المجلد</button>
    </div>
  </Sheet>
}

/** فتح مجلد مقفول: باسورد أو بصمة، والتلميح ظاهر، و«نسيت الباسورد» بسؤال الأمان. */
export function FolderUnlockSheet({ uid, folder, onUnlocked, onResetLock, onClose }: { uid: string; folder: Folder; onUnlocked: () => void; onResetLock: (l: FolderLock) => Promise<unknown>; onClose: () => void }) {
  const lock = folder.lock
  const [pw, setPw] = useState(''); const [ans, setAns] = useState(''); const [np, setNp] = useState(''); const [np2, setNp2] = useState('')
  const [mode, setMode] = useState<'pw' | 'forgot'>('pw'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const [showHint, setShowHint] = useState(false); const thr = useThrottle()
  const scope = lock ? bioScope(folder.id, lock) : ''
  const bioReady = !!lock && hasBiometric(uid, scope)
  if (!lock) return null
  const done = () => { folderSession.unlock(folder.id); onUnlocked() }
  const blocked = () => { const l = thr.left(); if (l > 0) { setErr(`استنى ${l} ثانية وحاول تاني`); return true } return false }

  async function byPw() {
    if (blocked()) return
    setBusy(true); const ok = await checkFolderPassword(uid, lock!, pw); setBusy(false)
    if (!ok) { thr.fail(); setErr('الباسورد غلط'); return }
    thr.ok(); done()
  }
  async function byBio() { const ok = await verifyBiometric(uid, scope); if (ok) done(); else setErr('البصمة ماتأكدتش. اكتب الباسورد.') }
  async function byAnswer() {
    if (blocked()) return
    if (np.length < 4) { setErr('الباسورد الجديد لازم 4 على الأقل'); return }
    if (np !== np2) { setErr('الباسوردين مش متطابقين'); return }
    setBusy(true)
    const ok = await checkFolderAnswer(lock!, ans)
    if (!ok) { setBusy(false); thr.fail(); setErr('الإجابة غلط'); return }
    const next = await resetOwnPassword(lock!, np)
    await onResetLock(next)
    setBusy(false); toast.success('اتغيّر باسورد المجلد'); done()
  }
  return <Sheet title={`فتح مجلد «${folder.name}»`} onClose={onClose}>
    <div style={{ display: 'grid', gap: 10, paddingBottom: 12 }}>
      {mode === 'pw' ? <>
        <input type="password" autoFocus value={pw} onChange={e => { setPw(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') void byPw() }} placeholder={lock.mode === 'vault' ? 'باسورد الخزنة' : 'باسورد المجلد'} autoComplete="current-password" style={inp} />
        {err && <div role="alert" style={err_}>{err}</div>}
        <button type="button" className="fx-primary" disabled={busy || !pw} onClick={() => void byPw()}>فتح</button>
        {bioReady && <button type="button" className="fx-ghost" onClick={() => void byBio()} style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center' }}><Fingerprint size={18} /> فتح بالبصمة</button>}
        {lock.mode === 'own' && <>
          <button type="button" onClick={() => setShowHint(s => !s)} style={{ background: 'none', border: 0, color: 'var(--primary,#7c6df2)', textAlign: 'start', padding: 0 }}>تلميح الباسورد</button>
          {showHint && <small className="subtle">{lock.hint}</small>}
          <button type="button" onClick={() => { setMode('forgot'); setErr('') }} style={{ background: 'none', border: 0, color: 'var(--primary,#7c6df2)', textAlign: 'start', padding: 0 }}>نسيت الباسورد؟</button>
        </>}
        {lock.mode === 'vault' && <small className="subtle">المجلد ده بنفس باسورد الخزنة.</small>}
      </> : <>
        <small className="subtle">{lock.mode === 'own' ? lock.q : ''}</small>
        <input value={ans} onChange={e => setAns(e.target.value)} placeholder="إجابتك" style={inp} />
        <input type="password" value={np} onChange={e => setNp(e.target.value)} placeholder="باسورد جديد للمجلد" autoComplete="new-password" style={inp} />
        <input type="password" value={np2} onChange={e => setNp2(e.target.value)} placeholder="أعد كتابته" autoComplete="new-password" style={inp} />
        {err && <div role="alert" style={err_}>{err}</div>}
        <button type="button" className="fx-primary" disabled={busy} onClick={() => void byAnswer()}>تغيير الباسورد وفتح المجلد</button>
        <button type="button" onClick={() => { setMode('pw'); setErr('') }} style={{ background: 'none', border: 0, color: 'var(--primary,#7c6df2)', textAlign: 'start', padding: 0 }}>رجوع</button>
      </>}
    </div>
  </Sheet>
}

/** بوابة قبل عمليات حسّاسة (زي استرجاع المخفي والمؤرشف): باسورد الخزنة أو البصمة. لو مفيش باسورد ولا بصمة متفعّلين بتعدّي على طول. */
export function GateSheet({ uid, title, onPass, onClose }: { uid: string; title: string; onPass: () => void; onClose: () => void }) {
  const [state, setState] = useState<'loading' | 'ask'>('loading')
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const thr = useThrottle(); const rowRef = useRef<Awaited<ReturnType<typeof loadVault>>>(null)
  const bio = hasBiometric(uid)
  const passRef = useRef(onPass); passRef.current = onPass
  useEffect(() => {
    let alive = true
    void loadVault(uid).then(r => { if (!alive) return; rowRef.current = r; if (!r?.hash && !hasBiometric(uid)) passRef.current(); else setState('ask') })
    return () => { alive = false }
  }, [uid])
  if (state === 'loading') return null
  async function byPw() {
    const l = thr.left(); if (l > 0) { setErr(`استنى ${l} ثانية وحاول تاني`); return }
    const r = rowRef.current
    if (!r) { setErr('اعمل باسورد الخزنة أو فعّل البصمة الأول'); return }
    setBusy(true); const ok = (await derive(pw, r.salt, r.iterations)) === r.hash; setBusy(false)
    if (!ok) { thr.fail(); setErr('الباسورد غلط'); return }
    onPass()
  }
  async function byBio() { if (await verifyBiometric(uid)) onPass(); else setErr('البصمة ماتأكدتش. اكتب الباسورد.') }
  return <Sheet title={title} onClose={onClose}>
    <div style={{ display: 'grid', gap: 10, paddingBottom: 12 }}>
      <small className="subtle">العملية دي محتاجة باسورد الخزنة أو البصمة.</small>
      {rowRef.current?.hash && <input type="password" autoFocus value={pw} onChange={e => { setPw(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') void byPw() }} placeholder="باسورد الخزنة" style={inp} />}
      {err && <div role="alert" style={err_}>{err}</div>}
      {rowRef.current?.hash && <button type="button" className="fx-primary" disabled={busy || !pw} onClick={() => void byPw()}>تأكيد</button>}
      {bio && <button type="button" className="fx-ghost" onClick={() => void byBio()} style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center' }}><Fingerprint size={18} /> بالبصمة</button>}
    </div>
  </Sheet>
}

export { removeBiometric }
