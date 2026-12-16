import { useEffect, useState } from "react"
import { Card } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { dexTokens, priceFailed, type Pair } from "@/lib/sol"

type Row = { mint: string; pair: Pair }
type Feed = { trending: Row[]; fresh: Row[]; failed: boolean }
let cache: { at: number; v: Feed } | null = null

async function listFrom(url: string, limit: number): Promise<string[]> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  const j = await r.json()
  const seen = new Set<string>()
  for (const x of Array.isArray(j) ? j : []) if (x?.chainId === "solana" && typeof x.tokenAddress === "string") seen.add(x.tokenAddress)
  return [...seen].slice(0, limit)
}

/** Trending = most boosted on DexScreener; new = latest token profiles. Both Solana only. Cached for 5 minutes. */
export async function loadFeed(): Promise<Feed> {
  if (cache && Date.now() - cache.at < 300_000) return cache.v
  let failed = false
  const [t, f] = await Promise.all([
    listFrom("https://api.dexscreener.com/token-boosts/top/v1", 40).catch(() => { failed = true; return [] as string[] }),
    listFrom("https://api.dexscreener.com/token-profiles/latest/v1", 40).catch(() => { failed = true; return [] as string[] }),
  ])
  const px = await dexTokens([...new Set([...t, ...f])]).catch(() => ({} as Record<string, Pair>))
  if (priceFailed(px)) failed = true
  const rows = (ids: string[]) => ids.map((m) => (px as Record<string, Pair>)[m] ? { mint: m, pair: (px as Record<string, Pair>)[m] } : null).filter(Boolean) as Row[]
  const v = { trending: rows(t).slice(0, 12), fresh: rows(f).filter((r) => (r.pair.liquidity?.usd ?? 0) >= 1000).slice(0, 12), failed }
  if (v.trending.length || v.fresh.length) cache = { at: Date.now(), v }
  return v
}

export function useFeed() {
  const [v, setV] = useState<Feed | null>(null)
  useEffect(() => { let off = false; loadFeed().then((x) => !off && setV(x)).catch(() => !off && setV({ trending: [], fresh: [], failed: true })); return () => { off = true } }, [])
  return v
}

const money = (n?: number) => (n == null ? "-" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n.toFixed(0)}`)
function age(ms?: number) { if (!ms) return ""; const h = (Date.now() - ms) / 3.6e6; return h < 1 ? "under 1h old" : h < 48 ? `${Math.floor(h)}h old` : `${Math.floor(h / 24)}d old` }

function TokenRow({ r, onCheck, showAge }: { r: Row; onCheck: (m: string) => void; showAge?: boolean }) {
  const ch = r.pair.priceChange?.h24
  return (
    <button onClick={() => onCheck(r.mint)} className="flex items-center gap-3 rounded-xl bg-secondary/60 p-2.5 text-left">
      {r.pair.info?.imageUrl ? <img src={r.pair.info.imageUrl} alt="" className="size-9 rounded-full object-cover" loading="lazy" /> : <span className="flex size-9 items-center justify-center rounded-full bg-muted text-xs">{(r.pair.baseToken.symbol || "?").slice(0, 2)}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{r.pair.baseToken.symbol} <span className="font-normal text-muted-foreground">{r.pair.baseToken.name}</span></span>
        <span className="block text-xs text-muted-foreground">Liq {money(r.pair.liquidity?.usd)} · Vol {money(r.pair.volume?.h24)}{showAge && r.pair.pairCreatedAt ? ` · ${age(r.pair.pairCreatedAt)}` : ""}</span>
      </span>
      {ch != null && <span className={`text-sm font-semibold ${ch >= 0 ? "text-emerald-400" : "text-red-400"}`}>{ch >= 0 ? "+" : ""}{ch.toFixed(0)}%</span>}
    </button>
  )
}

export function See({ onCheck }: { onCheck: (m: string) => void }) {
  const feed = useFeed()
  const [tab, setTab] = useState<"trend" | "new" | "move">("trend")
  const movers = feed ? [...feed.trending, ...feed.fresh].filter((r, i, a) => a.findIndex((x) => x.mint === r.mint) === i && (r.pair.liquidity?.usd ?? 0) >= 20000).sort((a, b) => Math.abs(b.pair.priceChange?.h24 ?? 0) - Math.abs(a.pair.priceChange?.h24 ?? 0)).slice(0, 10) : []
  const list = !feed ? [] : tab === "trend" ? feed.trending : tab === "new" ? feed.fresh : movers
  return (
    <div className="flex flex-col gap-3">
      <div data-tabs className="flex gap-2">
        {([["trend", "Trending"], ["new", "New launches"], ["move", "Big movers"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{l}</button>
        ))}
      </div>
      <Card className="flex flex-col gap-2">
        {!feed ? <div className="text-sm text-muted-foreground">Loading…</div> : !list.length ? (
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">{feed.failed ? "Market data could not be loaded right now." : "Nothing to show yet."}<Button variant="outline" onClick={() => { cache = null; location.reload() }}>Try again</Button></div>
        ) : list.map((r) => <TokenRow key={r.mint} r={r} onCheck={onCheck} showAge={tab === "new"} />)}
        <div className="text-xs text-muted-foreground">Tap a token to see its chart and details, then buy or sell inside SoEarn. Data from DexScreener. New and trending tokens are often scams. For information only, not advice.</div>
      </Card>
    </div>
  )
}

/** A small card for the top of Today: the biggest mover and the newest launch. */
