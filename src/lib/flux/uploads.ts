import { useSyncExternalStore } from 'react'

/** Tiny global store for background uploads (stories, ...). The floating dock reads it, so progress stays visible while the person keeps chatting. */
export type UploadJob = { id: string; label: string; pct: number; state: 'run' | 'done' | 'fail'; note?: string }

let jobs: UploadJob[] = []
const subs = new Set<() => void>()
const emit = () => { jobs = [...jobs]; subs.forEach(f => f()) }

export function startUpload(label: string): string {
  const id = crypto.randomUUID()
  jobs = [...jobs, { id, label, pct: 0, state: 'run' }]; emit()
  return id
}
export function setUploadPct(id: string, pct: number) {
  const j = jobs.find(x => x.id === id); if (!j || j.state !== 'run') return
  j.pct = Math.max(j.pct, Math.min(99, Math.round(pct))); emit()
}
export function endUpload(id: string, ok: boolean, note?: string) {
  const j = jobs.find(x => x.id === id); if (!j) return
  j.state = ok ? 'done' : 'fail'; j.pct = ok ? 100 : j.pct; if (note) j.note = note; emit()
  window.setTimeout(() => { jobs = jobs.filter(x => x.id !== id); emit() }, ok ? 2200 : 6000)
}
export function useUploads(): UploadJob[] {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => jobs, () => jobs)
}
