/** Trim / compress a video fully in the browser by re-recording [start, end] with MediaRecorder.
 *  It plays the clip while recording, so it takes as long as the clip itself. Output is WebM (or MP4 on Safari). */
const waitFor = (el: HTMLVideoElement, ev: string) => new Promise<void>((res, rej) => {
  const ok = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', bad); res() }
  const bad = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', bad); rej(new Error('تعذر قراءة الفيديو')) }
  el.addEventListener(ev, ok); el.addEventListener('error', bad)
})


/** Videos recorded or trimmed in the browser (WebM) often report an endless length (Infinity), which broke the trim strip and showed "Infinity:NaN".
 *  Jumping far past the end makes the browser learn the real length. */
export async function realDuration(v: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(v.duration) && v.duration > 0) return v.duration
  await new Promise<void>(res => {
    let done = false
    const fin = () => { if (done) return; done = true; v.removeEventListener('timeupdate', fin); v.removeEventListener('seeked', fin); res() }
    v.addEventListener('timeupdate', fin); v.addEventListener('seeked', fin)
    window.setTimeout(fin, 4000)
    try { v.currentTime = 1e7 } catch { fin() }
  })
  const d = Number.isFinite(v.duration) ? v.duration : 0
  try { v.currentTime = 0 } catch { /* ignore */ }
  return d
}
/** Reads the length of a video element, fixing an endless one. */
export function fixDur(v: HTMLVideoElement, set: (d: number) => void): void {
  const d = v.duration
  if (Number.isFinite(d)) { set(d || 0); return }
  void realDuration(v).then(x => set(x))
}

/** The sound of a video as a recordable track that is NOT sent to the speakers (so cutting / saving edits is silent and never plays over the preview). */
export function silentAudio(v: HTMLVideoElement): { tracks: MediaStreamTrack[]; close: () => void } {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AC()
  const dest = ctx.createMediaStreamDestination()
  ctx.createMediaElementSource(v).connect(dest)
  void ctx.resume().catch(() => undefined)
  return { tracks: dest.stream.getAudioTracks(), close: () => { void ctx.close().catch(() => undefined) } }
}

export async function trimVideo(file: File, start: number, end: number, onProgress?: (p: number) => void): Promise<File> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.src = url; v.playsInline = true; v.preload = 'auto'
  let sil: ReturnType<typeof silentAudio> | null = null
  try {
    await waitFor(v, 'loadedmetadata')
    const cap = v as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }
    const vs = cap.captureStream?.() ?? cap.mozCaptureStream?.()
    if (!vs || typeof MediaRecorder === 'undefined') throw new Error('المتصفح ده مش بيدعم قص الفيديو')
    sil = silentAudio(v) // the sound is recorded but not played out loud
    const stream = new MediaStream([...vs.getVideoTracks(), ...sil.tracks])
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2_000_000 } : { videoBitsPerSecond: 2_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise<void>(res => { rec.onstop = () => res() })

    const seeked = waitFor(v, 'seeked'); v.currentTime = start; await seeked
    rec.start(500)
    await v.play()
    await new Promise<void>(res => {
      const tick = () => {
        onProgress?.(Math.min(1, Math.max(0, (v.currentTime - start) / Math.max(0.1, end - start))))
        if (v.currentTime >= end || v.ended) { v.removeEventListener('timeupdate', tick); v.removeEventListener('ended', tick); res() }
      }
      v.addEventListener('timeupdate', tick); v.addEventListener('ended', tick)
    })
    v.pause(); rec.stop(); await stopped
    stream.getTracks().forEach(t => t.stop())

    const type = (rec.mimeType || mime || 'video/webm').split(';')[0] ?? 'video/webm'
    const base = file.name.replace(/\.[^.]+$/, '') || 'video'
    return new File(chunks, `${base}-trim.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type })
  } finally { sil?.close(); URL.revokeObjectURL(url) }
}

/** Take only the SOUND of [start, end] of a video (used for sticker sounds). The clip is played silently into a recorder, so it takes as long as the clip. */
export async function extractAudio(file: File, start: number, end: number, onProgress?: (p: number) => void): Promise<Blob> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.src = url; v.playsInline = true; v.preload = 'auto'
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AC()
  try {
    await waitFor(v, 'loadedmetadata')
    if (typeof MediaRecorder === 'undefined') throw new Error('المتصفح ده مش بيدعم استخراج الصوت')
    const dest = ctx.createMediaStreamDestination()
    ctx.createMediaElementSource(v).connect(dest) // not connected to the speakers: silent
    await ctx.resume()
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise<void>(res => { rec.onstop = () => res() })
    const seeked = waitFor(v, 'seeked'); v.currentTime = start; await seeked
    rec.start(300)
    await v.play()
    await new Promise<void>(res => {
      const tick = () => {
        onProgress?.(Math.min(1, Math.max(0, (v.currentTime - start) / Math.max(0.1, end - start))))
        if (v.currentTime >= end || v.ended) { v.removeEventListener('timeupdate', tick); v.removeEventListener('ended', tick); res() }
      }
      v.addEventListener('timeupdate', tick); v.addEventListener('ended', tick)
    })
    v.pause(); rec.stop(); await stopped
    const blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] ?? 'audio/webm' })
    if (blob.size < 500) throw new Error('الفيديو ده مفيهوش صوت')
    return blob
  } finally { URL.revokeObjectURL(url); void ctx.close().catch(() => undefined) }
}
