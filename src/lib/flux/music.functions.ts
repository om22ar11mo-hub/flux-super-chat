import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

export interface MusicTrack { id: string; name: string; artist: string; audio: string; image?: string }

type Itunes = { results?: { trackId?: number; trackName?: string; artistName?: string; previewUrl?: string; artworkUrl100?: string }[] }
type Deezer = { data?: { id?: number; title?: string; preview?: string; artist?: { name?: string }; album?: { cover_medium?: string } }[] }

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const ctl = new AbortController(); const h = setTimeout(() => ctl.abort(), 6000)
    const r = await fetch(url, { signal: ctl.signal }); clearTimeout(h)
    return r.ok ? await r.json() as T : null
  } catch { return null }
}

/** Song search for stories: iTunes Search first (Egypt store, no key), Deezer fills the gaps. Both give a 30-second preview. */
export const searchMusic = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }): Promise<MusicTrack[]> => {
    const q = encodeURIComponent(data.q)
    const [it, dz] = await Promise.all([
      getJson<Itunes>(`https://itunes.apple.com/search?term=${q}&media=music&entity=song&country=EG&limit=25`),
      getJson<Deezer>(`https://api.deezer.com/search?q=${q}&limit=25`),
    ])
    const out: MusicTrack[] = []; const seen = new Set<string>()
    const add = (id: string, name?: string, artist?: string, audio?: string, image?: string) => {
      if (!name || !audio) return
      const k = `${name}|${artist ?? ''}`.toLowerCase(); if (seen.has(k)) return; seen.add(k)
      out.push({ id, name, artist: artist ?? '', audio, ...(image ? { image } : {}) })
    }
    for (const x of it?.results ?? []) add(`i${x.trackId}`, x.trackName, x.artistName, x.previewUrl, x.artworkUrl100)
    for (const x of dz?.data ?? []) add(`d${x.id}`, x.title, x.artist?.name, x.preview, x.album?.cover_medium)
    return out.slice(0, 40)
  })
