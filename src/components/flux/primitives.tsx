import { Button } from '@/components/ui/button'
import { presenceBadge, type Presence } from '@/lib/flux/presence'
import { MoreVertical, Moon, Sun, Monitor, UserRound, Settings, Star, CircleHelp, QrCode, LogOut, ShieldCheck, type LucideIcon } from 'lucide-react'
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

export function Avatar({ name, color = 0, small = false, online = false, src, presence }: { name: string; color?: number | undefined; small?: boolean; online?: boolean; src?: string | null | undefined; presence?: Presence | null | undefined }) {
  const badge = presenceBadge(presence)
  return <span className={`flux-avatar avatar-${color % 5} ${small ? 'small' : ''}`}>{src ? <img loading="lazy" decoding="async" src={src} alt={name} /> : name.slice(0, 1)}{(online || badge?.kind === 'dot') && <i />}{badge?.kind === 'text' && <em className="fx-pres-badge">{badge.text}</em>}</span>
}

export function IconButton({ label, children, onClick, className = '' }: { label: string; children: ReactNode; onClick?: () => void; className?: string }) {
  return <Button type="button" variant="ghost" size="icon" className={`icon-button ${className}`} aria-label={label} title={label} onClick={onClick}>{children}</Button>
}

export function useTheme() {
  const { dark, toggle } = useFluxTheme()
  return { dark, toggle }
}

export type MenuExtra = { key: string; label: string; icon: LucideIcon; badge?: number; accent?: boolean; onSelect: () => void }

const MENU_CSS = `
[role=menu].flux-menu{min-width:244px;padding:8px;border-radius:24px;border:1px solid var(--glass-brd);background:color-mix(in srgb,var(--nav-bg,var(--card)) 84%,transparent);-webkit-backdrop-filter:blur(28px) saturate(1.6);backdrop-filter:blur(28px) saturate(1.6);box-shadow:var(--shadow),inset 0 1px 0 rgba(255,255,255,.2);color:var(--foreground);transform-origin:top left;animation:fxmenuIn .24s cubic-bezier(.2,.9,.25,1.12) both}
[role=menu].flux-menu [role=menuitem]{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:16px;font-size:14.5px;font-weight:650;color:var(--foreground);cursor:pointer;outline:0}
[role=menu].flux-menu [role=menuitem][data-highlighted]{background:var(--glass)}
[role=menu].flux-menu [role=menuitem]:active{transform:scale(.98)}
.fxm-ic{flex:none;width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:var(--glass);border:1px solid var(--glass-brd);box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}
.fxm-ic svg{width:18px;height:18px}
.fxm-accent .fxm-ic{background:var(--prim-bg);color:var(--prim-fg);border-color:transparent;box-shadow:var(--prim-shadow)}
.fxm-badge{margin-inline-start:auto;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:var(--destructive);color:#fff;font-size:11.5px;font-weight:800;display:grid;place-items:center}
[role=menu].flux-menu [role=separator]{height:1px;margin:6px 8px;background:var(--glass-brd)}
.fxm-dot{position:absolute;top:2px;inset-inline-end:2px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:var(--destructive);color:#fff;font-size:10.5px;font-weight:800;display:grid;place-items:center;border:2px solid var(--background)}
@keyframes fxmenuIn{0%{opacity:0;transform:translateY(-6px) scale(.92)}100%{opacity:1;transform:none}}
@media (max-width:720px){.fx-desk-only{display:none!important}}
@media (prefers-reduced-motion:reduce){[role=menu].flux-menu{animation:none}}
`

export function AppMenu({ dark, toggle, onSelect, auth = false, signedIn = false, extra = [], dot = 0 }: { dark: boolean; toggle: () => void; onSelect: (value: string) => void; auth?: boolean; signedIn?: boolean; extra?: MenuExtra[]; dot?: number }) {
  // قايمة الملف الشخصي فيها الحساب والإعدادات والأجهزة والرقابة، فمش محتاجينهم هنا: القايمة بقت للأهم بس
  const base: [string, string, LucideIcon][] = auth
    ? [['help', 'مساعدة', CircleHelp], ['qr', 'ربط جهاز', QrCode], ['parental', 'الرقابة الأبوية', ShieldCheck]]
    : [['favorites', 'الرسائل المفضلة', Star]]
  const Item = ({ icon: Glyph, label, badge, accent, onPick }: { icon: LucideIcon; label: string; badge?: number | undefined; accent?: boolean | undefined; onPick: () => void }) => (
    <DropdownMenuItem className={accent ? 'fxm-accent' : ''} onSelect={onPick}>
      <span className="fxm-ic"><Glyph /></span>{label}
      {badge ? <b className="fxm-badge">{badge}</b> : null}
    </DropdownMenuItem>
  )
  return (
    <DropdownMenu dir="rtl">
      <style>{MENU_CSS}</style>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="icon-button" aria-label="المزيد" title="المزيد" style={auth ? { width: 40, height: 40, borderRadius: 999, border: '1px solid rgba(127,127,127,.35)', background: 'rgba(127,127,127,.16)', backdropFilter: 'blur(10px)', color: 'inherit' } : { position: 'relative' }}>
          <MoreVertical />{dot > 0 && <b className="fxm-dot">{dot}</b>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="flux-menu">
        {extra.map(x => <Item key={x.key} icon={x.icon} label={x.label} badge={x.badge} accent={x.accent} onPick={x.onSelect} />)}
        {extra.length > 0 && <DropdownMenuSeparator />}
        {base.map(([key, label, Icon]) => <Item key={key} icon={Icon} label={label} onPick={() => onSelect(key)} />)}
        <DropdownMenuSeparator />
        <Item icon={dark ? Sun : Moon} label={dark ? 'الوضع النهاري' : 'الوضع الليلي'} onPick={toggle} />
        {!auth && signedIn && <Item icon={LogOut} label="تسجيل الخروج" onPick={() => onSelect('signout')} />}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
