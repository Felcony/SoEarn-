import { useEffect, useState } from "react"
import { rid, useApp } from "@/lib/app"
import { MISSIONS, dayNow, weekNow } from "@/lib/missions"
import { useLive } from "@/hooks/use-live"

/** Counts of things the person can act on right now, for the nav badges. */
export function useBadges() {
  const { uid } = useApp()
  const [, force] = useState(0)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 30_000)
    const f = () => force((n) => n + 1)
    document.addEventListener("visibilitychange", f)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", f) }
  }, [])
  const today = Math.floor(Date.now() / 86400000)
  const { data: ci } = useLive<{ last: number; paid?: number }>(uid ? `checkins/${uid}` : null)
  const { data: acc } = useLive<any[]>(uid ? `accruals/${uid}/list` : null, { sort: { at: -1 }, limit: 200 })
  const { data: d } = useLive<any>(uid ? `missions/${uid}/p/d${dayNow()}` : null)
  const { data: w } = useLive<any>(uid ? `missions/${uid}/p/w${weekNow()}` : null)
  const { data: mine } = useLive<any[]>(uid ? "tasks" : null, { filter: { creatorId: uid }, limit: 40 })
  const { data: works } = useLive<any[]>(uid ? `works/${uid}/list` : null, { limit: 100 })
  const { data: hb } = useLive<{ spunDay?: number }>(uid ? `hub/${uid}` : null)
  const { data: fc } = useLive<{ banked: number; start: number; done?: boolean }>(uid ? `skrFaucet/${uid}` : null)
  if (!uid) return { earn: 0, tasks: 0, hub: 0 }
  let earn = 0
  if (ci && (ci.paid ?? ci.last) !== today) earn++
  else if (!ci) earn++
  if ((acc ?? []).some((a) => !a.claimed && a.amount > 0)) earn++
  for (const m of MISSIONS) {
    const doc = m.period === "d" ? d : w
    const claimed = String(doc?.claimed ?? "").split(",").includes(m.id)
    if (!claimed && (doc?.[m.kind] ?? 0) >= m.target) earn++
  }
  const review = (mine ?? []).reduce((n, t) => n + (t.status === "active" || t.pending > 0 ? (t.pending ?? 0) : 0), 0)
  const todo = (works ?? []).filter((x) => x.status === "joined").length
  void rid
  // Hub: the SKR faucet is ready to activate or collect, and the daily spin has not been used today.
  let hub = 0
  const nowS = Date.now() / 1000
  if (!fc || nowS >= fc.start + 86400) hub++
  if (hb && hb.spunDay !== today) hub++
  else if (!hb) hub++
  return { earn, tasks: review + todo, hub }
}
