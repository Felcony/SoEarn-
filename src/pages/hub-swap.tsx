import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ArrowDownUp, ChevronDown, Delete, Info, Search, X } from "lucide-react"
import { useApp } from "@/lib/app"
import { WSOL, dexTokens, isAddress, mintInfo, solBalance, tokenAccounts, type Pair } from "@/lib/sol"
import { quote as quoteFor, resolveToken, swapNow, countSwap, type Tok } from "@/lib/trade"
import { cn } from "@/lib/utils"

type T = { mint: string; symbol: string; name?: string; decimals: number; image?: string; price: number; mcap?: number; balance: number }
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"
const SKR = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"
const POPULAR: [string, string, number, string][] = [
  [WSOL, "SOL", 9, "Solana"], [USDC, "USDC", 6, "USD Coin"], [USDT, "USDT", 6, "USDT"], [SKR, "SKR", 6, "Seeker"],
  ["pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", "PUMP", 6, "Pump"], ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PYUSD", 6, "PayPal USD"],
  ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", 6, "Raydium"], ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", 6, "Jupiter"],
  ["cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", "CBBTC", 8, "Coinbase Wrapped BTC"], ["7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", "ETH", 8, "Ether (Portal)"],
]
const cap = (n?: number) => (!n ? "" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`)
const img = (m: string, p?: Pair) => p?.info?.imageUrl || `https://dd.dexscreener.com/ds-data/tokens/solana/${m}.png`
const fmt = (n: number, max = 6) => (n >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : n.toLocaleString(undefined, { maximumFractionDigits: max }))
const usd = (n: number) => (n > 0 ? `$${n < 1 ? n.toFixed(4) : n.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}` : "$0.00")

function Logo({ t, size = 40 }: { t: Pick<T, "image" | "symbol">; size?: number }) {
  const [bad, setBad] = useState(false)
  return bad || !t.image
    ? <span className="grid shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold" style={{ width: size, height: size }}>{t.symbol.slice(0, 3)}</span>
    : <img src={t.image} alt="" onError={() => setBad(true)} className="shrink-0 rounded-full bg-black object-cover" style={{ width: size, height: size }} />
}

function Picker({ open, onClose, list, onPick }: { open: boolean; onClose: () => void; list: T[]; onPick: (t: T) => void }) {
  const [q, setQ] = useState("")
  const [found, setFound] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setFound(null)
    const s = q.trim()
    if (s.length < 2) return
    let off = false
    const h = setTimeout(async () => {
      setBusy(true)
      try {
        const t = await resolveToken(isAddress(s) ? s : s.toUpperCase())
        if (t && !off) {
          const dec = (await mintInfo(t.mint)).decimals
          const px = await dexTokens([t.mint]).catch(() => ({} as Record<string, Pair>))
          const p = (px as Record<string, Pair>)[t.mint]
          if (!off) setFound({ mint: t.mint, symbol: t.symbol, name: p?.baseToken?.name, decimals: dec, image: t.image || img(t.mint, p), price: t.price, mcap: p?.marketCap ?? p?.fdv, balance: 0 })
        }
      } catch { /* not found */ }
      if (!off) setBusy(false)
    }, 500)
    return () => { off = true; clearTimeout(h) }
  }, [q])
  const s = q.trim().toLowerCase()
  const shown = list.filter((t) => !s || t.symbol.toLowerCase().includes(s) || (t.name || "").toLowerCase().includes(s) || t.mint.toLowerCase() === s)
  const quick = list.filter((t) => ["USDC", "USDT", "SOL", "CBBTC", "ETH", "JUP"].includes(t.symbol))
  const choose = (t: T) => { onPick(t); onClose(); setQ("") }
  const paste = async () => { try { setQ((await navigator.clipboard.readText()).trim()) } catch { toast.error("Could not read the clipboard. Paste into the box instead.") } }
  const row = (t: T) => (
    <div key={t.mint} className="flex items-center gap-3 border-b border-border/60 px-1 py-3.5">
      <button onClick={() => choose(t)} className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-70">
        <Logo t={t} size={48} />
        <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{t.name || t.symbol}</span><span className="block text-sm text-muted-foreground">{t.symbol}{t.balance > 0 ? ` · ${fmt(t.balance, 4)}` : ""}</span></span>
        <span className="text-right"><span className="block text-lg font-semibold tabular-nums">{t.price > 0 ? usd(t.price) : "—"}</span><span className="block text-sm text-muted-foreground">{cap(t.mcap)}</span></span>
      </button>
      <a href={`https://solscan.io/token/${t.mint}`} target="_blank" rel="noreferrer" aria-label="Token info" className="text-muted-foreground"><Info className="size-6" /></a>
    </div>
  )
  return (
    open ? <div className="fixed inset-0 z-[200] flex flex-col justify-end bg-black/60" onClick={() => { onClose(); setQ("") }}>
      <div onClick={(e) => e.stopPropagation()} className="mx-auto flex h-[calc(100dvh-4.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border-t bg-background">
        <div className="mx-auto mt-3 h-1.5 w-14 shrink-0 rounded-full bg-muted-foreground/40" />
        <div className="flex shrink-0 flex-col gap-3 px-4 pb-2 pt-3">
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-3 rounded-full bg-secondary py-2 pl-5 pr-2"><Search className="size-5 shrink-0 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" autoCapitalize="none" className="h-10 w-full min-w-0 bg-transparent text-lg outline-none" />{q ? <button onClick={() => setQ("")} aria-label="Clear" className="grid size-10 shrink-0 place-items-center rounded-full"><X className="size-5" /></button> : <button onClick={paste} className="shrink-0 rounded-full bg-foreground px-5 py-2.5 font-bold text-background">Paste</button>}</label>
            <button onClick={() => { onClose(); setQ("") }} aria-label="Close" className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary"><X className="size-5" /></button>
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4">{quick.map((t) => <button key={t.mint} onClick={() => choose(t)} className="flex shrink-0 items-center gap-2 rounded-full bg-secondary py-2 pl-2 pr-4 text-lg font-semibold"><Logo t={t} size={28} />{t.symbol}</button>)}</div>
          <div className="flex justify-between text-sm font-semibold uppercase tracking-wide text-muted-foreground"><span>Token</span><span>Price / market cap</span></div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {busy && <div className="py-2 text-sm text-muted-foreground">Searching…</div>}
          {found && !shown.some((t) => t.mint === found.mint) && row(found)}
          {shown.map(row)}
          {!shown.length && !found && !busy && <div className="py-6 text-center text-sm text-muted-foreground">Not in the list. Paste the token's mint address and it will show up here.</div>}
        </div>
      </div>
    </div> : null
  )
}

