import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { Check, Moon, Sun, Monitor } from 'lucide-react'
import { useI18n, LANGS } from '@/lib/flux/i18n'

export type ThemeId = 'purple' | 'orange' | 'clay' | 'light' | 'yellow' | 'ios-glass'
export type ColorMode = 'dark' | 'light' | 'system'

export interface ThemeConfig {
  id: ThemeId
  name: string
  bg: string
  ink: string
  description: string
}

export const THEMES: ThemeConfig[] = [
  { id: 'ios-glass', name: 'زجاج iOS 26 الفائق', bg: 'linear-gradient(135deg, #1c1f2e 0%, #0e121a 100%)', ink: '#38bdf8', description: 'تغبيش بلوري فائق وانعكاسات زجاجية سائلة' },
  { id: 'orange', name: 'زجاج برتقالي متوهج', bg: 'linear-gradient(160deg, #1a0d05 0%, #c25a0c 100%)', ink: '#f97316', description: 'تدرج كهرماني دافئ مع لمسات زجاجية' },
  { id: 'purple', name: 'أوبسيديان بنفسجي', bg: 'linear-gradient(160deg, #14103a 0%, #4b3fd0 100%)', ink: '#a855f7', description: 'داكن عميق مع توهج بنفسجي مستقبلي' },
  { id: 'clay', name: 'صلصال ناعم (Clay)', bg: '#e8f1fa', ink: '#2a86e0', description: 'أبعاد ثلاثية ناعمة وظلال بارزة خفيفة' },
  { id: 'yellow', name: 'أصفر ناعم ودافئ', bg: 'linear-gradient(160deg, #fff6d4 0%, #ffd36b 100%)', ink: '#e8a020', description: 'إضاءة دافئة ومريحة للعين' },
  { id: 'light', name: 'ماسنجر كلاسيكي', bg: '#f5f7ff', ink: '#4f6bf0', description: 'تصميم ناصع وواضح للاستخدام النهاري' },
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
                className={`relative p-3 rounded-2xl border text-right transition-all flex flex-col justify-between min-h-[72px] ${
                  active ? 'border-primary ring-2 ring-primary/30 shadow-md' : 'border-border/50 hover:border-border'
                }`}
                style={{ background: t.bg }}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold" style={{ color: t.ink }}>{t.name}</span>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <p className="text-[10px] opacity-75 mt-1 line-clamp-1" style={{ color: t.ink }}>
                  {t.description}
                </p>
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
