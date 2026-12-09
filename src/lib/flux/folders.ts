import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { supabase } from '@/integrations/supabase/client'
import type { FolderLock } from '@/lib/flux/folder-lock'

/* مجلدات المحادثات (متخزنة في Supabase، جدول chat_folders) */
export type Folder = { id: string; name: string; conv_ids: string[]; position: number; lock: FolderLock | null }

type Q = { select: (c?: string) => Q; insert: (v: unknown) => Q; update: (v: unknown) => Q; delete: () => Q; eq: (k: string, v: string) => Q; order: (k: string) => Q; single: () => Q; then: (f: (r: { data: unknown; error: { message: string } | null }) => void) => void }
const db = () => (supabase as unknown as { from: (t: string) => Q }).from('chat_folders')

let state: Folder[] = []
let loadedFor = ''
const listeners = new Set<() => void>()
const set = (v: Folder[]) => { state = v; listeners.forEach(f => f()) }
const run = (q: Q) => new Promise<{ data: unknown; error: { message: string } | null }>(res => q.then(res))

async function load(uid: string) {
  // لو عمود القفل لسه مش موجود نرجع للقراءة القديمة عشان المجلدات ما تختفيش
  let r = await run(db().select('id,name,conv_ids,position,lock').eq('user_id', uid).order('position'))
  if (r.error) r = await run(db().select('id,name,conv_ids,position').eq('user_id', uid).order('position'))
  if (!r.error) { loadedFor = uid; set(((r.data ?? []) as Partial<Folder>[]).map(f => ({ ...f, conv_ids: f.conv_ids ?? [], lock: f.lock ?? null }) as Folder)) }
}

export function useFolders(uid: string | undefined) {
  const folders = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => state, () => state)
  useEffect(() => { if (uid && loadedFor !== uid) void load(uid) }, [uid])
  const reload = useCallback(() => { if (uid) void load(uid) }, [uid])

  const create = useCallback(async (name: string, convIds: string[] = []) => {
    if (!uid) return { error: 'no user' }
    const r = await run(db().insert({ user_id: uid, name: name.trim().slice(0, 30), conv_ids: convIds, position: state.length }))
    if (r.error) return { error: r.error.message.includes('max 10') ? 'أقصى حد 10 مجلدات' : r.error.message }
    await load(uid); return { error: null }
  }, [uid])
  const patch = useCallback(async (id: string, v: Partial<Pick<Folder, 'name' | 'conv_ids' | 'position' | 'lock'>>) => {
    set(state.map(f => f.id === id ? { ...f, ...v } : f))
    const r = await run(db().update(v).eq('id', id))
    if (r.error) reload()
    return r.error?.message ?? null
  }, [reload])
  const addConvs = useCallback((id: string, ids: string[]) => {
    const f = state.find(x => x.id === id); if (!f) return Promise.resolve(null)
    return patch(id, { conv_ids: [...new Set([...f.conv_ids, ...ids])] })
  }, [patch])
  const removeConvs = useCallback((id: string, ids: string[]) => {
    const f = state.find(x => x.id === id); if (!f) return Promise.resolve(null)
    return patch(id, { conv_ids: f.conv_ids.filter(c => !ids.includes(c)) })
  }, [patch])
  const remove = useCallback(async (id: string) => { set(state.filter(f => f.id !== id)); const r = await run(db().delete().eq('id', id)); if (r.error) reload() }, [reload])
  const move = useCallback(async (id: string, dir: -1 | 1) => {
    const i = state.findIndex(f => f.id === id), j = i + dir
    if (i < 0 || j < 0 || j >= state.length) return
    const next = [...state]; [next[i], next[j]] = [next[j]!, next[i]!]
    set(next.map((f, k) => ({ ...f, position: k })))
    await Promise.all(next.map((f, k) => run(db().update({ position: k }).eq('id', f.id))))
  }, [])
  return { folders, create, patch, addConvs, removeConvs, remove, move, reload }
}
