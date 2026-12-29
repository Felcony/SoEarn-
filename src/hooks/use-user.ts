import { useSyncExternalStore } from "react"
import { onUser, type User } from "@/lib/bounded"
import { setLiveOwner, rewake } from "@/hooks/use-live"
import { IN_CHERRY, getCherryState, onCherryState } from "@/lib/cherry-id"

type AuthState = { user: User | null; loading: boolean }

// One listener for the whole app, started by the first component that asks.
// A person who was signed in a moment ago sees the app straight away (from the saved cache) while the SDK restores the
// real session in the background, instead of a logo screen on every launch. If the session turned out to be gone,
// the normal sign-out path takes over.
function remembered(): AuthState {
  try {
    const id = localStorage.getItem("soearn_lastuid")
    if (id && !IN_CHERRY && sessionStorage.getItem("soearn_signout") !== "1") return { user: { id, address: null, email: null, isAnonymous: false } as unknown as User, loading: false }
  } catch { /* ignore */ }
  return { user: null, loading: true }
}
let state: AuthState = remembered()
const listeners = new Set<() => void>()
let started = false
let session: AuthState = state

/** Inside Cherry the browser holds a guest session; the person acts as their Cherry-linked account. */
function effective(s: AuthState): AuthState {
  if (!IN_CHERRY) return s
  const c = getCherryState()
  if (c.identity && s.user) return { user: { ...s.user, id: c.identity.uid, address: c.identity.wallet, isAnonymous: false, email: null } as User, loading: false }
  return { user: null, loading: !c.error }
}

let lastId: string | null | undefined = state.user?.id
if (state.user?.id) setLiveOwner(state.user.id)
let dropTimer: ReturnType<typeof setTimeout> | undefined
/** A brief null from the SDK (token refresh on a weak connection) must not look like a sign-out. */
function guarded(raw: AuthState) {
  if (dropTimer) { clearTimeout(dropTimer); dropTimer = undefined }
  let explicit = false
  try { explicit = sessionStorage.getItem("soearn_signout") === "1" } catch { /* ignore */ }
  if (!raw.user && !raw.loading && lastId && !explicit) {
    // Weak connections can take a while to refresh the token. Wait, then ask the SDK once more before treating it as a sign-out.
    dropTimer = setTimeout(async () => {
      dropTimer = undefined
      try {
        const sdk = await import("@/lib/bounded").then((m) => m.boot())
        const cur = (await sdk.waitForAuthReady().catch(() => null)) ?? sdk.getCurrentUser?.() ?? null
        if (cur) { publish({ user: cur as User, loading: false }); return }
      } catch { /* fall through */ }
      publish(raw)
    }, 45_000)
    return
  }
  publish(raw)
}
function publish(raw: AuthState) {
  session = raw
  state = effective(raw)
  const id = state.user?.id ?? null
  setLiveOwner(id) // never show one person's cached data to another
  lastId = id
  try { if (id && !IN_CHERRY) localStorage.setItem("soearn_lastuid", id); else if (!id && !raw.loading) localStorage.removeItem("soearn_lastuid") } catch { /* ignore */ }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  if (!started) {
    started = true
    if (IN_CHERRY) onCherryState(() => publish(session))
    let first = true
    let lastId: string | null = null
    onUser((user) => { guarded({ user, loading: false }); const id = user?.id ?? null; if (first || (id && id !== lastId)) { first = false; rewake() } lastId = id }).catch(() => guarded({ user: null, loading: false }))
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The signed-in user (`{ id, address, email }`, use `id` for ownership) or null.
 * `loading` is true until the SDK has restored any saved session, so render a
 * skeleton rather than a connect prompt while it is true.
 */
export function useUser(): AuthState {
  return useSyncExternalStore(subscribe, () => state)
}
