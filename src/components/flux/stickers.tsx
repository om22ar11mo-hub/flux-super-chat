import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as RPointerEvent } from 'react'
import { ImagePlus, Loader2, Plus, Trash2, Star, Pencil, Bookmark, Volume2, Camera, Film, Type as TypeIcon } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { useSignedUrl } from '@/lib/flux/media'
import { Sheet } from './overlays'
import { stickerAuthor, stickerAuthorRaw, stickerAudio, animShapeOfPath, animShapeOf, animRadius, type AnimShape } from './msg-extras'
import { FxAnimSticker, FxVideoInline } from './video-player'
import { AnimStickerSheet } from './sticker-anim'
import { StickerSoundPicker, sndExt, type StickerSnd } from './sticker-sound'

// user_stickers is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

const split = (s: string) => s.split(' ').filter(Boolean)
const CATS: { id: string; icon: string; name: string; list: string[] }[] = [
  { id: 'smileys', icon: '😀', name: 'وجوه', list: split('😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖') },
  { id: 'people', icon: '👋', name: 'أشخاص', list: split('👋 🤚 🖐 ✋ 🖖 👌 🤌 🤏 ✌ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🦾 👀 👁 👅 👄 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🙇 🤦 🤷 💃 🕺 🚶 🏃') },
  { id: 'animals', icon: '🐶', name: 'حيوانات وطبيعة', list: split('🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🐢 🐍 🐙 🦑 🦀 🐠 🐟 🐬 🐳 🐋 🦈 🌹 🌸 🌺 🌻 🌼 🌷 🌱 🌲 🌳 🌴 🌵 🍀 🍁') },
  { id: 'food', icon: '🍔', name: 'أكل وشرب', list: split('🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶 🥒 🥦 🍄 🥜 🍞 🥐 🥖 🧀 🍗 🍖 🌭 🍔 🍟 🍕 🌮 🌯 🥗 🍝 🍜 🍣 🍤 🍦 🍩 🍪 🎂 🍰 🍫 🍬 🍭 🍿 ☕ 🍵 🥤 🍺 🍷') },
  { id: 'travel', icon: '✈️', name: 'سفر وأماكن', list: split('🚗 🚕 🚙 🚌 🚎 🏎 🚓 🚑 🚒 🚚 🚜 🛵 🏍 🚲 ✈ 🚀 🛸 🚁 ⛵ 🚤 🚢 🚂 🏠 🏡 🏢 🏥 🏦 🏨 🏫 🏰 🕌 🕋 ⛪ 🗼 🗽 🌉 🌍 🌎 🌏 🏝 🏜 🏔 ⛰ 🌋 🏖') },
  { id: 'activities', icon: '⚽', name: 'أنشطة', list: split('⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥊 🥋 ⛳ 🏹 🎣 🎮 🕹 🎲 🎯 🎳 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🏆 🥇 🥈 🥉 🏅 🎖 🎉 🎊 🎁 🎈') },
  { id: 'objects', icon: '💡', name: 'أشياء', list: split('⌚ 📱 💻 ⌨ 🖥 🖨 📷 📹 🎥 📞 ☎ 📺 📻 ⏰ 💡 🔦 🔋 🔌 💰 💳 💎 🔧 🔨 🔑 🗝 🚪 🛏 🧸 📦 ✉ 📧 📚 📖 📝 ✏ 🖊 📌 📎 ✂ 🔒 🔓 🔔 🔕') },
  { id: 'symbols', icon: '❤️', name: 'رموز', list: split('❤ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 💬 💭 💤 ✨ ⭐ 🌟 ⚡ 🔥 ☀ 🌙 🌈 ☁ ❄ ✅ ❌ ❓ ❗ ⚠ ♻ ➕ ➖ ➗ ✖ ☑ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪') },
  { id: 'flags', icon: '🏳️', name: 'أعلام', list: split('🇪🇬 🇸🇦 🇦🇪 🇶🇦 🇰🇼 🇧🇭 🇴🇲 🇯🇴 🇱🇧 🇸🇾 🇮🇶 🇵🇸 🇾🇪 🇱🇾 🇸🇩 🇹🇳 🇩🇿 🇲🇦 🇲🇷 🇸🇴 🇹🇷 🇮🇷 🇺🇸 🇬🇧 🇫🇷 🇩🇪 🇮🇹 🇪🇸 🇧🇷 🇦🇷 🇯🇵 🇰🇷 🇨🇳 🇮🇳 🇷🇺 🏁 🚩 🏴') },
]

