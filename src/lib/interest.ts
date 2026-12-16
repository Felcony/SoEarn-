// Per-device interest profile for the For You feed. It learns from what this person likes,
// comments on, saves, tips and follows. It never leaves the phone.
const KEY = "soearn_interest_v1"
type Profile = { tags: Record<string, number>; authors: Record<string, number>; at: number }
const STOP = new Set("the and for you that with this have from your are was but not they what when will can just like about would there their been more some very into than then them these those our out all any how why who has had get got".split(" "))

function load(): Profile { try { return JSON.parse(localStorage.getItem(KEY) || "") } catch { return { tags: {}, authors: {}, at: Date.now() } } }
let prof = load()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prof)) } catch {} }

export function topicsOf(text: string): string[] {
  const t = text.toLowerCase()
  const tags = t.match(/#[a-z0-9_]{2,24}/g) ?? []
  const words = (t.match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w))
  return [...new Set([...tags, ...words])].slice(0, 30)
}

const WEIGHT = { like: 1, comment: 2, save: 1.5, follow: 2, view: 0.15 }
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
}

/** 0 for a stranger's post on a topic you have never touched; rises to 1 as it matches what you engage with. */
export function affinity(post: { text: string; authorId: string }): number {
  let a = (prof.authors[post.authorId] ?? 0) * 0.15
  for (const t of topicsOf(post.text)) a += (prof.tags[t] ?? 0) * 0.04
  return Math.min(1, a)
}
export const hasInterests = () => Object.keys(prof.tags).length > 0
