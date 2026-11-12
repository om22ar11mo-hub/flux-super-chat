import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { Check, Moon, Sun, Monitor } from 'lucide-react'
import { useI18n, LANGS } from '@/lib/flux/i18n'

export type ThemeId = 'purple' | 'orange' | 'clay' | 'light' | 'yellow' | 'ios-glass'
export type ColorMode = 'dark' | 'light' | 'system'

export interface ThemeConfig {
  id: ThemeId
  name: string
  night: string
  day: string
  ink: string
  description: string
}

/** Every theme has its own day AND night look (see theme-modes.css). */
export const THEMES: ThemeConfig[] = [
  { id: 'ios-glass', name: 'زجاج iOS الفائق', night: 'linear-gradient(135deg,#0b1224,#1b3a66)', day: 'linear-gradient(135deg,#eaf2fc,#bcd9ff)', ink: '#38bdf8', description: 'تغبيش بلوري وانعكاسات زجاجية' },
  { id: 'orange', name: 'زجاج برتقالي', night: 'linear-gradient(160deg,#1a0d05,#c25a0c)', day: 'linear-gradient(160deg,#fff3e6,#ffc999)', ink: '#f97316', description: 'تدرج كهرماني دافئ' },
  { id: 'purple', name: 'بنفسجي ملكي', night: 'linear-gradient(160deg,#14103a,#4b3fd0)', day: 'linear-gradient(160deg,#f3f0ff,#cfc6ff)', ink: '#8b7bff', description: 'توهج بنفسجي مستقبلي' },
  { id: 'clay', name: 'صلصال ناعم', night: '#1e2a3b', day: '#e8f1fa', ink: '#2a86e0', description: 'أبعاد ثلاثية وظلال بارزة' },
  { id: 'yellow', name: 'أصفر دافئ', night: 'linear-gradient(160deg,#141006,#7a5a06)', day: 'linear-gradient(160deg,#fff8dc,#ffd36b)', ink: '#e8a020', description: 'إضاءة مريحة للعين' },
  { id: 'light', name: 'ماسنجر كلاسيكي', night: '#141c2e', day: '#f5f7ff', ink: '#4f6bf0', description: 'نظيف وواضح' },
]

const THEME_KEY = 'flux-theme'
const MODE_KEY = 'flux-color-mode'
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach(l => l())
}

function readTheme(): ThemeId {
  try {
    const v = localStorage.getItem(THEME_KEY) as ThemeId
    if (THEMES.some(t => t.id === v)) return v
    return 'ios-glass'
  } catch {
    return 'ios-glass'
  }
}

function readMode(): ColorMode {
  try {
    const v = localStorage.getItem(MODE_KEY) as ColorMode
    if (v === 'dark' || v === 'light' || v === 'system') return v
    return 'system'
  } catch {
    return 'system'
  }
}

function resolveIsDark(mode: ColorMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyThemeAndMode(theme: ThemeId, mode: ColorMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const isDark = resolveIsDark(mode)

  root.classList.add('fx-switching')
  window.setTimeout(() => root.classList.remove('fx-switching'), 420)
  root.dataset['theme'] = theme
  root.dataset['mode'] = mode
  root.classList.toggle('dark', isDark)
}

export function setTheme(id: ThemeId) {
  try { localStorage.setItem(THEME_KEY, id) } catch { /* ignore */ }
  applyThemeAndMode(id, readMode())
  notify()
}

export function setColorMode(mode: ColorMode) {
  try { localStorage.setItem(MODE_KEY, mode) } catch { /* ignore */ }
  applyThemeAndMode(readTheme(), mode)
  notify()
}

export function toggleColorMode() {
  const current = readMode()
  const isDark = resolveIsDark(current)
  setColorMode(isDark ? 'light' : 'dark')
}

export function useThemeState() {
  const theme = useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    readTheme,
    () => 'ios-glass' as ThemeId
  )
  const mode = useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    readMode,
    () => 'system' as ColorMode
  )
  const isDark = resolveIsDark(mode)

  useEffect(() => {
    applyThemeAndMode(theme, mode)
  }, [theme, mode])

  return {
    theme,
    mode,
    isDark,
    setTheme,
    setColorMode,
    toggleColorMode,
  }
}

export function ThemePicker() {
  const { theme, mode, isDark, setTheme, setColorMode } = useThemeState()
  const { lang, tr, setLang } = useI18n()

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs font-semibold text-muted-foreground mb-2 block">{tr('language')}</label>
        <div className="grid grid-cols-2 gap-2">
          {LANGS.map(l => <button key={l.id} type="button" onClick={() => setLang(l.id)} className={`p-2.5 rounded-xl text-xs font-medium border transition-all ${lang === l.id ? 'bg-primary/10 border-primary text-primary font-bold' : 'border-border/60 hover:bg-muted/50'}`}>{l.name}</button>)}
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground mb-2 block">وضع الإضاءة</label>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setColorMode('light')}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl text-xs font-medium border transition-all ${
              mode === 'light' ? 'bg-primary/10 border-primary text-primary font-bold' : 'border-border/60 hover:bg-muted/50'
            }`}
          >
            <Sun size={15} /> نهاري
          </button>
          <button
            type="button"
            onClick={() => setColorMode('dark')}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl text-xs font-medium border transition-all ${
              mode === 'dark' ? 'bg-primary/10 border-primary text-primary font-bold' : 'border-border/60 hover:bg-muted/50'
            }`}
          >
            <Moon size={15} /> ليلي
          </button>
          <button
            type="button"
            onClick={() => setColorMode('system')}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl text-xs font-medium border transition-all ${
              mode === 'system' ? 'bg-primary/10 border-primary text-primary font-bold' : 'border-border/60 hover:bg-muted/50'
            }`}
          >
            <Monitor size={15} /> تلقائي
          </button>
        </div>
      </div>

      <div>
        <label className="text-xs font-semibold text-muted-foreground mb-2 block">نمط السمة والألوان</label>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map(t => {
            const active = theme === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`relative rounded-2xl border text-right transition-all overflow-hidden ${active ? 'border-primary ring-2 ring-primary/30 shadow-md' : 'border-border/50 hover:border-border'}`}
              >
                <div className="flex h-14">
                  <div className="flex-1 flex items-center justify-center" style={{ background: t.day }}><Sun size={15} style={{ color: t.ink }} /></div>
                  <div className="flex-1 flex items-center justify-center" style={{ background: t.night }}><Moon size={15} style={{ color: t.ink }} /></div>
                </div>
                <div className="flex items-center justify-between px-3 py-2 bg-card/80">
                  <span className="text-xs font-bold" style={{ color: 'var(--foreground)' }}>{t.name}</span>
                  {active && <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center"><Check size={12} strokeWidth={3} /></span>}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function useFluxTheme() {
  const { isDark, toggleColorMode } = useThemeState()
  return { dark: isDark, toggle: toggleColorMode }
}
