import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ShieldCheck, X } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { parentEnd } from '@/lib/flux/pairing.functions'

// parental_links is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any
type Row = { id: string; parent_id: string; child_id: string; initiated_by: string | null; expires_at: string }

/** WhatsApp-style top banner: someone asked to link with MY account (as my parent or as my child). Open it to type or scan the code, or ignore it. */
export function ParentalRequestBanner({ uid }: { uid: string }) {
  const navigate = useNavigate()
  const [item, setItem] = useState<{ row: Row; who: string } | null>(null)
  const dismissed = useRef<Set<string>>(new Set())
  const busy = useRef(false)

  useEffect(() => {
    let alive = true
    const tick = async () => {
      if (busy.current || document.hidden) return
      busy.current = true
      try {
        const r = await db.from('parental_links').select('id,parent_id,child_id,initiated_by,expires_at').or(`parent_id.eq.${uid},child_id.eq.${uid}`).eq('status', 'pending').gt('expires_at', new Date().toISOString()).limit(5)
        const row = ((r.data ?? []) as Row[]).find(x => (x.initiated_by ?? x.parent_id) !== uid && !dismissed.current.has(x.id))
        if (!alive) return
        if (!row) { setItem(null); return }
        if (item?.row.id === row.id) return
        const starter = row.initiated_by ?? row.parent_id
        const p = await supabase.from('profiles').select('display_name,username').eq('id', starter).maybeSingle()
        if (alive) setItem({ row, who: p.data?.display_name || p.data?.username || 'شخص' })
      } catch { /* the banner is best effort */ } finally { busy.current = false }
    }
    void tick()
    const t = window.setInterval(() => void tick(), 4000)
    return () => { alive = false; window.clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  if (!item) return null
  const { row, who } = item
  const starterIsParent = (row.initiated_by ?? row.parent_id) === row.parent_id
  const hide = () => { dismissed.current.add(row.id); setItem(null) }
  return <div dir="rtl" role="alert" style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 10px)', insetInline: 10, zIndex: 9100, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
    <style>{`@keyframes fxParIn{from{transform:translateY(-120%);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
    <div style={{ pointerEvents: 'auto', width: 'min(520px, 100%)', padding: '12px 14px', borderRadius: 18, border: '1px solid rgba(255,159,28,.45)', background: 'color-mix(in srgb, var(--surface, #1b1b26) 94%, transparent)', backdropFilter: 'blur(14px)', boxShadow: '0 10px 34px rgba(0,0,0,.35)', animation: 'fxParIn .28s cubic-bezier(.2,.9,.3,1)', color: 'inherit' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: 13, background: '#f59e0b', color: '#000', flexShrink: 0 }}><ShieldCheck size={20} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 14.5 }}>{starterIsParent ? 'طلب رقابة أبوية' : 'طلب ربط ولي أمر'}</b>
          <span style={{ fontSize: 13.5, opacity: .9 }}>{who} {starterIsParent ? 'عايز يراقب حسابك' : 'عايز يضيفك كولي أمر على حسابه'}. لو مش هو اللي طلب، تجاهل.</span>
        </span>
        <button type="button" aria-label="إغلاق" onClick={hide} style={{ opacity: .6 }}><X size={16} /></button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" className="fx-primary" style={{ flex: 1 }} onClick={() => { hide(); void navigate({ to: '/settings', search: { section: 'parental' } }) }}>كتابة الكود / مسح QR</button>
        <button type="button" className="fx-chip" onClick={() => { hide(); void parentEnd({ data: { id: row.id } }).catch(() => undefined) }}>تجاهل</button>
      </div>
    </div>
  </div>
}
