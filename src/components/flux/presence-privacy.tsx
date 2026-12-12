import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'

// presence_privacy* tables come from the v14 SQL and are not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

type Mode = 'everyone' | 'friends' | 'except' | 'only' | 'nobody'
type Friend = { id: string; name: string; username: string }

const OPTIONS: { id: Mode; label: string; hint: string }[] = [
  { id: 'everyone', label: 'الكل', hint: 'أي حد يقدر يشوف إنك متصل وآخر ظهور.' },
  { id: 'friends', label: 'أصدقائي بس', hint: 'اللي قبلت صداقتهم بس.' },
  { id: 'except', label: 'الكل ما عدا…', hint: 'الكل يشوف، ماعدا الناس اللي هتختارهم.' },
  { id: 'only', label: 'ناس معينين بس', hint: 'اللي هتختارهم بس هما اللي يشوفوا.' },
  { id: 'nobody', label: 'محدش', hint: 'مقفول خالص، مفيش حد يشوف إنك متصل ولا آخر ظهور.' },
]

/** Settings > Privacy: who can see that I am online and my last seen. */
export function PresencePrivacy({ uid }: { uid: string }) {
  const [mode, setMode] = useState<Mode>('everyone')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [q, setQ] = useState('')
  const [ready, setReady] = useState(false)
  const [broken, setBroken] = useState(false)
  const [diag, setDiag] = useState('')

  useEffect(() => {
    if (!uid) return
    let alive = true
    void (async () => {
      const [m, ppl] = await Promise.all([
        db.from('presence_privacy').select('mode').eq('user_id', uid).maybeSingle(),
        db.from('presence_privacy_people').select('person_id').eq('owner_id', uid),
      ])
      if (!alive) return
      if (m.error || ppl.error) { setBroken(true); setReady(true); return }
      if (m.data?.mode) setMode(m.data.mode as Mode)
      setPicked(new Set(((ppl.data ?? []) as { person_id: string }[]).map(x => x.person_id)))
      setReady(true)
    })()
    return () => { alive = false }
  }, [uid])

  const needsPeople = mode === 'except' || mode === 'only'

  // my friends are the people I can choose from (loaded only when a list is needed)
  useEffect(() => {
    if (!needsPeople || friends || !uid) return
    let alive = true
    void (async () => {
      const f = await supabase.from('friendships').select('requester_id,addressee_id,status').eq('status', 'accepted')
      const ids = [...new Set((f.data ?? []).flatMap(x => [x.requester_id, x.addressee_id]).filter(x => x !== uid))]
      const p = ids.length ? await supabase.from('profiles').select('id,username,display_name').in('id', ids) : { data: [] as { id: string; username: string | null; display_name: string | null }[] }
      if (!alive) return
      setFriends((p.data ?? []).map(x => ({ id: x.id, username: x.username ?? '', name: x.display_name || x.username || 'مستخدم' })).sort((a, b) => a.name.localeCompare(b.name)))
    })()
    return () => { alive = false }
  }, [needsPeople, friends, uid])

  const save = useCallback(async (next: Mode) => {
    const prev = mode
    setMode(next)
    const r = await db.from('presence_privacy').upsert({ user_id: uid, mode: next, updated_at: new Date().toISOString() })
    if (r.error) { setMode(prev); toast.error('تعذر الحفظ. اتأكد إنك شغّلت ملف flux_presence.sql'); return }
    toast.success('اتحفظ')
  }, [uid, mode])

  async function toggle(id: string) {
    const has = picked.has(id)
    const next = new Set(picked); if (has) next.delete(id); else next.add(id)
    setPicked(next)
    const r = has
      ? await db.from('presence_privacy_people').delete().eq('owner_id', uid).eq('person_id', id)
      : await db.from('presence_privacy_people').insert({ owner_id: uid, person_id: id })
    if (r.error) { setPicked(picked); toast.error('تعذر الحفظ') }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (friends ?? []).filter(f => !s || f.name.toLowerCase().includes(s) || f.username.toLowerCase().includes(s))
  }, [friends, q])

  async function check() {
    setDiag('جاري الفحص…')
    const msg = (e: { message?: string; code?: string }) => e.message || e.code || 'خطأ غير معروف'
    const t = await db.rpc('flux_touch_presence')
    if (t.error) { setDiag(`تسجيل الحضور فشل: ${msg(t.error)}`); return }
    const r = await db.rpc('flux_presence_of', { peers: [uid] })
    if (r.error) { setDiag(`قراءة الحضور فشلت: ${msg(r.error)}`); return }
    const row = (r.data as { seen_at: string; is_online: boolean }[] | null)?.[0]
    setDiag(row ? `شغالة ✓ (${row.is_online ? 'متصل' : 'مش متصل'})` : 'السيرفر رد لكن مفيش حضور ليك')
  }

  if (!uid) return null
  const current = OPTIONS.find(o => o.id === mode)
  return <div className="fx-switch-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
    <span><b>مين يشوف إني متصل وآخر ظهور</b><small>{broken ? 'الخاصية دي محتاجة تشغيل ملف flux_presence.sql في الـ SQL Editor.' : current?.hint}</small></span>
    <div role="radiogroup" aria-label="مين يشوف آخر ظهور" style={{ display: 'grid', gap: 6, opacity: ready ? 1 : .6, pointerEvents: broken ? 'none' : 'auto' }}>
      {OPTIONS.map(o => {
        const on = mode === o.id
        return <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => void save(o.id)}
          style={{ textAlign: 'start', padding: '10px 14px', borderRadius: 14, border: `1.5px solid ${on ? 'var(--primary, #6d5dfc)' : 'rgba(128,128,128,.28)'}`, background: on ? 'color-mix(in srgb, var(--primary, #6d5dfc) 14%, transparent)' : 'transparent', color: 'inherit', fontWeight: on ? 700 : 500, cursor: 'pointer' }}>
          {o.label}
        </button>
      })}
    </div>
    <button type="button" onClick={() => void check()} style={{ justifySelf: 'start', background: 'none', border: 0, color: 'var(--primary, #6d5dfc)', fontWeight: 600, cursor: 'pointer', padding: '2px 0' }}>فحص الخاصية</button>
    {diag && <small className="subtle" dir="auto">{diag}</small>}
    {needsPeople && <div style={{ display: 'grid', gap: 6 }}>
      <small className="subtle">{mode === 'except' ? 'اختار الناس اللي ما يشوفوش آخر ظهورك' : 'اختار الناس اللي يشوفوا آخر ظهورك'}{picked.size ? ` (${picked.size})` : ''}</small>
      <input dir="auto" placeholder="دوّر بالاسم أو اسم المستخدم" value={q} onChange={e => setQ(e.target.value)} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(128,128,128,.3)', background: 'transparent', color: 'inherit' }} />
      <div style={{ display: 'grid', gap: 4, maxHeight: 280, overflowY: 'auto' }}>
        {friends === null && <small className="subtle">جاري التحميل…</small>}
        {friends !== null && !shown.length && <small className="subtle">{friends.length ? 'مفيش نتيجة' : 'مفيش أصدقاء لسه. الأصدقاء اللي تقبلهم بيظهروا هنا.'}</small>}
        {shown.map(f => {
          const on = picked.has(f.id)
          return <label key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 12, cursor: 'pointer', background: on ? 'color-mix(in srgb, var(--primary, #6d5dfc) 12%, transparent)' : 'transparent' }}>
            <input type="checkbox" checked={on} onChange={() => void toggle(f.id)} />
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</b>{f.username && <small className="subtle" dir="ltr">@{f.username}</small>}</span>
          </label>
        })}
      </div>
    </div>}
  </div>
}
