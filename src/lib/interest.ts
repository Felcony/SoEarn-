// Per-device interest profile for the For You feed. It learns from what this person likes,
// comments on, saves, tips and follows. It never leaves the phone.
const KEY = "soearn_interest_v1"
type Profile = { tags: Record<string, number>; authors: Record<string, number>; at: number }
const STOP = new Set("the and for you that with this have from your are was but not they what when will can just like about would there their been more some very into than then them these those our out all any how why who has had get got".split(" "))

function load(): Profile { try { return JSON.parse(localStorage.getItem(KEY) || "") } catch { return { tags: {}, authors: {}, at: Date.now() } } }
let dirty = false
let prof = load()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prof)) } catch {} }

export function topicsOf(text: string): string[] {
  const t = text.toLowerCase()
  const tags = t.match(/#[a-z0-9_]{2,24}/g) ?? []
  const words = (t.match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w))
  return [...new Set([...tags, ...words])].slice(0, 30)
}

const WEIGHT = { like: 1, comment: 2, save: 1.5, follow: 2, view: 0.45 }
export function learn(kind: keyof typeof WEIGHT, post: { text: string; authorId: string }) {
  // Slowly forget old interests so the feed follows what you care about now.
  const days = (Date.now() - prof.at) / 86400_000
  if (days > 0.5) {
    const f = Math.pow(0.9, days)
    for (const k of Object.keys(prof.tags)) { prof.tags[k] *= f; if (prof.tags[k] < 0.05) delete prof.tags[k] }
    for (const k of Object.keys(prof.authors)) { prof.authors[k] *= f; if (prof.authors[k] < 0.05) delete prof.authors[k] }
    prof.at = Date.now()
  }
  const w = WEIGHT[kind]
  for (const t of topicsOf(post.text)) prof.tags[t] = Math.min(10, (prof.tags[t] ?? 0) + w * (t.startsWith("#") ? 1.5 : 1))
  prof.authors[post.authorId] = Math.min(10, (prof.authors[post.authorId] ?? 0) + w)
  const keys = Object.keys(prof.tags)
  if (keys.length > 400) for (const k of keys.sort((a, b) => prof.tags[a] - prof.tags[b]).slice(0, keys.length - 300)) delete prof.tags[k]
  save()
  dirty = true
}

/** 0 for a stranger's post on a topic you have never touched; rises to 1 as it matches what you engage with. */
export function affinity(post: { text: string; authorId: string }): number {
  let a = (prof.authors[post.authorId] ?? 0) * 0.15
  for (const t of topicsOf(post.text)) a += (prof.tags[t] ?? 0) * 0.04
  return Math.min(1, a)
}
export const hasInterests = () => Object.keys(prof.tags).length > 0

/** True once the person has met this author through a like, reply, save, follow or a few views. */
export const knowsAuthor = (id: string) => (prof.authors[id] ?? 0) > 0.05

// ---- Account sync: the interest profile follows the person across phones and between Cherry and the installed app ----
export function exportProfile(): string {
  const tags = Object.entries(prof.tags).sort((a, b) => b[1] - a[1]).slice(0, 120)
  const authors = Object.entries(prof.authors).sort((a, b) => b[1] - a[1]).slice(0, 40)
  const r = (n: number) => Math.round(n * 100) / 100
  return JSON.stringify({ t: Object.fromEntries(tags.map(([k, v]) => [k, r(v)])), a: Object.fromEntries(authors.map(([k, v]) => [k, r(v)])), at: Date.now(), x: actedIds() })
}
/** Merge a saved profile into this device: the larger score for each topic or author wins. */
export function mergeProfile(json: string) {
  try {
    const r = JSON.parse(json)
    let changed = false
    for (const [k, v] of Object.entries(r.t ?? {})) if (typeof v === "number" && v > (prof.tags[k] ?? 0)) { prof.tags[k] = Math.min(10, v); changed = true }
    for (const [k, v] of Object.entries(r.a ?? {})) if (typeof v === "number" && v > (prof.authors[k] ?? 0)) { prof.authors[k] = Math.min(10, v); changed = true }
    mergeActed(r.x)
    if (changed) save()
  } catch { /* ignore a bad profile */ }
}
export const isDirty = () => dirty
export const markClean = () => { dirty = false }

// ---- Posts already seen or acted on sink in For You, so the same posts do not keep coming back ----
const SKEY = "soearn_seen_v1"
type Seen = Record<string, [number, number, number]> // id -> [last seen (ms), times seen, acted 0/1]
let seenMap: Seen = (() => { try { return JSON.parse(localStorage.getItem(SKEY) || "{}") } catch { return {} } })()
const saveSeen = () => {
  try {
    const ids = Object.keys(seenMap)
    if (ids.length > 700) for (const k of ids.sort((a, b) => seenMap[a][0] - seenMap[b][0]).slice(0, ids.length - 500)) delete seenMap[k]
    localStorage.setItem(SKEY, JSON.stringify(seenMap))
  } catch { /* storage full or blocked */ }
}
export function markSeen(id: string) { const e = seenMap[id] ?? [0, 0, 0]; seenMap[id] = [Date.now(), e[1] + 1, e[2]]; saveSeen() }
export function markActed(id: string) { const e = seenMap[id] ?? [0, 0, 0]; seenMap[id] = [Date.now(), Math.max(1, e[1]), 1]; saveSeen(); dirty = true }
/** 1 for a fresh post. Posts you reacted to almost vanish; posts you already saw sink (more each time) for 3 days. */
export function postPenalty(id: string): number {
  const e = seenMap[id]
  if (!e) return 1
  if (e[2] && Date.now() - e[0] < 30 * 86400_000) return 0.03
  if (Date.now() - e[0] > 3 * 86400_000) return 1
  return e[1] >= 2 ? 0.15 : 0.4
}
export const actedIds = (): string[] => Object.entries(seenMap).filter(([, e]) => e[2]).sort((a, b) => b[1][0] - a[1][0]).slice(0, 150).map(([k]) => k)
export function mergeActed(ids: unknown) { if (!Array.isArray(ids)) return; let c = false; for (const id of ids) if (typeof id === "string" && id.length < 80 && !seenMap[id]?.[2]) { seenMap[id] = [Date.now() - 86400_000, 1, 1]; c = true } if (c) saveSeen() }