type SRow = { id: string; path: string; author?: string | null; favorite?: boolean | null; audio_path?: string | null }

/** Upload a finished sticker image and register it in the user's collection. Returns an error text or null. */
export async function storeSticker(userId: string, out: Blob, author: string | null, favorite = false, snd: StickerSnd | null = null, animShape: AnimShape | null = null): Promise<string | null> {
  const isVid = out.type.startsWith('video/')
  const ext = isVid ? (out.type.includes('mp4') ? 'mp4' : 'webm') : out.type === 'image/webp' ? 'webp' : out.type === 'image/jpeg' ? 'jpg' : 'png'
  const path = `${userId}/${crypto.randomUUID()}${isVid ? `.anim-${animShape ?? 'round'}` : ''}.${ext}`
  const up = await supabase.storage.from('stickers').upload(path, out, { contentType: out.type })
  if (up.error) return `فشل الرفع: ${up.error.message}`
  let audio_path: string | null = null
  if (snd) {
    audio_path = `${userId}/${crypto.randomUUID()}.snd.${sndExt(snd.blob.type)}`
    const ua = await supabase.storage.from('stickers').upload(audio_path, snd.blob, { contentType: snd.blob.type || 'audio/webm' })
    if (ua.error) { await supabase.storage.from('stickers').remove([path]); return `فشل رفع الصوت: ${ua.error.message}` }
  }
  let r = await db.from('user_stickers').insert({ path, author, favorite, ...(audio_path ? { audio_path } : {}) })
  if (r.error && audio_path) { await supabase.storage.from('stickers').remove([path, audio_path]); return 'شغّل ملف SQL الجديد (v13) عشان صوت الاستيكر يشتغل' }
  if (r.error) r = await db.from('user_stickers').insert({ path }) // older table without author/favorite columns
  if (r.error) { await supabase.storage.from('stickers').remove([path]); return `تعذر حفظ الملصق: ${r.error.message}` }
  return null
}

