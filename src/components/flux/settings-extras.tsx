import { useEffect, useState } from 'react'

/* Settings pages added for FLUX: power saving, message look, auto-download, folders-free tools.
   Everything is stored on this device only (no server, no phone number). */

const KEY = 'flux-extras-v2'
export type FxExtras = {
  power: { auto: boolean; threshold: number; manual: boolean; smooth: boolean; stickers: boolean; video: boolean; effects: boolean }
  look: { radius: number; density: 'two' | 'three' }
  dl: { mobile: { img: boolean; vid: boolean }; wifi: { img: boolean; vid: boolean } }
}
export const FX_DEFAULT: FxExtras = {
  power: { auto: true, threshold: 15, manual: false, smooth: true, stickers: true, video: true, effects: true },
  look: { radius: 18, density: 'two' },
  dl: { mobile: { img: true, vid: false }, wifi: { img: true, vid: true } },
}

export function loadExtras(): FxExtras {
  try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r) return { ...FX_DEFAULT, ...r, power: { ...FX_DEFAULT.power, ...r.power }, look: { ...FX_DEFAULT.look, ...r.look }, dl: { mobile: { ...FX_DEFAULT.dl.mobile, ...r.dl?.mobile }, wifi: { ...FX_DEFAULT.dl.wifi, ...r.dl?.wifi } } } } catch { /* ignore */ }
  return FX_DEFAULT
}
export function save(x: FxExtras) { try { localStorage.setItem(KEY, JSON.stringify(x)) } catch { /* private mode */ } apply(x) }

let lowBattery = false
export function apply(x: FxExtras = loadExtras()) {
  const h = document.documentElement
  const on = x.power.manual || (x.power.auto && lowBattery)
  h.dataset['fxPower'] = on ? '1' : ''
  h.dataset['fxNoStickers'] = on && !x.power.stickers ? '1' : ''
  h.dataset['fxNoVideoAuto'] = on && !x.power.video ? '1' : ''
  h.dataset['fxNoSmooth'] = !x.power.smooth || (on && !x.power.effects) ? '1' : ''
  h.style.setProperty('--fx-bubble-r', `${x.look.radius}px`)
  h.dataset['fxBubbleR'] = x.look.radius === 18 ? '' : '1'
  h.dataset['fxDensity'] = x.look.density
}

/** Call once at app start: applies saved settings and watches the battery. */
export function startExtras(): () => void {
  apply()
  let b: { level: number; charging: boolean; addEventListener: (e: string, f: () => void) => void; removeEventListener: (e: string, f: () => void) => void } | null = null
  const upd = () => { if (!b) return; lowBattery = !b.charging && b.level * 100 <= loadExtras().power.threshold; apply() }
  const nav = navigator as unknown as { getBattery?: () => Promise<typeof b> }
  void nav.getBattery?.().then(x => { b = x; upd(); b?.addEventListener('levelchange', upd); b?.addEventListener('chargingchange', upd) }).catch(() => undefined)
  return () => { b?.removeEventListener('levelchange', upd); b?.removeEventListener('chargingchange', upd) }
}

const CSS = `
html[data-fx-power="1"] *,html[data-fx-no-smooth="1"] *{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}
html[data-fx-no-stickers="1"] .sticker-img,html[data-fx-no-stickers="1"] [data-sticker]{animation:none!important}
html[data-fx-bubble-r="1"] .message-bubble{border-radius:var(--fx-bubble-r)!important}
html[data-fx-density="three"] .contact-excerpt{-webkit-line-clamp:2;display:-webkit-box;-webkit-box-orient:vertical;white-space:normal}
.fxx-card{display:flex;flex-direction:column;gap:12px}.fxx-row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--glass,rgba(127,127,127,.12))}
.fxx-row>span{flex:1;display:flex;flex-direction:column}.fxx-row small{opacity:.65}
.fxx-sw{appearance:none;width:46px;height:28px;border-radius:99px;background:rgba(127,127,127,.35);position:relative;transition:background .2s;flex:none;border:0}
.fxx-sw::after{content:'';position:absolute;top:3px;inset-inline-start:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .2s}
.fxx-sw:checked{background:var(--prim-bg,var(--primary,#7c6df2))}.fxx-sw:checked::after{transform:translateX(18px)}[dir=rtl] .fxx-sw:checked::after{transform:translateX(-18px)}
.fxx-range{width:100%;accent-color:var(--primary,#7c6df2)}
.fxx-prev{padding:12px;border-radius:16px;background:var(--glass,rgba(127,127,127,.12));display:flex;flex-direction:column;gap:6px}
.fxx-b{max-width:78%;padding:9px 13px;background:var(--prim-bg,var(--primary,#7c6df2));color:var(--prim-fg,#fff)}
`
export const Sw = ({ v, on, t, h }: { v: boolean; on: (b: boolean) => void; t: string; h?: string }) => <label className="fxx-row"><span><b>{t}</b>{h && <small>{h}</small>}</span><input type="checkbox" className="fxx-sw" checked={v} onChange={e => on(e.target.checked)} /></label>

