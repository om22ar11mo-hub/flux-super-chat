/** Animated stickers: a short video clip (max 8 s) cropped to a square, with optional text on top,
 *  recorded in the browser as a small looping WebM (MP4 on Safari). No server needed. */
export const SIZE = 512
export const OUT = 384
export const MAX_ANIM = 8

export type AnimPaint = {
  zoom: number; off: { x: number; y: number }
  text: string; fontCss: string; color: string; tsize: number; outline: boolean; tpos: { x: number; y: number }
}

/** Draw one frame (logical 512×512 space). */
export function paintFrame(ctx: CanvasRenderingContext2D, src: HTMLVideoElement, p: AnimPaint) {
  ctx.clearRect(0, 0, SIZE, SIZE)
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, SIZE, SIZE)
  const vw = src.videoWidth || SIZE; const vh = src.videoHeight || SIZE
  const sc = Math.max(SIZE / vw, SIZE / vh) * p.zoom
  const w = vw * sc; const h = vh * sc
  try { ctx.drawImage(src, (SIZE - w) / 2 + p.off.x, (SIZE - h) / 2 + p.off.y, w, h) } catch { /* frame not ready yet */ }
  const t = p.text.trim().slice(0, 40)
  if (t) {
    ctx.save()
    ctx.font = `bold ${p.tsize}px ${p.fontCss}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
    if (p.outline) {
      const hex = p.color.replace('#', ''); const lum = (parseInt(hex.slice(0, 2), 16) * 299 + parseInt(hex.slice(2, 4), 16) * 587 + parseInt(hex.slice(4, 6), 16) * 114) / 1000
      ctx.lineWidth = Math.max(4, p.tsize / 5); ctx.strokeStyle = lum > 140 ? '#000' : '#fff'; ctx.strokeText(t, p.tpos.x, p.tpos.y, SIZE - 16)
    }
    ctx.fillStyle = p.color; ctx.fillText(t, p.tpos.x, p.tpos.y, SIZE - 16)
    ctx.restore()
  }
}

const meta = (v: HTMLVideoElement) => new Promise<void>((res, rej) => {
  if (v.readyState >= 1) { res(); return }
  v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error('تعذر قراءة الفيديو'))
})

/** Record [a, b] of the video, with the crop / zoom / text of `p`, into a small silent looping clip. */
export async function recordAnimSticker(file: File, a: number, b: number, p: AnimPaint, onProgress?: (x: number) => void): Promise<File> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.src = url; v.muted = true; v.playsInline = true; v.preload = 'auto'
  try {
    await meta(v)
    const c = document.createElement('canvas'); c.width = OUT; c.height = OUT
    const ctx = c.getContext('2d'); if (!ctx) throw new Error('تعذر تجهيز الملصق')
    const cap = c as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }
    if (!cap.captureStream || typeof MediaRecorder === 'undefined') throw new Error('المتصفح ده مش بيدعم الملصق المتحرك')
    const stream = cap.captureStream(30)
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise<void>(res => { rec.onstop = () => res() })

    await new Promise<void>(res => { v.onseeked = () => res(); v.currentTime = a })
    rec.start(250)
    await v.play()
    await new Promise<void>(res => {
      let raf = 0
      const tick = () => {
        ctx.setTransform(OUT / SIZE, 0, 0, OUT / SIZE, 0, 0)
        paintFrame(ctx, v, p)
        onProgress?.(Math.min(1, Math.max(0, (v.currentTime - a) / Math.max(0.1, b - a))))
        if (v.currentTime >= b || v.ended) { cancelAnimationFrame(raf); res(); return }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })
    v.pause(); rec.stop(); await stopped
    stream.getTracks().forEach(t => t.stop())
    const type = (rec.mimeType || mime || 'video/webm').split(';')[0] ?? 'video/webm'
    const out = new File(chunks, `sticker.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type })
    if (out.size < 1500) throw new Error('الملصق طلع فاضي، جرّب فيديو تاني')
    return out
  } finally { URL.revokeObjectURL(url) }
}
