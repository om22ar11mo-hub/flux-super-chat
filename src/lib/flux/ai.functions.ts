import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'

const prompts: Record<string, string> = {
  summary: 'لخّص هذه المحادثة في نقاط قصيرة بالعربية.',
  reply: 'اقترح رداً واحداً مناسباً وقصيراً على آخر رسالة من الطرف الآخر، بنفس أسلوب المحادثة. اكتب الرد فقط.',
  translate: 'ترجم آخر رسالة في المحادثة: إن كانت عربية فإلى الإنجليزية، وإلا فإلى العربية. اكتب الترجمة فقط.',
  ask: 'أجب عن سؤال المستخدم بالعربية بإيجاز، مستعيناً بالمحادثة إن لزم.',
}

export const askFluxAi = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ mode: z.enum(['summary', 'reply', 'translate', 'ask']), question: z.string().max(1000), context: z.string().max(20000), lang: z.enum(['ar', 'en']).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    // log every request (who / what / answer / errors) for the admin panel. Never blocks the answer.
    const log = async (status: string, answer: string | null, error: string | null) => {
      try {
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
        await (supabaseAdmin as unknown as { from: (t: string) => { insert: (v: Record<string, unknown>) => PromiseLike<unknown> } }).from('ai_usage')
          .insert({ user_id: context.userId, mode: data.mode, question: data.question.slice(0, 300), answer: answer?.slice(0, 600) ?? null, status, error: error?.slice(0, 300) ?? null })
      } catch { /* logging must never break the feature */ }
    }
    const key = process.env['LOVABLE_API_KEY']
    if (!key) { await log('error', null, 'AI unavailable (no key)'); throw new Error('AI unavailable') }
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: `أنت FLUX AI، مساعد ودود داخل تطبيق مراسلة. ${prompts[data.mode]}${data.lang === 'en' ? ' IMPORTANT: write your whole reply in English.' : ''}` },
          { role: 'user', content: `المحادثة:\n${data.context || '(فارغة)'}\n\n${data.question}` },
        ],
      }),
    })
    if (!res.ok) { await log('error', null, `HTTP ${res.status}`); throw new Error(res.status === 429 ? 'rate' : 'AI error') }
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const answer = j.choices?.[0]?.message?.content?.trim() ?? ''
    await log('ok', answer, null)
    return { answer }
  })