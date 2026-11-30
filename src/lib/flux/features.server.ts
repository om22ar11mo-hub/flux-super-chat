// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

/** Is a feature on for this person right now? free for everyone, or a grant that has not expired. `legacy` = the old on/off flag set by hand before the timed system existed. */
export async function featureActive(sb: Loose, uid: string, key: string, legacy = false): Promise<boolean> {
  try {
    const cat = await sb.from('feature_catalog').select('is_free').eq('key', key).maybeSingle()
    if (cat.error) return legacy // the v13 SQL is not installed yet
    if (cat.data?.is_free) return true
    const g = await sb.from('feature_grants').select('expires_at').eq('user_id', uid).eq('feature', key).maybeSingle()
    if (g.data) return !g.data.expires_at || Date.parse(g.data.expires_at) > Date.now()
    return legacy
  } catch { return legacy }
}
