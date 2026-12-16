import { useMemo } from "react"
import { Card, Money, Page, Stat } from "@/components/bits"
import { rid, useApp, usd, type Post, type Task } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

const EARN = ["creator", "task", "survey", "prize", "gig", "tip_received", "grant"]

export function Analytics() {
  const { uid } = useApp()
  const { data: posts } = useLive<Post[]>(uid ? "posts" : null, { filter: { authorId: uid }, sort: { createdAt: -1 }, limit: 100 })
  const { data: acc } = useLive<any[]>(uid ? `accruals/${uid}/list` : null, { sort: { at: -1 }, limit: 300 })
  const { data: ledger } = useLive<any[]>(uid ? `ledger/${uid}/items` : null, { sort: { at: -1 }, limit: 300 })
  const { data: tasks } = useLive<Task[]>(uid ? "tasks" : null, { filter: { creatorId: uid }, limit: 100 })
  const t = useMemo(() => {
    const p = posts ?? []
    const views = p.reduce((n, x) => n + x.views, 0), elig = p.reduce((n, x) => n + x.eligibleViews, 0)
    return { views, elig, likes: p.reduce((n, x) => n + x.likes, 0), comments: p.reduce((n, x) => n + x.comments, 0) }
  }, [posts])
  const days = useMemo(() => {
    const today = Math.floor(Date.now() / 86400000)
    const rows = Array.from({ length: 14 }, (_, i) => ({ d: today - 13 + i, v: 0 }))
    for (const l of ledger ?? []) {
      if (l.amount > 0 && EARN.includes(l.kind)) { const r = rows.find((x) => x.d === Math.floor(l.at / 86400)); if (r) r.v += l.amount }
    }
    return rows
  }, [ledger])
  const max = Math.max(1, ...days.map((d) => d.v))
  const est = (acc ?? []).filter((a) => !a.claimed).reduce((n, a) => n + a.amount, 0)
  const conf = (acc ?? []).filter((a) => a.claimed).reduce((n, a) => n + a.amount, 0)
  const spent = (tasks ?? []).reduce((n, x) => n + (x.budget - x.escrow), 0)
  const decided = (tasks ?? []).reduce((n, x) => n + x.approved + x.rejected, 0)
  const rate = decided ? Math.round(((tasks ?? []).reduce((n, x) => n + x.approved, 0) / decided) * 100) : null
  return (
    <Page title="Analytics">
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Earnings, last 14 days</div>
        <div className="flex h-32 items-end gap-1" role="img" aria-label="Daily earnings for the last 14 days">
          {days.map((d) => <div key={d.d} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${usd(d.v, 3)} USDC`}><div className="w-full rounded-t bg-primary" style={{ height: `${Math.max(d.v ? 4 : 1, (d.v / max) * 100)}%`, opacity: d.v ? 1 : 0.25 }} /></div>)}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground"><span>{new Date((days[0].d) * 86400000).toLocaleDateString([], { month: "short", day: "numeric" })}</span><span>Today</span></div>
      </Card>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Total views" value={t.views} sub={`${t.views ? Math.round((t.elig / t.views) * 100) : 0}% eligible`} /><Stat label="Likes and comments" value={`${t.likes} / ${t.comments}`} />
        <Stat label="Estimated earnings" value={<Money micro={est} digits={3} />} sub="not collected yet" /><Stat label="Confirmed earnings" value={<Money micro={conf} digits={3} />} />
      </div>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Best posts</div>
        {!(posts ?? []).length && <div className="text-sm text-muted-foreground">Publish a post to see how it performs.</div>}
        {[...(posts ?? [])].sort((a, b) => b.views + b.likes * 3 - (a.views + a.likes * 3)).slice(0, 5).map((p) => <div key={rid(p)} className="flex items-start justify-between gap-3 text-sm"><span className="line-clamp-2 min-w-0 flex-1 break-words">{p.text}</span><span className="shrink-0 text-xs text-muted-foreground">{p.views} views · {p.likes} likes · {p.comments} comments</span></div>)}
      </Card>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Your tasks and campaigns</div>
        {!(tasks ?? []).length ? <div className="text-sm text-muted-foreground">You have not created a task.</div> : <>
          <div className="grid grid-cols-3 gap-2"><Stat label="Tasks" value={(tasks ?? []).length} /><Stat label="Paid out" value={<Money micro={spent} />} /><Stat label="Approval rate" value={rate === null ? "-" : `${rate}%`} /></div>
          {(tasks ?? []).slice(0, 6).map((x) => <div key={rid(x)} className="flex justify-between gap-2 text-sm"><span className="truncate">{x.title}</span><span className="shrink-0 text-xs text-muted-foreground">{x.approved}/{x.slots} done · {x.pending} pending</span></div>)}
        </>}
      </Card>
    </Page>
  )
}
