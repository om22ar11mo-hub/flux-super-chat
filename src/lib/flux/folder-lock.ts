import { useSyncExternalStore } from 'react'
import { derive, deriveAnswer, newSalt, loadVault } from '@/lib/flux/vault'
import type { Folder } from '@/lib/flux/folders'

/** قفل المجلد: يا إما نفس باسورد الخزنة، يا إما باسورد جديد خاص بالمجلد (بسؤال أمان وتلميح لوحدهم). */
export type FolderLock =
  | { mode: 'vault' }
  | { mode: 'own'; salt: string; hash: string; iterations: number; q: string; aSalt: string; aHash: string; hint: string }

const ITER = 150000

export async function makeOwnLock(password: string, q: string, answer: string, hint: string): Promise<FolderLock> {
  const salt = newSalt(); const aSalt = newSalt()
  return { mode: 'own', salt, hash: await derive(password, salt, ITER), iterations: ITER, q, aSalt, aHash: await deriveAnswer(answer, aSalt, ITER), hint }
}

export async function checkFolderPassword(uid: string, lock: FolderLock, password: string): Promise<boolean> {
  if (lock.mode === 'own') return (await derive(password, lock.salt, lock.iterations)) === lock.hash
  const row = await loadVault(uid)
  return !!row && (await derive(password, row.salt, row.iterations)) === row.hash
}

export async function checkFolderAnswer(lock: FolderLock, answer: string): Promise<boolean> {
  return lock.mode === 'own' && (await deriveAnswer(answer, lock.aSalt, lock.iterations)) === lock.aHash
}

export async function resetOwnPassword(lock: FolderLock, newPassword: string): Promise<FolderLock> {
  if (lock.mode !== 'own') return lock
  const salt = newSalt()
  return { ...lock, salt, hash: await derive(newPassword, salt, ITER), iterations: ITER }
}

/** مفتاح البصمة: بصمة الخزنة للقفل بنفس الباسورد، وبصمة المجلد لوحده للباسورد الجديد. */
export const bioScope = (folderId: string, lock: FolderLock) => (lock.mode === 'vault' ? '' : `f:${folderId}`)

/* ---- المجلدات المفتوحة في الجلسة الحالية (بتتقفل لوحدها لما التطبيق يروح الخلفية أو بعد دقيقتين من غير لمس) ---- */
const IDLE_MS = 2 * 60 * 1000
let open = new Set<string>()
const ls = new Set<() => void>()
const emit = () => ls.forEach(f => f())
let idle: number | undefined
const arm = () => { window.clearTimeout(idle); if (open.size) idle = window.setTimeout(() => { open = new Set(); emit() }, IDLE_MS) }
let wired = false
function wire() {
  if (wired || typeof window === 'undefined') return
  wired = true
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && open.size) { open = new Set(); emit() } })
  window.addEventListener('pointerdown', () => { if (open.size) arm() }, { passive: true })
}
export const folderSession = {
  unlock(id: string) { wire(); open = new Set(open).add(id); emit(); arm() },
  lock(id: string) { const n = new Set(open); n.delete(id); open = n; emit() },
  has: (id: string) => open.has(id),
}
export function useUnlockedFolders() {
  return useSyncExternalStore(cb => { ls.add(cb); return () => { ls.delete(cb) } }, () => open, () => open)
}

/** كل المحادثات اللي جوه مجلدات مقفولة (ومش مفتوحة دلوقتي): دي بتختفي من أي مكان بره المجلد. */
export function lockedConvIds(folders: Folder[], unlocked: Set<string>): string[] {
  return [...new Set(folders.filter(f => f.lock && !unlocked.has(f.id)).flatMap(f => f.conv_ids))]
}
