import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

const LS = 'flux-official-id'
const fromDisk = (): string | null | undefined => { try { const v = localStorage.getItem(LS); return v === null ? undefined : v || null } catch { return undefined } }
// remembered on the device, so the official FLUX chat / badge is there at the first paint (no waiting for the server)
let cached: string | null | undefined = fromDisk()

/** Id of the official "FLUX ✔" account (its stories can't be replied to or liked). null when none exists yet. */
export function useOfficialId(): string | null {
  const [id, setId] = useState<string | null>(cached ?? null)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const r = await (supabase as unknown as { rpc: (f: string) => PromiseLike<{ data: string | null }> }).rpc('flux_official_id')
        const next = r.data ?? null
        if (next !== (cached ?? null)) { cached = next; if (alive) setId(next) }
        else cached = next
        try { localStorage.setItem(LS, next ?? '') } catch { /* ignore */ }
      } catch { if (cached === undefined) cached = null }
    })()
    return () => { alive = false }
  }, [])
  return id
}
