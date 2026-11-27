import { useCallback, useEffect, useState } from 'react'
import { Copy, Link2, MessageCircle, RefreshCw, Send, Share2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { rpcLoose } from '@/lib/flux/rpc'
import { copyText, FxLoading } from './fx-ui'

type Vis = 'public' | 'private'
type Write = 'everyone' | 'admins'

/**
 * Room / channel access box (inside the group info sheet):
 *  - owner: public or private, and who may write (rooms only)
 *  - owner + admins (and every member of a public room): the invite link, copy / share / renew
 *  - a channel hides its members from everybody except the owner and admins, so others only see how many there are
 * It shows nothing until the v13 SQL is installed.
 */
export function RoomAccess({ commId, isOwner, isStaff, isChannel, part = 'all' }: { commId: string; isOwner: boolean; isStaff: boolean; isChannel: boolean; part?: 'all' | 'settings' | 'link' }) {
  const [ready, setReady] = useState(false)
  const [vis, setVis] = useState<Vis>('public')
  const [write, setWrite] = useState<Write>('everyone')
  const [code, setCode] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = await (supabase as any).from('communities').select('visibility,write_mode').eq('id', commId).maybeSingle()
    if (c.error || !c.data) return
    setVis((c.data.visibility as Vis) ?? 'public'); setWrite((c.data.write_mode as Write) ?? 'everyone'); setReady(true)
    const k = await rpcLoose('flux_room_invite', { comm: commId })
    setCode(!k.error && typeof k.data === 'string' ? k.data : '')
    const n = await rpcLoose('flux_room_counts', {})
    if (!n.error) setCount(Number(((n.data ?? []) as { community_id: string; n: number }[]).find(x => x.community_id === commId)?.n ?? 0))
  }, [commId])
  useEffect(() => { void load() }, [load])

  async function save() {
    setBusy(true)
    const r = await rpcLoose('flux_room_settings', { comm: commId, vis, wmode: isChannel ? 'admins' : write })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    toast.success('اتحفظت الإعدادات'); void load()
  }
  async function renew() {
    if (!window.confirm('هنجدّد اللينك. اللينك القديم هيبطّل يشتغل. تكمّل؟')) return
    setBusy(true)
    const r = await rpcLoose('flux_room_rotate_invite', { comm: commId })
    setBusy(false)
    if (r.error) { toast.error(r.error.message); return }
    setCode(r.data as string); toast.success('اتجدّد اللينك')
  }

  if (!ready) return part === 'link' ? <small className="subtle">لينك الدعوة مش متاح دلوقتي.</small> : null
  const link = code ? `${window.location.origin}/join/${code}` : ''
  const noun = isChannel ? 'القناة' : 'الروم'
  return <div className="fx-access" dir="rtl">
    {count !== null && (isChannel && !isStaff) && <small className="fx-access-count"><Users size={14} /> {count} مشترك. أسماء المشتركين مش ظاهرة، المالك والمشرفين بس اللي بيشوفوها.</small>}
    {count !== null && isChannel && isStaff && <small className="fx-access-count"><Users size={14} /> {count} مشترك</small>}

    {part !== 'link' && isOwner && <>
      <h4 className="fx-label">خصوصية {noun}</h4>
      <div className="fx-seg" role="radiogroup" aria-label="الخصوصية">
        {([['public', 'عام'], ['private', 'خاص']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={vis === id} className={vis === id ? 'on' : ''} onClick={() => setVis(id)}>{l}</button>)}
      </div>
      <small style={{ opacity: .7 }}>{vis === 'public' ? `أي حد يقدر يلاقي ${noun} وينضم.` : `محدش يدخل غير بلينك دعوة أو بإضافة منك. واللي يخرج ما يتضافش تاني إلا بلينك.`}</small>
      {!isChannel && <>
        <h4 className="fx-label">مين يقدر يكتب؟</h4>
        <div className="fx-seg" role="radiogroup" aria-label="مين يكتب">
          {([['everyone', 'الكل'], ['admins', 'الأدمن بس']] as const).map(([id, l]) => <button key={id} type="button" role="radio" aria-checked={write === id} className={write === id ? 'on' : ''} onClick={() => setWrite(id)}>{l}</button>)}
        </div>
      </>}
      <button type="button" className="fx-chip" disabled={busy} onClick={() => void save()} style={{ justifyContent: 'center' }}>حفظ الإعدادات</button>
    </>}

    {part !== 'settings' && code && <>
      <h4 className="fx-label"><Link2 size={14} /> لينك الدعوة</h4>
      <div className="fx-link fx-selectable" dir="ltr">{link}</div>
      <div className="fx-access-btns">
        <button type="button" className="fx-chip" onClick={() => void copyText(link, 'اتنسخ اللينك')}><Copy size={14} /> نسخ</button>
        <button type="button" className="fx-chip" onClick={() => { if (navigator.share) void navigator.share({ title: noun, url: link }).catch(() => undefined); else void copyText(link, 'اتنسخ اللينك') }}><Share2 size={14} /> مشاركة</button>
        {isStaff && <button type="button" className="fx-chip" disabled={busy} onClick={() => void renew()}><RefreshCw size={14} /> تجديد</button>}
      </div>
      {part === 'link' && <>
        <h4 className="fx-label">مشاركة على تطبيق تاني</h4>
        <div className="fx-access-btns">
          <a className="fx-chip" href={`https://wa.me/?text=${encodeURIComponent(`${noun} على FLUX: ${link}`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> واتساب</a>
          <a className="fx-chip" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${noun} على FLUX`)}`} target="_blank" rel="noopener noreferrer"><Send size={14} /> تيليجرام</a>
        </div>
      </>}
    </>}
    {busy && <FxLoading text="" size={26} />}
  </div>
}
