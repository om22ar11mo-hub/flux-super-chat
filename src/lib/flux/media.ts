import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

/**
 * Stable signed-URL cache.
 * - same path => same URL for the whole session (browser keeps the image cached, no re-download)
 * - concurrent requests for one path share one promise (no flicker from two different URLs)
 * - URLs are valid 24h and re-used for 23h
 */
const TTL = 24 * 3600
const REUSE_MS = 23 * 3600 * 1000
const cache = new Map<string, { url: string; at: number }>()
const inflight = new Map<string, Promise<string>>()

const isDirect = (p: string) => p.startsWith('https://') || p.startsWith('http://') || p.startsWith('blob:') || p.startsWith('data:')

export function peekSigned(bucket: string, path: string | null | undefined): string {
  if (!path) return ''
  if (isDirect(path)) return path
  const hit = cache.get(`${bucket}/${path}`)
  return hit && Date.now() - hit.at < REUSE_MS ? hit.url : ''
}

export async function signedUrl(bucket: string, path: string | null | undefined): Promise<string> {
  if (!path) return ''
  if (isDirect(path)) return path
  const key = `${bucket}/${path}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < REUSE_MS) return hit.url
  const pending = inflight.get(key)
  if (pending) return pending
  const p = (async () => {
    try {
      const { data } = await supabase.storage.from(bucket).createSignedUrl(path, TTL)
      const url = data?.signedUrl ?? ''
      if (url) cache.set(key, { url, at: Date.now() })
      return url
    } finally { inflight.delete(key) }
  })()
  inflight.set(key, p)
  return p
}

/** React hook: returns the URL immediately if cached (no placeholder flash), otherwise resolves it once. */
export function useSignedUrl(bucket: string, path: string | null | undefined, preferLocal?: string | null) {
  const [url, setUrl] = useState(() => preferLocal || peekSigned(bucket, path))
  useEffect(() => {
    if (preferLocal) { setUrl(preferLocal); return }
    const now = peekSigned(bucket, path)
    if (now) { setUrl(now); return }
    let alive = true
    void signedUrl(bucket, path).then(u => { if (alive) setUrl(u) })
    return () => { alive = false }
  }, [bucket, path, preferLocal])
  return url
}

export function mediaKind(file: File): 'image' | 'video' | 'voice' | 'file' {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'voice'
  return 'file'
}

export function timeLabel(iso: string) {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return 'أمس'
  return d.toLocaleDateString('ar', { day: 'numeric', month: 'short' })
}

/** "منذ ساعتين" style label, used by stories. */
export function agoLabel(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'الآن'
  if (s < 3600) return `منذ ${Math.floor(s / 60)} د`
  if (s < 86400) return `منذ ${Math.floor(s / 3600)} س`
  return 'أمس'
}

/** Shrinks big photos before upload (max 1600px, WebP): faster to send, open and store. GIF/SVG and small files stay as they are. */
export async function compressImage(file: File, maxSide = 1600): Promise<File> {
  try {
    if (!file.type.startsWith('image/') || /gif|svg/.test(file.type) || file.size < 350 * 1024) return file
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k))
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close?.()
    const blob: Blob | null = await new Promise(res => c.toBlob(b => res(b), 'image/webp', 0.82))
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' })
  } catch { return file }
}

/** Upload with real progress (XHR to a signed upload URL). Returns false when it could not be done this way, so the caller falls back. */
async function uploadWithProgress(bucket: string, path: string, file: File, onProgress: (pct: number) => void): Promise<boolean> {
  try {
    const signed = await supabase.storage.from(bucket).createSignedUploadUrl(path)
    if (signed.error || !signed.data?.signedUrl) return false
    return await new Promise<boolean>(resolve => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', signed.data.signedUrl)
      xhr.upload.onprogress = e => { if (e.lengthComputable && e.total > 0) onProgress((e.loaded / e.total) * 100) }
      xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
      xhr.onerror = () => resolve(false)
      xhr.onabort = () => resolve(false)
      const body = new FormData()
      body.append('cacheControl', '31536000')
      body.append('', file)
      xhr.send(body)
    })
  } catch { return false }
}

export async function uploadMedia(
  fileIn: File,
  userId: string,
  conversationId?: string,
  bucket = 'attachments',
  onProgress?: (pct: number) => void
): Promise<{ path: string | null; error?: string }> {
  const file = await compressImage(fileIn, bucket === 'avatars' ? 512 : 1600)
  const safe = file.name.replace(/[^\w.\-]/g, '_').slice(-80) || 'file'
  const prefix = conversationId ? `${conversationId}/${userId}` : userId
  if (onProgress) {
    const p1 = `${prefix}/${crypto.randomUUID()}-${safe}`
    if (await uploadWithProgress(bucket, p1, file, onProgress)) { onProgress(100); return { path: p1 } }
  }
  const path = `${prefix}/${crypto.randomUUID()}-${safe}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    cacheControl: '31536000',
  })
  if (error) {
    console.error('Storage upload error:', error)
    return { path: null, error: error.message }
  }
  return { path }
}
