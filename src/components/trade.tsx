import { useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { createPortal } from "react-dom"
import { Swap } from "@/pages/hub-swap"
import { ExternalLink, Zap, ShieldAlert, Copy } from "lucide-react"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { poolLiquiditySol } from "@/lib/launch"
import { mintInfo, solBalance } from "@/lib/sol"
import { FRAMES, WSOL, addBuy, addSell, candles, candlesCached, KNOWN, findTokenRef, getBasis, holdingOf, quote, resolveToken, solUsd, swapNow, countSwap, type Candle, type Frame, type Tok } from "@/lib/trade"

const fmtUsd = (n: number) => (n >= 1 ? `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : n === 0 ? "$0" : `$${n.toPrecision(3).replace(/0+$/, "")}`)
const compact = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`)
const pct = (n: number) => `${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(2)}%`
const GREEN = "#2fe6a6", RED = "#ff5a6e"

export function useToken(text: string | undefined) {
  const ref = useMemo(() => (text ? findTokenRef(text) : null), [text])
  const [tok, setTok] = useState<Tok | null | undefined>(ref ? undefined : null)
  useEffect(() => { let off = false; if (!ref) { setTok(null); return } setTok(undefined); resolveToken(ref).then((t) => !off && setTok(t)); return () => { off = true } }, [ref])
  return tok
}

const SOL_LOGO = `https://dd.dexscreener.com/ds-data/tokens/solana/${WSOL}.png`

function Spark({ data, up }: { data: Candle[]; up: boolean }) {
  const W = 340, H = 110
  if (data.length < 2) return <div className="h-[110px]" />
  const lo = Math.min(...data.map((d) => d.c)), hi = Math.max(...data.map((d) => d.c))
  const span = hi - lo || hi || 1
  const pts = data.map((d, i) => `${((i / (data.length - 1)) * W).toFixed(1)},${(6 + (1 - (d.c - lo) / span) * (H - 12)).toFixed(1)}`)
  const color = up ? "#2fd25a" : "#ff5a45"
  const id = `sp${up ? "u" : "d"}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[110px] w-full">
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${H} ${pts.join(" ")} ${W},${H}`} fill={`url(#${id})`} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** The rich card shown under a post that mentions a token: price, chart, stats and a Buy button. */
export function TokenCard({ text }: { text: string }) {
  const tok = useToken(text)
  const [open, setOpen] = useState(false)
  const [buying, setBuying] = useState(false)
  const [spark, setSpark] = useState<Candle[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const pair = tok?.pair
  useEffect(() => {
    if (!pair || !box.current) return
    let off = false
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return
      io.disconnect()
      candlesCached(pair, "1h").then((d) => !off && setSpark(d)).catch(() => !off && setSpark([]))
    }, { rootMargin: "200px" })
    io.observe(box.current)
    return () => { off = true; io.disconnect() }
  }, [pair])
  if (!tok) return null
  const up = tok.change24 >= 0
  const verified = Object.values(KNOWN).includes(tok.mint) || tok.mcap >= 10_000_000
  const stat = (l: string, v: number | undefined) => <div key={l}><div className="text-sm text-muted-foreground">{l}</div><div className="text-lg font-bold">{v && v > 0 ? compact(v) : "—"}</div></div>
  return (
    <>
      <div ref={box} onClick={(e) => e.stopPropagation()} className="mt-3 rounded-3xl border border-white/10 bg-[#17171b] p-4">
        <div className="flex items-start gap-3">
          <span className="relative shrink-0">
            {tok.image ? <img src={tok.image} alt="" className="size-14 rounded-full bg-black object-cover" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = "none" }} /> : <span className="grid size-14 place-items-center rounded-full bg-muted text-base font-bold">{tok.symbol.slice(0, 2)}</span>}
            <img src={SOL_LOGO} alt="" className="absolute -bottom-1 -right-1 size-6 rounded-full border-2 border-[#17171b] bg-black" onError={(e) => { (e.target as HTMLImageElement).style.display = "none" }} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xl font-bold"><span className="truncate">${tok.symbol}</span>{verified && <svg viewBox="0 0 24 24" className="size-5 shrink-0"><circle cx="12" cy="12" r="11" fill="#ff3d9a" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>
            <span className="block truncate text-base text-muted-foreground">{tok.name}</span>
          </span>
          <span className="text-right">
            <span className="block text-xl font-bold">{fmtUsd(tok.price)}</span>
            <span className="mt-1 inline-block rounded-lg px-2.5 py-0.5 text-sm font-bold" style={{ color: up ? "#2fd25a" : "#ff5a45", background: up ? "#2fd25a22" : "#ff5a4522" }}>{up ? "+" : "-"}{Math.abs(tok.change24).toFixed(2)}%</span>
          </span>
        </div>
        <div className="mt-3 -mx-1">{spark ? <Spark data={spark} up={up} /> : <div className="h-[110px] animate-pulse rounded-xl bg-white/5" />}</div>
        <div className="mt-3 grid grid-cols-4 gap-2">{stat("MC", tok.mcap)}{stat("FDV", tok.fdv)}{stat("24h Vol", tok.vol24)}{stat("Liq", tok.liq)}</div>
        <div className="mt-4 flex gap-3">
          <button onClick={() => setBuying(true)} className="h-14 flex-1 rounded-full text-lg font-bold text-black active:opacity-80" style={{ background: "#2fd25a" }}>Buy</button>
          <button aria-label="Chart" onClick={() => setOpen(true)} className="grid size-14 place-items-center rounded-full bg-white/10 active:opacity-80"><svg viewBox="0 0 24 24" className="size-6" fill="currentColor"><rect x="4" y="12" width="4" height="8" rx="1" /><rect x="10" y="4" width="4" height="16" rx="1" /><rect x="16" y="9" width="4" height="11" rx="1" /></svg></button>
        </div>
      </div>
      {open && <TradeSheet tok={tok} onClose={() => setOpen(false)} />}
      {buying && <SwapOverlay buy={tok} onClose={() => setBuying(false)} />}
    </>
  )
}

