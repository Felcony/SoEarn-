import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowLeft, Trophy, Gift, Copy, Share2, Award, Medal } from "lucide-react"
import { toast } from "sonner"
import { Avatar, Tick } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

const HIDDEN_UID = "qJES0azXntYpaOXKJ97NUoA9hjluOIju" // the app owner is not listed on the boards
const BOARDS = [
  { k: "earned", label: "Earners", src: "board", sort: "earned", fmt: (r: any) => `${(r.earned / 1e6).toFixed(2)} USDC`, sub: () => "Total earned" },
  { k: "tasks", label: "Tasks", src: "board", sort: "tasks", fmt: (r: any) => `${r.tasks} tasks`, sub: (r: any) => `${(r.earned / 1e6).toFixed(2)} USDC` },
  { k: "creators", label: "Creators", src: "users", sort: "followers", fmt: (r: any) => `${r.followers} followers`, sub: (r: any) => `Lv ${r.level ?? 1}` },
  { k: "xp", label: "XP", src: "users", sort: "xp", fmt: (r: any) => `${r.xp} XP`, sub: (r: any) => `Lv ${r.level ?? 1}` },
  { k: "emos", label: "EMOS", src: "emosBoard", sort: "total", fmt: (r: any) => `${Math.round(r.total).toLocaleString()} EMOS`, sub: () => "EMOS IOU held" },
] as const

function Podium({ rows, fmt, sub }: { rows: any[]; fmt: (r: any) => string; sub: (r: any) => string }) {
  const order = [rows[1], rows[0], rows[2]]
  const Ic = [Award, Trophy, Medal]
  return (
    <div className="grid grid-cols-3 items-end gap-1 py-4">
      {order.map((r, i) => r ? (
        <Link key={rid(r)} to={`/u/${rid(r)}`} className={cn("flex flex-col items-center gap-1 rounded-2xl px-1 py-4 text-center", i === 1 && "bg-amber-500/10 pb-6")}>
          {(() => { const I = Ic[i]; return <I className={cn("size-6", i === 1 ? "text-amber-400" : "text-muted-foreground")} /> })()}
          <div className={cn("rounded-full p-0.5", i === 1 ? "bg-amber-400" : "bg-muted-foreground/40")}><Avatar name={r.username} color={r.avatar} size={i === 1 ? 84 : 64} /></div>
          <div className="w-full truncate text-sm font-semibold">{r.username} <Tick id={rid(r)} size={14} /></div>
          <div className={cn("text-sm font-bold", i === 1 && "text-amber-400")}>{fmt(r)}</div>
          <div className="text-xs text-muted-foreground">{sub(r)}</div>
        </Link>
      ) : <div key={i} />)}
    </div>
  )
}

function Board() {
  const [k, setK] = useState<(typeof BOARDS)[number]["k"]>("earned")
  const b = BOARDS.find((x) => x.k === k)!
  const { data, loading } = useLive<any[]>(b.src, { sort: { [b.sort]: -1 }, limit: 200 })
  const rows = (data ?? []).filter((r) => (r[b.sort] ?? 0) > 0 && rid(r) !== HIDDEN_UID)
  return (
    <div className="px-4">
      <div className="grid grid-cols-5 rounded-2xl bg-secondary/60 p-1">{BOARDS.map((x) => <button key={x.k} onClick={() => setK(x.k)} className={cn("rounded-xl py-2 text-xs font-semibold", k === x.k ? "bg-secondary text-foreground" : "text-muted-foreground")}>{x.label}</button>)}</div>
      {loading && <div className="mt-4 h-40 animate-pulse rounded-2xl bg-secondary" />}
      {!loading && !rows.length && <div className="py-16 text-center text-sm text-muted-foreground">No one on this board yet. Earn something and take the first spot.</div>}
      {rows.length > 0 && <Podium rows={rows} fmt={b.fmt} sub={b.sub} />}
      {rows.length > 0 && <div className="border-t" />}
      {rows.slice(3).map((r, i) => (
        <Link key={rid(r)} to={`/u/${rid(r)}`} className="flex items-center gap-3 py-4">
          <span className="w-6 text-center font-bold text-muted-foreground">{i + 4}</span>
          <Avatar name={r.username} color={r.avatar} size={48} />
          <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.username} <Tick id={rid(r)} size={16} /></div><div className="text-xs text-muted-foreground">{b.sub(r)}</div></div>
          <span className="font-bold tabular-nums">{b.fmt(r)}</span>
        </Link>
      ))}
    </div>
  )
}

