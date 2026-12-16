import EN from "@/i18n/en.json"

export const LANGS: [string, string][] = [
  ["en", "English"], ["fr", "Français"], ["es", "Español"], ["pt", "Português"], ["ar", "العربية"], ["hi", "हिन्दी"], ["id", "Bahasa Indonesia"], ["tr", "Türkçe"], ["ru", "Русский"], ["zh", "简体中文"],
  ["ja", "日本語"], ["ko", "한국어"], ["de", "Deutsch"], ["it", "Italiano"], ["sw", "Kiswahili"], ["ha", "Hausa"], ["yo", "Yorùbá"], ["ig", "Igbo"], ["vi", "Tiếng Việt"],
  ["th", "ไทย"], ["fil", "Filipino"], ["bn", "বাংলা"], ["ur", "اردو"], ["fa", "فارسی"], ["nl", "Nederlands"], ["pl", "Polski"], ["uk", "Українська"], ["am", "አማርኛ"], ["zu", "isiZulu"], ["ro", "Română"],
]
const CODES = new Set(LANGS.map((l) => l[0]))
const RTL = new Set(["ar", "ur", "fa"])
const KEY = "soearn_lang"
const EN_SET = new Set<string>(EN as string[])

export function getLang(): string {
  try {
    const s = localStorage.getItem(KEY)
    if (s && CODES.has(s)) return s
    for (const l of navigator.languages ?? [navigator.language]) {
      const c = String(l).toLowerCase()
      if (c.startsWith("pcm")) return "pcm"
      const base = c.split("-")[0]
      if (c.startsWith("zh")) return "zh"
      if (CODES.has(base)) return base
    }
  } catch { /* storage blocked */ }
  return "en"
}
export function setLang(code: string) {
  try { localStorage.setItem(KEY, code) } catch { /* ignore */ }
  location.reload()
}

let lang = "en"
let dict: Record<string, string> = {}
const pending = new Set<string>()
const asked = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined
const textNodes = new WeakMap<Text, { en: string; tr: string }>()
const attrs = ["placeholder", "aria-label", "title", "alt"]
const attrMem = new WeakMap<Element, Record<string, { en: string; tr: string }>>()

const save = () => { try { localStorage.setItem(`soearn_i18n_${lang}`, JSON.stringify(dict)) } catch { /* full */ } }

/** Splits a text node into its leading space, the text itself, and its trailing space. */
const parts = (s: string) => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!; return [m[1], m[2].replace(/\s+/g, " "), m[3]] as const }

function lookup(raw: string): string | null {
  const [a, core, b] = parts(raw)
  if (!core || !EN_SET.has(core)) return null
  const t = dict[core]
  if (t) return a + t + b
  if (!asked.has(core)) { pending.add(core); queue() }
  return null
}