/** SOL kept back for network fees and the rent of the token accounts a swap may need to create. */
const SOL_KEEP = 0.0045
export function Swap({ onClose, buy: preBuy, sell: preSell }: { onClose?: () => void; buy?: Tok; sell?: Tok }) {
  const { address, run } = useApp()
  const [list, setList] = useState<T[]>([])
  const [sell, setSell] = useState<T | null>(null)
  const [buy, setBuy] = useState<T | null>(null)
  const [amt, setAmt] = useState("")
  const [quote, setQuote] = useState<any>(null)
  const [quoting, setQuoting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState<"sell" | "buy" | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const [sol, hold] = await Promise.all([address ? solBalance(address).catch(() => 0) : 0, address ? tokenAccounts(address).catch(() => []) : []])
    const held = hold.filter((h) => h.amount > 0)
    const mints = [...new Set([...POPULAR.map((p) => p[0]), ...held.map((h) => h.mint)])]
    const px = await dexTokens(mints).catch(() => ({} as Record<string, Pair>))
    const dec = new Map(held.map((h) => [h.mint, h.decimals]))
    const bal = new Map(held.map((h) => [h.mint, h.amount]))
    bal.set(WSOL, sol)
    const out: T[] = mints.map((m) => {
      const p = (px as Record<string, Pair>)[m]
      const pop = POPULAR.find((x) => x[0] === m)
      const price = Number(p?.priceUsd ?? (m === USDC || m === USDT ? 1 : 0))
      return { mint: m, symbol: pop?.[1] ?? p?.baseToken?.symbol ?? m.slice(0, 4), name: pop?.[3] ?? p?.baseToken?.name, mcap: p?.marketCap ?? p?.fdv, decimals: pop?.[2] ?? dec.get(m) ?? 6, image: img(m, p), price, balance: bal.get(m) ?? 0 }
    })
    // A token handed in from the feed may not be in the list yet, so it is added.
    const pre: (T | null)[] = await Promise.all([preBuy, preSell].map(async (k) => {
      if (!k) return null
      const have = out.find((t) => t.mint === k.mint)
      if (have) return have
      const d = await mintInfo(k.mint).then((m) => m.decimals).catch(() => 6)
      const t: T = { mint: k.mint, symbol: k.symbol, name: k.name, decimals: d, image: k.image, price: k.price, mcap: k.mcap, balance: 0 }
      out.push(t)
      return t
    }))
    out.sort((a, b) => b.balance * b.price - a.balance * a.price || (b.mcap ?? 0) - (a.mcap ?? 0))
    setList(out)
    const solT = out.find((t) => t.mint === WSOL) ?? null
    const usdc = out.find((t) => t.mint === USDC) ?? out[0] ?? null
    setSell((s) => (s ? out.find((t) => t.mint === s.mint) ?? s : pre[1] ?? (pre[0] && pre[0].mint !== WSOL ? solT : usdc)))
    setBuy((b) => (b ? out.find((t) => t.mint === b.mint) ?? b : pre[0] ?? solT))
  }, [address])
  useEffect(() => { void load() }, [load])

  const n = Number(amt) || 0
  // Fetch a fresh quote shortly after the amount or a token changes.
  useEffect(() => {
    setQuote(null)
    if (!sell || !buy || !(n > 0) || sell.mint === buy.mint) return
    const mine = ++seq.current
    setQuoting(true)
    const h = setTimeout(async () => {
      try {
        const j = await quoteFor(sell.mint, buy.mint, Math.floor(n * 10 ** sell.decimals), 100)
        if (mine === seq.current) setQuote(j)
      } catch { if (mine === seq.current) setQuote(null) }
      if (mine === seq.current) setQuoting(false)
    }, 600)
    return () => clearTimeout(h)
  }, [sell?.mint, buy?.mint, n]) // eslint-disable-line react-hooks/exhaustive-deps

  const out = quote && buy ? Number(quote.outAmount) / 10 ** buy.decimals : 0
  const sellUsd = sell ? n * sell.price : 0
  const buyUsd = buy ? out * buy.price : 0
  const rate = quote && n > 0 && out > 0 ? out / n : 0
  const over = !!sell && n > sell.balance + 1e-12
  const tooLowSol = !!sell && sell.mint === WSOL && n > 0 && !over && n > sell.balance - SOL_KEEP + 1e-12

  const key = (k: string) => {
    setAmt((a) => {
      if (k === "del") return a.slice(0, -1)
      if (k === ".") return a.includes(".") ? a : (a || "0") + "."
      const next = a === "0" ? k : a + k
      const dot = next.indexOf(".")
      if (dot >= 0 && sell && next.length - dot - 1 > sell.decimals) return a
      return next.length > 14 ? a : next
    })
  }
  const pct = (p: number) => {
    if (!sell) return
    let v = sell.balance * p
    if (sell.mint === WSOL) v = Math.max(0, Math.min(v, sell.balance - SOL_KEEP)) // keep SOL for fees and token account setup
    setAmt(v > 0 ? String(Math.floor(v * 10 ** Math.min(sell.decimals, 9)) / 10 ** Math.min(sell.decimals, 9)) : "")
  }
  const flip = () => { const s = sell; setSell(buy); setBuy(s); setAmt("") }
  async function doSwap() {
    if (!address || !quote) return
    setBusy(true)
    try {
      const sig = await swapNow(quote, address)
      countSwap(sig, { sell: sell!.symbol, buy: buy!.symbol, sellAmt: Number(quote.inAmount) / 10 ** sell!.decimals, buyAmt: Number(quote.outAmount) / 10 ** buy!.decimals })
      void 0
      void run("hubScan", { kind: "swap" }, { quiet: true })
      setAmt(""); setQuote(null)
      setTimeout(load, 4000); setTimeout(load, 12000)
    } catch (e: any) { toast.error(e?.message || "The swap was not completed. Nothing was changed.") }
    setBusy(false)
  }
  const label = !address ? "Sign in with a wallet" : busy ? "Waiting for your wallet…" : !(n > 0) ? "Enter an amount" : over ? "Not enough balance" : tooLowSol ? `Keep ${SOL_KEEP} SOL for fees` : quoting ? "Getting the best price…" : !quote ? "No route found" : "Swap"
  const ready = !!address && !busy && n > 0 && !over && !tooLowSol && !!quote && !quoting

  const pill = (t: T | null, which: "sell" | "buy") => (
    <button onClick={() => setPick(which)} className="flex shrink-0 items-center gap-2 rounded-full bg-secondary py-2.5 pl-2.5 pr-3 text-lg font-semibold active:opacity-80">
      {t ? <><Logo t={t} size={36} />{t.symbol}</> : "Select"}<ChevronDown className="size-5 text-muted-foreground" />
    </button>
  )
  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <button aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-secondary"><X className="size-5" /></button>
        <div className="text-xl font-bold">Swap</div>
        <span className="size-11" />
      </div>
      <div className="flex-1 overflow-y-auto px-5">
        <div className="mt-4">
          <div className="text-sm font-medium text-muted-foreground">Sell</div>
          <div className="mt-1 flex items-center justify-between gap-3">
            <div className={cn("min-w-0 truncate text-5xl font-bold tabular-nums", !amt && "text-muted-foreground/50")}>{amt || "0"}<span className="ml-0.5 inline-block h-9 w-0.5 translate-y-1 animate-pulse bg-primary" /></div>
            {pill(sell, "sell")}
          </div>
          <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground"><span>{usd(sellUsd)}</span><span>Balance: {sell ? fmt(sell.balance, 6) : "0"}</span></div>
        </div>
        <div className="relative my-4 flex items-center"><div className="h-px flex-1 bg-border" /><button aria-label="Flip" onClick={flip} className="mx-3 grid size-11 place-items-center rounded-full bg-secondary active:opacity-80"><ArrowDownUp className="size-5" /></button><div className="h-px flex-1 bg-border" /></div>
        <div>
          <div className="text-sm font-medium text-muted-foreground">Buy</div>
          <div className="mt-1 flex items-center justify-between gap-3">
            <div className={cn("min-w-0 truncate text-5xl font-bold tabular-nums", !out && "text-muted-foreground/50")}>{out ? fmt(out, 4) : quoting ? "…" : "0"}</div>
            {pill(buy, "buy")}
          </div>
          <div className="mt-2 flex items-center justify-between text-sm text-muted-foreground"><span>{usd(buyUsd)}</span><span>Balance: {buy ? fmt(buy.balance, 6) : "0"}</span></div>
        </div>
        <div className="mt-6 border-t pt-4 text-[15px]">
          {rate > 0 && sell && buy ? <div>1 {sell.symbol} ≈ {fmt(rate, 6)} {buy.symbol}</div> : <div className="text-muted-foreground">Enter an amount to see the price</div>}
        </div>
      </div>
      <div className="flex gap-2 border-t px-4 py-3">
        {([["25%", 0.25], ["50%", 0.5], ["75%", 0.75], ["Max", 1]] as const).map(([l, p]) => <button key={l} onClick={() => pct(p)} className="flex-1 rounded-full bg-secondary py-3 text-base font-semibold active:opacity-80">{l}</button>)}
      </div>
      <div className="grid grid-cols-3 border-t">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"].map((k) => (
          <button key={k} onClick={() => key(k)} aria-label={k === "del" ? "Delete" : k} className="grid h-14 place-items-center text-3xl font-semibold active:bg-secondary/60">{k === "del" ? <Delete className="size-7" /> : k}</button>
        ))}
      </div>
      <div className="px-4 pt-2">
        <button disabled={!ready} onClick={doSwap} className={cn("h-14 w-full rounded-full text-lg font-bold transition-opacity", ready ? "bg-foreground text-background" : "bg-secondary text-muted-foreground")}>{label}</button>
      </div>
      <Picker open={pick !== null} onClose={() => setPick(null)} list={list} onPick={(t) => { if (pick === "sell") { setSell(t); if (buy?.mint === t.mint) setBuy(sell) } else { setBuy(t); if (sell?.mint === t.mint) setSell(buy) } setAmt("") }} />
    </div>
  )
}
