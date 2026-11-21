import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

export type TypingState = 'typing' | 'recording'
const EXPIRE_MS = 4500
const RESEND_MS = 2500

/** "is typing…" / "is recording…" for one chat, over a light realtime broadcast (nothing is stored). */
export function useTyping(convId: string | null | undefined, myId: string | null | undefined) {
  const [others, setOthers] = useState<Record<string, TypingState>>({})
  const chRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const timers = useRef<Record<string, number>>({})
  const lastSent = useRef<{ s: TypingState | 'stop'; at: number }>({ s: 'stop', at: 0 })

  useEffect(() => {
    setOthers({})
    if (!convId || !myId) return
    const ch = supabase.channel(`typing:${convId}`, { config: { broadcast: { self: false } } })
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      const p = payload as { u?: string; s?: TypingState | 'stop' }
      if (!p.u || p.u === myId) return
      window.clearTimeout(timers.current[p.u])
      if (p.s === 'typing' || p.s === 'recording') {
        const s = p.s
        setOthers(o => (o[p.u!] === s ? o : { ...o, [p.u!]: s }))
        timers.current[p.u] = window.setTimeout(() => setOthers(o => { const n = { ...o }; delete n[p.u!]; return n }), EXPIRE_MS)
      } else setOthers(o => { const n = { ...o }; delete n[p.u!]; return n })
    }).subscribe()
    chRef.current = ch
    const t = timers.current
    return () => { Object.values(t).forEach(x => window.clearTimeout(x)); void supabase.removeChannel(ch); chRef.current = null }
  }, [convId, myId])

  const send = useCallback((s: TypingState | 'stop') => {
    const ch = chRef.current
    if (!ch || !myId) return
    const now = Date.now()
    if (s === lastSent.current.s && (s === 'stop' || now - lastSent.current.at < RESEND_MS)) return
    lastSent.current = { s, at: now }
    void ch.send({ type: 'broadcast', event: 'typing', payload: { u: myId, s } })
  }, [myId])

  return { others, send }
}
