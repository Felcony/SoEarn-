import { useEffect, useState } from "react"
import { boot } from "@/lib/bounded"

export type LiveOptions = {
  /** MongoDB-style filter, e.g. `{ status: "open" }`. */
  filter?: Record<string, unknown>
  /** Server-side sort, e.g. `{ createdAt: -1 }`. */
  sort?: Record<string, number>
  /** Cap how many documents the live feed tracks. */
  limit?: number
}

export type LiveResult<T> = {
  /** The full current value: an array for a collection path, the document (or null) for a document path. */
  data: T | undefined
  /** True until the first delivery. */
  loading: boolean
  /** The last subscription error. A reconnect after sign-in clears itself on the next delivery. */
  error: Error | null
}

/**
 * Live data from a Bounded path that re-renders whenever any writer changes it.
 *
 *   const { data: posts, loading } = useLive<Post[]>("posts", { sort: { createdAt: -1 }, limit: 50 })
 *
 * Pass null to wait (for example until the user is known).
 */
// Last delivery per path, so a remounted screen paints instantly and a dropped connection never blanks it.
const cache = new Map<string, unknown>()
const MAX_CACHE = 60
const emptyOk = new Set<string>()
const STORE = "soearn_live_v1"
const STORE_OWNER = "soearn_live_owner"
// Survive reloads: paint the last list at once, then refresh it from the live feed.
export function setLiveOwner(id: string | null) {
  try {
    const prev = localStorage.getItem(STORE_OWNER)
    if (id && prev !== id) { localStorage.removeItem(STORE); cache.clear() }
    if (id) localStorage.setItem(STORE_OWNER, id)
  } catch {}
}
try {
  const raw = localStorage.getItem(STORE)
  if (raw) for (const [k, v] of Object.entries(JSON.parse(raw))) cache.set(k, v)
} catch {}
let saveTimer: ReturnType<typeof setTimeout> | undefined
function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      const out: Record<string, unknown> = {}
      let size = 0
      for (const [k, v] of cache) { const j = JSON.stringify(v); if (j.length > 60_000) continue; size += j.length; if (size > 400_000) break; out[k] = v }
      localStorage.setItem(STORE, JSON.stringify(out))
    } catch {}
  }, 800)
}
export function clearLiveCache() { cache.clear(); try { localStorage.removeItem(STORE) } catch {} }
// One "the app came back" signal for every live query: reconnect instead of waiting on a dead socket.
let wake = 0
const wakeListeners = new Set<() => void>()
let hiddenAt = 0
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > 20_000) { wake++; wakeListeners.forEach((f) => f()) }
  })
  window.addEventListener("online", () => { wake++; wakeListeners.forEach((f) => f()) })
}

/** Every live query reconnects: used when the real sign-in has just been restored, so nothing stays empty from before it. */
export function rewake() { wake++; wakeListeners.forEach((f) => f()) }

