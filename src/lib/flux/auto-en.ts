import { EN_SIMPLE, EN_TMPL } from './en-dict'
import { getLang, onLangChange } from './i18n'

/**
 * Full English mode. Most screens were written in Arabic directly in the code, so when the language is English
 * this translates every Arabic text the page shows (texts, placeholders, tooltips, toasts, confirm boxes, dates)
 * using the dictionary in en-dict.ts. In Arabic mode it does nothing.
 *  - an exact sentence is looked up first; then sentences with variables ("Couldn't load: {0}") by pattern
 *  - text a person typed (names, messages) is never in the dictionary, so it is left alone
 */
const AR = /[\u0600-\u06FF]/
const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const SIMPLE = new Map<string, string>(Object.entries(EN_SIMPLE))
const TMPL = EN_TMPL.map(([ar, en]) => {
  const parts = norm(ar).split(/\{(\d+)\}/)
  let src = '^'
  let literal = 0
  parts.forEach((p, i) => { if (i % 2) src += '(.*?)'; else { src += esc(p); literal += p.length } })
  return { re: new RegExp(src + '$'), en, literal }
}).sort((a, b) => b.literal - a.literal)

/** Translates one piece of text, keeping its leading/trailing spaces. Text without Arabic is returned untouched. */
export function toEnglish(text: string): string {
  if (!text || !AR.test(text)) return text
  const core = norm(text)
  const lead = text.slice(0, text.length - text.trimStart().length)
  const trail = text.slice(text.trimEnd().length)
  const hit = SIMPLE.get(core)
  if (hit !== undefined) return lead + hit + trail
  for (const t of TMPL) {
    const m = t.re.exec(core)
    if (m) return lead + t.en.replace(/\{(\d+)\}/g, (_, i: string) => toEnglish(m[Number(i) + 1] ?? '')) + trail
  }
  return text
}

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
let started = false
let observer: MutationObserver | null = null
let translated = false
const restore: Array<() => void> = []

function fixText(n: Text) {
  const v = n.nodeValue
  if (!v || !AR.test(v)) return
  const out = toEnglish(v)
  if (out !== v) { translated = true; n.nodeValue = out }
}
function fixAttrs(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (v && AR.test(v)) { const out = toEnglish(v); if (out !== v) { translated = true; el.setAttribute(a, out) } }
  }
  // fixed "dir=rtl" boxes would keep English text right-aligned
  if (el.getAttribute('dir') === 'rtl' && el !== document.documentElement) { el.setAttribute('dir', 'ltr'); translated = true }
}
function fixTree(root: Node) {
  if (root.nodeType === 3) { fixText(root as Text); return }
  if (root.nodeType !== 1 && root.nodeType !== 11) return
  if (root.nodeType === 1) { const el = root as Element; if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return; fixAttrs(el) }
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let n = w.nextNode()
  while (n) {
    if (n.nodeType === 3) fixText(n as Text)
    else { const el = n as Element; if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') { n = w.nextSibling() ?? w.nextNode(); continue } fixAttrs(el) }
    n = w.nextNode()
  }
}

function patchGlobals() {
  const w = window as unknown as Record<string, (...a: unknown[]) => unknown>
  for (const k of ['confirm', 'alert', 'prompt']) {
    const orig = w[k]
    if (typeof orig !== 'function') continue
    const bound = orig.bind(window)
    w[k] = (...a: unknown[]) => bound(...a.map(x => (typeof x === 'string' ? toEnglish(x) : x)))
    restore.push(() => { w[k] = orig })
  }
  // dates and numbers written with the Arabic locale are shown in English
  const fixLocale = (l: unknown) => (typeof l === 'string' && /^ar(-|$)/i.test(l) ? 'en-GB' : l)
  type L = (this: unknown, l?: unknown, o?: unknown) => string
  const wrap = (proto: object, name: string) => {
    const orig = (proto as Record<string, L>)[name]
    if (typeof orig !== 'function') return
    ;(proto as Record<string, L>)[name] = function (this: unknown, l?: unknown, o?: unknown) { return orig.call(this, fixLocale(l), o) }
    restore.push(() => { (proto as Record<string, L>)[name] = orig })
  }
  wrap(Date.prototype, 'toLocaleString'); wrap(Date.prototype, 'toLocaleDateString'); wrap(Date.prototype, 'toLocaleTimeString'); wrap(Number.prototype, 'toLocaleString')
}

function start() {
  if (started) return
  started = true
  document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'
  patchGlobals()
  fixTree(document.documentElement)
  observer = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') fixText(m.target as Text)
      else if (m.type === 'attributes') fixAttrs(m.target as Element)
      else m.addedNodes.forEach(n => fixTree(n))
    }
  })
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'dir'] })
}
function stop() {
  observer?.disconnect(); observer = null
  restore.splice(0).forEach(f => f())
  started = false
  // what was translated can't be un-translated piece by piece, so reload once to get the Arabic screens back
  if (translated) { translated = false; window.location.reload() }
}

/** Call once on the client. Follows the language switch. Returns a cleanup function. */
export function installAutoEnglish(): () => void {
  const sync = () => { if (getLang() === 'en') start(); else stop() }
  sync()
  const off = onLangChange(sync)
  return () => { off(); observer?.disconnect(); observer = null; started = false }
}
