import { supabase } from '@/integrations/supabase/client'

type RpcResult = { data: unknown; error: { message: string } | null }
type LooseRpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult> }

/** Calls a database function without depending on the generated types.ts (which can lag behind the SQL). */
export function rpcLoose(fn: string, args: Record<string, unknown>) {
  return (supabase as unknown as LooseRpc).rpc(fn, args)
}
