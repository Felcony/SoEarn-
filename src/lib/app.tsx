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
export type Wallet = { available: number; pending: number; lifetime: number; releaseAt: number; locked?: number; hold?: number; holdUntil?: number }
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
// 13 permanent ranks. The rank name comes from the level; levels themselves never stop counting.
export const RANK_LIST: { from: number; name: string }[] = [
  { from: 1, name: "Newcomer" }, { from: 11, name: "Connector" }, { from: 26, name: "Contributor" }, { from: 51, name: "Creator" },
  { from: 101, name: "Explorer" }, { from: 201, name: "Pathfinder" }, { from: 351, name: "Builder" }, { from: 501, name: "Guardian" },
  { from: 751, name: "Catalyst" }, { from: 1001, name: "Pioneer" }, { from: 2001, name: "Ecosystem Leader" }, { from: 5001, name: "Architect" },
  { from: 10001, name: "SoEarn Legend" },
]
export const rankIndex = (level: number) => {
  const n = Math.max(1, Math.floor(level || 1))
  let i = 0
  RANK_LIST.forEach((r, k) => { if (n >= r.from) i = k })
  return i
}
export const rank = (level: number) => RANK_LIST[rankIndex(level)].name

import { SharedFeeds } from "@/lib/shared-feeds"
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
    // Settings load once on open, and again only when the app comes back after a long time away.
    let hiddenAt = 0
    const tick = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > 900_000) void refresh()
      hiddenAt = 0
    }
    document.addEventListener("visibilitychange", tick)
    return () => { document.removeEventListener("visibilitychange", tick) }
  }, [uid, profile?.username, refresh]) // eslint-disable-line react-hooks/exhaustive-deps

  const run: Ctx["run"] = useCallback(async (action, data = {}, opts) => {
    if (action !== "presence" && action !== "me" && action !== "viewBatch") clickBuffer[action] = (clickBuffer[action] ?? 0) + 1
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
  // The two big badge lists are opened only while something that shows a badge, or the feed, is on screen.
  const [feedsOn, setFeedsOn] = useState(false)
  const feedUsers = useRef(0)
  const want = useCallback(() => { feedUsers.current++; setFeedsOn(true); return () => { feedUsers.current--; if (feedUsers.current <= 0) setFeedsOn(false) } }, [])
  const { data: verifiedAll } = useLive<any[]>(feedsOn ? "users" : null, { filter: { verified: true }, limit: 300 })
  const { data: emosAll } = useLive<any[]>(feedsOn ? "emosBoard" : null, { limit: 500 })
  const feeds = useMemo(() => ({ verified: verifiedAll, emos: emosAll, want }), [verifiedAll, emosAll, want])
  return <AppCtx.Provider value={value}><SharedFeeds.Provider value={feeds}>{children}</SharedFeeds.Provider></AppCtx.Provider>
}
