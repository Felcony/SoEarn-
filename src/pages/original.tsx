import { useEffect, useState } from "react"
import { CheckCircle2, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, UsdcLogo } from "@/components/bits"
import { useApp } from "@/lib/app"

type Info = {
  on: boolean; joined: boolean; pending?: boolean; verified: boolean; followers: number; views: number; posts: number
  week: number; score?: number; weekViews: number; weekLikes: number; weekReplies: number; ok: boolean
  need: { followers: number; views: number; posts: number; min: number }; pool: number; weekEnds: number
  pay: { week: number; amount: number; score: number; status: string; releaseAt: number }[]
}

function Row({ done, title, have, need }: { done: boolean; title: string; have?: number; need?: number }) {
  const pct = need ? Math.min(100, Math.round(((have ?? 0) / need) * 100)) : 0
  return (
    <div className="flex gap-3">
      {done ? <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-primary" /> : <XCircle className="mt-0.5 size-6 shrink-0 text-muted-foreground" />}
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-snug">{title}</div>
        {need !== undefined && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
            <span className="text-sm text-muted-foreground">{(have ?? 0).toLocaleString()}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export function OriginalRewards() {
  const { uid, run, refresh } = useApp()
  const [i, setI] = useState<Info | null>(null)
  const [adult, setAdult] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = async (): Promise<any> => { const r: any = await run("ocCheck", {}, { quiet: true } as any); if (r && typeof r === "object" && "joined" in r) setI(r as Info); return r }
  useEffect(() => {
    if (!uid) return
    void (async () => {
      const r = await load()
      // Settle last week only when it is not settled yet, in as many steps as it needs.
      if (r && "joined" in r && r.settled === false) {
        for (let n = 0; n < 4; n++) { const x: any = await run("ocAuto", {}, { quiet: true }); if (!x?.more) break }
        await load()
      }
    })()
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (a: string, d: Record<string, unknown>) => { setBusy(true); await run(a, d); setBusy(false); refresh(); await load() }
  const now = Math.floor(Date.now() / 1000)
  if (!i) return <Card className="text-sm text-muted-foreground">Loading…</Card>
  if (!i.on) return <Card className="text-sm text-muted-foreground">Original Content Rewards are closed right now.</Card>
  return (
    <>
      <Card className="flex flex-col gap-2 bg-primary/10">
        <div className="text-lg font-bold">Original Content Rewards</div>
        <div className="text-sm text-muted-foreground">Post original content in the feed. Verified members earn from the engagement their posts get.</div>
      </Card>
      {!i.joined ? (
        <Card className="flex flex-col gap-4">
          <div className="text-base font-bold">{i.ok ? "You qualify" : "You are a few steps away"}</div>
          <Row done={i.verified} title="Have an active verified badge (blue or gold)" />
          {i.need.followers > 0 && <Row done={i.followers >= i.need.followers} title={`Have at least ${i.need.followers} verified followers`} have={i.followers} need={i.need.followers} />}
          {i.need.views > 0 && <Row done={i.views >= i.need.views} title={`Have at least ${i.need.views} verified views in the last 90 days`} have={i.views} need={i.need.views} />}
          {i.need.posts > 0 && <Row done={i.posts >= i.need.posts} title={`Post at least ${i.need.posts} original posts in the last 30 days`} have={i.posts} need={i.need.posts} />}
          <div className="text-xs text-muted-foreground">Views, likes and replies only count when they come from verified accounts. Views are counted from when this program started. Original means your own words or photos: no copying, no promotion, no links.</div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I am 18 or older and accept the rules. Rewards unlock after a 7 day hold and can be cancelled for abuse.</label>
          <Button disabled={!i.ok || !adult || busy || !!i.pending} onClick={() => go("ocJoin", { accept: true, adult: true })}>{i.pending ? "Request sent. Waiting for approval" : "Request to join"}</Button>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3">
          <div className="font-semibold">This week</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-secondary p-2"><div className="text-lg font-bold">{i.weekViews}</div><div className="text-xs text-muted-foreground">Verified views</div></div>
            <div className="rounded-xl bg-secondary p-2"><div className="text-lg font-bold">{i.weekLikes}</div><div className="text-xs text-muted-foreground">Verified likes</div></div>
            <div className="rounded-xl bg-secondary p-2"><div className="text-lg font-bold">{i.weekReplies}</div><div className="text-xs text-muted-foreground">Verified replies</div></div>
          </div>
          <div className="text-sm">Your score: <b>{i.score ?? 0}</b>{(i.score ?? 0) < i.need.min ? ` (you need ${i.need.min} to earn this week)` : ""}</div>
          <div className="text-xs text-muted-foreground">Views are 1 point, likes 3, replies 5. Each verified account counts once per post for views, and once per week for likes and replies. The week ends in about {Math.max(0, Math.ceil((i.weekEnds - now) / 86400))} day(s).</div>
        </Card>
      )}
      {i.pay.length > 0 && (
        <Card className="flex flex-col gap-2">
          <div className="font-semibold">Your rewards</div>
          {i.pay.map((p) => (
            <div key={p.week} className="flex items-center justify-between gap-2 text-sm">
              <div><div className="font-medium">${(p.amount / 1e6).toFixed(2)} <UsdcLogo size={14} />USDC · week {p.week}</div><div className="text-xs text-muted-foreground">{p.status === "paid" ? "Added to Earn" : p.status === "cancelled" ? "Cancelled" : p.releaseAt > now ? `Unlocks in ${Math.ceil((p.releaseAt - now) / 86400)} day(s)` : "Ready"}</div></div>
              {p.status === "held" && p.releaseAt <= now && <Button size="sm" disabled={busy} onClick={() => go("ocCollect", { week: p.week })}>Collect</Button>}
            </div>
          ))}
        </Card>
      )}
    </>
  )
}
