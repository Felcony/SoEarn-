import { isInsideCherry } from "@cherrydotfun/miniapp-sdk"
import { boot, earn, guestSignIn, signOut } from "@/lib/bounded"
import { rewake } from "@/hooks/use-live"

export const IN_CHERRY = (() => { try { return isInsideCherry() } catch { return false } })()
export type CherryIdentity = { uid: string; wallet: string; name: string }
type St = { identity: CherryIdentity | null; error: string; linking: boolean }
const CK = "soearn_cherry_identity"
// Last verified identity on this device: shows the app instantly while the server re-verifies the launch token.
const cached = (() => { try { return IN_CHERRY ? (JSON.parse(localStorage.getItem(CK) ?? "null") as CherryIdentity | null) : null } catch { return null } })()
let st: St = { identity: cached?.uid ? cached : null, error: "", linking: IN_CHERRY }
const subs = new Set<() => void>()
export const getCherryState = () => st
export const onCherryState = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } }
const set = (p: Partial<St>) => { st = { ...st, ...p }; subs.forEach((f) => f()) }
let lastToken: string | null = null

/** Signs in silently from Cherry's launch token: guest session, then the server maps it to the person's Cherry account. */
export async function linkCherry(token: string | null = lastToken) {
  if (!token) return
  lastToken = token
  set({ linking: true, error: "" })
  try {
    const sdk = await boot()
    let cur = (await sdk.waitForAuthReady().catch(() => null)) ?? sdk.getCurrentUser?.() ?? null
    if (cur && !(cur as any).isAnonymous) { await signOut().catch(() => {}); cur = null }
    if (!cur) cur = await guestSignIn()
    if (!cur) throw new Error("Could not start your session.")
    const r = await earn<{ uid: string; wallet: string; name: string }>("cherryLink", { token })
    if (!r.ok) throw new Error(r.error ?? "Cherry sign-in failed.")
    const identity = { uid: r.uid, wallet: r.wallet, name: r.name }
    try { localStorage.setItem(CK, JSON.stringify(identity)) } catch { /* private mode */ }
    set({ identity, linking: false })
    rewake(); setTimeout(rewake, 2500)
  } catch (e) {
    try { localStorage.removeItem(CK) } catch { /* ignore */ }
    set({ identity: null, linking: false, error: e instanceof Error ? e.message : "Cherry sign-in failed." })
  }
}
export const setCherryError = (m: string) => { if (!st.identity) set({ linking: false, error: m }) }
