// Minimal QR Code generator (byte mode, versions 1-10, ECC L/M/Q/H). No dependencies.
// Layout/encoding follows ISO/IEC 18004; mask choice uses the standard penalty rules.

export type Ecc = 'L' | 'M' | 'Q' | 'H'
const ECC_IDX: Record<Ecc, number> = { L: 0, M: 1, Q: 2, H: 3 }
const ECC_FORMAT: Record<Ecc, number> = { L: 1, M: 0, Q: 3, H: 2 }
// index 0 unused, then versions 1..10
const ECC_PER_BLOCK = [
  [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
]
const NUM_BLOCKS = [
  [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
]
const MAX_VERSION = 10

const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0

function rawModules(ver: number): number {
  let r = (16 * ver + 128) * ver + 64
  if (ver >= 2) { const n = Math.floor(ver / 7) + 2; r -= (25 * n - 10) * n - 55; if (ver >= 7) r -= 36 }
  return r
}
const dataCodewords = (ver: number, e: Ecc) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ECC_IDX[e]]![ver]! * NUM_BLOCKS[ECC_IDX[e]]![ver]!

function gfMul(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x }
  return z & 0xff
}
function rsDivisor(degree: number): number[] {
  const r = new Array<number>(degree).fill(0); r[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { r[j] = gfMul(r[j]!, root); if (j + 1 < degree) r[j]! ^= r[j + 1]! }
    root = gfMul(root, 2)
  }
  return r
}
function rsRemainder(data: number[], div: number[]): number[] {
  const r = new Array<number>(div.length).fill(0)
  for (const b of data) {
    const f = b ^ r.shift()!
    r.push(0)
    div.forEach((c, i) => { r[i]! ^= gfMul(c, f) })
  }
  return r
}

function addEccAndInterleave(data: number[], ver: number, e: Ecc): number[] {
  const nb = NUM_BLOCKS[ECC_IDX[e]]![ver]!, eccLen = ECC_PER_BLOCK[ECC_IDX[e]]![ver]!
  const raw = Math.floor(rawModules(ver) / 8)
  const shortCount = nb - (raw % nb), shortLen = Math.floor(raw / nb)
  const blocks: number[][] = []; const div = rsDivisor(eccLen)
  for (let i = 0, k = 0; i < nb; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < shortCount ? 0 : 1)); k += dat.length
    const ecc = rsRemainder(dat, div)
    if (i < shortCount) dat.push(0)
    blocks.push(dat.concat(ecc))
  }
  const out: number[] = []
  for (let i = 0; i < blocks[0]!.length; i++) blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= shortCount) out.push(b[i]!) })
  return out
}

function utf8(text: string): number[] { return Array.from(new TextEncoder().encode(text)) }

/** Returns the QR as a square matrix of booleans (true = dark module). Throws if the text does not fit in version 10. */
export function qrMatrix(text: string, ecc: Ecc = 'M'): boolean[][] {
  const bytes = utf8(text)
  let ver = 1
  for (;; ver++) {
    if (ver > MAX_VERSION) throw new Error('النص طويل على QR')
    const cap = dataCodewords(ver, ecc) * 8
    if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break
  }
  // bit stream
  const bits: number[] = []
  const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1) }
  put(0b0100, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8))
  const capBits = dataCodewords(ver, ecc) * 8
  put(0, Math.min(4, capBits - bits.length)); put(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  const all = addEccAndInterleave(data, ver, ecc)

  const size = ver * 4 + 17
  const mod: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const fn: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const setFn = (x: number, y: number, dark: boolean) => { mod[y]![x] = dark; fn[y]![x] = true }

  for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0) }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy
      if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4)
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4)
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2
    const pos = [6]; for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p)
    pos.forEach((py, i) => pos.forEach((px, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }))
  }
  const drawFormat = (mask: number) => {
    const d = (ECC_FORMAT[ecc] << 3) | mask
    let rem = d
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    const bits15 = ((d << 10) | rem) ^ 0x5412
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(bits15, i))
    setFn(8, 7, bit(bits15, 6)); setFn(8, 8, bit(bits15, 7)); setFn(7, 8, bit(bits15, 8))
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(bits15, i))
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(bits15, i))
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(bits15, i))
    setFn(8, size - 8, true)
  }
  drawFormat(0)
  if (ver >= 7) {
    let rem = ver
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const b = (ver << 12) | rem
    for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), c = Math.floor(i / 3); setFn(a, c, bit(b, i)); setFn(c, a, bit(b, i)) }
  }
  // codewords, zig-zag
  let k = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v
      if (!fn[y]![x] && k < all.length * 8) { mod[y]![x] = bit(all[k >>> 3]!, 7 - (k & 7)); k++ }
    }
  }
  const applyMask = (m: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let inv: boolean
      switch (m) {
        case 0: inv = (x + y) % 2 === 0; break
        case 1: inv = y % 2 === 0; break
        case 2: inv = x % 3 === 0; break
        case 3: inv = (x + y) % 3 === 0; break
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break
        case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break
        case 6: inv = ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0; break
        default: inv = ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0
      }
      if (inv && !fn[y]![x]) mod[y]![x] = !mod[y]![x]
    }
  }
  const penalty = (): number => {
    let p = 0
    const line = (get: (i: number) => boolean) => {
      let run = 1
      for (let i = 1; i < size; i++) { if (get(i) === get(i - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++ } else run = 1 }
      const s = Array.from({ length: size }, (_, i) => (get(i) ? 1 : 0)).join('')
      for (let i = 0; i + 11 <= size; i++) { const w = s.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') p += 40 }
    }
    for (let y = 0; y < size; y++) line(i => mod[y]![i]!)
    for (let x = 0; x < size; x++) line(i => mod[i]![x]!)
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = mod[y]![x]; if (c === mod[y]![x + 1] && c === mod[y + 1]![x] && c === mod[y + 1]![x + 1]) p += 3 }
    let dark = 0; for (const r of mod) for (const c of r) if (c) dark++
    p += (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10
    return p
  }
  let best = 0, bestP = Infinity
  for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(); if (p < bestP) { best = m; bestP = p } applyMask(m) }
  applyMask(best); drawFormat(best)
  return mod
}

/** SVG path data for the matrix (1 unit per module) plus the side length including a 4-module quiet zone. */
export function qrSvg(text: string, ecc: Ecc = 'M'): { d: string; size: number } {
  const m = qrMatrix(text, ecc), q = 4
  let d = ''
  m.forEach((row, y) => row.forEach((c, x) => { if (c) d += `M${x + q},${y + q}h1v1h-1z` }))
  return { d, size: m.length + q * 2 }
}