export function useLive<T = unknown>(path: string | null | undefined, options?: LiveOptions): LiveResult<T> {
  const optionsKey = options ? JSON.stringify(options) : ""
  const key = path ? `${path}|${optionsKey}` : ""
  const fromCache = (k: string): LiveResult<T> => (k && cache.has(k) ? { data: cache.get(k) as T, loading: false, error: null } : { data: undefined, loading: !!k, error: null })
  const [result, setResult] = useState<LiveResult<T>>(() => fromCache(key))
  const [seen, setSeen] = useState<string>(key)
  const [tick, setTick] = useState(wake)
  useEffect(() => {
    const f = () => setTick(wake)
    wakeListeners.add(f)
    return () => { wakeListeners.delete(f) }
  }, [])

  useEffect(() => {
    setSeen(key)
    if (!path) {
      setResult({ data: undefined, loading: false, error: null })
      return
    }
    let active = true
    let unsubscribe: (() => Promise<void>) | undefined
    const startedAt = Date.now()
    // Keep whatever we last had for this path on screen while (re)connecting.
    setResult((previous) => {
      const c = fromCache(key)
      return c.data !== undefined ? c : { data: seen === key ? previous.data : undefined, loading: true, error: null }
    })
    // Safety net: some webviews (Cherry) never deliver the live feed. If nothing arrives, read the data directly,
    // then keep reading only while the SDK has no open socket and the tab is visible: 30 s, 60 s, 120 s, then every 5 minutes.
    let delivered = false
    let poll: ReturnType<typeof setTimeout> | undefined
    const readOnce = async (): Promise<any> => {
      const sdk: any = await boot()
      const r: any = await sdk.get(path, { ...(optionsKey ? JSON.parse(optionsKey) : {}) })
      const data = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : r?.data ?? r
      if (active && !delivered && data !== undefined) { cache.set(key, data); persist(); setResult({ data: data as T, loading: false, error: null }) }
      return sdk
    }
    const fail = (error: unknown) => {
      if (active) setResult((previous) => ({ ...previous, loading: false, error: error instanceof Error ? error : new Error(String(error)) }))
      // An error with a code (for example subscription_limit) will not fix itself: one read, then stop.
      if (active && !delivered && (error as any)?.code) {
        if (poll) clearTimeout(poll)
        poll = undefined
        stopped = true
        void readOnce().catch(() => {})
      }
    }
    let stopped = false
    let step = 0
    const DELAYS = [30_000, 60_000, 120_000]
    const direct = async () => {
      if (!active || delivered || stopped) return
      const first = step === 0
      let sdk: any = null
      if (first || document.visibilityState === "visible") {
        try { sdk = first ? await readOnce() : await boot() } catch { /* try again below */ }
        if (!first && sdk && !sdk.hasActiveConnection?.()) { try { await readOnce() } catch { /* try again below */ } }
      }
      if (active && !delivered && !stopped) poll = setTimeout(direct, DELAYS[step] ?? 300_000)
      step++
    }
    poll = setTimeout(direct, 6000)
    boot()
      .then((sdk) =>
        sdk.subscribe(path, {
          ...(optionsKey ? JSON.parse(optionsKey) : {}),
          onData: (data: T) => {
            if (!active) return
            delivered = true
            if (poll) clearTimeout(poll)
            // A reconnect can briefly deliver an empty list before the real one; don't blank a screen that had content.
            const had = cache.get(key)
            if (Array.isArray(data) && data.length === 0 && Array.isArray(had) && had.length > 0 && Date.now() - startedAt < 6000) {
              // Probably socket warm-up, but it can also be real (everything was deleted). Settle on empty if nothing else arrives.
              const snap = cache.get(key)
              setTimeout(() => { if (active && cache.get(key) === snap) { cache.set(key, data); persist(); setResult({ data, loading: false, error: null }) } }, 3500)
              return
            }
            if (cache.size >= MAX_CACHE && !cache.has(key)) { const victim = [...cache.keys()].find((k) => !k.startsWith("users/") && !k.startsWith("wallets/")) ?? (cache.keys().next().value as string); cache.delete(victim) }
            // An empty first delivery with nothing cached is often just the socket warming up: keep showing the loader briefly.
            if (Array.isArray(data) && data.length === 0 && !had && !emptyOk.has(key)) {
              emptyOk.add(key)
              setTimeout(async () => {
                if (!active) return
                // Confirm with a direct read before showing an empty screen: a slow socket often delivers [] first.
                try {
                  const sdk2 = await boot()
                  const r2: any = await (sdk2 as any).get(path, { ...(optionsKey ? JSON.parse(optionsKey) : {}) })
                  const d2 = Array.isArray(r2) ? r2 : Array.isArray(r2?.data) ? r2.data : r2?.data ?? r2
                  if (active && Array.isArray(d2) && d2.length) { cache.set(key, d2); persist(); setResult({ data: d2 as T, loading: false, error: null }); return }
                } catch { /* fall through to the empty state */ }
                if (active) setResult((r) => (r.loading ? { data, loading: false, error: null } : r))
              }, 2500)
              return
            }
            cache.set(key, data)
            persist()
            setResult({ data, loading: false, error: null })
          },
          onError: fail,
        })
      )
      .then((stop) => {
        if (active) unsubscribe = stop
        else void stop()
      })
      .catch(fail)
    return () => {
      active = false
      if (poll) clearTimeout(poll)
      void unsubscribe?.()
    }
  }, [key, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // Between a path change and its effect, report loading (or cached data) so callers never see another path's data.
  if (seen !== key) return fromCache(key)
  return result
}
