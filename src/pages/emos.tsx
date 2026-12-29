import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Page, EMOS_RANKS } from "@/components/bits"
import { ago, useApp, USD } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

const PACKS = [
  { k: "standard", name: "Standard", price: 1, range: "200 – 2,000", g: ["#71717a", "#27272a", "#a1a1aa"], glow: "#a1a1aa" },
  { k: "premium", name: "Premium", price: 3, range: "600 – 6,000", g: ["#8b5cf6", "#3730a3", "#c084fc"], glow: "#a78bfa" },
  { k: "genesis", name: "Genesis", price: 5, range: "1,000 – 10,000", g: ["#fbbf24", "#b45309", "#fde68a"], glow: "#fbbf24" },
] as const
const RARITY: Record<string, string> = { Common: "text-zinc-300", Rare: "text-sky-400", Epic: "text-violet-400", Legendary: "text-amber-400" }
const FRAME: Record<string, { g: string; glow: string; confetti: number }> = {
  Common: { g: "linear-gradient(120deg,#d4d4d8,#52525b,#e4e4e7,#52525b,#d4d4d8)", glow: "#a1a1aa", confetti: 0 },
  Rare: { g: "linear-gradient(120deg,#7dd3fc,#0369a1,#bae6fd,#0369a1,#7dd3fc)", glow: "#38bdf8", confetti: 12 },
  Epic: { g: "linear-gradient(120deg,#e879f9,#6d28d9,#f0abfc,#6d28d9,#e879f9)", glow: "#c084fc", confetti: 26 },
  Legendary: { g: "linear-gradient(120deg,#fde047,#f97316,#fef9c3,#ec4899,#38bdf8,#fde047)", glow: "#fbbf24", confetti: 44 },
}
const fmt = (n: number) => Math.round(n).toLocaleString()


const SKR_MINT = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"
function SkrLogo({ size = "size-6" }: { size?: string }) {
  const [ok, setOk] = useState(true)
  return ok ? <img src={`https://dd.dexscreener.com/ds-data/tokens/solana/${SKR_MINT}.png`} alt="SKR" onError={() => setOk(false)} className={cn("shrink-0 rounded-full bg-black ring-1 ring-white/15", size)} /> : <span className={cn("grid shrink-0 place-items-center rounded-full bg-secondary text-[8px] font-bold", size)}>SKR</span>
}
const EmosLogo = ({ size = "size-6" }: { size?: string }) => <img src="/emostically-logo.jpg" alt="EMOS" className={cn("shrink-0 rounded-full ring-1 ring-white/15", size)} />