export function useExtras(): [FxExtras, (f: (x: FxExtras) => FxExtras) => void] {
  const [x, setX] = useState<FxExtras>(FX_DEFAULT)
  useEffect(() => { setX(loadExtras()) }, [])
  return [x, f => setX(p => { const n = f(p); save(n); return n })]
}

/** توفير الطاقة */
export function PowerPanel() {
  const [x, set] = useExtras()
  const p = x.power
  const up = (k: keyof FxExtras['power'], v: boolean | number) => set(s => ({ ...s, power: { ...s.power, [k]: v } }))
  return <div className="fxx-card"><style>{CSS}</style>
    <Sw v={p.manual} on={b => up('manual', b)} t="تشغيل توفير الطاقة دلوقتي" h="بيوقف الحركات الثقيلة فوراً" />
    <Sw v={p.auto} on={b => up('auto', b)} t="تشغيل تلقائي" h={`لما البطارية توصل ${p.threshold}% وإنت مش بتشحن`} />
    <label className="fxx-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><b>نسبة التفعيل: {p.threshold}%</b><input className="fxx-range" type="range" min={5} max={50} step={5} value={p.threshold} onChange={e => up('threshold', +e.target.value)} /></label>
    <b style={{ marginTop: 4 }}>لما يشتغل توفير الطاقة:</b>
    <Sw v={p.stickers} on={b => up('stickers', b)} t="الملصقات المتحركة" />
    <Sw v={p.video} on={b => up('video', b)} t="تشغيل الفيديو تلقائياً" />
    <Sw v={p.effects} on={b => up('effects', b)} t="التأثيرات والحركات" />
    <Sw v={p.smooth} on={b => up('smooth', b)} t="تمكين الانتقالات السلسة" h="لو قفلتها، كل الحركات بتتوقف دايماً" />
  </div>
}

/** شكل الرسائل والقائمة */
export function MessageLookPanel() {
  const [x, set] = useExtras()
  return <div className="fxx-card"><style>{CSS}</style>
    <div className="fxx-prev" aria-hidden>
      <div className="fxx-b" style={{ borderRadius: x.look.radius, alignSelf: 'flex-end' }}>أهلاً، الوقت إيه دلوقتي؟</div>
      <div className="fxx-b" style={{ borderRadius: x.look.radius, alignSelf: 'flex-start', background: 'rgba(127,127,127,.25)', color: 'inherit' }}>الساعة 9 الصبح</div>
    </div>
    <label className="fxx-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><b>زوايا الرسالة: {x.look.radius}</b><input className="fxx-range" type="range" min={0} max={26} value={x.look.radius} onChange={e => set(s => ({ ...s, look: { ...s.look, radius: +e.target.value } }))} /></label>
    <b>عرض قائمة المحادثات</b>
    {([['two', 'سطرين'], ['three', 'ثلاثة أسطر']] as const).map(([k, t]) => <label key={k} className="fxx-row"><span><b>{t}</b></span><input type="radio" name="fxd" checked={x.look.density === k} onChange={() => set(s => ({ ...s, look: { ...s.look, density: k } }))} /></label>)}
  </div>
}

/** التنزيل التلقائي: هل الصورة/الفيديو ينزل لوحده دلوقتي؟ (حسب نوع الشبكة) */
export function autoDownloadAllowed(kind: 'image' | 'video'): boolean {
  const c = (navigator as unknown as { connection?: { type?: string; saveData?: boolean } }).connection
  const mobile = c?.type === 'cellular'
  const d = loadExtras().dl[mobile ? 'mobile' : 'wifi']
  return kind === 'image' ? d.img : d.vid
}

/** التنزيل التلقائي */
export function AutoDownloadPanel() {
  const [x, set] = useExtras()
  const row = (title: string, hint: string, k: 'mobile' | 'wifi') => <div className="fxx-card">
    <b>{title}</b><small className="subtle">{hint}</small>
    <Sw v={x.dl[k].img} on={b => set(s => ({ ...s, dl: { ...s.dl, [k]: { ...s.dl[k], img: b } } }))} t="الصور" h="تنزل لوحدها" />
    <Sw v={x.dl[k].vid} on={b => set(s => ({ ...s, dl: { ...s.dl, [k]: { ...s.dl[k], vid: b } } }))} t="الفيديوهات" h="تنزل لوحدها" />
  </div>
  return <div className="fxx-card"><style>{CSS}</style>
    {row('عند استخدام بيانات الجوال', 'الأفضل توقف الفيديو هنا لتوفير الباقة', 'mobile')}
    {row('عند الاتصال بالواي فاي', 'أو أي شبكة غير الجوال', 'wifi')}
    <small className="subtle">اللي مش بينزل لوحده بيظهر مكانه زر «اضغط للتحميل». الصور والفيديوهات اللي إنت بتبعتها بتظهر دايماً.</small>
    <button type="button" className="fxx-row" style={{ border: 0, color: 'var(--destructive,#e5484d)', justifyContent: 'center' }} onClick={() => set(() => FX_DEFAULT)}>إعادة تعيين الإعدادات</button>
  </div>
}
