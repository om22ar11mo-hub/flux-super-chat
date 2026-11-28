import { useCallback, useEffect, useState } from 'react'
import { HardDrive, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

const mb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} ميجا` : `${Math.max(0, Math.round(b / 1024))} كيلو`)

type Item = { id: string; label: string; hint: string; bytes: number; clear: () => Promise<void> }

async function cacheBytes(match: (name: string) => boolean): Promise<number> {
  if (typeof caches === 'undefined') return 0
  let total = 0
  for (const name of await caches.keys()) {
    if (!match(name)) continue
    const c = await caches.open(name)
    for (const req of await c.keys()) {
      try { const r = await c.match(req); if (r) total += (await r.clone().blob()).size } catch { /* skip entry */ }
    }
  }
  return total
}
async function dropCaches(match: (name: string) => boolean) {
  if (typeof caches === 'undefined') return
  for (const name of await caches.keys()) if (match(name)) await caches.delete(name)
}
const localKeys = (prefix: string) => { try { return Object.keys(localStorage).filter(k => k.startsWith(prefix)) } catch { return [] as string[] } }
const localBytes = (prefix: string) => localKeys(prefix).reduce((n, k) => n + k.length + (localStorage.getItem(k)?.length ?? 0), 0) * 2

/** Settings > تنظيف المساحة. Only temporary copies are removed: your messages and files stay on the server. */
export function StoragePanel() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const [img, assets, font] = await Promise.all([
      cacheBytes(n => n.startsWith('flux-img')),
      cacheBytes(n => n.startsWith('flux-assets') || n.startsWith('flux-shell')),
      cacheBytes(n => n.startsWith('flux-font')),
    ])
    setItems([
      { id: 'img', label: 'صور وملفات الشات المؤقتة', hint: 'هتتحمّل تاني لما تفتح المحادثة', bytes: img, clear: () => dropCaches(n => n.startsWith('flux-img')) },
      { id: 'chat', label: 'نسخ المحادثات المحفوظة للأوفلاين', hint: 'هتتجدد من النت أول ما تفتح التطبيق', bytes: localBytes('flux-cache'), clear: async () => { localKeys('flux-cache').forEach(k => localStorage.removeItem(k)) } },
      { id: 'app', label: 'ملفات التطبيق والخطوط', hint: 'التطبيق هينزّلها تاني مرة واحدة', bytes: assets + font, clear: () => dropCaches(n => n.startsWith('flux-assets') || n.startsWith('flux-shell') || n.startsWith('flux-font')) },
    ])
    try { const e = await navigator.storage?.estimate?.(); if (e) setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 }) } catch { /* not supported */ }
  }, [])
  useEffect(() => { void load() }, [load])

  async function clear(it: Item) {
    if (busy) return
    setBusy(it.id)
    try { await it.clear(); toast.success(`اتنضّف: ${it.label}`); await load() } catch { toast.error('مقدرتش أنضّف') } finally { setBusy('') }
  }
  async function clearAll() {
    if (!items || busy) return
    setBusy('all')
    try { for (const it of items) await it.clear(); toast.success('اتنضّفت كل الملفات المؤقتة'); await load() } catch { toast.error('مقدرتش أنضّف') } finally { setBusy('') }
  }
  const total = (items ?? []).reduce((n, i) => n + i.bytes, 0)

  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, background: 'rgba(109,93,252,.14)' }}>
      <HardDrive size={26} />
      <span style={{ flex: 1 }}><b style={{ display: 'block' }}>{items ? mb(total) : '…'} ملفات مؤقتة</b>
        <small className="subtle">{est ? `التطبيق شغّال على ${mb(est.usage)} من ${mb(est.quota)} المتاحة` : 'حجم ما يحتفظ به التطبيق على جهازك'}</small></span>
    </div>
    <p className="subtle" style={{ margin: 0 }}>ده بينضّف النسخ المؤقتة على جهازك بس. رسايلك وصورك وملفاتك فاضلة سليمة على السيرفر.</p>
    {items === null ? <p className="subtle">جارٍ الحساب…</p> : items.map(it => <div key={it.id} className="acct-line" style={{ flexWrap: 'wrap', gap: 8 }}>
      <span style={{ flex: 1 }}><b>{it.label}</b><br /><small className="subtle">{mb(it.bytes)} · {it.hint}</small></span>
      <button type="button" className="fx-chip" disabled={!!busy || it.bytes === 0} onClick={() => void clear(it)}><Trash2 size={14} /> {busy === it.id ? '…' : 'تنظيف'}</button>
    </div>)}
    <button type="button" className="fx-primary wide" disabled={!!busy || total === 0} onClick={() => void clearAll()}><Trash2 size={16} /> تنظيف الكل</button>
  </div>
}
