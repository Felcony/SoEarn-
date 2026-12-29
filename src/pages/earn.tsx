import { useState } from "react"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { Card, Money, Page, Stat } from "@/components/bits"
import { rank, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { Missions } from "@/pages/earn-extras"

export function Earn() {
  const { uid, run, profile, cfg, refresh } = useApp()
  const { data: ci } = useLive<{ streak: number; last: number; best: number; total: number; paid?: number }>(uid ? `checkins/${uid}` : null)
  const { data: acc } = useLive<any[]>(uid ? `accruals/${uid}/list` : null, { sort: { at: -1 }, limit: 200 })
  const { data: pool } = useLive<{ balance: number }>("config/pool")
  const [busy, setBusy] = useState(false)
  const [pop, setPop] = useState(false)
  const today = Math.floor(Date.now() / 86400000)
  const done = (ci?.paid ?? ci?.last) === today
  const streak = ci && (ci.last === today || ci.last === today - 1) ? ci.streak : 0
  const est = (acc ?? []).filter((a) => !a.claimed).reduce((n, a) => n + a.amount, 0)
  const conf = (acc ?? []).filter((a) => a.claimed).reduce((n, a) => n + a.amount, 0)
  const by = (k: string) => (acc ?? []).filter((a) => a.kind === k).reduce((n, a) => n + a.amount, 0)
  const xp = profile?.xp ?? 0, lvl = profile?.level ?? 1
  const base = 50 * (lvl - 1) ** 2, next = 50 * lvl ** 2
  async function act(a: string) { setBusy(true); const r: any = await run(a); setBusy(false); refresh(); if (a === "checkin" && r?.ok !== false) { setPop(true); setTimeout(() => setPop(false), 900) } }
  return (
    <Page title="Mission">
      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between"><div className="font-semibold">Rank: {rank(lvl)} · Level {lvl}</div><div className="text-sm text-muted-foreground">{xp} / {next} XP</div></div>
        <div className="h-2 rounded-full bg-secondary"><div className="h-2 rounded-full bg-violet-400" style={{ width: `${Math.min(100, ((xp - base) / (next - base)) * 100)}%` }} /></div>
        <div className="text-xs text-muted-foreground">Earn XP by posting, commenting, checking in and finishing tasks.</div>
      </Card>
      <Missions />
      <Card className="flex flex-col gap-2 bg-primary/10"><div className="font-semibold">SoEarn Creators</div><div className="text-sm text-muted-foreground">Post about SoEarn on X, YouTube or TikTok and earn up to $4 a post, plus view bonuses.</div><Button asChild variant="outline"><Link to="/hub?tab=creators">Open Creators</Link></Button></Card>
      {est > 0 && <Card className="flex flex-col gap-3">
        <div className="font-semibold">Earnings to collect</div>
        <div className="grid grid-cols-2 gap-2"><Stat label="Estimated (to collect)" value={<Money micro={est} digits={3} />} /><Stat label="Confirmed" value={<Money micro={conf} digits={3} />} /></div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs"><Stat label="Views" value={(acc ?? []).filter((a) => a.kind === "view").length} sub={`${(by("view") / 1e6).toFixed(3)} USDC`} /><Stat label="Comments" value={(acc ?? []).filter((a) => a.kind === "comment").length} sub={`${(by("comment") / 1e6).toFixed(3)} USDC`} /><Stat label="Other" value={(acc ?? []).filter((a) => ["checkin", "mission", "referral", "creator"].includes(a.kind)).length} sub={`${((by("checkin") + by("mission") + by("referral") + by("creator")) / 1e6).toFixed(3)} USDC`} /></div>
        <Button disabled={busy || est <= 0} onClick={() => act("collect")}>Collect earnings</Button>
        <div className="text-xs text-muted-foreground">Collected earnings are held as pending for {Math.round((cfg.holdSecs ?? 600) / 60)} minutes, then move to your available balance. Rewards come from the funded pool ({((pool?.balance ?? 0) / 1e6).toFixed(2)} USDC left). Only genuine views from other active users count{(cfg.dailyViewCap ?? 100) < 100000 ? `, up to ${cfg.dailyViewCap ?? 100} a day` : ""}.</div>
      </Card>}
      {(acc ?? []).length > 0 && <div className="sr-only">{rid(acc![0])}</div>}
    </Page>
  )
}
