import { useEffect, useState } from "react"
import { Link } from "react-router"
import { Check, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Verified, badgeOf } from "@/components/bits"
import { usd, useApp } from "@/lib/app"
import { cn } from "@/lib/utils"

const PLANS = [
  { k: "blue", name: "Individual", month: 1, title: "Get a blue checkmark", intro: "Stand out, earn more, keep more.", perks: ["Free 100 EMOS IOU the moment you verify, then 100 more every 35 days", "Stake your EMOS to earn $SKR from the faucet", "Launch your own token from a post and earn 50% of its trading fees", "Cash out from just 1 USDC (everyone else needs 5)", "A blue checkmark on your profile, posts and comments", "Edit posts after publishing and pin your best one to the top", "Write longer posts, up to 2,500 characters", "2 live stories a day instead of 1"] },
  { k: "gold", name: "Organization", month: 10, title: "Get a gold checkmark", intro: "Everything in Individual, and:", perks: ["The gold checkmark: the mark of a real brand, team or project", "Free 100 EMOS IOU on verify, then 100 more every 35 days", "Launch tokens from your posts and earn 50% of trading fees", "Cash out from just 1 USDC (everyone else needs 5)", "Long-form posts up to 4,000 characters", "4 live stories a day to keep your community hooked", "Edit posts and pin one to your profile", "Get noticed in the feed and the leaderboards"] },
] as const

export function VerifySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, wallet, run, refresh } = useApp()
  const [plan, setPlan] = useState<"blue" | "gold">("blue")
  const [period, setPeriod] = useState<"month" | "year">("month")
  const [busy, setBusy] = useState(false)
  const cur = badgeOf(profile)
  const until = profile?.badgeUntil
  const bal = wallet?.available ?? 0
  // Swiping back closes the sheet instead of leaving the page underneath it.
  useEffect(() => {
    if (!open) return
    let byPop = false
    history.pushState({ ...(history.state ?? {}), soearnVerify: 1 }, "")
    const pop = () => { byPop = true; onClose() }
    window.addEventListener("popstate", pop)
    return () => { window.removeEventListener("popstate", pop); if (!byPop && history.state?.soearnVerify) history.back() }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = PLANS.find((x) => x.k === plan)!
  const price = period === "year" ? p.month * 10 : p.month
  const blocked = cur === "gold" && plan === "blue"
  async function buy() {
    setBusy(true)
    const r = await run("verifySubscribe", { kind: plan, period })
    setBusy(false)
    if (r.ok) { toast.success("Verified. Thank you!"); refresh(); onClose() }
  }
  const card = (on: boolean) => cn("flex-1 rounded-2xl border-2 p-4 text-left transition", on ? "border-sky-500 bg-sky-500/10" : "border-border bg-card")
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto flex h-[100svh] max-h-[100svh] max-w-2xl flex-col gap-0 rounded-none border-0 bg-background p-0 [&>button]:hidden">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="flex items-center gap-3 px-4 pt-4">
          <button onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-secondary"><X className="size-5" /></button>
        </div>
        <SheetTitle className="px-5 pt-4 text-center text-3xl font-extrabold leading-tight">{p.title}</SheetTitle>
        <div className="mx-4 mt-4 flex rounded-full bg-secondary p-1">
          {PLANS.map((x) => <button key={x.k} onClick={() => setPlan(x.k)} className={cn("flex-1 rounded-full py-2.5 text-sm font-semibold", plan === x.k ? "bg-background shadow" : "text-muted-foreground")}>{x.name}</button>)}
        </div>
        <div className="px-5 pb-4 pt-4">
          {cur && <div className="mb-3 flex items-center gap-2 rounded-xl bg-secondary/60 p-3 text-sm"><Verified u={profile} size={22} />{until ? `Active until ${new Date(until * 1000).toLocaleDateString()}` : "Active. Granted by SoEarn."}</div>}
          <div className="flex items-center gap-3"><Verified u={{ verified: true, badge: p.k }} size={34} /><div className="text-lg font-semibold text-muted-foreground">{p.intro}</div></div>
          <div className="mt-4 text-sm font-semibold text-muted-foreground">SoEarn benefits</div>
          <div className="mt-2 border-t" />
          <ul className="mt-3 flex flex-col gap-3.5">
            {p.perks.map((t) => <li key={t} className="flex items-start gap-3 text-[15px]"><Check className="mt-0.5 size-5 shrink-0 text-primary" />{t}</li>)}
          </ul>
        </div>
        </div>
        <div className="border-t bg-background px-4 pb-5 pt-3">
          <div className="flex gap-3">
            <button className={card(period === "month")} onClick={() => setPeriod("month")}><div className="text-xl font-extrabold">${p.month}<span className="ml-1 text-sm font-medium text-muted-foreground">monthly</span></div></button>
            <button className={card(period === "year")} onClick={() => setPeriod("year")}><div className="text-xl font-extrabold">${p.month * 10}<span className="ml-1 text-sm font-medium text-muted-foreground">yearly</span></div><div className="text-xs text-muted-foreground">${(p.month * 10 / 12).toFixed(2)}/month</div><div className="text-xs font-semibold text-sky-500">Save 17%</div></button>
          </div>
          <Button className="mt-3 h-14 w-full rounded-full text-base font-bold" disabled={busy || blocked || bal < price * 1e6} onClick={buy}>{busy ? "..." : blocked ? "Your Organization badge is active" : bal < price * 1e6 ? "Add funds to upgrade" : `${cur === plan ? "Renew" : "Upgrade"} to ${p.name}`}</Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">Paid from your SoEarn balance ({usd(bal)} USDC). It does not renew by itself: when the period ends the tick goes away until you pay again. Renewing early stacks on top. <Link to="/guide" className="underline" onClick={onClose}>Learn more</Link></p>
        </div>
      </SheetContent>
    </Sheet>
  )
}
