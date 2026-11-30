import { useEffect } from 'react'
import { toast } from 'sonner'
import { myFeatures } from '@/lib/flux/features.functions'

/** Once a day per feature: if one of my timed features ends within 2 days, say so (so nobody is surprised when the badge disappears). */
export function useFeatureExpiryWarning(uid: string | undefined) {
  useEffect(() => {
    if (!uid) return
    let alive = true
    void myFeatures().then(r => {
      if (!alive || !r.ready) return
      const today = new Date().toISOString().slice(0, 10)
      for (const f of r.items) {
        if (!f.until) continue
        const ms = Date.parse(f.until) - Date.now()
        if (ms <= 0 || ms > 2 * 86400e3) continue
        const key = `flux-exp-warn:${uid}:${f.key}`
        try { if (localStorage.getItem(key) === today) continue; localStorage.setItem(key, today) } catch { /* no storage */ }
        const h = Math.max(1, Math.round(ms / 3600e3))
        toast.warning(`${f.label} هتنتهي بعد ${h < 48 ? `${h} ساعة` : '2 يوم'}. تقدر تطلب تجديدها من الإعدادات.`, { duration: 9000 })
      }
    }).catch(() => { /* feature system not installed yet */ })
    return () => { alive = false }
  }, [uid])
}
