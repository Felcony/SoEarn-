import { cherryPayer } from "@/lib/cherry-wallet"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { earn, type Res } from "@/lib/bounded"
import { getCherryState, linkCherry, onCherryState, setCherryError } from "@/lib/cherry-id"
import { isInsideCherry } from "@cherrydotfun/miniapp-sdk"
import { useCherryApp, useCherryMiniApp } from "@cherrydotfun/miniapp-sdk/react"
import { setCherryApp } from "@/lib/cherry-wallet"
import { useUser } from "@/hooks/use-user"
import { useLive } from "@/hooks/use-live"

/** Actions the person used since the last heartbeat; sent with it for the admin usage dashboard. */
export const clickBuffer: Record<string, number> = {}
export function takeClicks() { const c = { ...clickBuffer }; for (const k of Object.keys(clickBuffer)) delete clickBuffer[k]; return c }
export const USD = 1_000_000
export const usd = (micro: number | undefined, digits = 2) => ((micro ?? 0) / USD).toFixed(digits)
export const toMicro = (v: string) => Math.round(Number(v) * USD)

export type Profile = { cover?: string; username: string; avatar: string; bio: string; verified: boolean; badge?: string; badgeUntil?: number; xp: number; level: number; followers: number; following: number; posts: number; joinedAt: number; address?: string }
export type Wallet = { available: number; pending: number; lifetime: number; releaseAt: number; locked?: number }
export type Cfg = Record<string, any>
export type Post = { _key?: string; id?: string; authorId: string; authorName: string; avatar: string; text: string; createdAt: number; likes: number; comments: number; views: number; eligibleViews: number; img0?: string; img1?: string; img2?: string; img3?: string; quoteOf?: string; reposts?: number }
export type Task = { icon?: string; minFollowers?: number; campaign?: boolean; imageProof?: boolean; _key?: string; id?: string; creatorId: string; creatorName: string; title: string; instructions: string; category: string; reward: number; slots: number; filled: number; approved: number; pending: number; rejected: number; escrow: number; budget: number; verify: string; proof: string; link: string; deadline: number; status: string; createdAt: number }

type Ctx = {
  uid: string | null
  address: string | null
  email: string | null
  loading: boolean
  profile: Profile | null | undefined
  wallet: Wallet | undefined
  cfg: Cfg
  admin: boolean
  suspended: boolean
  run: <T = Record<string, unknown>>(action: string, data?: Record<string, unknown>, opts?: { quiet?: boolean }) => Promise<Res<T>>
  refresh: () => Promise<void>
  inCherry: boolean
  cherryErr: string
}
const AppCtx = createContext<Ctx | null>(null)
export const useApp = () => useContext(AppCtx)!

export function rid(doc: any): string {
  return doc?._key ?? doc?.id ?? String(doc?._id ?? "").split("/").pop() ?? ""
}
export function ago(t: number) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - t)
  if (s < 60) return "now"
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}
// Rank changes every several levels, with wider gaps as you climb. Legend has no top: it counts up every 50 levels.
const RANKS: [number, string][] = [[1, "Rookie"], [5, "Bronze"], [10, "Silver"], [20, "Gold"], [35, "Platinum"], [50, "Diamond"], [75, "Master"], [100, "Grandmaster"]]
export const rank = (level: number) => {
  const n = Math.max(1, Math.floor(level || 1))
  if (n >= 150) return n >= 200 ? `Legend ${Math.floor((n - 150) / 50) + 1}` : "Legend"
  let name = RANKS[0][1]
  for (const [from, r] of RANKS) if (n >= from) name = r
  return name
}


export function AppProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useUser()
  const uid = user?.id ?? null
  const { data: profile0, loading: pl0 } = useLive<Profile | null>(uid ? `users/${uid}` : null)
  // Once the profile has been seen, a reconnect must never bring the logo screen back.
  const seenProfile = useRef<Profile | null>(null)
  if (profile0) seenProfile.current = profile0
  if (!uid) seenProfile.current = null
  const profile = profile0 ?? (pl0 ? seenProfile.current ?? undefined : undefined)
  const pl = pl0 && !seenProfile.current
  const { data: wallet } = useLive<Wallet | null>(uid ? `wallets/${uid}` : null)
  const [meta, setMeta] = useState<{ cfg: Cfg; admin: boolean; suspended: boolean }>({ cfg: {}, admin: false, suspended: false })
  const busy = useRef(false)
  const inCherry = isInsideCherry()
  const cherry = useCherryMiniApp() as { isReady: boolean; launchToken?: string | null; error?: Error | null }
  const cherryApp = useCherryApp()
  useEffect(() => { setCherryApp((cherryApp as never) ?? null) }, [cherryApp])
  const [cherryErr, setCherryErr] = useState("")
  useEffect(() => onCherryState(() => setCherryErr(getCherryState().error)), [])
  useEffect(() => {
    if (!inCherry) return
    if (cherry.error) setCherryError("Could not connect to Cherry.")
    else if (cherry.isReady && cherry.launchToken) void linkCherry(cherry.launchToken)
  }, [inCherry, cherry.isReady, cherry.launchToken, cherry.error])

  const refresh = useCallback(async () => {
    if (!uid || busy.current) return
    busy.current = true
    const r = await earn<{ cfg: Cfg; admin: boolean; suspended: boolean }>("me")
    busy.current = false
    if (r.ok) setMeta({ cfg: r.cfg ?? {}, admin: !!r.admin, suspended: !!r.suspended })
  }, [uid])

  useEffect(() => {
    if (!uid || !profile) return
    refresh()
    const tick = () => { if (document.visibilityState === "visible") void refresh() }
    const t = setInterval(tick, 300_000)
    document.addEventListener("visibilitychange", tick)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick) }
  }, [uid, profile?.username, refresh]) // eslint-disable-line react-hooks/exhaustive-deps

  const run: Ctx["run"] = useCallback(async (action, data = {}, opts) => {
    if (action !== "presence" && action !== "me") clickBuffer[action] = (clickBuffer[action] ?? 0) + 1
    const r = await earn(action, data)
    if (!opts?.quiet) {
      if (!r.ok) toast.error(r.error ?? "That did not work.")
      else if (r.message) toast.success(r.message)
    }
    return r as never
  }, [])

  const value = useMemo<Ctx>(() => ({
    uid, address: (inCherry ? cherryPayer(cherryApp as any) : null) ?? (user as any)?.address ?? null, email: (user as any)?.email ?? null, loading: loading || (!!uid && pl), profile: profile ?? (uid && !pl ? null : undefined),
    wallet: wallet ?? undefined, cfg: meta.cfg, admin: meta.admin, suspended: meta.suspended, run, refresh, inCherry, cherryErr,
  }), [uid, user, loading, pl, profile, wallet, meta, run, refresh])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