function StickerThumb({ s, onClick, onDelete, onFav }: { s: SRow; onClick: () => void; onDelete: () => void; onFav: () => void }) {
  const url = useSignedUrl('stickers', s.path)
  const round: CSSProperties = { position: 'absolute', width: 22, height: 22, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }
  return <div style={{ position: 'relative' }}>
    <button type="button" aria-label="ملصق" onClick={onClick} style={{ width: 72, height: 72, background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
      {url ? (animShapeOfPath(s.path) ? <FxAnimSticker url={url} radius={animRadius(animShapeOfPath(s.path)!)} /> : <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />) : <Loader2 size={18} className="spin" />}
    </button>
    {s.audio_path && <span aria-label="فيه صوت" style={{ position: 'absolute', bottom: 0, insetInlineEnd: 0, width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,0,0,.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}><Volume2 size={11} /></span>}
    <button type="button" aria-label="حذف" onClick={onDelete} style={{ ...round, top: -4, insetInlineEnd: -4 }}><Trash2 size={11} /></button>
    <button type="button" aria-label="مفضلة" onClick={onFav} style={{ ...round, top: -4, insetInlineStart: -4, color: s.favorite ? '#ffd400' : '#fff' }}><Star size={12} fill={s.favorite ? '#ffd400' : 'none'} /></button>
  </div>
}

/** Emoji panel with categories + stickers tab (create from a photo, like WhatsApp). */
export function EmojiStickerPanel({ userId, onEmoji, onSticker }: { userId: string; onEmoji: (e: string) => void; onSticker: (path: string, author: string | null, audioPath?: string | null) => void }) {
  const [tab, setTab] = useState<'emoji' | 'stickers'>('emoji')
  const [cat, setCat] = useState('smileys')
  const [mine, setMine] = useState<SRow[]>([])
  const [onlyFav, setOnlyFav] = useState(false)
  const [maker, setMaker] = useState(false)

  const load = useCallback(async () => {
    let r = await db.from('user_stickers').select('id,path,author,favorite,audio_path').order('created_at', { ascending: false }).limit(200)
    if (r.error) r = await db.from('user_stickers').select('id,path,author,favorite').order('created_at', { ascending: false }).limit(200)
    if (r.error) r = await db.from('user_stickers').select('id,path').order('created_at', { ascending: false }).limit(200)
    setMine((r.data ?? []) as SRow[])
  }, [])
  useEffect(() => { if (tab === 'stickers') void load() }, [tab, load])

  async function del(s: SRow) {
    if (!window.confirm('تمسح الملصق ده؟')) return
    await supabase.storage.from('stickers').remove([s.path])
    await db.from('user_stickers').delete().eq('id', s.id)
    void load()
  }
  async function fav(s: SRow) {
    const r = await db.from('user_stickers').update({ favorite: !s.favorite }).eq('id', s.id)
    if (r.error) toast.error(`تعذر التعديل: ${r.error.message}`)
    else setMine(l => l.map(x => x.id === s.id ? { ...x, favorite: !s.favorite } : x))
  }

  const shown = onlyFav ? mine.filter(s => s.favorite) : mine
  const list = CATS.find(c => c.id === cat)?.list ?? []
  const on = (v: boolean): CSSProperties | undefined => v ? { outline: '2px solid currentColor' } : undefined
  return <div className="fx-emoji-panel" dir="rtl" style={{ maxHeight: 300, overflowY: 'auto', padding: 8 }}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
      <button type="button" className="fx-chip" aria-pressed={tab === 'emoji'} style={on(tab === 'emoji')} onClick={() => setTab('emoji')}>😀 إيموجي</button>
      <button type="button" className="fx-chip" aria-pressed={tab === 'stickers'} style={on(tab === 'stickers')} onClick={() => setTab('stickers')}>🏷️ ملصقات</button>
    </div>
    {tab === 'emoji' && <>
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 6 }}>
        {CATS.map(c => <button type="button" key={c.id} title={c.name} aria-label={c.name} onClick={() => setCat(c.id)}
          style={{ fontSize: 22, background: cat === c.id ? 'rgba(127,127,127,.3)' : 'none', border: 0, borderRadius: 10, padding: '4px 8px', cursor: 'pointer', flexShrink: 0 }}>{c.icon}</button>)}
      </div>
      <small style={{ opacity: .7 }}>{CATS.find(c => c.id === cat)?.name}</small>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
        {list.map((e, i) => <button type="button" key={i} onClick={() => onEmoji(e)} style={{ fontSize: 26, background: 'none', border: 0, cursor: 'pointer', padding: 4 }}>{e}</button>)}
      </div>
    </>}
    {tab === 'stickers' && <>
      <div style={{ display: 'flex', gap: 6, margin: '4px 0 8px' }}>
        <button type="button" className="fx-chip" style={{ flex: 1, justifyContent: 'center' }} onClick={() => setMaker(true)}><Plus size={15} /> إنشاء ملصق</button>
        <button type="button" className="fx-chip" aria-pressed={onlyFav} style={on(onlyFav)} onClick={() => setOnlyFav(v => !v)}>⭐ المفضلة</button>
      </div>
      {shown.length === 0 && <p className="fx-vault-text">{onlyFav ? 'مفيش ملصقات في المفضلة لسه.' : 'لسه معندكش ملصقات. اضغط «إنشاء ملصق» وجرّب.'}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {shown.map(s => <StickerThumb key={s.id} s={s} onClick={() => onSticker(s.path, s.author ?? null, s.audio_path ?? null)} onDelete={() => void del(s)} onFav={() => void fav(s)} />)}
      </div>
    </>}
    {maker && <StickerMaker userId={userId} onClose={() => setMaker(false)} onSaved={() => { setMaker(false); void load() }} />}
  </div>
}

/** Sheet shown when tapping a sticker inside a chat (WhatsApp-style). */
export function StickerActionSheet({ path, body, mine, userId, onClose, onEdit }: { path: string; body: string; mine: boolean; userId: string; onClose: () => void; onEdit: (file: File, author: string) => void }) {
  const url = useSignedUrl('attachments', path)
  const [busy, setBusy] = useState(false)
  const author = stickerAuthor(body)
  const animShape = animShapeOf(body, path)

  async function fetchBlob(): Promise<Blob | null> {
    const dl = await supabase.storage.from('attachments').download(path)
    if (dl.error || !dl.data) { toast.error('تعذر تحميل الملصق'); return null }
    return dl.data
  }
  async function saveMine(favorite: boolean) {
    if (busy) return; setBusy(true)
    try {
      const b = await fetchBlob(); if (!b) return
      // a sticker that came with a sound is saved WITH that sound (copied from the chat's files to this person's own sticker files)
      let snd: StickerSnd | null = null
      const ap = stickerAudio(body)
      if (ap) {
        const ad = await supabase.storage.from('attachments').download(ap)
        if (ad.error || !ad.data) { toast.error('تعذر تحميل صوت الملصق، اتحفظ بدون صوت'); } else snd = { blob: ad.data, secs: 0 }
      }
      const err = await storeSticker(userId, b, stickerAuthorRaw(body) || null, favorite, snd, animShape)
      if (err) { toast.error(err); return }
      toast.success(favorite ? 'اتحفظ في المفضلة ⭐' : 'اتحفظ في ملصقاتك'); onClose()
    } finally { setBusy(false) }
  }
  async function edit() {
    if (busy) return; setBusy(true)
    try {
      const b = await fetchBlob(); if (!b) return
      onEdit(new File([b], 'sticker.webp', { type: b.type || 'image/webp' }), stickerAuthorRaw(body))
    } finally { setBusy(false) }
  }

  return <Sheet title="ملصق" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <div style={{ width: 200, height: 200, background: 'repeating-conic-gradient(rgba(127,127,127,.25) 0% 25%, transparent 0% 50%) 50% / 16px 16px', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {url ? (animShape ? <FxAnimSticker url={url} radius={animRadius(animShape)} /> : <img src={url} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />) : <Loader2 className="spin" />}
      </div>
      <small style={{ opacity: .75 }}>معمول بواسطة: <b>{author}</b></small>
      {mine
        ? (animShape ? null : <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void edit()}><Pencil size={16} /> تعديل</button>)
        : <>
          <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void saveMine(true)}><Star size={16} /> حفظ في المفضلة</button>
          <button type="button" className="fx-chip" style={{ width: '100%', justifyContent: 'center' }} disabled={busy} onClick={() => void saveMine(false)}><Bookmark size={15} /> حفظ في ملصقاتي</button>
        </>}
    </div>
  </Sheet>
}

const SIZE = 512
type Shape = 'round' | 'square' | 'circle' | 'heart' | 'star' | 'free' | 'none'
const SHAPES: { id: Shape; name: string }[] = [
  { id: 'round', name: 'مربع مدوّر' }, { id: 'square', name: 'مربع' }, { id: 'circle', name: 'دايرة' },
  { id: 'heart', name: 'قلب ❤' }, { id: 'star', name: 'نجمة ★' }, { id: 'free', name: '✂ قص حر' }, { id: 'none', name: 'الصورة كاملة' },
]
const FONTS: { id: string; name: string; css: string }[] = [
  { id: 'sans', name: 'عادي', css: 'system-ui, "Segoe UI", Tahoma, sans-serif' },
  { id: 'naskh', name: 'نسخ', css: '"Noto Naskh Arabic", "Amiri", "Traditional Arabic", serif' },
  { id: 'kufi', name: 'كوفي', css: '"Noto Kufi Arabic", "Cairo", "Tajawal", Tahoma, sans-serif' },
  { id: 'hand', name: 'يد', css: '"Segoe Script", "Comic Sans MS", "Chalkboard SE", cursive' },
  { id: 'impact', name: 'عريض', css: 'Impact, "Arial Black", sans-serif' },
  { id: 'mono', name: 'آلة كاتبة', css: '"Courier New", monospace' },
]
const COLORS = ['#ffffff', '#000000', '#ffd400', '#ff3b30', '#ff9500', '#34c759', '#0a84ff', '#ff2d92', '#af52de']
type Pt = { x: number; y: number }
const AUTHOR_KEY = 'flux-sticker-author'

function tracePath(ctx: CanvasRenderingContext2D, shape: Shape, free: Pt[]) {
  const S = SIZE
  ctx.beginPath()
  if (shape === 'round') ctx.roundRect(0, 0, S, S, 56)
  else if (shape === 'square') ctx.rect(0, 0, S, S)
  else if (shape === 'circle') ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2)
  else if (shape === 'heart') {
    ctx.moveTo(256, 490); ctx.bezierCurveTo(-30, 290, 30, 30, 190, 45); ctx.bezierCurveTo(230, 50, 250, 85, 256, 120)
    ctx.bezierCurveTo(262, 85, 282, 50, 322, 45); ctx.bezierCurveTo(482, 30, 542, 290, 256, 490)
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 115 : 256; const a = -Math.PI / 2 + i * Math.PI / 5
      const x = 256 + r * Math.cos(a); const y = 266 + r * Math.sin(a)
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y)
    }
  } else if (shape === 'free' && free.length > 2) {
    const m = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    const f0 = free[0]!; const f1 = free[1]!
    const start = m(f0, f1); ctx.moveTo(start.x, start.y)
    for (let i = 1; i < free.length; i++) { const a = free[i]!; const b = free[(i + 1) % free.length]!; const mid = m(a, b); ctx.quadraticCurveTo(a.x, a.y, mid.x, mid.y) }
  }
  ctx.closePath()
}

