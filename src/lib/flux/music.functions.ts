import { createServerFn } from '@tanstack/react-start'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'
import { z } from 'zod'

export interface MusicTrack { id: string; name: string; artist: string; audio: string; image?: string }
export interface MusicArtist { id: string; name: string; image?: string }
export interface MusicResult { tracks: MusicTrack[]; artists: MusicArtist[] }

type Itunes = { results?: { trackId?: number; trackName?: string; artistName?: string; previewUrl?: string; artworkUrl100?: string }[] }
type DzTrack = { id?: number; title?: string; preview?: string; artist?: { name?: string }; album?: { cover_medium?: string } }
type Deezer = { data?: DzTrack[] }
type DzArtists = { data?: { id?: number; name?: string; picture_medium?: string }[] }

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const ctl = new AbortController(); const h = setTimeout(() => ctl.abort(), 7000)
    const r = await fetch(url, { signal: ctl.signal }); clearTimeout(h)
    return r.ok ? await r.json() as T : null
  } catch { return null }
}

function collect(out: MusicTrack[], seen: Set<string>, id: string, name?: string, artist?: string, audio?: string, image?: string) {
  if (!name || !audio) return
  const k = `${name}|${artist ?? ''}`.toLowerCase(); if (seen.has(k)) return; seen.add(k)
  out.push({ id, name, artist: artist ?? '', audio, ...(image ? { image } : {}) })
}

/** Song search for stories. Deezer artists first (so "مسلم" can be the exact singer you mean), then tracks from Deezer + iTunes (Egypt store). */
export const searchMusic = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }): Promise<MusicResult> => {
    const q = encodeURIComponent(data.q)
    const [it, dz, ar] = await Promise.all([
      getJson<Itunes>(`https://itunes.apple.com/search?term=${q}&media=music&entity=song&country=EG&limit=50`),
      getJson<Deezer>(`https://api.deezer.com/search?q=${q}&limit=50`),
      getJson<DzArtists>(`https://api.deezer.com/search/artist?q=${q}&limit=8`),
    ])
    const tracks: MusicTrack[] = []; const seen = new Set<string>()
    for (const x of dz?.data ?? []) collect(tracks, seen, `d${x.id}`, x.title, x.artist?.name, x.preview, x.album?.cover_medium)
    for (const x of it?.results ?? []) collect(tracks, seen, `i${x.trackId}`, x.trackName, x.artistName, x.previewUrl, x.artworkUrl100)
    const artists: MusicArtist[] = (ar?.data ?? []).filter(a => a.id && a.name).map(a => ({ id: String(a.id), name: a.name!, ...(a.picture_medium ? { image: a.picture_medium } : {}) }))
    return { tracks: tracks.slice(0, 60), artists }
  })

/** All the popular songs of ONE artist (so you see his songs, not another singer with the same name). */
export const artistTracks = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().regex(/^\d{1,12}$/) }).parse(d))
  .handler(async ({ data }): Promise<MusicTrack[]> => {
    const r = await getJson<Deezer>(`https://api.deezer.com/artist/${data.id}/top?limit=60`)
    const out: MusicTrack[] = []; const seen = new Set<string>()
    for (const x of r?.data ?? []) collect(out, seen, `d${x.id}`, x.title, x.artist?.name, x.preview, x.album?.cover_medium)
    return out
  })

const HOSTS = [/(^|\.)dzcdn\.net$/, /(^|\.)mzstatic\.com$/, /(^|\.)itunes\.apple\.com$/, /(^|\.)jamendo\.com$/]

/** Our own copy of a preview's bytes (the audio hosts don't allow the browser to read them directly), so the part you pick can be cut out. */
export const fetchPreviewAudio = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ url: z.string().url().max(600) }).parse(d))
  .handler(async ({ data }): Promise<{ b64: string; type: string }> => {
    const u = new URL(data.url)
    if (u.protocol !== 'https:' || !HOSTS.some(h => h.test(u.hostname))) throw new Error('مصدر غير مسموح')
    const r = await fetch(u); if (!r.ok) throw new Error('تعذر تحميل المقطع')
    const buf = new Uint8Array(await r.arrayBuffer())
    if (buf.length > 6 * 1024 * 1024) throw new Error('المقطع كبير')
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return { b64: btoa(s), type: r.headers.get('content-type') ?? 'audio/mpeg' }
  })
