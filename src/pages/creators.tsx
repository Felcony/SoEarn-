import { useState } from "react"
import { Copy } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, Empty, Page, UsdcLogo } from "@/components/bits"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

export const CREATOR_TIERS: [number, string, string][] = [[20, "Basic", "0.05"], [35, "Fair", "0.15"], [50, "Good", "0.40"], [65, "Great", "1"], [80, "Excellent", "2"], [90, "Outstanding", "4"]]
const BONUS: [string, string][] = [["5,000", "5"], ["20,000", "15"], ["50,000", "30"]]
const PLATFORMS: [string, string][] = [["x", "X"], ["youtube", "YouTube"], ["tiktok", "TikTok"], ["instagram", "Instagram"], ["facebook", "Facebook"], ["threads", "Threads"], ["reddit", "Reddit"], ["telegram", "Telegram"]]
const STATUS: Record<string, string> = { pending: "In review", approved: "On hold", paid: "Paid", rejected: "Not approved", cancelled: "Cancelled" }

export function CreatorsPanel() {
  const { uid, run, refresh, cfg } = useApp()
  const { data: me } = useLive<any>(uid ? `creators/${uid}` : null)
  const { data: posts } = useLive<any[]>(uid ? "creatorPosts" : null, { filter: { userId: uid }, sort: { at: -1 }, limit: 50 })
  const [ok, setOk] = useState(false)
  const [platform, setPlatform] = useState("x")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const link = `${location.origin}/?ref=${uid}`
  const copy = (t: string) => { navigator.clipboard?.writeText(t); toast.success("Copied") }
  const go = async (a: string, d: Record<string, unknown>) => { setBusy(true); const r: any = await run(a, d); setBusy(false); refresh(); return r }
  if (cfg.creatorOn === false) return <Empty title="The Creators program is closed right now" hint="Check back soon." />
  return (
    <>
      <Card className="flex flex-col gap-2 bg-primary/10">
        <div className="text-lg font-bold">Get paid to talk about SoEarn</div>
        <div className="text-sm text-muted-foreground">Post about SoEarn on X, YouTube, TikTok and more. Better posts earn more. Rewards unlock 7 days after approval, and extra bonuses come with views.</div>
      </Card>
      {!me ? (
        <Card className="flex flex-col gap-3">
          <div className="font-semibold">How it works</div>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Join free (verified account, or 3 days old).</li>
            <li>Post about SoEarn with <b>#SoEarn</b> and your referral link.</li>
            <li>Paste the post link here. One a day.</li>
            <li>We score it from 0 to 100. The reward unlocks after 7 days.</li>
          </ol>
          <div className="text-xs text-muted-foreground">Own original content only. No fake earnings claims or promises of winnings. Posts that are deleted, made private or break the rules lose the reward. Weekly budget is limited.</div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} />I have read and accept the Creators terms.</label>
          <Button disabled={!ok || busy} onClick={() => go("creatorJoin", { accept: true })}>Join the program</Button>
        </Card>
      ) : (
        <>
          <Card className="flex flex-col gap-2">
            <div className="font-semibold">Your tag and link</div>
            <div className="flex gap-2"><input readOnly value="#SoEarn" aria-label="Your tag" className="h-10 w-28 rounded-md border bg-background px-3 text-sm" /><input readOnly value={link} aria-label="Referral link" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-xs" /><Button size="icon" aria-label="Copy tag and link" onClick={() => copy(`#SoEarn ${link}`)}><Copy /></Button></div>
            <div className="text-xs text-muted-foreground">Put the tag in the post and the link where the platform allows it. Earned so far: {((me.earned ?? 0) / 1e6).toFixed(2)} USDC.</div>
          </Card>
          <Card className="flex flex-col gap-3">
            <div className="font-semibold">Submit a post</div>
            <div className="flex flex-wrap gap-2">{PLATFORMS.map(([k, n]) => <button key={k} onClick={() => setPlatform(k)} className={`rounded-full px-3 py-1.5 text-sm ${platform === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{n}</button>)}</div>
            <Input placeholder="https://… link to your post" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Post link" />
            <Button disabled={busy || url.length < 10} onClick={async () => { const r: any = await go("creatorSubmit", { platform, url }); if (r?.ok !== false) setUrl("") }}>Submit for review</Button>
          </Card>
        </>
      )}
      {me && (
        <Card className="flex flex-col gap-2">
          <div className="font-semibold">Your posts</div>
          {(posts ?? []).length === 0 && <div className="text-sm text-muted-foreground">Nothing submitted yet.</div>}
          {(posts ?? []).map((p) => {
            const left = Math.max(0, p.releaseAt - Math.floor(Date.now() / 1000))
            return (
              <div key={rid(p)} className="flex flex-col gap-1 rounded-lg bg-secondary/50 p-3 text-sm">
                <div className="flex items-center justify-between"><a href={p.url} target="_blank" rel="noreferrer noopener" className="truncate pr-2 underline">{p.platform} · {ago(p.at)}</a><span className="shrink-0 font-semibold">{STATUS[p.status] ?? p.status}</span></div>
                {p.status === "approved" && <div className="flex items-center justify-between"><span>Score {p.score} · {(p.reward / 1e6).toFixed(2)} <UsdcLogo size={14} />USDC</span>{left > 0 ? <span className="text-muted-foreground">unlocks in {Math.ceil(left / 86400)}d</span> : <Button size="sm" disabled={busy} onClick={() => go("creatorCollect", { id: rid(p) })}>Unlock reward</Button>}</div>}
                {p.status === "paid" && <div>Score {p.score} · {((p.reward + (p.bonus ?? 0)) / 1e6).toFixed(2)} <UsdcLogo size={14} />USDC{p.bonus ? ` (incl. ${(p.bonus / 1e6).toFixed(2)} view bonus)` : ""}</div>}
                {p.note && <div className="text-xs text-muted-foreground">{p.note}</div>}
              </div>
            )
          })}
        </Card>
      )}
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">What a post can earn</div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">{CREATOR_TIERS.map(([min, n, usd]) => <div key={min} className="rounded-lg bg-secondary/60 p-2"><div className="text-base font-bold text-primary">${usd}</div><div>{min}+ {n}</div></div>)}</div>
        <div className="text-xs text-muted-foreground">Under 20, a post earns nothing. Quality is judged on how original, clear and useful it is.</div>
        <div className="mt-1 font-semibold">View bonuses</div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">{BONUS.map(([v, usd]) => <div key={v} className="rounded-lg bg-secondary/60 p-2"><div className="text-base font-bold text-primary">${usd}</div><div>{v} views</div></div>)}</div>
        <div className="text-xs text-muted-foreground">Bonuses don't stack: a view bonus pays only the part above the post's quality reward. Confirmed by us after the 7 day hold.</div>
      </Card>
    </>
  )
}

export default function Creators() {
  return <Page title="SoEarn Creators"><CreatorsPanel /></Page>
}
