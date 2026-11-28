import { useEffect, useRef, useState } from 'react'
import { Sparkles, Send, X, Crown, ArrowRight, Trash2 } from 'lucide-react'
import { askFluxAi } from '@/lib/flux/ai.functions'
import { getLang } from '@/lib/flux/i18n'

type Msg = { role: 'user' | 'assistant'; text: string }
// kept at module level so the conversation survives closing/reopening the panel
let HISTORY: Msg[] = []

const CHIPS = ['لخّص لي آخر محادثاتي', 'اكتب لي رد مهذب', 'ترجم لي جملة للإنجليزي', 'اقترح فكرة ستوري']

/** AI assistant as its own page (mobile: full screen / desktop: side panel). Opened from the dock or the ✨ buttons. */
export function AiPanel({ name, context, onClose }: { name: string; context: string; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>(HISTORY)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { HISTORY = msgs; end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [msgs, busy])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])

  async function ask(text = q) {
    const question = text.trim(); if (!question || busy) return
    setQ(''); setMsgs(m => [...m, { role: 'user', text: question }]); setBusy(true)
    try {
      const res = await askFluxAi({ data: { mode: 'ask', question, context, lang: getLang() } })
      setMsgs(m => [...m, { role: 'assistant', text: res.answer }])
    } catch (e) {
      const rate = e instanceof Error && e.message === 'rate'
      setMsgs(m => [...m, { role: 'assistant', text: rate ? 'الطلبات كتير دلوقتي، جرّب بعد شوية.' : 'مش قادر أتصل دلوقتي. جرّب تاني بعد شوية.' }])
    } finally { setBusy(false) }
  }

  return <div className="fx-ai-page" dir="rtl" role="dialog" aria-label="FLUX AI">
    <div className="fx-ai-card">
      <header className="fx-ai-top">
        <button type="button" className="fx-ai-back" aria-label="رجوع" onClick={onClose}><ArrowRight size={20} /></button>
        <span className="ai-badge-crown"><Crown size={14} /> FLUX AI</span>
        <span className="grow" />
        {msgs.length > 0 && <button type="button" className="fx-ai-back" aria-label="مسح المحادثة" onClick={() => setMsgs([])}><Trash2 size={17} /></button>}
        <button type="button" className="fx-ai-back desk" aria-label="إغلاق" onClick={onClose}><X size={18} /></button>
      </header>

      <div className="fx-ai-scroll">
        {msgs.length === 0 && <div className="fx-ai-hero">
          <div className="ai-aura-container"><div className="ai-aura-orb" /></div>
          <span className="ai-pill-user">أهلاً {name}</span>
          <h2>أقدر أساعدك في إيه النهاردة؟</h2>
          <p>لخّص، اكتب ردود، ترجم، أو اسأل أي حاجة.</p>
          <div className="fx-ai-chips">{CHIPS.map(c => <button type="button" key={c} onClick={() => void ask(c)}>{c}</button>)}</div>
        </div>}
        {msgs.map((m, i) => <div key={i} className={`ai-bubble ${m.role}`}>{m.role === 'assistant' && <Sparkles size={14} className="ai-icon-mini" />}<p>{m.text}</p></div>)}
        {busy && <div className="ai-bubble assistant thinking"><div className="pulse-dots" /> بفكّر…</div>}
        <div ref={end} />
      </div>

      <footer className="fx-ai-input">
        <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void ask() }} placeholder="اسأل FLUX AI…" aria-label="اسأل FLUX AI" />
        <button type="button" aria-label="إرسال" disabled={!q.trim() || busy} onClick={() => void ask()}><Send size={18} /></button>
      </footer>
    </div>
  </div>
}
