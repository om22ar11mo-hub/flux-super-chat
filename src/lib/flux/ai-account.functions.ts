import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'

// ai_prefs comes from migration v12 and is not in the generated types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any
async function adminDb(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  return supabaseAdmin as Loose
}

/** Has this user let FLUX AI read all of their chats? */
export const aiAllChatsGet = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ on: boolean }> => {
    const sb = await adminDb()
    const r = await sb.from('ai_prefs').select('all_chats').eq('user_id', context.userId).maybeSingle()
    return { on: !!r.data?.all_chats }
  })

export const aiAllChatsSet = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ on: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = await adminDb()
    const r = await sb.from('ai_prefs').upsert({ user_id: context.userId, all_chats: data.on, updated_at: new Date().toISOString() })
    if (r.error) throw new Error('حصل خطأ، جرّب تاني')
    return { ok: true }
  })

const MAX_CHATS = 25
const PER_CHAT = 14
const MAX_CHARS = 18000

/** Ask FLUX AI with ALL my chats as context. Works only when the switch is on. Hidden (vault) chats are left out. */
export const askFluxAiAllChats = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ question: z.string().trim().min(1).max(1000), lang: z.enum(['ar', 'en']).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<{ answer: string }> => {
    const sb = await adminDb()
    const me = context.userId
    const pref = await sb.from('ai_prefs').select('all_chats').eq('user_id', me).maybeSingle()
    if (!pref.data?.all_chats) throw new Error('off')
    const [mem, vault] = await Promise.all([
      sb.from('conversation_members').select('conversation_id').eq('user_id', me).limit(300),
      sb.from('chat_vault').select('hidden').eq('user_id', me).maybeSingle(),
    ])
    const hidden = new Set<string>((vault.data?.hidden ?? []) as string[])
    const ids = [...new Set(((mem.data ?? []) as { conversation_id: string }[]).map(m => m.conversation_id))].filter(i => !hidden.has(i))
    let context_text = ''
    if (ids.length) {
      // Only what the question needs goes to the AI: if it names a person / chat, only those chats (a few more messages each);
      // otherwise just a short overview (the last 2 messages of each recent chat).
      const [convs, members] = await Promise.all([
        sb.from('conversations').select('id,title').in('id', ids),
        sb.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids),
      ])
      const memberRows = (members.data ?? []) as { conversation_id: string; user_id: string }[]
      const uids = [...new Set(memberRows.map(m => m.user_id))]
      const pr = uids.length ? await sb.from('profiles').select('id,display_name,username').in('id', uids) : { data: [] }
      const name: Record<string, string> = {}
      ;((pr.data ?? []) as { id: string; display_name: string | null; username: string }[]).forEach(p => { name[p.id] = p.display_name || p.username })
      const title: Record<string, string> = {}
      ;((convs.data ?? []) as { id: string; title: string | null }[]).forEach(c => { title[c.id] = c.title || '' })
      const chatName = (cid: string) => title[cid] || memberRows.filter(m => m.conversation_id === cid && m.user_id !== me).map(m => name[m.user_id] ?? '').filter(Boolean).slice(0, 4).join('، ') || 'محادثة'
      const norm = (t: string) => t.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      const q = norm(data.question)
      const matched = ids.filter(cid => norm(chatName(cid)).split(/[\s،,_.-]+/).some(w => w.length >= 3 && q.includes(w)))
      const focus = matched.slice(0, 4)
      const msgs = focus.length
        ? await sb.from('messages').select('conversation_id,sender_id,body,created_at').in('conversation_id', focus).eq('kind', 'text').is('deleted_at', null).order('created_at', { ascending: false }).limit(200)
        : await sb.from('messages').select('conversation_id,sender_id,body,created_at').in('conversation_id', ids).eq('kind', 'text').is('deleted_at', null).order('created_at', { ascending: false }).limit(400)
      const rows = (msgs.data ?? []) as { conversation_id: string; sender_id: string; body: string; created_at: string }[]
      const perChat = focus.length ? 40 : 2
      const byConv = new Map<string, typeof rows>()
      for (const r of rows) { const l = byConv.get(r.conversation_id) ?? []; if (l.length < perChat) { l.push(r); byConv.set(r.conversation_id, l) } }
      const convIds = [...byConv.keys()].slice(0, focus.length ? 4 : MAX_CHATS)
      const parts: string[] = []
      for (const cid of convIds) {
        const lines = [...(byConv.get(cid) ?? [])].reverse().map(r => `${r.sender_id === me ? 'أنا' : (name[r.sender_id] ?? 'الطرف الآخر')}: ${String(r.body).slice(0, focus.length ? 400 : 160)}`)
        parts.push(`### محادثة: ${chatName(cid)}\n${lines.join('\n')}`)
      }
      context_text = parts.join('\n\n').slice(0, focus.length ? MAX_CHARS : Math.floor(MAX_CHARS / 2))
    }
    const log = async (status: string, answer: string | null, error: string | null) => {
      try { await sb.from('ai_usage').insert({ user_id: me, mode: 'ask', question: `[كل الشاتات] ${data.question}`.slice(0, 300), answer: answer?.slice(0, 600) ?? null, status, error: error?.slice(0, 300) ?? null }) } catch { /* logging must never break the feature */ }
    }
    const key = process.env['LOVABLE_API_KEY']
    if (!key) { await log('error', null, 'AI unavailable (no key)'); throw new Error('AI unavailable') }
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: `أنت FLUX AI، مساعد داخل تطبيق مراسلة. معاك آخر رسائل من محادثات المستخدم (هو "أنا"). أجب عن سؤاله بإيجاز من المحادثات، واذكر اسم المحادثة أو الشخص لما يفيد. لو الإجابة مش في المحادثات قول إنك ما لقيتهاش، ولا تخترع.${data.lang === 'en' ? ' IMPORTANT: write your whole reply in English.' : ''}` },
          { role: 'user', content: `محادثاتي:\n${context_text || '(مفيش رسائل)'}\n\nسؤالي: ${data.question}` },
        ],
      }),
    })
    if (!res.ok) { await log('error', null, `HTTP ${res.status}`); throw new Error(res.status === 429 ? 'rate' : 'AI error') }
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const answer = j.choices?.[0]?.message?.content?.trim() ?? ''
    await log('ok', answer, null)
    return { answer }
  })
