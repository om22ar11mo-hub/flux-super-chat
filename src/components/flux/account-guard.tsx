import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Check, Plus, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Sheet } from './overlays'
import { useIsChild } from '@/lib/flux/parental-state'
import { MAX_ACCOUNTS, readAccounts, removeAccount, rememberCurrent, switchTo, type SavedAccount } from '@/lib/flux/accounts'

/** Accounts on this device (up to 3). "Add account" opens its own page (/add-account) for login or sign-up. */
export function AccountsList() {
  const navigate = useNavigate()
  const [list, setList] = useState<SavedAccount[]>(readAccounts())
  const [me, setMe] = useState('')
  const [busy, setBusy] = useState(false)
  const isChild = useIsChild()

  useEffect(() => {
    void rememberCurrent().then(() => setList(readAccounts()))
    void supabase.auth.getUser().then(r => setMe(r.data.user?.id ?? ''))
  }, [])

  async function doSwitch(id: string) {
    setBusy(true); const r = await switchTo(id); setBusy(false)
    if (!r.ok) { toast.error(r.error ?? 'تعذر التبديل'); setList(readAccounts()); return }
    window.location.assign('/')
  }

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <p className="fx-vault-text">{list.length} من {MAX_ACCOUNTS} حسابات على الجهاز ده.</p>
    {list.map(a => <div key={a.id} className="fx-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <UserRound size={22} />
      <span className="grow" style={{ flex: 1 }}><span>{a.name}</span><small dir="ltr" style={{ display: 'block', opacity: .7 }}>{a.email}</small></span>
      {a.id === me ? <Check size={18} aria-label="الحساب الحالي" /> : <>
        <button type="button" className="fx-chip" disabled={busy} onClick={() => void doSwitch(a.id)}>تبديل</button>
        <button type="button" className="fx-chip" aria-label="إزالة" disabled={busy} onClick={() => { if (window.confirm('تشيل الحساب ده من الجهاز؟ (مش هيتحذف من FLUX)')) { removeAccount(a.id); setList(readAccounts()) } }}><Trash2 size={14} /></button>
      </>}
    </div>)}
    {isChild
      ? <small>حسابك تحت رقابة أبوية، فمش متاح تضيف حسابات تانية على الجهاز ده.</small>
      : list.length < MAX_ACCOUNTS
      ? <button type="button" className="acct-save" onClick={() => { void rememberCurrent().then(() => navigate({ to: '/add-account' })) }}><Plus size={15} style={{ verticalAlign: 'middle' }} /> إضافة حساب</button>
      : <small>وصلت للحد الأقصى ({MAX_ACCOUNTS} حسابات). شيل حساب عشان تضيف غيره.</small>}
  </div>
}

/** Same list inside a bottom sheet (kept for places that still open it as a sheet). */
export function AccountsSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title="الحسابات" onClose={onClose}><AccountsList /></Sheet>
}
