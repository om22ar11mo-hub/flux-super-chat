import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

/** Remember that this account signed out (for the admin panel). Never blocks signing out. signout_log comes from migration v11. */
export const logSignOut = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ label: z.string().max(120).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    try {
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
      await (supabaseAdmin as unknown as { from: (t: string) => { insert: (v: Record<string, unknown>) => PromiseLike<unknown> } })
        .from('signout_log').insert({ user_id: context.userId, device_label: data.label ?? null })
    } catch { /* logging must never break signing out */ }
    return { ok: true }
  })
