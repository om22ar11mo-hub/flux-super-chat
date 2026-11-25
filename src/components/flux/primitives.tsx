import { Button } from '@/components/ui/button'
import { MoreVertical, Moon, Sun, Monitor, UserRound, Settings, Star, CircleHelp, QrCode, LogOut, ShieldCheck } from 'lucide-react'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { type ReactNode, useId } from 'react'
import { Link } from '@tanstack/react-router'
import { useFluxTheme } from './theme'

export function Logo({ large = false, mark = false }: { large?: boolean; mark?: boolean }) {
  // every logo needs its own gradient / mask ids: a shared id points at the first one in the page, and when that one is hidden (display:none) every other logo loses its colors
  const u = useId().replace(/:/g, '')
  return (
    <div className={`flux-logo ${large ? 'large' : ''} ${mark ? 'mark' : ''}`} dir="ltr">
      <svg viewBox="0 0 100 87" aria-hidden="true">
        <defs>
          <linearGradient id={`flux-g-${u}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7a043" /><stop offset="1" stopColor="#e2566c" /></linearGradient>
          <mask id={`flux-m-${u}`}><rect width="100" height="87" fill="#fff" /><circle cx="27" cy="59" r="10.5" fill="#000" /></mask>
        </defs>
        <path d="M9.5 21C12 9 17 .5 28 .5H100C100 13 92 21 82 21z" fill={`url(#flux-g-${u})`} />
        <path d="M19.5 21C24 14 30 9.5 38 9.5H99C98 16 92 21 82 21z" fill="#e2566c" />
        <g mask={`url(#flux-m-${u})`}>
          <circle cx="30" cy="58" r="29.5" fill={`url(#flux-g-${u})`} />
          <path d="M30 28.5H73C73 41 65 49 55 49H30z" fill="#f7a043" />
          <circle cx="40" cy="62" r="19" fill="#a3157d" opacity=".9" />
        </g>
      </svg>
      {!mark && <span>FLUX</span>}
    </div>
  )
}

export function Avatar({ name, color = 0, small = false, online = false, src }: { name: string; color?: number | undefined; small?: boolean; online?: boolean; src?: string | null | undefined }) {
  return <span className={`flux-avatar avatar-${color % 5} ${small ? 'small' : ''}`}>{src ? <img loading="lazy" decoding="async" src={src} alt={name} /> : name.slice(0, 1)}{online && <i />}</span>
}

export function IconButton({ label, children, onClick, className = '' }: { label: string; children: ReactNode; onClick?: () => void; className?: string }) {
  return <Button type="button" variant="ghost" size="icon" className={`icon-button ${className}`} aria-label={label} title={label} onClick={onClick}>{children}</Button>
}

export function useTheme() {
  const { dark, toggle } = useFluxTheme()
  return { dark, toggle }
}

export function AppMenu({ dark, toggle, onSelect, auth = false, signedIn = false }: { dark: boolean; toggle: () => void; onSelect: (value: string) => void; auth?: boolean; signedIn?: boolean }) {
  return <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="icon-button" aria-label="المزيد" title="المزيد" style={auth ? { width: 40, height: 40, borderRadius: 999, border: '1px solid rgba(127,127,127,.35)', background: 'rgba(127,127,127,.16)', backdropFilter: 'blur(10px)', color: 'inherit' } : undefined}><MoreVertical /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="flux-menu">{(auth ? [['help', 'مساعدة', CircleHelp], ['qr', 'ربط جهاز', QrCode], ['parental', 'الرقابة الأبوية', ShieldCheck]] : [['devices', 'ربط جهاز / الأجهزة المرتبطة', Monitor], ['parental', 'الرقابة الأبوية', ShieldCheck], ['account', 'حسابي', UserRound], ['settings', 'الإعدادات', Settings], ['favorites', 'الرسائل المفضلة', Star]]).map(([key,label,Icon]) => { const Glyph = Icon as typeof Monitor; return <DropdownMenuItem key={String(key)} onSelect={() => onSelect(String(key))}><Glyph />{String(label)}</DropdownMenuItem> })}<DropdownMenuSeparator /><DropdownMenuItem onSelect={toggle}>{dark ? <Sun /> : <Moon />}{dark ? 'الوضع النهاري' : 'الوضع الليلي'}</DropdownMenuItem>{!auth && signedIn && <DropdownMenuItem onSelect={() => onSelect('signout')}><LogOut />تسجيل الخروج</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu>
}
