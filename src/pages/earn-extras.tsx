import { Link } from "react-router"
import { Copy, Users, ChevronRight } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Avatar, Card, RankBadge, Tick } from "@/components/bits"
import { ago, rid, useApp } from "@/lib/app"
import { CHESTS, MISSIONS, MYSTERY_TEXT, PRIZES, dayNow, mysteryKind, rushHour, weekNow } from "@/lib/missions"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"


const SKR_IMG = "https://dd.dexscreener.com/ds-data/tokens/solana/SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3.png"
type Chest = (typeof CHESTS)[number]
/** Where each mission is done, so a mission always says where to go. */
const GO: Record<string, { to: string; label: string }> = {
  post: { to: "/", label: "Post" }, comment: { to: "/", label: "Comment" }, checkin: { to: "/earn", label: "Check in" }, task: { to: "/tasks", label: "Find a task" },
  swap: { to: "/wallet?swap=1", label: "Swap" }, mint: { to: "/hub?tab=gallery", label: "Mint" }, launch: { to: "/", label: "Launch" }, tip: { to: "/", label: "Tip" },
  invite: { to: "/rewards", label: "Invite" }, mystery: { to: "/", label: "Go" }, create: { to: "/tasks", label: "Create" }, faucet: { to: "/faucet", label: "Activate" }, duelvote: { to: "/duels", label: "Vote" }, duelplay: { to: "/duels", label: "Duel" }, deposit: { to: "/wallet?deposit=1", label: "Deposit" }, deposit5: { to: "/wallet?deposit=1", label: "Deposit" }, follow: { to: "/creators", label: "Find creators" },
  pack_standard: { to: "/emos", label: "Open pack" }, pack_premium: { to: "/emos", label: "Open pack" }, pack_genesis: { to: "/emos", label: "Open pack" },
}
/** Full-screen chest opening: shake, burst, then the SKR prize counts up. */
function ChestOpening({ chest, stage, skr, onClose }: { chest: Chest; stage: "shake" | "burst" | "reveal"; skr: number; onClose: () => void }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (stage !== "reveal") return
    let raf = 0; const t0 = performance.now()
    const tick = (now: number) => { const p = Math.min(1, (now - t0) / 1200); setN(skr * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, skr])
  const glow = chest.id === "g" ? "#fbbf24" : chest.id === "s" ? "#cbd5e1" : "#f59e0b"
  const bits = Array.from({ length: chest.id === "g" ? 44 : chest.id === "s" ? 28 : 16 }, (_, i) => ({ i, left: (i * 37) % 100, dx: `${((i * 53) % 160) - 80}px`, delay: (i % 8) * 0.1, dur: 2.4 + (i % 5) * 0.4, color: ["#fde047", "#f472b6", "#38bdf8", "#a78bfa", "#34d399", "#fb923c"][i % 6], w: 5 + (i % 4) * 2 }))
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-hidden" style={{ background: "radial-gradient(circle at 50% 45%, rgba(30,20,50,.96), rgba(0,0,0,.97))" }}>
      {stage !== "reveal" && (
        <div className="emos-anim relative text-center" style={{ animation: "emos-shake .9s ease-in-out infinite" }}>
          <div className="absolute -inset-10 rounded-full blur-3xl" style={{ background: glow, opacity: 0.45, animation: "emos-glow 2.4s ease-in-out infinite" }} />
          <div className="relative text-[9rem] leading-none drop-shadow-2xl">{chest.icon}</div>
          <div className="relative mt-4 text-sm font-semibold tracking-wide text-white/80">{stage === "shake" ? "Opening…" : ""}</div>
        </div>
      )}
      {stage === "burst" && <>
        <div className="emos-anim pointer-events-none absolute inset-0 bg-white" style={{ animation: "emos-flash .7s ease-out forwards" }} />
        {[0, 0.12, 0.24].map((d) => <div key={d} className="emos-anim pointer-events-none absolute size-40 rounded-full border-4" style={{ borderColor: glow, animation: `emos-ring .9s ease-out ${d}s forwards` }} />)}
      </>}
      {stage === "reveal" && (
        <div className="flex flex-col items-center gap-5">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {bits.map((b) => <span key={b.i} className="emos-anim absolute top-0 block rounded-[2px]" style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.color, ["--dx" as any]: b.dx, animation: `emos-fall ${b.dur}s linear ${b.delay}s infinite` }} />)}
          </div>
          <div className="emos-anim text-xs font-black uppercase tracking-[0.4em]" style={{ color: glow, animation: "emos-pop .5s ease-out .4s both" }}>{chest.name} chest</div>
          <div className="emos-anim relative" style={{ animation: "emos-flip .9s cubic-bezier(.2,.8,.2,1) both" }}>
            <div className="absolute -inset-6 rounded-full blur-2xl" style={{ background: glow, opacity: 0.5 }} />
            <div className="relative flex flex-col items-center gap-3 rounded-3xl border border-white/20 bg-gradient-to-b from-zinc-900 to-black px-10 py-8 shadow-2xl">
              <img src={SKR_IMG} alt="SKR" className="size-24 rounded-full bg-black ring-2 ring-white/40" />
              <div className="text-5xl font-black tabular-nums text-white">+{n.toFixed(2)}</div>
              <div className="text-sm font-bold uppercase tracking-[0.3em] text-white/70">SKR</div>
            </div>
          </div>
          <div className="emos-anim text-xs text-white/60" style={{ animation: "emos-pop .5s ease-out 1.1s both" }}>Added to your SKR balance</div>
          <div className="emos-anim" style={{ animation: "emos-pop .5s ease-out 1.2s both" }}><Button onClick={onClose}>Done</Button></div>
        </div>
      )}
    </div>
  )
}

