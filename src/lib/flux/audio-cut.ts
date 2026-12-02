/** Cut [start, start+len] out of an audio file in the browser and return it as a small mono WAV (no waiting: it's decoded, not played). */
export type Decoded = { buf: AudioBuffer; peaks: number[] }

const AC = (): typeof AudioContext => window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext

export async function decodeAudio(data: ArrayBuffer, bars = 120): Promise<Decoded> {
  const ctx = new (AC())()
  try {
    const buf = await ctx.decodeAudioData(data.slice(0))
    const ch = buf.getChannelData(0); const step = Math.max(1, Math.floor(ch.length / bars)); const peaks: number[] = []
    for (let i = 0; i < bars; i++) { let m = 0; const a = i * step; for (let j = a; j < Math.min(ch.length, a + step); j += 8) m = Math.max(m, Math.abs(ch[j] ?? 0)); peaks.push(m) }
    const top = Math.max(0.01, ...peaks)
    return { buf, peaks: peaks.map(p => p / top) }
  } finally { void ctx.close().catch(() => undefined) }
}

export function cutToWav(buf: AudioBuffer, start: number, len: number): Blob {
  const rate = Math.min(buf.sampleRate, 32000)
  const n = Math.max(1, Math.floor(len * rate)); const out = new Int16Array(n)
  const ratio = buf.sampleRate / rate; const chs = buf.numberOfChannels
  const fade = Math.floor(rate * 0.04)
  for (let i = 0; i < n; i++) {
    const src = Math.floor((start * buf.sampleRate) + i * ratio); let v = 0
    for (let c = 0; c < chs; c++) v += buf.getChannelData(c)[src] ?? 0
    v /= chs
    const g = Math.min(1, i / fade, (n - i) / fade)
    out[i] = Math.max(-1, Math.min(1, v * g)) * 0x7fff
  }
  const head = new ArrayBuffer(44); const dv = new DataView(head)
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true)
  return new Blob([head, out.buffer], { type: 'audio/wav' })
}