/** The same Swap screen the wallet uses, opened full screen on top of everything. */
export function SwapOverlay({ buy, sell, onClose }: { buy?: Tok; sell?: Tok; onClose: () => void }) {
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o } }, [])
  return createPortal(<div className="fixed inset-0 z-[150] bg-background" onClick={(e) => e.stopPropagation()}><Swap buy={buy} sell={sell} onClose={onClose} /></div>, document.body)
}

function Chart({ data, up }: { data: Candle[]; up: boolean }) {
  const W = 360, H = 200, PAD = 6
  if (data.length < 2) return <div className="grid h-[200px] place-items-center text-sm text-muted-foreground">No chart data for this range.</div>
  const lo = Math.min(...data.map((d) => d.l)), hi = Math.max(...data.map((d) => d.h))
  const span = hi - lo || hi || 1
  const x = (i: number) => PAD + (i / (data.length - 1)) * (W - 2 * PAD - 44)
  const y = (v: number) => PAD + (1 - (v - lo) / span) * (H - 2 * PAD)
  const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.c).toFixed(1)}`)
  const color = up ? GREEN : RED
  const last = data[data.length - 1].c
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[200px] w-full">
      <defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((p) => <line key={p} x1={PAD} x2={W - 44} y1={PAD + p * (H - 2 * PAD)} y2={PAD + p * (H - 2 * PAD)} stroke="#ffffff14" strokeDasharray="3 4" />)}
      <polygon points={`${x(0)},${H} ${pts.join(" ")} ${x(data.length - 1)},${H}`} fill="url(#cg)" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <circle cx={x(data.length - 1)} cy={y(last)} r="3.5" fill={color} />
      {[hi, lo + span / 2, lo].map((v, i) => <text key={i} x={W - 42} y={PAD + (i / 2) * (H - 2 * PAD) + 4} fontSize="9.5" fill="#8b95a1">{fmtUsd(v)}</text>)}
      <rect x={W - 44} y={y(last) - 8} width="44" height="16" rx="4" fill={color} /><text x={W - 22} y={y(last) + 3.5} fontSize="9.5" fontWeight="700" textAnchor="middle" fill="#06120d">{fmtUsd(last)}</text>
    </svg>
  )
}

const SOL_PRESETS = [0.05, 0.1, 0.25, 0.5, 1]

export function TradeSheet({ tok: base, onClose }: { tok: Tok; onClose: () => void }) {
  const { address } = useApp()
  const { data: lns } = useLive<{ mint: string; pool: string; image: string }[]>("launches", { limit: 200 })
  const launch = (lns ?? []).find((l) => l.mint === base.mint)
  const [curveSol, setCurveSol] = useState<number | null>(null)
  useEffect(() => { if (!launch?.pool) return; let off = false; poolLiquiditySol(launch.pool).then((v) => !off && setCurveSol(v)).catch(() => {}); return () => { off = true } }, [launch?.pool])
  const [sUsd, setSUsd] = useState(0)
  useEffect(() => { solUsd().then(setSUsd).catch(() => {}) }, [])
  const curveLiq = curveSol != null ? curveSol * sUsd : 0
  const tok: Tok = launch ? { ...base, image: launch.image || base.image, liq: base.liq > 0 ? base.liq : curveLiq } : base
  const [frame, setFrame] = useState<Frame>("15m")
  const [data, setData] = useState<Candle[] | null>(null)
  const [hold, setHold] = useState<{ amount: number; decimals: number } | null>(null)
  const [mode, setMode] = useState<null | "buy" | "sell">(null)
  const [swap, setSwap] = useState<null | "buy" | "sell">(null)
  const [sol, setSol] = useState(0.1)
  const [custom, setCustom] = useState("")
  const [sellPct, setSellPct] = useState(100)
  const [slip, setSlip] = useState(300)
  const [q, setQ] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [px, setPx] = useState(tok.price)
  const [solBal, setSolBal] = useState<number | null>(null)
  const qid = useRef(0)

  useEffect(() => { history.pushState({ soearnTrade: 1 }, ""); const pop = () => onClose(); window.addEventListener("popstate", pop); return () => window.removeEventListener("popstate", pop) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let off = false; setData(null); candles(tok.pair, frame).then((d) => !off && setData(d)).catch(() => !off && setData([])); return () => { off = true } }, [tok.pair, frame])
  const reload = () => { if (address) { void holdingOf(address, tok.mint).then(setHold); void solBalance(address).then(setSolBal).catch(() => {}) } }
  useEffect(reload, [address, tok.mint]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => void resolveToken(tok.mint).then((n) => n && setPx(n.price)), 20_000); return () => clearInterval(t) }, [tok.mint])

  const amountSol = Number(custom) > 0 ? Number(custom) : sol
  // Live quote while the buy or sell panel is open.
  useEffect(() => {
    setQ(null)
    if (!mode) return
    const id = ++qid.current
    const t = setTimeout(async () => {
      try {
        if (mode === "buy") { const r = await quote(WSOL, tok.mint, Math.floor(amountSol * 1e9), slip); if (id === qid.current) setQ(r) }
        else if (hold && hold.amount > 0) { const raw = Math.floor(hold.amount * (sellPct / 100) * 10 ** hold.decimals); if (raw > 0) { const r = await quote(tok.mint, WSOL, raw, slip); if (id === qid.current) setQ(r) } }
      } catch { if (id === qid.current) setQ({ error: true }) }
    }, 400)
    return () => clearTimeout(t)
  }, [mode, amountSol, sellPct, slip, hold?.amount]) // eslint-disable-line react-hooks/exhaustive-deps

  async function exec(auto?: number) {
    if (!address) return toast.error("Sign in with a Solana wallet to trade.")
    setBusy(true)
    try {
      let q2 = q
      const side = mode ?? "buy"
      const need = side === "buy" ? (auto ?? amountSol) + 0.01 : 0.005
      const have = solBal ?? (await solBalance(address))
      if (have < need) throw new Error(`Your wallet has ${have.toFixed(4)} SOL. You need about ${need.toFixed(3)} SOL for this trade plus network fees. Add SOL to ${address.slice(0, 4)}…${address.slice(-4)} using Wallet → Receive.`)
      if (auto) q2 = await quote(WSOL, tok.mint, Math.floor(auto * 1e9), slip)
      if (!q2 || q2.error) throw new Error("No route found for this token.")
      const dec = hold?.decimals ?? (await mintInfo(tok.mint)).decimals
      const sig = await swapNow(q2, address)
      countSwap(sig, side === "buy" ? { sell: "SOL", buy: tok.symbol, sellAmt: Number(q2.inAmount) / 1e9, buyAmt: Number(q2.outAmount) / 10 ** dec } : { sell: tok.symbol, buy: "SOL", sellAmt: Number(q2.inAmount) / 10 ** dec, buyAmt: Number(q2.outAmount) / 1e9 })
      const sUsd = await solUsd()
      if (side === "buy") { const solIn = Number(q2.inAmount) / 1e9; addBuy(tok.mint, solIn * sUsd, Number(q2.outAmount) / 10 ** dec) }
      else addSell(tok.mint, Number(q2.inAmount) / 10 ** dec)
      toast.success(side === "buy" ? "Buy sent. It may take a few seconds to confirm." : "Sell sent. It may take a few seconds to confirm.", { action: { label: "View", onClick: () => window.open(`https://solscan.io/tx/${sig}`, "_blank") } })
      setMode(null); setCustom("")
      setTimeout(reload, 5000); setTimeout(reload, 12000)
    } catch (e: any) { const m = String(e?.message || ""); toast.error(/may not be used to pay transaction fees|insufficient/i.test(m) ? "Your wallet needs SOL to pay the network fee. Add a little SOL in Wallet → Receive, then try again." : m.slice(0, 200) || "The trade was not completed. Nothing was changed.") }
    setBusy(false)
  }

  const isSol = tok.mint === WSOL
  const quick = (() => { try { return Number(localStorage.getItem("soearn_quick")) || 0.1 } catch { return 0.1 } })()
  const up = data && data.length > 1 ? data[data.length - 1].c >= data[0].o : tok.change24 >= 0
  const basis = getBasis(tok.mint)
  const value = hold ? hold.amount * px : 0
  const pnl = basis && hold && basis.tokens > 0 ? value - basis.cost * Math.min(1, hold.amount / basis.tokens) : null
  const invested = basis && hold && basis.tokens > 0 ? basis.cost * Math.min(1, hold.amount / basis.tokens) : null
  const impact = q && !q.error ? Number(q.priceImpactPct) * 100 : 0
  const out = q && !q.error ? Number(q.outAmount) / 10 ** (mode === "buy" ? hold?.decimals ?? 6 : 9) : 0
  const ageH = tok.ageMs ? (Date.now() - tok.ageMs) / 3.6e6 : null
  const risky = tok.liq < 10000 || (ageH !== null && ageH < 24)

  if (swap) return <SwapOverlay buy={swap === "buy" ? tok : undefined} sell={swap === "sell" ? tok : undefined} onClose={() => { setSwap(null); reload() }} />
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="flex h-[94svh] flex-col gap-0 rounded-t-2xl p-0">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" />
        <div className="flex-1 overflow-y-auto px-4 pb-4 pt-3">
          <div className="flex items-center gap-3">
            {tok.image ? <img src={tok.image} alt="" className="size-12 rounded-full object-cover" /> : <span className="grid size-12 place-items-center rounded-full bg-muted font-bold">{tok.symbol.slice(0, 2)}</span>}
            <div className="min-w-0 flex-1"><SheetTitle className="truncate text-lg">{tok.symbol}</SheetTitle><div className="truncate text-sm text-muted-foreground">{tok.name}</div></div>
            <div className="text-right"><div className="text-2xl font-bold">{fmtUsd(px)}</div><div className="text-sm font-semibold" style={{ color: tok.change24 >= 0 ? GREEN : RED }}>{pct(tok.change24)} 24h</div></div>
          </div>
          <div className="mt-3 min-h-[200px]">{data === null ? <div className="grid h-[200px] place-items-center text-sm text-muted-foreground">Loading chart…</div> : <Chart data={data} up={up} />}</div>
          <div className="mt-1 flex justify-between text-xs">
            {(Object.keys(FRAMES) as Frame[]).map((f) => <button key={f} onClick={() => setFrame(f)} className={`rounded-md px-2.5 py-1.5 font-semibold ${f === frame ? "bg-white text-black" : "text-muted-foreground"}`}>{f}</button>)}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            {[["Market cap", tok.mcap > 0 ? compact(tok.mcap) : "n/a"], ["Liquidity", compact(tok.liq)], ["Volume 24h", compact(tok.vol24)]].map(([k, v]) => <div key={k} className="rounded-xl bg-secondary/60 p-2.5"><div className="text-muted-foreground">{k}</div><div className="mt-0.5 text-sm font-semibold">{v}</div></div>)}
          </div>
          {hold && hold.amount > 0 && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-secondary/40 p-4">
              <div className="flex items-end justify-between">
                <div><div className="text-2xl font-bold">{fmtUsd(value)}</div><div className="text-xs text-muted-foreground">{hold.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {tok.symbol}</div></div>
                {pnl !== null && invested ? <div className="text-right"><div className="text-lg font-bold" style={{ color: pnl >= 0 ? GREEN : RED }}>{pnl >= 0 ? "+" : "-"}{fmtUsd(Math.abs(pnl))}</div><div className="text-xs font-semibold" style={{ color: pnl >= 0 ? GREEN : RED }}>{pct((pnl / invested) * 100)}</div></div> : null}
              </div>
              {invested ? <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-xs text-muted-foreground"><span>Invested {fmtUsd(invested)}</span><span>Avg entry {fmtUsd(basis!.cost / basis!.tokens)}</span></div> : <div className="mt-2 text-xs text-muted-foreground">Profit and loss shows for buys made in SoEarn on this device.</div>}
            </div>
          )}
          {isSol && <div className="mt-4 rounded-xl bg-secondary/60 p-3 text-xs text-muted-foreground">SOL is what you pay with, so there is nothing to buy here. Use it to buy other tokens, or swap it in Wallet → Swap.</div>}
          {launch && <div className="mt-4 flex flex-wrap gap-2 text-xs">{[["Solscan", `https://solscan.io/token/${tok.mint}`], ["Jupiter", `https://jup.ag/tokens/${tok.mint}`], ["GMGN", `https://gmgn.ai/sol/token/${tok.mint}`], ["Axiom", `https://axiom.trade/meme/${launch.pool}`], ["Photon", `https://photon-sol.tinyastro.io/en/lp/${launch.pool}`]].map(([n, u]) => <a key={n} href={u} target="_blank" rel="noreferrer" className="rounded-full bg-secondary px-3 py-1.5 font-semibold">{n}</a>)}</div>}
          {risky && !isSol && <div className="mt-4 flex gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-300"><ShieldAlert className="size-4 shrink-0" /><span>{tok.liq < 10000 ? "Low liquidity: it can be hard to sell." : "Brand new token."} New and low-liquidity tokens are often scams. Only trade what you can afford to lose.</span></div>}
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate">CA {tok.mint.slice(0, 6)}…{tok.mint.slice(-6)}</span>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(tok.mint).then(() => toast.success("Contract address copied"), () => toast.error("Could not copy")) }} className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-3 py-1.5 font-semibold text-foreground"><Copy className="size-3.5" />Copy CA</button>
          </div>

          {mode && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-secondary/40 p-4">
              {mode === "buy" ? (
                <>
                  <div className="flex items-baseline justify-between"><div className="text-sm font-semibold">Buy with SOL</div><div className="text-xs text-muted-foreground">Wallet: {solBal === null ? "…" : solBal.toFixed(4)} SOL</div></div>
                  <div className="mt-2 flex flex-wrap gap-2">{SOL_PRESETS.map((v) => <button key={v} onClick={() => { setSol(v); setCustom("") }} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${!custom && sol === v ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{v}</button>)}
                    <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" placeholder="Custom" className="w-24 rounded-full bg-secondary px-3 py-1.5 text-sm outline-none" /></div>
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold">Sell</div>
                  <div className="mt-2 flex gap-2">{[25, 50, 75, 100].map((v) => <button key={v} onClick={() => setSellPct(v)} className={`flex-1 rounded-full py-1.5 text-sm font-semibold ${sellPct === v ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{v}%</button>)}</div>
                </>
              )}
              <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">Slippage {[100, 300, 1000].map((s) => <button key={s} onClick={() => setSlip(s)} className={`rounded-full px-2.5 py-1 font-semibold ${slip === s ? "bg-white text-black" : "bg-secondary"}`}>{s / 100}%</button>)}</div>
              <div className="mt-3 rounded-xl bg-background/60 p-3 text-sm">
                {!q ? <span className="text-muted-foreground">Finding the best price…</span> : q.error ? <span className="text-red-400">No route found for this amount.</span> : (
                  <><div className="flex justify-between"><span className="text-muted-foreground">You get about</span><b>{out.toLocaleString(undefined, { maximumFractionDigits: 4 })} {mode === "buy" ? tok.symbol : "SOL"}</b></div>
                    <div className="mt-1 flex justify-between"><span className="text-muted-foreground">Price impact</span><b style={{ color: impact > 5 ? RED : undefined }}>{impact.toFixed(2)}%</b></div></>
                )}
              </div>
              <button disabled={busy || !q || q.error} onClick={() => exec()} className="mt-3 h-12 w-full rounded-xl text-base font-bold text-black disabled:opacity-50" style={{ background: mode === "buy" ? GREEN : RED }}>{busy ? "Confirm in your wallet…" : mode === "buy" ? `Buy ${tok.symbol}` : `Sell ${sellPct}%`}</button>
              <button onClick={() => setMode(null)} className="mt-2 w-full text-sm text-muted-foreground">Cancel</button>
            </div>
          )}
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">Trades are routed by Jupiter, include a small SoEarn fee, and are signed in your own wallet. SoEarn never holds your funds and charges no fee. Crypto prices move fast and you can lose everything you put in. This is information, not financial advice.</p>
        </div>
        {!mode && (
          <div className="flex gap-2 border-t border-white/10 bg-background px-4 py-3">
            <button disabled={isSol} onClick={() => setSwap("buy")} className="h-12 flex-1 disabled:opacity-40 rounded-xl text-base font-bold text-black" style={{ background: GREEN }}>Buy</button>
            {hold && hold.amount > 0 && <button onClick={() => setSwap("sell")} className="h-12 flex-1 rounded-xl text-base font-bold text-black" style={{ background: RED }}>Sell</button>}
            <button aria-label={`Quick buy ${quick} SOL`} disabled={busy || isSol} onClick={() => exec(quick)} className="grid h-12 w-14 place-items-center rounded-xl bg-secondary"><Zap className="size-5" /></button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