function SquadCard() {
  const { uid } = useApp()
  const { data: own } = useLive<any>(uid ? `squadOf/${uid}` : null)
  const sid = own?.sid as string | undefined
  const { data: sq } = useLive<any>(sid ? `squads/${sid}` : null)
  let n = 0
  try { n = JSON.parse(sq?.members ?? "[]").length } catch { n = 0 }
  return (
    <Link to="/squad" className="flex items-center gap-3 rounded-2xl border p-3 active:scale-[.99]">
      <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary">{sq?.pic ? <img src={sq.pic} alt="" className="size-full object-cover" /> : <Users className="size-5" />}</div>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{sid && sq ? sq.name : "Squads"}</div>
        <div className="text-xs text-muted-foreground">{sid && sq ? (n < 5 ? `${n} of 5 members · fill the squad to start your weekly goals` : "Finish your weekly goals together for a USDC bonus") : "Team up with 4 friends and win a weekly USDC bonus"}</div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

export function Missions() {
  const { uid, run, cfg, refresh } = useApp()
  const { data: d } = useLive<any>(uid ? `missions/${uid}/p/d${dayNow()}` : null)
  const { data: w } = useLive<any>(uid ? `missions/${uid}/p/w${weekNow()}` : null)
  const { data: st } = useLive<any>(uid ? `mstreak/${uid}` : null)
  const claimedD = String(d?.claimed ?? "").split(",").filter((x) => x.startsWith("d_")).length
  const opened = String(d?.chests ?? "").split(",")
  const [ov, setOv] = useState<{ chest: Chest; stage: "shake" | "burst" | "reveal"; skr: number } | null>(null)
  async function openChest(c: Chest) {
    setOv({ chest: c, stage: "shake", skr: c.skr })
    const t0 = Date.now()
    const r: any = await run("chestClaim", { tier: c.id }, { quiet: true })
    await new Promise((res) => setTimeout(res, Math.max(0, 1400 - (Date.now() - t0))))
    if (!r || r.ok === false || r.error) { setOv(null); toast.error(r?.error || "Could not open the chest."); return }
    setOv({ chest: c, stage: "burst", skr: r.skr ?? c.skr })
    await new Promise((res) => setTimeout(res, 650))
    setOv({ chest: c, stage: "reveal", skr: r.skr ?? c.skr })
    refresh()
  }
  const streak = st && st.last >= dayNow() - (st.freezes ? 2 : 1) ? st.count : 0
  const nextMs = [3, 7, 14, 30].find((n) => n > streak)
  const utcH = new Date().getUTCHours(), rush = rushHour(dayNow())
  const rushNow = utcH === rush
  const rushAt = new Date(Date.UTC(1970, 0, 1 + dayNow(), rush)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  const share = async () => {
    const n = Math.max(streak, 1)
    const lines = [
      `${n}-day mission streak on SoEarn 🔥 Posts, paid tasks and a free $SKR faucet, all in one app.`,
      `Day ${n} of my SoEarn streak. Missions, tasks and swaps that pay in USDC and $SKR 🔥`,
      `Earning on SoEarn: ${n}-day streak and counting. Tasks, missions and swap boxes that win $SKR 🎁`,
      `Another day, another SoEarn mission done. ${n}-day streak 🔥 Participation pays.`,
    ]
    const text = `${lines[Math.floor(Math.random() * lines.length)]}\n\nJoin me: ${location.origin}/?ref=${uid}\n\n@Solanaearn_`
    let shared = false
    try {
      const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1080
      const g = cv.getContext("2d")!
      const bg = g.createLinearGradient(0, 0, 1080, 1080); bg.addColorStop(0, "#0d1014"); bg.addColorStop(1, "#0f3a2b")
      g.fillStyle = bg; g.fillRect(0, 0, 1080, 1080)
      g.textAlign = "center"; g.fillStyle = "#2FE6A6"; g.font = "bold 64px sans-serif"; g.fillText("SoEarn", 540, 150)
      g.font = "200px sans-serif"; g.fillText("🔥", 540, 420)
      g.fillStyle = "#fff"; g.font = "bold 150px sans-serif"; g.fillText(`${Math.max(streak, 1)}-day`, 540, 600)
      g.font = "bold 80px sans-serif"; g.fillText("mission streak", 540, 700)
      g.fillStyle = "#9aa4b2"; g.font = "46px sans-serif"; g.fillText(`${claimedD} daily missions done today`, 540, 810)
      g.fillStyle = "#2FE6A6"; g.font = "bold 52px sans-serif"; g.fillText("Participation pays.", 540, 940)
      g.fillStyle = "#9aa4b2"; g.font = "36px sans-serif"; g.fillText("soearn.emostically.com", 540, 1010)
      const blob: Blob | null = await new Promise((r) => cv.toBlob(r, "image/png"))
      const file = blob ? new File([blob], "soearn-streak.png", { type: "image/png" }) : null
      if (file && (navigator as any).canShare?.({ files: [file] })) { await (navigator as any).share({ files: [file], text }); shared = true }
    } catch { /* cancelled or unsupported: fall back to the link */ }
    if (!shared) window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, "_blank")
    await run("missionShare", {}); refresh()
  }
  const row = (m: (typeof MISSIONS)[number]) => {
    const doc = m.period === "d" ? d : w
    const have = Math.min(m.target, doc?.[m.kind] ?? 0)
    const claimed = String(doc?.claimed ?? "").split(",").includes(m.id)
    const done = have >= m.target
    const canShare = m.kind === "share" && !done
    const mystery = m.kind === "mystery"
    const title = mystery ? (done ? `🎁 Mystery: ${MYSTERY_TEXT[mysteryKind(dayNow())]}` : "🎁 Mystery mission") : m.title
    return (
      <div key={m.id} className={cn("flex items-center gap-3 rounded-xl p-3 transition-all", claimed ? "bg-secondary/30 opacity-60" : done ? "bg-primary/15 ring-2 ring-primary" : "bg-secondary/60")}>
        <div className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold", done ? "bg-primary text-primary-foreground" : "border-2 border-muted-foreground/30 text-transparent")}>✓</div>
        <div className="min-w-0 flex-1">
          <div className={cn("text-sm font-medium", claimed && "line-through decoration-muted-foreground/60")}>{title}</div>
          <div className="mt-1.5 h-1.5 rounded-full bg-background"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(have / m.target) * 100}%` }} /></div>
          <div className={cn("mt-1 text-xs", done && !claimed ? "font-semibold text-primary" : "text-muted-foreground")}>{claimed ? `Completed · +${m.xp} XP claimed` : done ? `Completed! Tap Claim for +${m.xp} XP` : mystery ? "Revealed when you finish it" : `${have}/${m.target} · +${m.xp} XP${cfg.missionReward ? " + USDC" : ""}`}</div>
        </div>
        {canShare ? <Button size="sm" onClick={share}>Share on X</Button> : !done && GO[m.kind] ? <Button size="sm" asChild><Link to={GO[m.kind].to}>{GO[m.kind].label} →</Link></Button> : <Button size="sm" className={done && !claimed ? "animate-pulse" : ""} disabled={!done || claimed} onClick={async () => { await run("claimMission", { id: m.id }); refresh() }}>{claimed ? "Claimed" : "Claim"}</Button>}
      </div>
    )
  }
  return (
    <>
      {ov && <ChestOpening chest={ov.chest} stage={ov.stage} skr={ov.skr} onClose={() => setOv(null)} />}
      <Card className={`flex flex-col gap-1 ${rushNow ? "animate-pulse bg-amber-500/20 ring-2 ring-amber-400" : "bg-amber-500/10"}`}>
        <div className="font-semibold">⚡ Mission Rush {rushNow ? "is ON" : "today"}</div>
        <div className="text-xs text-muted-foreground">{rushNow ? "Double XP and double board points on every mission you claim for the next hour." : `Claim missions during the one-hour rush at ${rushAt} for double XP and board points.`}</div>
      </Card>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="font-semibold">🔥 Mission streak</div>
          <div className="text-sm font-medium">{streak} {streak === 1 ? "day" : "days"}</div>
        </div>
        <div className="text-xs text-muted-foreground">Claim one daily mission every day to keep it alive.{st?.freezes ? ` ❄️ ${st.freezes} Streak Freeze${st.freezes > 1 ? "s" : ""} ready: it saves you if you miss a day.`  : ""}{nextMs ? ` Next bonus at ${nextMs} days.` : " Max bonus reached."} Bonuses at 3, 7, 14 and 30 days.</div>
      </Card>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between"><div className="font-semibold">Daily chests</div><div className="text-xs text-muted-foreground">{claimedD}/{MISSIONS.filter((m) => m.period === "d").length} missions claimed</div></div>
        <div className="grid grid-cols-3 gap-2">
          {CHESTS.map((c) => {
            const isOpen = opened.includes(c.id), ready = claimedD >= c.need && !isOpen
            return (
              <button key={c.id} disabled={!ready} onClick={() => openChest(c)} className={`flex flex-col items-center gap-1 rounded-xl p-3 text-center transition-all ${ready ? "animate-pulse bg-primary/20 ring-2 ring-primary" : isOpen ? "bg-secondary/40 opacity-60" : "bg-secondary/60"}`}>
                <div className="text-3xl">{isOpen ? "✅" : c.icon}</div>
                <div className="text-xs font-semibold">{c.name}</div>
                <div className="text-[11px] text-muted-foreground">{isOpen ? "Opened" : ready ? `Tap · +${c.skr} SKR` : `${c.need} missions`}</div>
              </button>
            )
          })}
        </div>
      </Card>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Daily missions</div>
        {MISSIONS.filter((m) => m.period === "d" && !String(d?.claimed ?? "").split(",").includes(m.id)).map(row)}{claimedD >= MISSIONS.filter((m) => m.period === "d").length && <div className="rounded-xl bg-primary/10 p-3 text-center text-sm font-semibold text-primary">All daily missions done. New ones tomorrow.</div>}
        <div className="mt-2 font-semibold">Weekly missions</div>
        {MISSIONS.filter((m) => m.period === "w" && !String(w?.claimed ?? "").split(",").includes(m.id)).map(row)}
      </Card>
      <SquadCard />
      <MissionBoard />
    </>
  )
}

export function MissionBoard() {
  const { uid, run, refresh, cfg } = useApp()
  const sc = ((cfg as any)?.missionPool ?? 1e6) / 1e6
  const prize = (i: number) => PRIZES[i] * sc
  const wk = weekNow()
  const { data: cur0 } = useLive<any[]>("mboard", { filter: { week: wk }, sort: { pts: -1 }, limit: 11 })
  const cur = (cur0 ?? []).filter((r) => rid(r) !== "qJES0azXntYpaOXKJ97NUoA9hjluOIju").slice(0, 10)
  const { data: prev } = useLive<any[]>("mboard", { filter: { pWeek: wk - 1 }, sort: { pPts: -1 }, limit: 10 })
  const { data: prev2 } = useLive<any[]>("mboard", { filter: { week: wk - 1 }, sort: { pts: -1 }, limit: 10 })
  const last = new Map<string, any>()
  for (const r of prev2 ?? []) last.set(rid(r), { ...r, s: r.pts })
  for (const r of prev ?? []) if (!last.has(rid(r))) last.set(rid(r), { ...r, s: r.pPts })
  const need = (cfg as any)?.missionMin ?? 1000
  const { data: mc } = useLive<any[]>("mcfg", { limit: 20 })
  const lw = (mc ?? []).find((r) => rid(r) === String(wk - 1))
  const need1 = lw?.min ?? need
  const sc1 = (lw?.pool ?? (cfg as any)?.missionPool ?? 1e6) / 1e6
  const minPts = wk - 1 >= 2972 ? need1 : 100 // 1,000 points applies from the week that started in the week after 2971
  const winners = [...last.values()].filter((r) => (r.s ?? 0) > 0 && rid(r) !== "qJES0azXntYpaOXKJ97NUoA9hjluOIju").sort((a, b) => b.s - a.s).slice(0, 10)
  const mineRank = winners.findIndex((r) => rid(r) === uid && r.s >= minPts)
  const daysLeft = 7 - ((dayNow() + 3) % 7)
  const medal = ["🥇", "🥈", "🥉"]
  const { data: mine0 } = useLive<any>(uid ? `mboard/${uid}` : null)
  const myPts = mine0 && mine0.week === wk ? (mine0.pts ?? 0) : 0
  const myIdx = cur.findIndex((r) => rid(r) === uid)
  const tenth = cur.length >= 10 ? cur[9].pts ?? 0 : 0
  const qualified = myPts >= need
  const pct = Math.min(100, (myPts / Math.max(1, need)) * 100)
  const above = myIdx > 0 ? cur[myIdx - 1] : null
  // Rank movement: remember the previous order and flash anyone who climbed or dropped.
  const order = cur.map((r) => `${rid(r)}:${r.pts}`).join(",")
  const prevRank = useRef<Map<string, number>>(new Map())
  const [moves, setMoves] = useState<Record<string, number>>({})
  useEffect(() => {
    const nm: Record<string, number> = {}
    cur.forEach((r, i) => { const p = prevRank.current.get(rid(r)); if (p != null && p !== i) nm[rid(r)] = p - i })
    prevRank.current = new Map(cur.map((r, i) => [rid(r), i]))
    if (!Object.keys(nm).length) return
    setMoves(nm)
    const t = setTimeout(() => setMoves({}), 6000)
    return () => clearTimeout(t)
  }, [order]) // eslint-disable-line react-hooks/exhaustive-deps
  const money = (n: number) => `$${n.toFixed(2)}`
  return (
    <div className="flex flex-col gap-3">
    <div className="lb-hero relative overflow-hidden rounded-3xl border border-amber-400/30 bg-gradient-to-b from-[#1b1236] via-[#0d0b1a] to-[#07080f] p-4 shadow-[0_0_40px_-12px_rgba(168,85,247,.55)]">
      <div className="pointer-events-none absolute -top-16 left-1/2 size-56 -translate-x-1/2 rounded-full bg-amber-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-20 -right-10 size-48 rounded-full bg-violet-500/20 blur-3xl" />
      <div className="relative flex items-start justify-between">
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white/70">⏳ {daysLeft} {daysLeft === 1 ? "day" : "days"} left</span>
        <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">Resets weekly</span>
      </div>
      <div className="relative mt-1 text-center">
        <div className="text-5xl drop-shadow-[0_0_18px_rgba(251,191,36,.6)]">🏆</div>
        <div className="lb-gold mt-1 font-heading text-2xl font-extrabold tracking-tight">Weekly Mission Leaderboard</div>
        <div className="text-sm font-semibold text-amber-200/80">Top players. Bigger rewards.</div>
      </div>
      <div className="relative mt-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] p-3">
        <div className="flex items-center justify-between gap-2">
          <div><div className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/70">Prize pool every week</div><div className="text-2xl font-extrabold text-amber-300">{money(sc)} <span className="text-sm font-semibold text-amber-200/70">USDC</span></div></div>
          <div className="text-right text-[11px] leading-tight text-white/60">Top 10 share it<br /><b className="text-white/90">{need.toLocaleString()} pts</b> minimum<br />to qualify</div>
        </div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          {PRIZES.map((_, i) => <span key={i} className={cn("shrink-0 rounded-lg border px-2 py-1 text-[11px] font-bold", i === 0 ? "border-amber-300/60 bg-amber-300/15 text-amber-200" : i === 1 ? "border-slate-300/50 bg-slate-300/10 text-slate-200" : i === 2 ? "border-orange-400/50 bg-orange-400/10 text-orange-300" : "border-white/10 bg-white/5 text-white/70")}>{medal[i] ?? `#${i + 1}`} {money(prize(i))}</span>)}
        </div>
      </div>
      <div className="relative mt-3 flex flex-col gap-2">
        {cur.length === 0 ? <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-center text-sm text-white/70">No points yet this week. The #1 spot is empty and it pays {money(prize(0))}.</div> : cur.map((r, i) => <LbRow key={rid(r)} r={r} i={i} me={rid(r) === uid} need={need} prize={PRIZES[i] != null ? prize(i) : 0} move={moves[rid(r)] ?? 0} />)}
      </div>
    </div>
    <div className="rounded-3xl border border-violet-400/25 bg-gradient-to-br from-violet-500/10 to-transparent p-4">
      <div className="text-center font-heading text-base font-extrabold text-white">Your name belongs on this leaderboard.</div>
      <Button className="mt-2 h-12 w-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500 text-base font-extrabold text-black hover:from-amber-200 hover:to-amber-400" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>🚀 Start climbing</Button>
    </div>
      {winners.length > 0 && (
        <Card className="flex flex-col gap-2">
          <div className="text-sm font-semibold">Last week's board</div>
          {winners.map((r, i) => <div key={rid(r)} className="flex justify-between text-sm"><span>{medal[i] ?? `${i + 1}.`} {r.name}</span><span className="text-muted-foreground">{r.s >= minPts ? `$${(PRIZES[i] * sc1).toFixed(2)}` : `${r.s} pts`}</span></div>)}
          {!winners.some((r) => r.s >= minPts) && <div className="text-xs text-muted-foreground">No one reached {minPts.toLocaleString()} points last week, so no prizes were won.</div>}
          {mineRank >= 0 && <Button size="sm" onClick={async () => { await run("missionPrizeClaim", {}); refresh() }}>Claim your ${prize(mineRank).toFixed(2)} prize</Button>}
        </Card>
      )}
    </div>
  )
}

/** One leaderboard row: gold, platinum and bronze treatments for the podium, plain rows for the rest. */
const PODIUM = [
  { ring: "from-amber-200 via-yellow-400 to-amber-600", row: "border-amber-300/60 bg-gradient-to-r from-amber-500/25 via-amber-400/10 to-transparent shadow-[0_0_28px_-6px_rgba(251,191,36,.6)]", txt: "text-amber-300", label: "Champion", num: "from-amber-200 to-amber-600 text-amber-950" },
  { ring: "from-slate-100 via-slate-300 to-slate-500", row: "border-slate-300/50 bg-gradient-to-r from-slate-300/20 via-slate-300/5 to-transparent shadow-[0_0_22px_-8px_rgba(203,213,225,.5)]", txt: "text-slate-200", label: "Runner-up", num: "from-slate-100 to-slate-500 text-slate-900" },
  { ring: "from-orange-300 via-orange-500 to-amber-800", row: "border-orange-400/50 bg-gradient-to-r from-orange-500/20 via-orange-500/5 to-transparent shadow-[0_0_20px_-8px_rgba(234,88,12,.5)]", txt: "text-orange-300", label: "Third place", num: "from-orange-300 to-amber-800 text-orange-950" },
]
function LbRow({ r, i, me, need, prize, move }: { r: any; i: number; me: boolean; need: number; prize: number; move: number }) {
  const { data: u } = useLive<any>(`users/${rid(r)}`)
  const p = PODIUM[i], big = !!p
  const ok = (r.pts ?? 0) >= need
  return (
    <Link to={`/u/${rid(r)}`} className={cn("lb-row relative flex items-center gap-2 rounded-2xl border p-2 transition-transform active:scale-[.99]", p ? p.row : "border-white/10 bg-white/[0.04]", me && "ring-2 ring-emerald-400/70", move > 0 && "lb-up")} style={{ animationDelay: `${i * 55}ms` }}>
      {i === 0 && <span className="lb-sheen pointer-events-none absolute inset-0 rounded-2xl" />}
      <div className={cn("flex shrink-0 items-center justify-center rounded-full font-extrabold", big ? `size-8 bg-gradient-to-br text-sm ${p.num}` : "size-7 border border-white/15 bg-white/5 text-sm text-white/80")}>{i + 1}</div>
      <span className={cn("shrink-0 rounded-full", big ? `bg-gradient-to-br p-[2.5px] ${p.ring}` : "")}><Avatar name={r.name} color={r.avatar ?? u?.avatar} size={big ? 42 : 36} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className="truncate text-sm font-bold text-white">{r.name}{me ? " (you)" : ""}</span>
          <span className="inline-flex shrink-0 items-center"><Tick id={rid(r)} size={15} /></span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] font-semibold">
          {u && <RankBadge level={u.level ?? 1} size={15} label={!big} />}
          {big && <span className={cn("truncate", p.txt)}>{p.label}</span>}
          {move !== 0 && <span className={cn("lb-pop font-extrabold", move > 0 ? "text-emerald-400" : "text-rose-400")}>{move > 0 ? "▲" : "▼"}{Math.abs(move)}</span>}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className={cn("whitespace-nowrap font-extrabold tabular-nums", big ? "text-base" : "text-sm", p ? p.txt : "text-emerald-300")}>{(r.pts ?? 0).toLocaleString()} <span className="text-[11px] font-semibold opacity-70">pts</span></div>
        <div className="whitespace-nowrap text-[10px] font-semibold text-white/60">{ok && prize > 0 ? <span className="text-amber-300">Win ${prize.toFixed(2)}</span> : `${need.toLocaleString()} to qualify`}</div>
      </div>
    </Link>
  )
}


export function Referrals() {
  const { uid, cfg } = useApp()
  const { data: refs } = useLive<any[]>(uid ? `referrals/${uid}/list` : null, { sort: { at: -1 }, limit: 100 })
  const link = `${location.origin}/?ref=${uid}`
  const paid = (refs ?? []).filter((r) => r.qualified)
  return (
    <Card className="flex flex-col gap-3 bg-violet-500/10">
      <div className="font-semibold">Invite friends</div>
      <div className="text-sm text-muted-foreground">You earn {((cfg.refReward ?? 50000) / 1e6).toFixed(3)} USDC for each friend who gets their first task approved. No reward for sign-ups alone.</div>
      <div className="flex gap-2"><input readOnly value={link} aria-label="Referral link" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-xs" /><Button size="icon" aria-label="Copy link" onClick={() => { navigator.clipboard?.writeText(link); toast.success("Link copied") }}><Copy /></Button></div>
      <div className="text-sm">{refs?.length ?? 0} joined · {paid.length} qualified · {(paid.length * (cfg.refReward ?? 50000) / 1e6).toFixed(3)} USDC earned</div>
      {(refs ?? []).slice(0, 8).map((r) => <div key={rid(r)} className="flex justify-between text-sm"><span>{r.name} · {ago(r.at)}</span><span className={r.qualified ? "text-primary" : "text-muted-foreground"}>{r.qualified ? "Qualified" : "Waiting for first task"}</span></div>)}
    </Card>
  )
}

export function Challenge() {
  const { uid, run, refresh } = useApp()
  const { data: cur } = useLive<{ cid: string; kind: string; endsAt: number } | null>("config/challenge")
  const { data: ch } = useLive<any>(cur?.cid ? `challenges/${cur.cid}` : null)
  const { data: all } = useLive<any[]>(cur?.cid ? `challengeContrib/${cur.cid}/by` : null, { limit: 1000 })
  const { data: mine } = useLive<{ count: number } | null>(uid && cur?.cid ? `challengeContrib/${cur.cid}/by/${uid}` : null)
  const { data: claimed } = useLive<object | null>(uid && cur?.cid ? `challengeClaims/${cur.cid}/by/${uid}` : null)
  if (!cur?.cid || !ch) return null
  const total = (all ?? []).reduce((n, x) => n + (x.count ?? 0), 0)
  const done = total >= ch.goal, left = Math.max(0, Math.ceil((ch.endsAt - Date.now() / 1000) / 3600))
  const label = { post: "posts", comment: "comments", task: "tasks completed", checkin: "check-ins" }[ch.kind as string]
  return (
    <Card className="flex flex-col gap-2 bg-primary/10">
      <div className="flex items-center justify-between gap-2"><div className="font-semibold">Community challenge: {ch.title}</div><span className="text-xs text-muted-foreground">{left > 0 ? `${left}h left` : "ended"}</span></div>
      <div className="h-2 rounded-full bg-background"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, (total / ch.goal) * 100)}%` }} /></div>
      <div className="text-sm text-muted-foreground">{total} / {ch.goal} {label} together · you added {mine?.count ?? 0} (need {ch.minContrib})</div>
      {done && !claimed && (mine?.count ?? 0) >= ch.minContrib && <Button onClick={async () => { await run("challengeClaim", { id: cur.cid }); refresh() }}>Claim reward</Button>}
      {!!claimed && <div className="text-sm text-primary">Reward claimed.</div>}
    </Card>
  )
}

export function MissionMedals({ uid }: { uid: string }) {
  const { data: w } = useLive<any>(`mwins/${uid}`)
  const { data: st } = useLive<any>(`mstreak/${uid}`)
  const streak = st && st.last >= dayNow() - (st.freezes ? 2 : 1) ? st.count : 0
  if (!w && streak < 2) return null
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {streak >= 2 && <span className="rounded-full bg-orange-500/15 px-2 py-0.5 font-semibold text-orange-400">🔥 {streak}-day streak</span>}
      {(w?.gold ?? 0) > 0 && <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold">🥇 ×{w.gold}</span>}
      {(w?.silver ?? 0) > 0 && <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold">🥈 ×{w.silver}</span>}
      {(w?.bronze ?? 0) > 0 && <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold">🥉 ×{w.bronze}</span>}
    </div>
  )
}