function useCountUp(target: number, ms = 1300) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0; const t0 = performance.now()
    const tick = (now: number) => { const p = Math.min(1, (now - t0) / ms); setV(Math.round(target * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

/** A sealed foil pack: crimped ends, a moving shine, and the Emostically seal. */
function PackArt({ p, tilt = 0, shake = false, size = "" }: { p: (typeof PACKS)[number]; tilt?: number; shake?: boolean; size?: string }) {
  return (
    <div className={cn("emos-anim relative aspect-[3/4.4] w-full", size)} style={{ ["--r" as any]: `${tilt}deg`, animation: shake ? "emos-shake .9s ease-in-out infinite" : "emos-float 3.6s ease-in-out infinite" }}>
      <div className="absolute -inset-3 rounded-[28px] blur-2xl" style={{ background: p.glow, opacity: 0.35, animation: "emos-glow 2.4s ease-in-out infinite" }} />
      <div className="relative size-full overflow-hidden rounded-2xl border border-white/30 shadow-2xl" style={{ background: `linear-gradient(160deg, ${p.g[0]}, ${p.g[1]} 70%, ${p.g[2]})` }}>
        <div className="absolute inset-x-0 top-0 h-3.5" style={{ background: "repeating-linear-gradient(90deg, rgba(255,255,255,.55) 0 3px, rgba(0,0,0,.25) 3px 6px)" }} />
        <div className="absolute inset-x-0 bottom-0 h-3.5" style={{ background: "repeating-linear-gradient(90deg, rgba(255,255,255,.55) 0 3px, rgba(0,0,0,.25) 3px 6px)" }} />
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <div className="absolute -inset-2 rounded-full" style={{ background: "conic-gradient(from 0deg, transparent, rgba(255,255,255,.9), transparent 40%)", animation: "emos-spin 3s linear infinite" }} />
              <img src="/emostically-logo.jpg" alt="" className="relative size-14 rounded-full ring-2 ring-white/70" />
            </div>
            <div className="text-[10px] font-black uppercase tracking-[0.25em] text-white/90">EMOS IOU</div>
            <div className="text-lg font-extrabold uppercase tracking-wide text-white drop-shadow">{p.name}</div>
          </div>
        </div>
        <div className="emos-foil absolute inset-0" />
      </div>
    </div>
  )
}

/** A collectible card. The border flows, the foil sweeps, and rarer cards glow harder. */
function EmosCard({ rarity, amount, label, big = false, count = false }: { rarity: string; amount: number; label?: string; big?: boolean; count?: boolean }) {
  const f = FRAME[rarity] ?? FRAME.Common
  const shown = useCountUp(count ? amount : 0, 1400)
  const n = count ? shown : amount
  return (
    <div className={cn("emos-anim relative", big ? "w-64" : "w-full")} style={{ filter: `drop-shadow(0 0 ${big ? 28 : 10}px ${f.glow}88)` }}>
      <div className="rounded-[22px] p-[3px]" style={{ background: f.g, backgroundSize: "200% 100%", animation: "emos-border 4s linear infinite" }}>
        <div className="relative overflow-hidden rounded-[19px] bg-gradient-to-b from-zinc-900 via-zinc-950 to-black" style={{ aspectRatio: "3 / 4.2" }}>
          <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 50% 28%, ${f.glow}, transparent 62%)` }} />
          <div className="relative flex h-full flex-col items-center justify-between px-3 py-3">
            <div className="flex w-full items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-[0.22em] text-white/70">EMOS IOU</span>
              <span className={cn("text-[9px] font-black uppercase tracking-[0.18em]", RARITY[rarity])}>{rarity}</span>
            </div>
            <div className="relative grid place-items-center">
              <div className="absolute size-[5.2rem] rounded-full blur-xl" style={{ background: f.glow, opacity: 0.55 }} />
              <img src="/emostically-logo.jpg" alt="" className={cn("relative rounded-full ring-2 ring-white/60", big ? "size-24" : "size-14")} />
            </div>
            <div className="text-center">
              <div className={cn("font-black tabular-nums leading-none text-white", big ? "text-4xl" : "text-xl")}>{Math.round(n).toLocaleString()}</div>
              <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.3em] text-white/60">EMOS</div>
            </div>
            <div className="w-full truncate text-center text-[9px] uppercase tracking-widest text-white/40">{label ?? "Claim after TGE"}</div>
          </div>
          <div className="emos-foil absolute inset-0" />
        </div>
      </div>
    </div>
  )
}

/** Full-screen opening: the pack shakes, bursts, and the card flips in. */
function Opening({ stage, p, won, onClose, onAgain }: { stage: "shake" | "burst" | "reveal"; p: (typeof PACKS)[number]; won: { prize: number; rarity: string; tier: string; xp?: number } | null; onClose: () => void; onAgain: () => void }) {
  const rarity = won?.rarity ?? "Common"
  const f = FRAME[rarity] ?? FRAME.Common
  const bits = useMemo(() => Array.from({ length: f.confetti }, (_, i) => ({ i, left: Math.random() * 100, dx: `${(Math.random() - 0.5) * 160}px`, delay: Math.random() * 0.8, dur: 2.4 + Math.random() * 2, color: ["#fde047", "#f472b6", "#38bdf8", "#a78bfa", "#34d399", "#fb923c"][i % 6], w: 5 + Math.random() * 6 })), [f.confetti, won?.prize])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-black/92 backdrop-blur-sm" style={{ background: "radial-gradient(circle at 50% 45%, rgba(30,20,50,.96), rgba(0,0,0,.97))" }}>
      {stage !== "reveal" && (
        <div className="w-44">
          <PackArt p={p} shake />
          <div className="mt-6 text-center text-sm font-semibold tracking-wide text-white/80">{stage === "shake" ? "Opening…" : ""}</div>
        </div>
      )}
      {stage === "burst" && <>
        <div className="emos-anim pointer-events-none absolute inset-0 bg-white" style={{ animation: "emos-flash .7s ease-out forwards" }} />
        {[0, 0.12, 0.24].map((d) => <div key={d} className="emos-anim pointer-events-none absolute size-40 rounded-full border-4" style={{ borderColor: p.glow, animation: `emos-ring .9s ease-out ${d}s forwards` }} />)}
      </>}
      {stage === "reveal" && won && (
        <div className="flex flex-col items-center gap-5">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {bits.map((b) => <span key={b.i} className="emos-anim absolute top-0 block rounded-[2px]" style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.color, ["--dx" as any]: b.dx, animation: `emos-fall ${b.dur}s linear ${b.delay}s infinite` }} />)}
          </div>
          <div className="emos-anim text-xs font-black uppercase tracking-[0.4em]" style={{ color: f.glow, animation: "emos-pop .5s ease-out .5s both" }}>{rarity}!</div>
          <div className="emos-anim" style={{ animation: "emos-flip .9s cubic-bezier(.2,.8,.2,1) both" }}><EmosCard rarity={rarity} amount={won.prize} big count label={`${p.name} pack`} /></div>
                    <div className="emos-anim flex gap-3" style={{ animation: "emos-pop .5s ease-out 1.2s both" }}>
            <Button variant="outline" onClick={onClose}>Done</Button>
            <Button onClick={onAgain}>Open another ${p.price}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

type E = { bal: number; staked: number; life: number; accAt: number }
type L = { kind: string; tier?: string; rarity?: string; amount: number; label?: string; at: number; _key?: string }

export function Emos() {
  const { uid, run, wallet } = useApp() as any
  const { data: e } = useLive<E | null>(uid ? `emos/${uid}` : null)
  const { data: log } = useLive<L[]>(uid ? `emosLog/${uid}/items` : null, { sort: { at: -1 }, limit: 100 })
  const [tab, setTab] = useState<"packs" | "mine" | "stake">("packs")
  const [busy, setBusy] = useState("")
  const [won, setWon] = useState<{ prize: number; rarity: string; tier: string; xp?: number } | null>(null)
  const [stage, setStage] = useState<"shake" | "burst" | "reveal" | null>(null)
  const [openK, setOpenK] = useState<(typeof PACKS)[number]["k"]>("standard")
  const [amt, setAmt] = useState("")
  const [mode, setMode] = useState<"stake" | "unstake">("stake")
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { if (uid) void run("emosState", {}, { quiet: true }) }, [uid, run])
  const bal = e?.bal ?? 0, staked = e?.staked ?? 0
  const { data: fq } = useLive<{ banked?: number } | null>(uid ? `skrFaucet/${uid}` : null)
  const bankedSkr = (fq?.banked ?? 0) / 1e6
  const pendingSkr = staked > 0 && e?.accAt ? (staked * 1000 * Math.max(0, now - e.accAt)) / 604_800_000 / 1e6 : 0
  const avail = (wallet?.available ?? 0) / USD

  async function open(k: (typeof PACKS)[number]["k"], price: number) {
    if (!uid) return toast.error("Sign in first.")
    setOpenK(k); setWon(null); setStage("shake"); setBusy(k)
    const t0 = Date.now()
    const r: any = await run("emosPack", { tier: k }, { quiet: true })
    await new Promise((res) => setTimeout(res, Math.max(0, 1500 - (Date.now() - t0))))
    setBusy("")
    if (!(r?.ok && r.prize)) { setStage(null); toast.error(r?.error || r?.message || `Could not open the pack. Packs cost $${price} from your Earn balance.`); return }
    setStage("burst")
    await new Promise((res) => setTimeout(res, 650))
    setWon({ prize: r.prize, rarity: r.rarity, tier: r.tier, xp: r.xp })
    setStage("reveal")
  }
  async function stake() {
    const n = Math.floor(Number(amt) || 0)
    if (n < 1) return toast.error("Enter an amount.")
    setBusy("stake")
    const r: any = await run(mode === "stake" ? "emosStake" : "emosUnstake", { amount: n }, { quiet: true })
    setBusy("")
    if (r?.ok) { toast.success(mode === "stake" ? "Staked" : "Unstaked"); setAmt("") }
    else toast.error(r?.error || r?.message || "Could not do that.")
  }
  const cards = (log ?? []).filter((x) => x.kind === "pack")

  return (
    <Page title="EMOS IOU" right={<Link to="/faucet" className="text-sm font-semibold text-primary">SKR faucet</Link>}>
      <div className="rounded-3xl border border-amber-500/40 bg-gradient-to-br from-amber-950/60 to-card p-4">
        <div className="flex items-center gap-3">
          <img src="/emostically-logo.jpg" alt="EMOS" className="size-12 shrink-0 rounded-full ring-2 ring-white/10" />
          <div><div className="font-semibold">EMOS IOU</div><div className="text-xs text-muted-foreground">Ecosystem token powering everything Emostically build</div></div>
        </div>
        <div className="mt-3 text-sm text-muted-foreground">Your balance</div>
        <div className="mt-1 grid grid-cols-2 gap-3">
          <div><div className="flex items-center gap-2 text-3xl font-bold tabular-nums"><EmosLogo size="size-7" />{fmt(bal)}</div><div className="text-xs text-muted-foreground">Available</div></div>
          <div><div className="flex items-center gap-2 text-3xl font-bold tabular-nums text-amber-400"><EmosLogo size="size-7" />{fmt(staked)}</div><div className="text-xs text-muted-foreground">Staked</div></div>
        </div>
        {(() => { const t = bal + staked; const cur = EMOS_RANKS.find((r) => t >= r.min); const nxt = [...EMOS_RANKS].reverse().find((r) => t < r.min); return <div className="mt-2 text-xs text-muted-foreground">{cur ? <>Your badge: <b style={{ color: cur.c }}>{cur.name}</b></> : "Hold 100 EMOS to get your holder badge"}{nxt && cur ? <> · {Math.ceil(nxt.min - t).toLocaleString()} more EMOS for <b style={{ color: nxt.c }}>{nxt.name}</b></> : ""}</div> })()}
        <Link to="/emos/paper" className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 py-2.5 text-sm font-semibold text-amber-400">Read the EMOS litepaper</Link>
        <p className="mt-3 text-xs text-muted-foreground">EMOS IOUs are a claim on the future EMOS token, which powers everything Emostically builds. They become claimable after the token launch. Verified members get 100 EMOS IOU every 35 days while their badge is active.</p>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {([["packs", "Packs"], ["mine", "Collection"], ["stake", "Stake"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("rounded-xl py-2.5 text-sm font-semibold", tab === k ? "bg-primary text-primary-foreground" : "bg-secondary")}>{l}</button>)}
      </div>

      {tab === "packs" && <>
        <div className="text-xs text-muted-foreground">Packs are paid from your Earn balance (${avail.toFixed(2)} available). Every pack holds one card with a random amount of EMOS IOU.</div>
        <div className="grid grid-cols-3 gap-3 pt-3">
          {PACKS.map((p, i) => (
            <div key={p.k} className="flex flex-col items-center gap-2">
              <div className="w-full px-1"><PackArt p={p} tilt={i === 0 ? -3 : i === 2 ? 3 : 0} /></div>
              <div className="mt-1 text-center"><div className="text-sm font-bold">{p.name}</div><div className="text-[10px] text-muted-foreground">{p.range}</div><div className="text-[10px] font-semibold text-emerald-400">Mission +{({ standard: 500, premium: 1500, genesis: 4000 } as Record<string, number>)[p.k].toLocaleString()} XP</div></div>
              <Button size="sm" disabled={!!busy || avail < p.price} onClick={() => open(p.k, p.price)} className="w-full">{busy === p.k ? "Opening…" : `Open $${p.price}`}</Button>
            </div>
          ))}
        </div>
        {avail < 1 && <Link to="/wallet" className="text-center text-sm font-semibold text-primary">Add USDC to open packs</Link>}
      </>}

      {tab === "mine" && <>
        {!cards.length && <div className="py-10 text-center text-sm text-muted-foreground">No packs opened yet.</div>}
        <div className="grid grid-cols-2 gap-4 px-1 pt-1">
          {cards.map((c, i) => <EmosCard key={(c._key ?? "") + i} rarity={c.rarity ?? "Common"} amount={c.amount} label={`${c.label ?? "Pack"} · ${ago(c.at)}`} />)}
        </div>
        {!!(log ?? []).filter((x) => x.kind !== "pack").length && <div className="mt-2 flex flex-col gap-1 rounded-2xl border bg-card p-3 text-sm">
          <div className="mb-1 font-semibold">Activity</div>
          {(log ?? []).filter((x) => x.kind !== "pack").slice(0, 20).map((x, i) => <div key={i} className="flex justify-between text-xs"><span>{x.label}</span><span className="text-muted-foreground">{fmt(x.amount)} · {ago(x.at)}</span></div>)}
        </div>}
      </>}

      {tab === "stake" && <>
        <div className="rounded-3xl border border-emerald-500/40 bg-emerald-950/30 p-4">
          <div className="flex items-center gap-2 text-lg font-bold text-emerald-400"><EmosLogo size="size-8" /><span>Stake EMOS IOU, earn SKR</span><SkrLogo size="size-8" /></div>
          <p className="mt-1 text-sm text-muted-foreground">Rewards count every second and land in your SKR faucet balance. Withdraw from 1 SKR. Unstake any time.</p>
          <div className="mt-3 text-sm text-muted-foreground">Earning now</div>
          <div className="flex items-center gap-2 text-2xl font-bold tabular-nums text-emerald-400"><SkrLogo size="size-8" />{pendingSkr.toFixed(6)} SKR</div>
          <div className="mt-2 rounded-xl bg-black/30 px-3 py-2 text-xs text-muted-foreground">Already in your SKR balance: <span className="font-semibold text-emerald-400 tabular-nums">{bankedSkr.toFixed(6)} SKR</span>. The counter above keeps growing until you tap Add to my SKR balance.</div>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => run("emosState", { collect: true }, { quiet: true }).then(() => toast.success("Added to your SKR balance"))}>Add to my SKR balance</Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(["stake", "unstake"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={cn("rounded-xl py-2.5 text-sm font-semibold capitalize", mode === m ? "bg-primary text-primary-foreground" : "bg-secondary")}>{m}</button>)}
        </div>
        <div className="flex gap-2">
          <Input inputMode="numeric" value={amt} onChange={(ev) => setAmt(ev.target.value.replace(/[^0-9]/g, ""))} placeholder="Amount" aria-label="Amount" />
          <Button variant="outline" onClick={() => setAmt(String(mode === "stake" ? bal : staked))}>Max</Button>
        </div>
        <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground"><EmosLogo size="size-4" />Max: {fmt(mode === "stake" ? bal : staked)}</div>
        <Button size="lg" disabled={!!busy || !amt} onClick={stake} className="capitalize">{busy === "stake" ? "Working…" : `${mode} EMOS`}</Button>
      </>}
      {stage && <Opening stage={stage} p={PACKS.find((x) => x.k === openK) ?? PACKS[0]} won={won} onClose={() => setStage(null)} onAgain={() => { const p = PACKS.find((x) => x.k === openK) ?? PACKS[0]; void open(p.k, p.price) }} />}
    </Page>
  )
}

const PAPER = "https://blog.emostically.com/p/emos.html"
export function EmosPaper() {
  const [loaded, setLoaded] = useState(false)
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pb-4 pt-3" style={{ height: "calc(100dvh - 9.5rem)" }}>
      <div className="mb-2 flex items-center justify-between">
        <Link to="/emos" className="text-sm font-semibold text-primary">← EMOS IOU</Link>
        <a href={PAPER} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline">Open in browser</a>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border bg-black">
        {!loaded && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading the litepaper…</div>}
        <iframe title="EMOS litepaper" src={PAPER} onLoad={() => setLoaded(true)} className="size-full border-0" referrerPolicy="no-referrer" />
      </div>
    </div>
  )
}
