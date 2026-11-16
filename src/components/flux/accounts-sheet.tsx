import { useEffect, useState } from 'react'
import { Check, Plus, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { Sheet } from './overlays'
import { MAX_ACCOUNTS, addAccount, readAccounts, removeAccount, rememberCurrent, switchTo, type SavedAccount } from '@/lib/flux/accounts'

/** Switch between up to 3 accounts (different emails). */
export function AccountsSheet({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<SavedAccount[]>(readAccounts())
  const [me, setMe] = useState('')
  const [adding, setAdding] = useState(false)
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false)

  useEffect(() => {
    void rememberCurrent().then(() => setList(readAccounts()))
    void supabase.auth.getUser().then(r => setMe(r.data.user?.id ?? ''))
  }, [])

  async function doSwitch(id: string) {
    setBusy(true); const r = await switchTo(id); setBusy(false)
    if (!r.ok) { toast.error(r.error ?? 'تعذر التبديل'); setList(readAccounts()); return }
    window.location.assign('/')
  }
  async function doAdd() {
    if (!email.trim() || !pw || busy) return
    setBusy(true); const r = await addAccount(email, pw); setBusy(false)
    if (!r.ok) { toast.error(r.error ?? 'تعذر إضافة الحساب'); return }
    toast.success('تمت إضافة الحساب'); window.location.assign('/')
  }

  return <Sheet title="الحسابات" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {list.map(a => <div key={a.id} className="fx-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <UserRound size={22} />
        <span className="grow"><span>{a.name}</span><small dir="ltr" style={{ display: 'block', opacity: .7 }}>{a.email}</small></span>
        {a.id === me ? <Check size={18} /> : <>
          <button type="button" className="fx-chip" disabled={busy} onClick={() => void doSwitch(a.id)}>تبديل</button>
          <button type="button" className="fx-chip" aria-label="إزالة" disabled={busy} onClick={() => { if (window.confirm('تشيل الحساب ده من الجهاز؟ (مش هيتحذف من FLUX)')) { removeAccount(a.id); setList(readAccounts()) } }}><Trash2 size={14} /></button>
        </>}
      </div>)}
      {list.length < MAX_ACCOUNTS && !adding && <button type="button" className="fx-chip" style={{ justifyContent: 'center' }} onClick={() => setAdding(true)}><Plus size={15} /> إضافة حساب</button>}
      {adding && <>
        <p className="fx-vault-text">ادخل بإيميل مختلف عن الحسابات المضافة (حد أقصى {MAX_ACCOUNTS} حسابات).</p>
        <div className="fx-pw"><input dir="ltr" type="email" autoComplete="off" placeholder="الإيميل" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div className="fx-pw"><input dir="ltr" type="password" autoComplete="off" placeholder="الباسورد" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void doAdd() }} /></div>
        <button type="button" className="fx-primary wide" disabled={busy || !email.trim() || !pw} onClick={() => void doAdd()}>دخول وإضافة</button>
        <small>الدخول بجوجل في الحسابات الإضافية مش متاح حالياً.</small>
      </>}
    </div>
  </Sheet>
}
