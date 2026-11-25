import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

// read_receipts / photo_visibility come from the v9 SQL and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

export type PhotoVis = 'everyone' | 'contacts' | 'nobody'
export type Privacy = { read_receipts: boolean; photo_visibility: PhotoVis }
const DEF: Privacy = { read_receipts: true, photo_visibility: 'everyone' }
const key = (uid: string) => `flux-privacy:${uid}`

export function readPrivacy(uid: string): Privacy {
  try { const v = JSON.parse(localStorage.getItem(key(uid)) ?? 'null') as Partial<Privacy> | null; if (v) return { ...DEF, ...v } } catch { /* ignore */ }
  return DEF
}
function writeLocal(uid: string, p: Privacy) {
  try { localStorage.setItem(key(uid), JSON.stringify(p)) } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent('flux:privacy', { detail: uid }))
}

/** True when this account shows "seen" to others (and sees theirs). */
export const readReceiptsOn = (uid: string) => readPrivacy(uid).read_receipts

const synced = new Set<string>()
/** Pulls the saved settings once per session (they may have been changed from another device). */
export async function syncPrivacy(uid: string) {
  if (synced.has(uid)) return
  synced.add(uid)
  const r = await db.from('profiles').select('read_receipts,photo_visibility').eq('id', uid).maybeSingle()
  if (!r.error && r.data) writeLocal(uid, { read_receipts: r.data.read_receipts !== false, photo_visibility: (r.data.photo_visibility as PhotoVis) ?? 'everyone' })
}

export function usePrivacy(uid: string) {
  const [p, setP] = useState<Privacy>(() => (uid ? readPrivacy(uid) : DEF))
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (!uid) return
    let alive = true
    void db.from('profiles').select('read_receipts,photo_visibility').eq('id', uid).maybeSingle().then((r: { error?: unknown; data?: { read_receipts?: boolean; photo_visibility?: PhotoVis } | null }) => {
      if (!alive) return
      if (!r.error && r.data) { const v = { read_receipts: r.data.read_receipts !== false, photo_visibility: r.data.photo_visibility ?? 'everyone' }; setP(v); writeLocal(uid, v) }
      setLoaded(true)
    })
    return () => { alive = false }
  }, [uid])
  const update = useCallback(async (patch: Partial<Privacy>): Promise<boolean> => {
    if (!uid) return false
    const next = { ...p, ...patch }
    const r = await db.from('profiles').update(patch).eq('id', uid)
    if (r.error) return false
    setP(next); writeLocal(uid, next)
    return true
  }, [uid, p])
  return { p, update, loaded }
}

/** Is this account verified (blue badge)? False until the v9 SQL is installed. */
export async function fetchVerified(uid: string): Promise<boolean> {
  const r = await db.from('profiles').select('verified').eq('id', uid).maybeSingle()
  return !r.error && !!r.data?.verified
}