function queue() {
  clearTimeout(timer)
  timer = setTimeout(flush, 250)
}
const MM: Record<string, string> = { zh: "zh-CN", fil: "tl", pt: "pt-PT" }
let blockedUntil = 0
let active = 0
const dec = (h: string) => { const t = document.createElement("textarea"); t.innerHTML = h; return t.value }
/** Free machine translation, called straight from the phone. No app credits are used. */
async function mm(text: string): Promise<string | null> {
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|${MM[lang] ?? lang}&de=info@emostically.com`)
    const j = await r.json()
    const t = String(j?.responseData?.translatedText ?? "")
    if (Number(j?.responseStatus) !== 200 || !t || /MYMEMORY WARNING|INVALID|QUERY LENGTH/i.test(t)) { if (/WARNING/i.test(t) || Number(j?.responseStatus) === 429) blockedUntil = Date.now() + 3600_000; return null }
    return dec(t)
  } catch { return null }
}
async function flush() {
  if (Date.now() < blockedUntil) return
  const batch = [...pending].slice(0, 60)
  if (!batch.length) return
  batch.forEach((b) => { pending.delete(b); asked.add(b) })
  let done = 0
  const next = async () => {
    for (let en = batch.shift(); en !== undefined; en = batch.shift()) {
      if (Date.now() < blockedUntil) return
      const t = await mm(en)
      if (t) { dict[en] = t; done++; if (done % 8 === 0) { save(); applyAll(document.body) } } else asked.delete(en)
    }
  }
  active++
  await Promise.all([next(), next(), next(), next()])
  active--
  if (done) { save(); applyAll(document.body) }
  if (pending.size && !active) queue()
}

function doText(n: Text) {
  const mem = textNodes.get(n)
  const cur = n.data
  if (mem && cur === mem.tr) return
  const tr = lookup(cur)
  if (tr !== null) { textNodes.set(n, { en: cur, tr }); n.data = tr }
}
function doAttrs(el: Element) {
  for (const a of attrs) {
    const v = el.getAttribute(a)
    if (!v) continue
    const m = attrMem.get(el)?.[a]
    if (m && v === m.tr) continue
    const tr = lookup(v)
    if (tr !== null) { const rec = attrMem.get(el) ?? {}; rec[a] = { en: v, tr }; attrMem.set(el, rec); el.setAttribute(a, tr) }
  }
}
function applyAll(root: Node) {
  if (root.nodeType === 3) { doText(root as Text); return }
  if (root.nodeType !== 1) return
  const el = root as Element
  if (el.closest("[translate=no],script,style,textarea,code")) return
  doAttrs(el)
  const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  let n: Node | null
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) { if (!(n.parentElement?.closest("[translate=no],script,style,textarea,code"))) doText(n as Text) }
    else doAttrs(n as Element)
  }
}

/** Starts translating the screen into the chosen language. English needs nothing. */
export function startI18n() {
  lang = getLang()
  document.documentElement.lang = lang
  document.documentElement.dir = RTL.has(lang) ? "rtl" : "ltr"
  if (lang === "en") return
  try { dict = JSON.parse(localStorage.getItem(`soearn_i18n_${lang}`) || "{}") } catch { dict = {} }
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") doText(m.target as Text)
      else if (m.type === "attributes") doAttrs(m.target as Element)
      else m.addedNodes.forEach((n) => applyAll(n))
    }
  })
  obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: attrs })
  applyAll(document.body)
}

const trCache = new Map<string, string>()
let trLoaded = false
const trKey = () => `soearn_tr_${getLang()}`
function trLoad() {
  if (trLoaded) return
  trLoaded = true
  try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(trKey()) || "{}") as Record<string, string>)) trCache.set(`${getLang()}:${k}`, v) } catch { /* ignore */ }
}
function trSave() {
  try {
    const pre = `${getLang()}:`
    const rows = [...trCache.entries()].filter(([k]) => k.startsWith(pre)).slice(-250).map(([k, v]) => [k.slice(pre.length), v])
    localStorage.setItem(trKey(), JSON.stringify(Object.fromEntries(rows)))
  } catch { /* storage full */ }
}
export const cachedTranslation = (text: string) => { trLoad(); return trCache.get(`${getLang()}:${text}`) ?? null }
/** Splits long text into pieces the free service accepts, keeping sentence ends together. */
function chunks(text: string): string[] {
  const out: string[] = []
  let cur = ""
  for (const part of text.split(/(?<=[.!?\n])\s*/)) {
    if ((cur + part).length > 420 && cur) { out.push(cur); cur = "" }
    cur += (cur ? " " : "") + part
    while (cur.length > 450) { out.push(cur.slice(0, 450)); cur = cur.slice(450) }
  }
  if (cur.trim()) out.push(cur)
  return out
}
/** Translates any text (a post or comment) into the user's language, detecting the source language. Free, no app credits. */
export async function translateText(text: string): Promise<string | null> {
  trLoad()
  const target = getLang()
  const key = `${target}:${text}`
  const hit = trCache.get(key)
  if (hit) return hit
  const outs: string[] = []
  for (const c of chunks(text)) {
    try {
      const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c)}&langpair=Autodetect|${MM[target] ?? target}&de=info@emostically.com`)
      const j = await r.json()
      const t = String(j?.responseData?.translatedText ?? "")
      if (Number(j?.responseStatus) !== 200 || !t || /MYMEMORY WARNING|INVALID|QUERY LENGTH/i.test(t)) return null
      outs.push(dec(t))
    } catch { return null }
  }
  const res = outs.join(" ").trim()
  if (res) { trCache.set(key, res); trSave() }
  return res || null
}

const EN_WORDS = new Set("the an and or but is are was were be been to of in on at for with this that it its i you she we they my your our us not yes does did have has had will can just from what who how why when where about all more very here there up out if than then them his her their one get got like love good great new today now thanks thank please because would could should which while make every always never after before over into only still really people time day year back first last next best want need know think going being those these some any other such much many most each well also even own same too".split(" "))
/** True when the text reads like English, so English readers are not offered a pointless Translate link. */
export function looksEnglish(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  if (!letters.length) return true
  const odd = letters.filter((c) => c.charCodeAt(0) > 591).length
  if (odd / letters.length > 0.2) return false
  const words = text.toLowerCase().match(/[a-z']+/g) ?? []
  if (words.length < 4) return true
  const hits = words.filter((w) => EN_WORDS.has(w)).length
  return hits / words.length >= 0.12
}
