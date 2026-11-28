import { supabase } from '@/integrations/supabase/client'
import { logSignOut } from './signout.functions'

/** Sign out, but first tell the server (max 1.5 s) so the admin panel can show "signed out / came back". */
export async function signOutLogged(opts?: Parameters<typeof supabase.auth.signOut>[0]) {
  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 100) : ''
    await Promise.race([logSignOut({ data: { label: ua } }), new Promise(r => setTimeout(r, 1500))])
  } catch { /* offline or expired session: sign out anyway */ }
  return supabase.auth.signOut(opts)
}