function Refer() {
  const { uid, cfg } = useApp()
  const { data: refs } = useLive<any[]>(uid ? `referrals/${uid}/list` : null, { sort: { at: -1 }, limit: 100 })
  const link = `${location.origin}/?ref=${uid}`
  const reward = cfg.refReward ?? 50000
  const paid = (refs ?? []).filter((r) => r.qualified)
  const share = async () => { try { if (navigator.share) await navigator.share({ title: "SoEarn", text: "Join me on SoEarn and earn USDC.", url: link }); else { await navigator.clipboard?.writeText(link); toast.success("Link copied") } } catch { /* cancelled */ } }
  return (
    <div className="flex flex-col gap-5 px-4 pt-4">
      <div className="flex size-16 items-center justify-center rounded-full bg-foreground text-background"><Gift className="size-8" /></div>
      <div><h2 className="font-heading text-2xl font-bold">Invite friends to SoEarn</h2><p className="mt-1 text-sm text-muted-foreground">You earn {(reward / 1e6).toFixed(3)} USDC when a friend gets their first task approved.</p></div>
      <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Your invite link</div>
      <div className="flex flex-col gap-3 rounded-3xl border bg-card p-4">
        <div className="break-all text-center text-sm font-semibold">{link}</div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={() => { navigator.clipboard?.writeText(link); toast.success("Link copied") }}><Copy />Copy</Button>
          <Button size="lg" onClick={share}><Share2 />Share</Button>
        </div>
      </div>
      <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Your referrals</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border bg-card p-5 text-center"><div className="text-3xl font-bold">{refs?.length ?? 0}</div><div className="text-sm text-muted-foreground">Friends joined</div></div>
        <div className="rounded-3xl border bg-card p-5 text-center"><div className="text-3xl font-bold">{((paid.length * reward) / 1e6).toFixed(2)}</div><div className="text-sm text-muted-foreground">USDC earned</div></div>
      </div>
      {(refs ?? []).slice(0, 20).map((r) => <div key={rid(r)} className="flex justify-between text-sm"><span>{r.name} · {ago(r.at)}</span><span className={r.qualified ? "text-primary" : "text-muted-foreground"}>{r.qualified ? "Qualified" : "Waiting for first task"}</span></div>)}
    </div>
  )
}

export function Rewards() {
  const nav = useNavigate()
  const [tab, setTab] = useState<"board" | "refer">("board")
  return (
    <div className="mx-auto w-full max-w-2xl pb-8">
      <div className="flex items-center gap-4 px-4 pb-3 pt-4"><button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft className="size-6" /></button><h1 className="font-heading text-xl font-bold">Rewards</h1></div>
      <div data-tabs className="grid grid-cols-2 gap-3 px-4 pb-4">
        <button onClick={() => setTab("board")} className={cn("flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold", tab === "board" ? "bg-foreground text-background" : "bg-secondary/60 text-muted-foreground")}><Trophy className="size-4" />Leaderboard</button>
        <button onClick={() => setTab("refer")} className={cn("flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold", tab === "refer" ? "bg-foreground text-background" : "bg-secondary/60 text-muted-foreground")}><Gift className="size-4" />Refer</button>
      </div>
      {tab === "board" ? <Board /> : <Refer />}
    </div>
  )
}
