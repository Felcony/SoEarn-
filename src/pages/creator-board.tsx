import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import { Avatar, Card, Tick } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { VerifySheet } from "@/components/verify"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Podium, LbRows } from "@/components/lb"
import { useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

const HIDDEN = "qJES0azXntYpaOXKJ97NUoA9hjluOIju"
const SPLIT = [25, 18, 14, 11, 9, 7, 6, 4, 3, 3]
const monthOf = (t: number) => { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
const monthStart = (m: number) => Date.UTC(Math.floor(m / 12), m % 12, 1) / 1000
const parse = (d: any): any[] => { try { return JSON.parse(d?.rows ?? "[]") } catch { return [] } }
const medal = ["🥇", "🥈", "🥉"]
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

function Row({ r, i, me, prize }: { r: any; i: number; me: boolean; prize: number }) {
  const { data: u } = useLive<any>(`users/${r.u}`)
  const top = i < 3
  return (
    <Link to={`/u/${r.u}`} className={cn("flex items-center gap-2 rounded-2xl border p-2", top ? "border-amber-300/40 bg-amber-400/[0.08]" : "border-white/10 bg-white/[0.04]", me && "ring-2 ring-emerald-400/70")}>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-sm font-extrabold">{medal[i] ?? i + 1}</div>
      <Avatar name={r.n} color={u?.avatar} size={38} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1"><span className="truncate text-sm font-bold">{r.n}{me ? " (you)" : ""}</span><Tick id={r.u} size={15} /></div>
        <div className="mt-0.5 flex gap-2 overflow-hidden whitespace-nowrap text-[11px] text-white/60"><span>📝 {r.pp}</span><span>🔗 {r.ip}</span><span>EMOS {r.hp}</span></div>
      </div>
      <div className="shrink-0 text-right">
        <div className="whitespace-nowrap text-sm font-extrabold tabular-nums text-emerald-300">{r.s}</div>
        {prize > 0 ? <div className="whitespace-nowrap text-[10px] font-semibold text-amber-300">Win ${prize.toFixed(2)}</div>  : null}
      </div>
    </Link>
  )
}

export function CreatorBoard() {
  const { uid, run, refresh, cfg } = useApp()
  const [vOpen, setVOpen] = useState(false)
  const [wOpen, setWOpen] = useState(false)
  const nav = useNavigate()
  const now = Math.floor(Date.now() / 1000)
  const m = monthOf(now)
  const poolRaw: number | undefined = (cfg as any)?.cbPool ?? undefined
  const min = (cfg as any)?.cbMin ?? 20
  const days = (cfg as any)?.cbWindow ?? 14
  const c: any = cfg
  const P = { post: c?.cbPostPts ?? 5, day: c?.cbPostDay ?? 5, follow: c?.cbFollowPts ?? 1, invite: c?.cbInvitePts ?? 50, per: c?.cbEmosPer ?? 10, cap: c?.cbEmosCap ?? 1e9 }
  const { data: cur, loading } = useLive<any>(`cboard/${m}`)
  const pool = (poolRaw ?? cur?.pool ?? 0) / 1e6
  const poolReady = poolRaw !== undefined || cur?.pool !== undefined
  const { data: prev } = useLive<any>(`cboard/${m - 1}`)
  const { data: claimed } = useLive<any>(uid ? `cPrize/${uid}/m/${m - 1}` : null)
  const { data: meDoc } = useLive<any>(uid ? `users/${uid}` : null)
  const oldFmt = (() => { try { const r0 = JSON.parse(cur?.rows ?? "[]")[0]; return !!r0 && (r0.pp === undefined || r0.a === undefined) } catch { return false } })()
  const stale = !loading && (!cur || oldFmt || now - cur.at > 3600 || (prev !== undefined && !prev?.final))
  useEffect(() => { if (uid && stale) void run("creatorBoardRefresh", {}, { quiet: true }) }, [uid, stale]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => parse(cur).filter((r) => r.u !== HIDDEN), [cur])
  const eligible = rows
  const prizeRank = eligible.filter((w) => w.u !== HIDDEN)
  const prizeOf = (r: any) => { const k = prizeRank.findIndex((w) => w.u === r.u); return k < 0 || k >= 10 || r.s < min ? 0 : (SPLIT[k] * pool) / 100 }
  const top = eligible.slice(0, 20)
  const mine = rows.findIndex((r) => r.u === uid)
  const endsIn = Math.max(0, Math.ceil((monthStart(m + 1) - now) / 86400))
  const prevTop = useMemo(() => parse(prev).filter((r) => r.u !== HIDDEN && r.s >= (prev?.min ?? min) && r.s > 0).slice(0, 10), [prev, min])
  const prevRank = prevTop.findIndex((r) => r.u === uid)
  const until = monthStart(m) + days * 86400
  const open = !!prev?.final && now <= until
  const verified = !!(meDoc?.verified && meDoc?.badge && (!meDoc?.badgeUntil || meDoc.badgeUntil > now))
  const board = top.map((r) => ({ _key: r.u, username: r.n, avatar: r.a ?? "", pts: r.s, prize: prizeOf(r) }))
  const myIdx = eligible.findIndex((r) => r.u === uid)
  const mineRow = myIdx >= 0 ? eligible[myIdx] : null
  const pts = (n: number) => `${(Math.ceil(n * 10) / 10).toFixed(1)} points`
  let climb = ""
  if (mineRow && myIdx === 0) climb = "You are #1. Keep your lead."
  else if (mineRow && myIdx < 20) climb = `${pts(eligible[myIdx - 1].s - mineRow.s + 0.1)} to pass #${myIdx}`
  else if (mineRow) climb = `${pts(eligible[19].s - mineRow.s + 0.1)} to enter the top 20`
  else if (eligible.length >= 20) climb = `#20 has ${eligible[19].s} points. Start earning to join the board`
  else climb = `Start earning points to join the board`
  const share = async (link: string, text: string, done: string) => {
    try { if (navigator.share) await navigator.share({ title: "SoEarn", text, url: link }); else { await navigator.clipboard.writeText(link); toast.success(done) } } catch { /* cancelled */ }
  }
  const ways: { icon: string; title: string; hint: string; cta: string; go: () => void }[] = [
    { icon: "📝", title: "Post original content", hint: "Share something new and real. No copies or spam.", cta: "Write a post", go: () => { setWOpen(false); nav("/") } },
    { icon: "🔗", title: "Invite friends", hint: "Bring real friends who join and get started.", cta: "Invite friends", go: () => { setWOpen(false); nav("/rewards?tab=refer") } },
    { icon: "👑", title: "Hold EMOS IOU", hint: "Get EMOS IOU and keep it in your account.", cta: "Get EMOS IOU", go: () => { setWOpen(false); nav("/emos") } },
  ]
  const money = (n: number) => `$${n.toFixed(2)}`
  const bars = mine >= 0 ? [
    ["Posts", rows[mine].pp, Math.max(1, ...rows.map((r) => r.pp)), `${rows[mine].p} posts`],
    ["Invites", rows[mine].ip, Math.max(1, ...rows.map((r) => r.ip)), `${rows[mine].i} qualified`],
    ["EMOS IOU", rows[mine].hp, Math.max(1, ...rows.map((r) => r.hp)), `${(rows[mine].hg ?? rows[mine].h ?? 0).toLocaleString()} EMOS this month`],
  ] as [string, number, number, string][] : []
  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div><div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{MONTHS[m % 12]} prize pool</div><div className="text-2xl font-extrabold">{poolReady ? money(pool) : "…"} <span className="text-sm font-semibold text-muted-foreground">USDC</span></div></div>
          <div className="text-right text-xs text-muted-foreground">⏳ {endsIn} {endsIn === 1 ? "day" : "days"} left<br />Top 10 share it<br />Verify to claim</div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">{poolReady && SPLIT.map((p, i) => <span key={i} className="shrink-0 rounded-lg border bg-secondary/60 px-2 py-1 text-[11px] font-bold">#{i + 1} {money((p * pool) / 100)}</span>)}</div>
        <div className="text-[11px] text-muted-foreground">Your points come from your original posts, the friends you invite and the EMOS IOU you hold. Spam, copies and fake accounts never count. Reach at least {min} points to win a prize.</div>
      </Card>
      <div>
        {loading ? <div className="h-40 animate-pulse rounded-2xl bg-secondary" /> : top.length === 0 ? <div className="py-12 text-center text-sm text-muted-foreground">No one is on this board yet. Post, invite friends or hold EMOS IOU to take the first spot.</div> : (
          <>
            <Podium rows={board} fmt={(r: any) => `${r.pts} pts`} sub={(r: any) => (r.prize > 0 ? `Win ${money(r.prize)}` : "")} />
            <div className="border-t" />
            <LbRows rows={board} fmt={(r: any) => `${r.pts} pts`} sub={(r: any) => (r.prize > 0 ? `Win ${money(r.prize)}` : "")} mineId={uid ?? undefined} />
          </>
        )}
        {cur?.at && <div className="mt-2 text-center text-[10px] text-muted-foreground">Updated {Math.max(1, Math.round((now - cur.at) / 60))} min ago. Refreshes hourly.</div>}
      </div>
      {uid && mine >= 0 && (
        <Card className="flex flex-col gap-2">
          <div className="text-sm font-semibold">Your points {mine >= 0 ? `: #${mine + 1}, ${rows[mine].s} points` : ""}</div>
          {mine < 0 ? <div className="text-xs text-muted-foreground">Post, gain followers or invite friends to appear here. You need {min} points to win a prize.</div> : bars.map(([l, v, mx, w]) => (
            <div key={l}><div className="flex justify-between text-xs"><span>{l} <span className="text-muted-foreground">({w})</span></span><span className="font-semibold">{v} pts</span></div><div className="mt-1 h-1.5 rounded-full bg-secondary"><div className="h-1.5 rounded-full bg-emerald-400" style={{ width: `${Math.min(100, (v / mx) * 100)}%` }} /></div></div>
          ))}
          {!verified && <div className="text-xs text-amber-300">Finish in the top 10 and you can claim a prize. You will be asked to verify your account when you claim.</div>}
        </Card>
      )}
      {prev?.final && prevTop.length > 0 && (
        <Card className="flex flex-col gap-2">
          <div className="text-sm font-semibold">Last month's winners</div>
          {prevTop.map((r, i) => <div key={r.u} className="flex justify-between text-sm"><span>{medal[i] ?? `${i + 1}.`} {r.n}</span><span className="text-muted-foreground">{money((SPLIT[i] * (prev.pool ?? 0)) / 1e8)}</span></div>)}
          {prevRank >= 0 && !claimed && open && (verified
            ? <Button size="sm" onClick={async () => { await run("creatorPrizeClaim", {}); refresh() }}>Claim your {money((SPLIT[prevRank] * (prev.pool ?? 0)) / 1e8)} prize</Button>
            : <div className="flex flex-col gap-2 rounded-xl bg-amber-400/10 p-3 text-xs text-amber-300"><span>You won {money((SPLIT[prevRank] * (prev.pool ?? 0)) / 1e8)}. Verify your account to claim it before {new Date(until * 1000).toISOString().slice(0, 10)}.</span><Button size="sm" onClick={() => setVOpen(true)}>Verify to claim</Button></div>)}
          {prevRank >= 0 && claimed && <div className="text-xs text-emerald-300">Prize claimed.</div>}
          {prevRank >= 0 && !claimed && !open && <div className="text-xs text-muted-foreground">The claim window for last month has closed.</div>}
        </Card>
      )}
      {uid && (
        <div className="sticky bottom-[84px] z-30 -mx-1 flex items-center gap-3 rounded-2xl border border-emerald-400/30 bg-background/95 p-2.5 shadow-lg backdrop-blur">
          <div className="w-10 shrink-0 text-center text-lg font-extrabold text-emerald-300">{mineRow ? (myIdx < 20 ? `#${myIdx + 1}` : "20+") : "—"}</div>
          <Avatar name={meDoc?.username ?? "You"} color={meDoc?.avatar} size={40} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">My points: {mineRow ? mineRow.s : 0}</div>
            <div className="text-[11px] font-semibold leading-tight text-emerald-300">{climb}</div>
          </div>
          <Button size="sm" className="shrink-0 rounded-full px-4" onClick={() => setWOpen(true)}>Earn points</Button>
        </div>
      )}
      <Sheet open={wOpen} onOpenChange={setWOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl px-4 pb-8">
          <SheetTitle className="text-lg font-bold">Ways to earn points</SheetTitle>
          <div className="mt-3 flex flex-col gap-2">
            {ways.map((w) => (
              <div key={w.title} className="flex items-center gap-3 rounded-2xl border p-3">
                <div className="text-2xl">{w.icon}</div>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{w.title}</div><div className="text-xs text-muted-foreground">{w.hint}</div></div>
                <Button size="sm" className="shrink-0 rounded-full" onClick={w.go}>{w.cta}</Button>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
      <VerifySheet open={vOpen} onClose={() => setVOpen(false)} />
    </div>
  )
}
