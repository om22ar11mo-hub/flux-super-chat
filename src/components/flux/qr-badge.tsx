import { memo, useMemo } from 'react'
import { qrSvg } from '@/lib/flux/qr'

/** كل QR في FLUX (ربط جهاز، رقابة الوالدين، مشاركة الحساب): حرف F في النص، ومستوى تصحيح H عشان يفضل مقروء. */
export const QrBadge = memo(function QrBadge({ text, size = 220, label = 'QR' }: { text: string; size?: number; label?: string }) {
  const qr = useMemo(() => qrSvg(text, 'H'), [text])
  const logo = Math.round(size * 0.21)
  return <div style={{ position: 'relative', width: size, height: size, borderRadius: 14, background: '#fff', padding: 6, boxSizing: 'border-box' }}>
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width="100%" height="100%" role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" />
    </svg>
    <div aria-hidden style={{ position: 'absolute', top: '50%', left: '50%', width: logo, height: logo, transform: 'translate(-50%,-50%)', borderRadius: Math.round(logo * 0.28), background: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 0 0 3px #fff' }}>
      <svg viewBox="0 0 48 48" width={Math.round(logo * 0.83)} height={Math.round(logo * 0.83)}>
        <defs><linearGradient id="fxqr-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb45c" /><stop offset=".55" stopColor="#ff5f8f" /><stop offset="1" stopColor="#b44cff" /></linearGradient></defs>
        <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#fxqr-g)" /><path d="M17.5 13.5h13.2v4.1h-8.5v4.2h7.1v4h-7.1v8.2h-4.7z" fill="#fff" />
      </svg>
    </div>
  </div>
})
