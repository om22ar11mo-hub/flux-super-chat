import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { Check } from 'lucide-react'

export type ThemeId = 'purple' | 'orange' | 'clay' | 'light' | 'yellow'
export const THEMES: { id: ThemeId; name: string; dark: boolean; bg: string; ink: string }[] = [
  { id: 'purple', name: 'زجاج بنفسجي', dark: true, bg: 'linear-gradient(160deg,#14103a,#4b3fd0)', ink: '#ffffff' },
  { id: 'orange', name: 'زجاج برتقالي', dark: true, bg: 'linear-gradient(160deg,#1a0d05,#c25a0c)', ink: '#ffffff' },
  { id: 'clay', name: 'صلصال', dark: false, bg: '#e8f1fa', ink: '#2a86e0' },
  { id: 'light', name: 'ماسنجر فاتح', dark: false, bg: '#f5f7ff', ink: '#4f6bf0' },
  { id: 'yellow', name: 'أصفر ناعم', dark: false, bg: 'linear-gradient(160deg,#fff6d4,#ffd36b)', ink: '#e8a020' },
]

const KEY = 'flux-theme'
const listeners = new Set<() => void>()

function isId(v: string | null): v is ThemeId {
  return THEMES.some(t => t.id === v)
}

function readTheme(): ThemeId {
  try {
    const v = localStorage.getItem(KEY)
    if (isId(v)) return v
    if (v === 'dark') return 'purple'
    if (v === 'light') return 'light'
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'purple' : 'light'
  } catch {
    return 'purple'
  }
}

function apply(id: ThemeId) {
  const t = THEMES.find(x => x.id === id) ?? THEMES[0]
  if (!t) return
  const root = document.documentElement
  root.dataset['theme'] = t.id
  root.classList.toggle('dark', t.dark)
}

export function setTheme(id: ThemeId) {
  try { localStorage.setItem(KEY, id) } catch { /* storage unavailable */ }
  apply(id)
  listeners.forEach(l => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  window.addEventListener('storage', cb)
  return () => { listeners.delete(cb); window.removeEventListener('storage', cb) }
}

export function useFluxTheme() {
  const theme = useSyncExternalStore<ThemeId>(subscribe, readTheme, () => 'purple')
  useEffect(() => { apply(theme) }, [theme])
  const dark = THEMES.find(t => t.id === theme)?.dark ?? true
  const toggle = useCallback(() => setTheme(dark ? 'light' : 'purple'), [dark])
  return { theme, dark, toggle, setTheme, themes: THEMES }
}

export function ThemePicker() {
  const { theme, themes, setTheme: pick } = useFluxTheme()
  return (
    <div className="theme-grid" role="radiogroup" aria-label="السمة">
      {themes.map(t => (
        <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} className={`theme-card ${theme === t.id ? 'selected' : ''}`} onClick={() => pick(t.id)}>
          <span className="theme-preview" style={{ background: t.bg }}>
            <i style={{ background: t.ink }} /><i style={{ background: t.ink }} /><i style={{ background: t.ink }} />
            {theme === t.id && <b><Check size={12} strokeWidth={3} /></b>}
          </span>
          <span className="theme-name">{t.name}</span>
        </button>
      ))}
    </div>
  )
}