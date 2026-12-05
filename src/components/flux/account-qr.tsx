import { Copy, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet } from './overlays'
import { QrBadge } from './qr-badge'

/** QR حسابي: أي حد يمسحه يفتح صفحتي في FLUX (من غير رقم تليفون). */
export function AccountQrSheet({ uid, name, username, onClose }: { uid: string; name: string; username?: string | null; onClose: () => void }) {
  const link = `${window.location.origin}/u/${uid}`
  const share = async () => {
    try { if (navigator.share) { await navigator.share({ title: name, url: link }); return } } catch { return }
    try { await navigator.clipboard.writeText(link); toast.success('اتنسخ اللينك') } catch { toast.error('مقدرتش أنسخ اللينك') }
  }
  return <Sheet title="QR حسابي" onClose={onClose}>
    <div style={{ display: 'grid', placeItems: 'center', gap: 12, padding: '8px 0 16px' }}>
      <QrBadge text={link} size={240} label="QR حسابي" />
      <b style={{ fontSize: 18 }}>{name}</b>
      {username && <small dir="ltr" className="subtle">@{username}</small>}
      <small className="subtle" style={{ textAlign: 'center' }}>اللي يمسح الكود ده يفتح حسابك في FLUX.</small>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="fx-primary" onClick={() => void share()}><Share2 size={16} /> مشاركة</button>
        <button type="button" className="fx-chip" onClick={() => { void navigator.clipboard?.writeText(link).then(() => toast.success('اتنسخ اللينك')) }}><Copy size={15} /> نسخ</button>
      </div>
    </div>
  </Sheet>
}
