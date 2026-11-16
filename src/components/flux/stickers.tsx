import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { useSignedUrl } from '@/lib/flux/media'
import { Sheet } from './overlays'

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

function StickerThumb({ path, onClick, onDelete }: { path: string; onClick: () => void; onDelete: () => void }) {
  const url = useSignedUrl('stickers', path)
  return <div style={{ position: 'relative' }}>
    <button type="button" aria-label="ملصق" onClick={onClick} style={{ width: 72, height: 72, background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
      {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <Loader2 size={18} className="spin" />}
    </button>
    <button type="button" aria-label="حذف" onClick={onDelete} style={{ position: 'absolute', top: -4, insetInlineEnd: -4, width: 20, height: 20, borderRadius: '50%', border: 0, background: 'rgba(0,0,0,.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Trash2 size={11} /></button>
  </div>
}

/** Emoji panel with categories + stickers tab (create from a photo, like WhatsApp). */
export function EmojiStickerPanel({ userId, onEmoji, onSticker }: { userId: string; onEmoji: (e: string) => void; onSticker: (path: string) => void }) {
  const [tab, setTab] = useState<'emoji' | 'stickers'>('emoji')
  const [cat, setCat] = useState('smileys')
  const [mine, setMine] = useState<{ id: string; path: string }[]>([])
  const [maker, setMaker] = useState(false)

  const load = useCallback(async () => {
    const r = await db.from('user_stickers').select('id,path').order('created_at', { ascending: false }).limit(100)
    setMine((r.data ?? []) as { id: string; path: string }[])
  }, [])
  useEffect(() => { if (tab === 'stickers') void load() }, [tab, load])

  async function del(s: { id: string; path: string }) {
    if (!window.confirm('تمسح الملصق ده؟')) return
    await supabase.storage.from('stickers').remove([s.path])
    await db.from('user_stickers').delete().eq('id', s.id)
    void load()
  }

  const list = CATS.find(c => c.id === cat)?.list ?? []
  return <div className="fx-emoji-panel" dir="rtl" style={{ maxHeight: 300, overflowY: 'auto', padding: 8 }}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
      <button type="button" className="fx-chip" aria-pressed={tab === 'emoji'} style={tab === 'emoji' ? { outline: '2px solid currentColor' } : undefined} onClick={() => setTab('emoji')}>😀 إيموجي</button>
      <button type="button" className="fx-chip" aria-pressed={tab === 'stickers'} style={tab === 'stickers' ? { outline: '2px solid currentColor' } : undefined} onClick={() => setTab('stickers')}>🏷️ ملصقات</button>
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
      <button type="button" className="fx-chip" style={{ width: '100%', justifyContent: 'center', margin: '4px 0 8px' }} onClick={() => setMaker(true)}><Plus size={15} /> إنشاء ملصق</button>
      {mine.length === 0 && <p className="fx-vault-text">لسه معندكش ملصقات. اضغط «إنشاء ملصق» وجرّب.</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {mine.map(s => <StickerThumb key={s.id} path={s.path} onClick={() => onSticker(s.path)} onDelete={() => void del(s)} />)}
      </div>
    </>}
    {maker && <StickerMaker userId={userId} onClose={() => setMaker(false)} onSaved={() => { setMaker(false); void load() }} />}
  </div>
}

const SIZE = 512

/** Pick a photo, choose crop-to-square or keep the original, add text, save a 512x512 WebP sticker. */
function StickerMaker({ userId, onClose, onSaved }: { userId: string; onClose: () => void; onSaved: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [mode, setMode] = useState<'crop' | 'original'>('crop')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const cv = useRef<HTMLCanvasElement>(null)
  const pick = useRef<HTMLInputElement>(null)

  function load(f?: File) {
    if (!f || !f.type.startsWith('image/')) return
    const u = URL.createObjectURL(f); const i = new Image()
    i.onload = () => { setImg(i) }
    i.onerror = () => toast.error('تعذر فتح الصورة')
    i.src = u
  }

  const draw = useCallback(() => {
    const c = cv.current; if (!c || !img) return
    const ctx = c.getContext('2d'); if (!ctx) return
    ctx.clearRect(0, 0, SIZE, SIZE)
    const r = 56
    ctx.save()
    ctx.beginPath(); ctx.roundRect(0, 0, SIZE, SIZE, r); ctx.clip()
    if (mode === 'crop') {
      const s = Math.max(SIZE / img.width, SIZE / img.height)
      ctx.drawImage(img, (SIZE - img.width * s) / 2, (SIZE - img.height * s) / 2, img.width * s, img.height * s)
    } else {
      const s = Math.min(SIZE / img.width, SIZE / img.height)
      ctx.restore(); ctx.save()
      ctx.beginPath(); ctx.roundRect((SIZE - img.width * s) / 2, (SIZE - img.height * s) / 2, img.width * s, img.height * s, r / 2); ctx.clip()
      ctx.drawImage(img, (SIZE - img.width * s) / 2, (SIZE - img.height * s) / 2, img.width * s, img.height * s)
    }
    ctx.restore()
    if (text.trim()) {
      ctx.font = 'bold 56px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'
      ctx.lineWidth = 10; ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff'; ctx.lineJoin = 'round'
      ctx.strokeText(text.trim().slice(0, 24), SIZE / 2, SIZE - 22, SIZE - 40)
      ctx.fillText(text.trim().slice(0, 24), SIZE / 2, SIZE - 22, SIZE - 40)
    }
  }, [img, mode, text])
  useEffect(() => { draw() }, [draw])

  async function save() {
    const c = cv.current; if (!c || !img || busy) return
    setBusy(true)
    try {
      const blob: Blob | null = await new Promise(res => c.toBlob(b => res(b), 'image/webp', 0.9))
      const out = blob && blob.type === 'image/webp' ? blob : await new Promise<Blob | null>(res => c.toBlob(b => res(b), 'image/png'))
      if (!out) { toast.error('تعذر إنشاء الملصق'); return }
      const ext = out.type === 'image/webp' ? 'webp' : 'png'
      const path = `${userId}/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('stickers').upload(path, out, { contentType: out.type })
      if (up.error) { toast.error(`فشل الرفع: ${up.error.message}`); return }
      const r = await db.from('user_stickers').insert({ path })
      if (r.error) { toast.error('تعذر حفظ الملصق. اتأكد إنك شغّلت ملف SQL الجديد'); return }
      toast.success('اتعمل الملصق'); onSaved()
    } finally { setBusy(false) }
  }

  return <Sheet title="إنشاء ملصق" onClose={onClose}>
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <canvas ref={cv} width={SIZE} height={SIZE} style={{ width: 180, height: 180, borderRadius: 16, background: 'repeating-conic-gradient(rgba(127,127,127,.25) 0% 25%, transparent 0% 50%) 50% / 16px 16px' }} />
      {!img && <button type="button" className="fx-primary wide" onClick={() => pick.current?.click()}><ImagePlus size={16} /> اختار صورة</button>}
      {img && <>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="fx-chip" aria-pressed={mode === 'crop'} style={mode === 'crop' ? { outline: '2px solid currentColor' } : undefined} onClick={() => setMode('crop')}>قص مربع</button>
          <button type="button" className="fx-chip" aria-pressed={mode === 'original'} style={mode === 'original' ? { outline: '2px solid currentColor' } : undefined} onClick={() => setMode('original')}>الصورة زي ما هي</button>
          <button type="button" className="fx-chip" onClick={() => pick.current?.click()}>تغيير</button>
        </div>
        <div className="fx-pw" style={{ width: '100%' }}><input value={text} maxLength={24} placeholder="اكتب على الملصق (اختياري)" onChange={e => setText(e.target.value)} /></div>
        <button type="button" className="fx-primary wide" disabled={busy} onClick={() => void save()}>{busy ? 'جاري الحفظ…' : 'حفظ الملصق'}</button>
      </>}
      <input ref={pick} hidden type="file" accept="image/*" onChange={e => { load(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  </Sheet>
}
