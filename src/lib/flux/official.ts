import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

let cached: string | null | undefined

/** Id of the official "FLUX ✔" account (its stories can't be replied to or liked). null when none exists yet. */
export function useOfficialId(): string | null {
  const [id, setId] = useState<string | null>(cached ?? null)
  useEffect(() => {
    if (cached !== undefined) return
    let alive = true
    void (async () => {
      try {
        const r = await (supabase as unknown as { rpc: (f: string) => PromiseLike<{ data: string | null }> }).rpc('flux_official_id')
        cached = r.data ?? null
      } catch { cached = null }
      if (alive) setId(cached ?? null)
    })()
    return () => { alive = false }
  }, [])
  return id
}