/** Pick a photo, shape/cut it (presets or free-hand), move/zoom, add styled text + creator name, save as a WebP sticker. */
export function StickerMaker({ userId, onClose, onSaved, initialFile, initialAuthor }: { userId: string; onClose: () => void; onSaved: () => void; initialFile?: File; initialAuthor?: string }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [tab, setTab] = useState<'shape' | 'text'>('shape')
  const [shape, setShape] = useState<Shape>(initialFile ? 'none' : 'round')
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState<Pt>({ x: 0, y: 0 })
  const [free, setFree] = useState<Pt[]>([])
  const [freeDone, setFreeDone] = useState(false)
  const [text, setText] = useState('')
  const [fontId, setFontId] = useState('sans')
  const [color, setColor] = useState('#ffffff')
  const [tsize, setTsize] = useState(64)
  const [outline, setOutline] = useState(true)
  const [tpos, setTpos] = useState<Pt>({ x: SIZE / 2, y: 430 })
  const [author, setAuthor] = useState(() => { if (initialAuthor !== undefined) return initialAuthor; try { return localStorage.getItem(AUTHOR_KEY) ?? '' } catch { return '' } })
  const [busy, setBusy] = useState(false)
  const [snd, setSnd] = useState<StickerSnd | null>(null)
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoSrc, setVideoSrc] = useState('')
  const [animOpen, setAnimOpen] = useState(false)
  const cv = useRef<HTMLCanvasElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const videoPick = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const drawing = useRef(false)

  function load(f?: File) {
    if (!f || !f.type.startsWith('image/')) return
    setVideoFile(null); setVideoSrc('')
    const u = URL.createObjectURL(f); const i = new Image()
    i.onload = () => { setImg(i); setOff({ x: 0, y: 0 }); setZoom(1); setFree([]); setFreeDone(false) }
    i.onerror = () => toast.error('تعذر فتح الصورة')
    i.src = u
  }
  function loadVideo(f?: File) {
    if (!f) return
    if (!f.type.startsWith('video/')) { toast.error('اختار فيديو'); return }
    setVideoFile(f); setVideoSrc(URL.createObjectURL(f)); setImg(null); setSnd(null)
  }
  function captureFrame() {
    const video = videoRef.current
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
      toast.error('شغّل الفيديو أو انتظر تحميله ثم اختر اللقطة')
      return
    }
    const frame = document.createElement('canvas')
    const scale = Math.min(1, SIZE / Math.max(video.videoWidth, video.videoHeight))
    frame.width = Math.max(1, Math.round(video.videoWidth * scale))
    frame.height = Math.max(1, Math.round(video.videoHeight * scale))
    const ctx = frame.getContext('2d')
    if (!ctx) { toast.error('تعذر تجهيز لقطة الفيديو'); return }
    ctx.drawImage(video, 0, 0, frame.width, frame.height)
    const image = new Image()
    image.onload = () => { setImg(image); setOff({ x: 0, y: 0 }); setZoom(1); setFree([]); setFreeDone(false); setShape('round'); setTab('shape') }
    image.onerror = () => toast.error('تعذر استخدام لقطة الفيديو')
    try { image.src = frame.toDataURL('image/png') } catch { toast.error('تعذر استخدام لقطة الفيديو') }
  }
  useEffect(() => {
    if (!videoSrc) return
    return () => URL.revokeObjectURL(videoSrc)
  }, [videoSrc])
  useEffect(() => { if (initialFile) load(initialFile) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const draw = useCallback(() => {
    const c = cv.current; if (!c || !img) return
    const ctx = c.getContext('2d'); if (!ctx) return
    ctx.clearRect(0, 0, SIZE, SIZE)
    const contain = shape === 'none' || shape === 'free'
    const base = contain ? Math.min(SIZE / img.width, SIZE / img.height) : Math.max(SIZE / img.width, SIZE / img.height)
    const sc = base * zoom; const w = img.width * sc; const h = img.height * sc
    ctx.save()
    if (shape !== 'none' && !(shape === 'free' && !freeDone)) { tracePath(ctx, shape, free); ctx.clip() }
    ctx.drawImage(img, (SIZE - w) / 2 + off.x, (SIZE - h) / 2 + off.y, w, h)
    ctx.restore()
    if (shape === 'free' && !freeDone && free.length > 1) {
      ctx.save(); ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.setLineDash([14, 10]); ctx.lineJoin = 'round'
      ctx.shadowColor = '#000'; ctx.shadowBlur = 4
      ctx.beginPath(); free.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.restore()
    }
    if (text.trim()) {
      const font = FONTS.find(f => f.id === fontId)?.css ?? FONTS[0]!.css
      ctx.save()
      ctx.font = `bold ${tsize}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
      const t = text.trim().slice(0, 40)
      if (outline) {
        const hex = color.replace('#', ''); const lum = (parseInt(hex.slice(0, 2), 16) * 299 + parseInt(hex.slice(2, 4), 16) * 587 + parseInt(hex.slice(4, 6), 16) * 114) / 1000
        ctx.lineWidth = Math.max(4, tsize / 5); ctx.strokeStyle = lum > 140 ? '#000' : '#fff'; ctx.strokeText(t, tpos.x, tpos.y, SIZE - 16)
      }
      ctx.fillStyle = color; ctx.fillText(t, tpos.x, tpos.y, SIZE - 16)
      ctx.restore()
    }
  }, [img, shape, zoom, off, free, freeDone, text, fontId, color, tsize, outline, tpos])
  useEffect(() => { draw() }, [draw])

  const toCanvas = (e: RPointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) * SIZE / r.width, y: (e.clientY - r.top) * SIZE / r.height }
  }
  function down(e: RPointerEvent<HTMLCanvasElement>) {
    if (!img) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toCanvas(e)
    if (tab === 'shape' && shape === 'free' && !freeDone) { drawing.current = true; setFree([p]); return }
    const base = tab === 'text' ? tpos : off
    drag.current = { x: p.x, y: p.y, ox: base.x, oy: base.y }
  }
  function move(e: RPointerEvent<HTMLCanvasElement>) {
    const p = toCanvas(e)
    if (drawing.current) { setFree(l => { const last = l[l.length - 1]; return !last || Math.hypot(p.x - last.x, p.y - last.y) > 5 ? [...l, p] : l }); return }
    const d = drag.current; if (!d) return
    const n = { x: d.ox + p.x - d.x, y: d.oy + p.y - d.y }
    if (tab === 'text') setTpos({ x: Math.max(0, Math.min(SIZE, n.x)), y: Math.max(0, Math.min(SIZE, n.y)) }); else setOff(n)
  }
  function up() {
    if (drawing.current) {
      drawing.current = false
      if (free.length > 12) setFreeDone(true)
      else { setFree([]); toast('ارسم بصباعك دايرة حوالين الجزء اللي عايز تقصه') }
    }
    drag.current = null
  }
  /** text-only sticker: a colourful background, then write on it */
  function startText() {
    setVideoFile(null); setVideoSrc('')
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE
    const ctx = c.getContext('2d')!; const g = ctx.createLinearGradient(0, 0, SIZE, SIZE)
    const pal = [['#7c6df2', '#c084fc'], ['#f97316', '#ec4899'], ['#0ea5e9', '#22d3ee'], ['#10b981', '#84cc16'], ['#e11d48', '#f59e0b']][Math.floor(Math.random() * 5)]!
    g.addColorStop(0, pal[0]!); g.addColorStop(1, pal[1]!); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE)
    const i = new Image(); i.onload = () => { setImg(i); setOff({ x: 0, y: 0 }); setZoom(1); setFree([]); setFreeDone(false); setShape('none'); setTab('text') }; i.src = c.toDataURL('image/png')
  }
  function pickShape(s: Shape) { setShape(s); setOff({ x: 0, y: 0 }); if (s === 'free') { setFree([]); setFreeDone(false) } }

  async function save() {
    const c = cv.current; if (!c || !img || busy) return
    setBusy(true)
    try {
      const blob: Blob | null = await new Promise(res => c.toBlob(b => res(b), 'image/webp', 0.9))
      const out = blob && blob.type === 'image/webp' ? blob : await new Promise<Blob | null>(res => c.toBlob(b => res(b), 'image/png'))
      if (!out) { toast.error('تعذر إنشاء الملصق'); return }
      const name = author.trim().slice(0, 30)
      const err = await storeSticker(userId, out, name || null, false, snd)
      if (err) { toast.error(err); return }
      try { localStorage.setItem(AUTHOR_KEY, name) } catch { /* ignore */ }
      toast.success('اتعمل الملصق'); onSaved()
    } finally { setBusy(false) }
  }

  const on = (v: boolean): CSSProperties | undefined => v ? { outline: '2px solid currentColor' } : undefined
  const row: CSSProperties = { display: 'flex', gap: 6, overflowX: 'auto', width: '100%', paddingBottom: 2 }
  return <Sheet title="إنشاء ملصق" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <canvas ref={cv} width={SIZE} height={SIZE} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ width: 'min(300px, 78vw)', aspectRatio: '1', borderRadius: 16, touchAction: 'none', cursor: img ? 'grab' : 'default', background: 'repeating-conic-gradient(rgba(127,127,127,.25) 0% 25%, transparent 0% 50%) 50% / 16px 16px' }} />
      {!img && <div style={{ display: 'flex', gap: 14, justifyContent: 'center', width: '100%', padding: '6px 0' }}>
        {[
          { k: 'cam', I: Camera, t: 'كاميرا', on: () => camRef.current?.click() },
          { k: 'txt', I: TypeIcon, t: 'نص', on: startText },
          { k: 'gal', I: ImagePlus, t: 'الصور', on: () => pick.current?.click() },
          { k: 'video', I: Film, t: 'فيديو', on: () => videoPick.current?.click() },
        ].map(x => <button key={x.k} type="button" onClick={x.on}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>
          <span style={{ width: 64, height: 64, borderRadius: 22, display: 'grid', placeItems: 'center', background: 'var(--glass)', border: '1px solid var(--glass-brd)' }}><x.I size={26} /></span><small>{x.t}</small></button>)}
      </div>}
      {videoSrc && <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
        <FxVideoInline src={videoSrc} videoRef={videoRef} maxHeight="26vh" />
        <button type="button" className="fx-primary wide" onClick={() => setAnimOpen(true)}><Film size={16} /> اعمله ملصق متحرك (من غير صوت أو بصوت)</button>
        <button type="button" className="fx-chip" style={{ justifyContent: 'center' }} onClick={captureFrame}><ImagePlus size={15} /> أو استخدم اللقطة الحالية (ملصق ثابت)</button>
      </div>}
      {img && <>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="fx-chip" aria-pressed={tab === 'shape'} style={on(tab === 'shape')} onClick={() => setTab('shape')}>✂ الشكل</button>
          <button type="button" className="fx-chip" aria-pressed={tab === 'text'} style={on(tab === 'text')} onClick={() => setTab('text')}>✏ الكتابة</button>
          <button type="button" className="fx-chip" onClick={() => pick.current?.click()}>تغيير الصورة</button>
        </div>
        {tab === 'shape' && <>
          <div style={row}>{SHAPES.map(s => <button type="button" key={s.id} className="fx-chip" style={{ flexShrink: 0, ...on(shape === s.id) }} onClick={() => pickShape(s.id)}>{s.name}</button>)}</div>
          {shape === 'free' && <small style={{ opacity: .75 }}>{freeDone ? 'اتقصّت. اسحب الصورة لتحريكها.' : 'ارسم بصباعك حوالين الجزء اللي عايز تقصه.'} {freeDone && <button type="button" className="fx-chip" onClick={() => { setFree([]); setFreeDone(false) }}>إعادة الرسم</button>}</small>}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}><small>تكبير</small><input type="range" min={1} max={3} step={0.05} value={zoom} onChange={e => setZoom(Number(e.target.value))} style={{ flex: 1 }} /></label>
          {shape !== 'free' && <small style={{ opacity: .75 }}>اسحب الصورة جوه الشكل لتظبيطها.</small>}
        </>}
        {tab === 'text' && <>
          <div className="fx-pw" style={{ width: '100%' }}><input value={text} maxLength={40} placeholder="اكتب على الملصق" onChange={e => setText(e.target.value)} /></div>
          <div style={row}>{FONTS.map(f => <button type="button" key={f.id} className="fx-chip" style={{ flexShrink: 0, fontFamily: f.css, ...on(fontId === f.id) }} onClick={() => setFontId(f.id)}>{f.name}</button>)}</div>
          <div style={row}>{COLORS.map(c => <button type="button" key={c} aria-label={c} onClick={() => setColor(c)} style={{ flexShrink: 0, width: 30, height: 30, borderRadius: '50%', background: c, border: color === c ? '3px solid #ff9f1c' : '2px solid rgba(127,127,127,.5)', cursor: 'pointer' }} />)}</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}><small>الحجم</small><input type="range" min={24} max={140} value={tsize} onChange={e => setTsize(Number(e.target.value))} style={{ flex: 1 }} /><button type="button" className="fx-chip" aria-pressed={outline} style={on(outline)} onClick={() => setOutline(v => !v)}>حدود</button></label>
          <small style={{ opacity: .75 }}>اسحب الكتابة على الصورة لتحريكها.</small>
        </>}
        <StickerSoundPicker value={snd} onChange={setSnd} sourceVideo={videoFile} />
        <div className="fx-pw" style={{ width: '100%' }}><input value={author} maxLength={30} placeholder="اسم صانع الملصق (لو فاضي هيظهر FLUX)" onChange={e => setAuthor(e.target.value)} /></div>
        <button type="button" className="fx-primary wide" disabled={busy || !img} onClick={() => void save()}>{busy ? 'جاري الحفظ…' : 'حفظ الملصق'}</button>
      </>}
      {animOpen && videoFile && <AnimStickerSheet file={videoFile} initialAuthor={author} onClose={() => setAnimOpen(false)}
        onSave={async r => {
          const err = await storeSticker(userId, r.video, r.author || null, false, r.snd, r.shape)
          if (err) return err
          try { localStorage.setItem(AUTHOR_KEY, r.author) } catch { /* ignore */ }
          setAnimOpen(false); onSaved(); return null
        }} />}
      <input ref={pick} hidden type="file" accept="image/*" onChange={e => { load(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={videoPick} hidden type="file" accept="video/*" onChange={e => { loadVideo(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={camRef} hidden type="file" accept="image/*" capture="environment" onChange={e => { load(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  </Sheet>
}
