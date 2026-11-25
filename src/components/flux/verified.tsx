import type { CSSProperties, ReactNode } from 'react'
import { Logo } from './primitives'

/** The blue "verified" seal (same idea as WhatsApp / Instagram). It is drawn from the database flag `verified`,
 *  never from characters typed in a name, so nobody can fake it by writing a check mark in their name. */
export function VerifiedBadge({ size = 18, title = 'حساب موثّق', style }: { size?: number; title?: string; style?: CSSProperties }) {
  return <svg className="fx-verified" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title} style={style}>
    <title>{title}</title>
    <path d="M12.00 0.65 L12.73 0.83 L13.41 1.32 L13.99 2.00 L14.49 2.70 L14.96 3.28 L15.46 3.64 L16.07 3.75 L16.81 3.66 L17.67 3.52 L18.56 3.45 L19.38 3.58 L20.03 3.97 L20.42 4.62 L20.55 5.44 L20.48 6.33 L20.34 7.19 L20.25 7.93 L20.36 8.54 L20.72 9.04 L21.30 9.51 L22.00 10.01 L22.68 10.59 L23.17 11.27 L23.35 12.00 L23.17 12.73 L22.68 13.41 L22.00 13.99 L21.30 14.49 L20.72 14.96 L20.36 15.46 L20.25 16.07 L20.34 16.81 L20.48 17.67 L20.55 18.56 L20.42 19.38 L20.03 20.03 L19.38 20.42 L18.56 20.55 L17.67 20.48 L16.81 20.34 L16.07 20.25 L15.46 20.36 L14.96 20.72 L14.49 21.30 L13.99 22.00 L13.41 22.68 L12.73 23.17 L12.00 23.35 L11.27 23.17 L10.59 22.68 L10.01 22.00 L9.51 21.30 L9.04 20.72 L8.54 20.36 L7.93 20.25 L7.19 20.34 L6.33 20.48 L5.44 20.55 L4.62 20.42 L3.97 20.03 L3.58 19.38 L3.45 18.56 L3.52 17.67 L3.66 16.81 L3.75 16.07 L3.64 15.46 L3.28 14.96 L2.70 14.49 L2.00 13.99 L1.32 13.41 L0.83 12.73 L0.65 12.00 L0.83 11.27 L1.32 10.59 L2.00 10.01 L2.70 9.51 L3.28 9.04 L3.64 8.54 L3.75 7.93 L3.66 7.19 L3.52 6.33 L3.45 5.44 L3.58 4.62 L3.97 3.97 L4.62 3.58 L5.44 3.45 L6.33 3.52 L7.19 3.66 L7.93 3.75 L8.54 3.64 L9.04 3.28 L9.51 2.70 L10.01 2.00 L10.59 1.32 L11.27 0.83Z" fill="#1d9bf0" />
    <path d="M7.4 12.4l3.3 3.2 6-6.4" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

/** A name followed by the badge when the account / group is verified. */
export function VName({ name, verified, size = 17, children }: { name: string; verified?: boolean | null | undefined; size?: number; children?: ReactNode }) {
  return <span className="fx-vname"><span className="fx-vname-t">{name}</span>{verified ? <VerifiedBadge size={size} /> : null}{children}</span>
}

/** Avatar of the official FLUX account: the real logo on a clean tile (no initials). */
export function OfficialAvatar({ small = false, size }: { small?: boolean; size?: number }) {
  const s = size ?? (small ? 38 : 50)
  return <span className="fx-official-av" style={{ width: s, height: s }} aria-hidden><Logo mark /></span>
}

/** The colored FLUX mark on a glass tile + the word: the brand block at the top of the chat list (replaces the bare logo). */
export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return <span className="fx-brand" dir="ltr">
    <span className="fx-brand-tile" aria-hidden><Logo mark /></span>
    {!compact && <b className="fx-brand-w">FLUX</b>}
  </span>
}
