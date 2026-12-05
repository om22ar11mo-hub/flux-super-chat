import { supabase } from '@/integrations/supabase/client'

/** A random id kept on this phone/browser. It lets the admin see when the same device is used by two accounts. */
const KEY = 'flux-device-key'

export function getDeviceKey(): string {
  try {
    let k = localStorage.getItem(KEY)
    if (!k || !/^[0-9a-f]{32}$/.test(k)) {
      const b = new Uint8Array(16)
      crypto.getRandomValues(b)
      k = Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(KEY, k)
    }
    return k
  } catch { return '' }
}

export function deviceLabel(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'جهاز'
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return [os, br].filter(Boolean).join(' · ')
}

/** Called once after sign-in. Failures are ignored: the app works the same without it. */
export async function registerDevice(): Promise<void> {
  const k = getDeviceKey()
  if (!k) return
  try {
    await (supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<unknown> }).rpc('flux_register_device', { k, lbl: deviceLabel() })
  } catch { /* offline or function not installed yet */ }
}

/** Re-registers every minute while the app is open and visible, so the admin can see which devices are open right now. Returns a stop function. */
export function startDeviceHeartbeat(): () => void {
  void registerDevice()
  const t = window.setInterval(() => { if (document.visibilityState === 'visible') void registerDevice() }, 60_000)
  const onVis = () => { if (document.visibilityState === 'visible') void registerDevice() }
  document.addEventListener('visibilitychange', onVis)
  return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
}
