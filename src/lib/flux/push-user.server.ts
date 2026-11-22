// Server only: push a short notification to every device of one user (used for security requests like parental/device linking).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

export async function pushToUser(sb: Loose, userId: string, payload: { title: string; body: string; tag: string }): Promise<number> {
  try {
    const cfgRows = await sb.from('app_config').select('key,value').in('key', ['vapid_public', 'vapid_private', 'vapid_subject'])
    const m: Record<string, string> = {}
    for (const x of (cfgRows.data ?? []) as { key: string; value: string }[]) m[x.key] = (x.value ?? '').trim()
    if (!m['vapid_public'] || !m['vapid_private']) return 0
    const cfg = { publicKey: m['vapid_public'], privateKey: m['vapid_private'], subject: m['vapid_subject'] || 'https://flux-super-chat.lovable.app' }
    const sr = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', userId).limit(20)
    const { sendWebPush } = await import('./webpush.server')
    let ok = 0
    await Promise.all(((sr.data ?? []) as { endpoint: string; p256dh: string; auth: string }[]).map(async s => {
      const r = await sendWebPush(s, { ...payload, url: '/settings', call: false }, cfg, { ttl: 600, urgency: 'high' })
      if (r.status >= 200 && r.status < 300) ok += 1
    }))
    return ok
  } catch { return 0 }
}
