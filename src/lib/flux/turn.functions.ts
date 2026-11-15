import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'

type Ice = { urls: string | string[]; username?: string; credential?: string }

/** Returns fresh TURN servers from Metered. The API key lives in the database (app_config, service role only),
 *  never in the app code. If anything is missing or fails, it returns [] and calls keep working with STUN only. */
export const getIceServers = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
      const r = await (supabaseAdmin as unknown as {
        from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => PromiseLike<{ data: { key: string; value: string }[] | null }> } }
      }).from('app_config').select('key,value').in('key', ['metered_domain', 'metered_api_key'])
      const cfg: Record<string, string> = {}
      ;(r.data ?? []).forEach(x => { cfg[x.key] = x.value })
      const domain = (cfg['metered_domain'] ?? '').trim().toLowerCase()
      const key = (cfg['metered_api_key'] ?? '').trim()
      if (!/^[a-z0-9-]+\.metered\.(live|ca)$/.test(domain) || !key) return { iceServers: [] as Ice[] }

      const ctrl = new AbortController()
      const t = setTimeout(() => ctrl.abort(), 5000)
      const res = await fetch(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { signal: ctrl.signal })
      clearTimeout(t)
      if (!res.ok) return { iceServers: [] as Ice[] }
      const list = (await res.json()) as unknown
      if (!Array.isArray(list)) return { iceServers: [] as Ice[] }
      const clean = (list as Ice[]).filter(s => s && s.urls && (typeof s.urls === 'string' || Array.isArray(s.urls)))
        .map(s => ({ urls: s.urls, ...(s.username ? { username: s.username } : {}), ...(s.credential ? { credential: s.credential } : {}) }))
      return { iceServers: clean as Ice[] }
    } catch {
      return { iceServers: [] as Ice[] }
    }
  })
