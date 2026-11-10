import { supabase } from '@/integrations/supabase/client'

const cache = new Map<string, { url: string; at: number }>()

export async function signedUrl(bucket: string, path: string | null | undefined) {
  if (!path) return ''
    if (path.startsWith('https://') || path.startsWith('blob:') || path.startsWith('data:')) return path

  const key = `${bucket}/${path}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 50 * 60 * 1000) return hit.url
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
  const url = data?.signedUrl ?? ''
  if (url) cache.set(key, { url, at: Date.now() })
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
export async function uploadMedia(
  file: File,
  userId: string,
  conversationId?: string,
  bucket = 'attachments'
): Promise<string | null> {
  const safe = file.name.replace(/[^\w.\-]/g, '_').slice(-80) || 'file'
  const prefix = conversationId ? `${conversationId}/${userId}` : userId
  const path = `${prefix}/${crypto.randomUUID()}-${safe}`
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
  })
  if (error) {
    console.error('Storage upload error:', error)
    return null
  }
  return path
}

