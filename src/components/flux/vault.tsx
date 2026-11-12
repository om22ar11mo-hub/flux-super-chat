import { useCallback, useEffect, useRef, useState } from 'react'
import { Lock, LockOpen, Eye, EyeOff, ShieldCheck, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar } from './primitives'
import { Sheet } from './overlays'
import { derive, newSalt, loadVault, saveVault, destroyVault, type VaultRow } from '@/lib/flux/vault'

const IDLE_MS = 2 * 60 * 1000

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

  const persist = useCallback(async (next: VaultRow) => {
    if (!uid) return false
    setRow(next)
    const ok = await saveVault(uid, next)
    if (!ok) toast.error('تم الحفظ على هذا الجهاز فقط — شغّل ملف flux_v3.sql للمزامنة بين الأجهزة')
    return ok
  }, [uid])

  const setup = useCallback(async (password: string, hideId?: string) => {
    const salt = newSalt()
    const hash = await derive(password, salt)
    await persist({ salt, hash, iterations: 150000, hidden: hideId ? [...new Set([...(row?.hidden ?? []), hideId])] : (row?.hidden ?? []) })
    setUnlocked(true)
  }, [persist, row])

  const unlock = useCallback(async (password: string) => {
    if (!row) return false
    const h = await derive(password, row.salt, row.iterations)
    if (h !== row.hash) return false
    setUnlocked(true); return true
  }, [row])

  const hide = useCallback(async (id: string) => { if (row && !row.hidden.includes(id)) await persist({ ...row, hidden: [...row.hidden, id] }) }, [row, persist])
  const unhide = useCallback(async (id: string) => { if (row) await persist({ ...row, hidden: row.hidden.filter(x => x !== id) }) }, [row, persist])
  const changePassword = useCallback(async (password: string) => {
    if (!row) return
    const salt = newSalt(); const hash = await derive(password, salt)
    await persist({ ...row, salt, hash, iterations: 150000 })
  }, [row, persist])
  const reset = useCallback(async () => { if (!uid) return; await destroyVault(uid); setRow(null); setUnlocked(false) }, [uid])

  return { ready, hasPassword, hidden, unlocked, setup, unlock, lock, hide, unhide, changePassword, reset }
}
export type Vault = ReturnType<typeof useVault>

type VChat = { id: string; name: string; lastBody: string; avatar?: string | undefined }

export function VaultModal({ vault, chats, pendingHide, onOpen, onClose }: {
  vault: Vault; chats: VChat[]; pendingHide?: string | null; onOpen: (id: string) => void; onClose: () => void
}) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'main' | 'change' | 'forgot'>('main')
  const needSetup = !vault.hasPassword

  async function doSetup() {
    if (pw.length < 4) { setErr('الباسورد لازم 4 أحرف أو أرقام على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    setBusy(true); await vault.setup(pw, pendingHide ?? undefined); setBusy(false)
    toast.success(pendingHide ? 'اتعمل الباسورد واتخبّت المحادثة' : 'اتعمل باسورد الشات المخفي'); setPw(''); setPw2(''); setErr('')
    if (pendingHide) onClose()
  }
  async function doUnlock() {
    setBusy(true); const ok = await vault.unlock(pw); setBusy(false)
    if (!ok) { setErr('الباسورد غلط'); return }
    setPw(''); setErr('')
  }
  async function doChange() {
    if (pw.length < 4) { setErr('الباسورد لازم 4 على الأقل'); return }
    if (pw !== pw2) { setErr('الباسوردين مش متطابقين'); return }
    setBusy(true); await vault.changePassword(pw); setBusy(false)
    toast.success('اتغيّر الباسورد'); setPw(''); setPw2(''); setErr(''); setMode('main')
  }
  const pwInput = (value: string, set: (v: string) => void, ph: string, enter?: () => void) => (
    <div className="fx-pw">
      <input dir="ltr" type={show ? 'text' : 'password'} inputMode="text" autoComplete="off" autoFocus={ph.includes('الباسورد') && !ph.includes('تأكيد')} value={value} placeholder={ph}
        onChange={e => { set(e.target.value); setErr('') }} onKeyDown={e => { if (e.key === 'Enter') enter?.() }} />
      <button type="button" aria-label="إظهار" onClick={() => setShow(s => !s)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
    </div>)

  const hiddenChats = chats.filter(c => vault.hidden.includes(c.id))
  return <Sheet title="المحادثات المخفية" onClose={() => { vault.lock(); onClose() }}>
    <div className="fx-vault">
      <div className="fx-vault-ico">{vault.unlocked ? <LockOpen /> : <Lock />}</div>

      {needSetup && <>
        <p className="fx-vault-text">{pendingHide ? 'اعمل باسورد عشان تخبّي المحادثة. هتحتاجه كل مرة تفتح المحادثات المخفية.' : 'اعمل باسورد للمحادثات المخفية. لو نسيته تقدر تعمل ريسيت وهترجع المحادثات تظهر عادي.'}</p>
        {pwInput(pw, setPw, 'الباسورد الجديد')}
        {pwInput(pw2, setPw2, 'تأكيد الباسورد', () => void doSetup())}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy || !pw} onClick={() => void doSetup()}><ShieldCheck size={16} /> حفظ الباسورد</button>
      </>}

      {!needSetup && !vault.unlocked && mode !== 'forgot' && <>
        <p className="fx-vault-text">اكتب الباسورد عشان تفتح المحادثات المخفية.</p>
        {pwInput(pw, setPw, 'الباسورد', () => void doUnlock())}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="fx-primary wide" disabled={busy || !pw} onClick={() => void doUnlock()}><KeyRound size={16} /> فتح</button>
        <button type="button" className="fx-link" onClick={() => { setMode('forgot'); setErr('') }}>نسيت الباسورد؟</button>
      </>}

      {!needSetup && !vault.unlocked && mode === 'forgot' && <>
        <p className="fx-vault-text">ريسيت الباسورد هيشيل القفل وترجع كل المحادثات المخفية تظهر في القائمة. مفيش رسائل بتتمسح.</p>
        <button type="button" className="fx-primary wide danger" onClick={async () => { await vault.reset(); toast.success('اتشال القفل ورجعت المحادثات'); setMode('main') }}>ريسيت وإظهار كل المحادثات</button>
        <button type="button" className="fx-link" onClick={() => setMode('main')}>رجوع</button>
      </>}

      {!needSetup && vault.unlocked && mode === 'main' && <>
        {hiddenChats.length === 0 && <p className="fx-vault-text">مفيش محادثات مخفية. اضغط مطوّلاً على أي محادثة واختار «إخفاء».</p>}
        {hiddenChats.map(c => <div key={c.id} className="fx-row">
          <button type="button" className="fx-row clickable grow-btn" onClick={() => { onOpen(c.id) }}>
            <Avatar name={c.name} src={c.avatar} small /><span className="grow"><span>{c.name}</span><small>{c.lastBody}</small></span>
          </button>
          <button type="button" className="fx-chip" onClick={() => void vault.unhide(c.id)}>إظهار</button>
        </div>)}
        <div className="fx-vault-actions">
          <button type="button" className="fx-chip" onClick={() => { setMode('change'); setPw(''); setPw2('') }}>تغيير الباسورد</button>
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
    </div>
  </Sheet>
}
