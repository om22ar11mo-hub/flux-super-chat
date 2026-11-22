import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

// parental_links is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

/** true while this account is a child under an active parental link (child accounts can't add other accounts). */
export function useIsChild(): boolean | null {
  const [v, setV] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const u = await supabase.auth.getUser()
        const uid = u.data.user?.id
        if (!uid) { if (alive) setV(false); return }
        const r = await db.from('parental_links').select('id').eq('child_id', uid).eq('status', 'active').limit(1)
        if (alive) setV(((r.data ?? []) as unknown[]).length > 0)
      } catch { if (alive) setV(false) }
    })()
    return () => { alive = false }
  }, [])
  return v
}
