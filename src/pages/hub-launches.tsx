import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { Avatar, Card, Empty, Skeleton, badgeOf } from "@/components/bits"
import { VerifySheet } from "@/components/verify"
import { Button } from "@/components/ui/button"
import { SwapOverlay, TokenCard } from "@/components/trade"
import { resolveToken, type Tok } from "@/lib/trade"
import { useLive } from "@/hooks/use-live"
import { rid, useApp } from "@/lib/app"
import { claimPartnerFeesServer, derivePool, EXTRA_POOLS, poolFees } from "@/lib/launch"
import { earn } from "@/lib/bounded"
import { toast } from "sonner"

type L = { mint: string; pool: string; uid: string; postId: string; name: string; symbol: string; image: string; at: number }
const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`)

function Creator({ uid }: { uid: string }) {
  const { data: u } = useLive<{ username?: string } | null>(`users/${uid}`)
  return <Link to={`/u/${uid}`} className="font-medium text-primary">@{u?.username ?? "creator"}</Link>
}

function Fallback({ l, rank }: { l: L; rank: number }) {
  const [buy, setBuy] = useState(false)
  const [open, setOpen] = useState(false)
  const tok: Tok = { mint: l.mint, symbol: l.symbol, name: l.name, image: l.image, price: 0, change24: 0, liq: 0, vol24: 0, mcap: 0, pair: "" }
  const mins = Math.max(1, Math.round((Date.now() / 1000 - l.at) / 60))
  const ago = mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`
  const copy = async () => { try { await navigator.clipboard.writeText(l.mint); toast.success("Address copied") } catch { toast.error("Could not copy") } }
  return (
    <Card className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-3">
        <span className="w-6 text-center text-sm font-bold text-muted-foreground">{rank}</span>
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpen((v) => !v)}>
          <img src={l.image} alt="" className="size-10 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{l.name} <span className="text-muted-foreground">${l.symbol}</span></div>
            <div className="text-xs text-muted-foreground">by <Creator uid={l.uid} /> · launched {ago} · tap for details</div>
          </div>
        </button>
        <Button size="sm" onClick={() => setBuy(true)}>Buy</Button>
      </div>
      {open && (
        <div className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3 text-sm">
          <div className="text-xs text-muted-foreground">Price and chart appear once the first trades are indexed. You can already check the token on-chain.</div>
          <button onClick={copy} className="break-all text-left font-mono text-xs text-primary">{l.mint}</button>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><a href={`https://solscan.io/token/${l.mint}`} target="_blank" rel="noreferrer">Solscan</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`https://dexscreener.com/solana/${l.pool || l.mint}`} target="_blank" rel="noreferrer">Chart</a></Button>
            <Button size="sm" variant="outline" onClick={copy}>Copy address</Button>
          </div>
        </div>
      )}
      {buy && <SwapOverlay buy={tok} onClose={() => setBuy(false)} />}
    </Card>
  )
}

function SoEarnFees({ list }: { list: L[] }) {
  const { address } = useApp()
  const [rows, setRows] = useState<{ l: L; sol: number }[] | null>(null)
  const [wallet, setWallet] = useState("")
  const [busy, setBusy] = useState(false)
  const load = async () => {
    const extra = await Promise.all(EXTRA_POOLS.filter((e) => !list.some((l) => l.mint === e.mint)).map(async (e) => ({ mint: e.mint, symbol: e.symbol, pool: e.pool || (await derivePool(e.mint, e.config)) } as unknown as L)))
    const r = await Promise.all([...list, ...extra].map(async (l) => ({ l, sol: (await poolFees(l.pool).catch(() => null))?.partnerSol ?? 0 })))
    setRows(r)
  }
  useEffect(() => { void load(); earn<{ feeClaimer: string }>("launchInfo", {}).then((i) => setWallet(i.feeClaimer ?? "")) }, [list.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = (rows ?? []).reduce((n, r) => n + r.sol, 0)
  const ok = !!wallet && !!address
  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center justify-between"><div className="text-sm font-semibold">SoEarn launch fees</div><div className="text-sm font-bold">{rows ? `${total.toFixed(4)} SOL` : "…"}</div></div>
      {(rows ?? []).filter((r) => r.sol > 0).map((r) => (
        <div key={r.l.mint} className="flex items-center justify-between text-xs"><span>${r.l.symbol}</span><span>{r.sol.toFixed(4)} SOL</span></div>
      ))}
      <p className="text-xs text-muted-foreground">{ok ? "The fee wallet is held by SoEarn. Tap claim and the fees go to it." : "Sign in to claim."}</p>
      <Button size="sm" disabled={busy || !ok || total <= 0} onClick={async () => {
        setBusy(true)
        try { for (const r of rows ?? []) if (r.sol > 0) await claimPartnerFeesServer(r.l.pool, wallet); toast.success("Claimed to the SoEarn fee wallet"); void load() } catch (e) { toast.error(String((e as Error).message || "Could not claim").slice(0, 120)) }
        setBusy(false)
      }}>{busy ? "Claiming…" : "Claim SoEarn fees"}</Button>
    </Card>
  )
}

function LaunchCta() {
  return (
    <Card className="flex items-center gap-3 p-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Launch a token with your post</div>
        <div className="text-xs text-muted-foreground">Open one of your posts and tap the rocket. You earn 50% of its trading fees.</div>
      </div>
      <Button asChild size="sm"><Link to="/">Pick a post</Link></Button>
    </Card>
  )
}

export function Launches() {
  const { admin } = useApp()
  const { data: list, loading } = useLive<L[]>("launches", { sort: { at: -1 }, limit: 60 })
  const { uid: me } = useApp()
  const { data: rooms } = useLive<any[]>("rooms", { sort: { createdAt: -1 }, limit: 60 })
  const roomOf = useMemo(() => { const m = new Map<string, any>(); for (const r of rooms ?? []) if (r.gateMint && r.status !== "ended" && !m.has(r.gateMint)) m.set(r.gateMint, r); return m }, [rooms])
  const [mc, setMc] = useState<Record<string, number>>({})
  const [done, setDone] = useState(false)
  const key = (list ?? []).map((l) => l.mint).join(",")
  useEffect(() => {
    if (!list?.length) { setDone(true); return }
    let off = false
    Promise.all(list.map(async (l) => [l.mint, (await resolveToken(l.mint).catch(() => null))?.mcap ?? 0] as const)).then((rs) => { if (!off) { setMc(Object.fromEntries(rs)); setDone(true) } })
    return () => { off = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const ranked = useMemo(() => [...(list ?? [])].sort((a, b) => (mc[b.mint] ?? 0) - (mc[a.mint] ?? 0) || b.at - a.at), [list, mc])
  const creators = useMemo(() => {
    const m = new Map<string, { uid: string; total: number; n: number }>()
    for (const l of list ?? []) { const c = m.get(l.uid) ?? { uid: l.uid, total: 0, n: 0 }; c.total += mc[l.mint] ?? 0; c.n++; m.set(l.uid, c) }
    return [...m.values()].sort((a, b) => b.total - a.total || b.n - a.n).slice(0, 5)
  }, [list, mc])

  if (loading && !list) return <Skeleton rows={3} />
  if (!list?.length) return <div className="space-y-3"><LaunchCta />{admin && <SoEarnFees list={[]} />}<Empty title="No launches yet" hint="Anyone can launch a token from their own post with the rocket button." /></div>
  return (
    <div className="space-y-3">
      <LaunchCta />
      {admin && <SoEarnFees list={list} />}
      <Card className="p-3">
        <div className="mb-2 text-sm font-semibold">Top creators</div>
        <div className="space-y-2">
          {creators.map((c, i) => (
            <div key={c.uid} className="flex items-center gap-3 text-sm">
              <span className="w-6 text-center font-bold text-muted-foreground">{i + 1}</span>
              <Avatar name={c.uid} size={28} />
              <div className="min-w-0 flex-1 truncate"><Creator uid={c.uid} /></div>
              <span className="text-xs text-muted-foreground">{c.n} {c.n === 1 ? "token" : "tokens"}{done && c.total > 0 ? ` · ${usd(c.total)}` : ""}</span>
            </div>
          ))}
        </div>
      </Card>
      {ranked.map((l, i) => (
        <div key={rid(l) || l.mint}>
          {(mc[l.mint] ?? 0) > 0 ? (
            <div>
              <div className="mb-1 flex items-center gap-2 px-1 text-xs text-muted-foreground"><span className="font-bold">#{i + 1}</span> by <Creator uid={l.uid} /></div>
              <TokenCard text={l.mint} />
            </div>
          ) : <Fallback l={l} rank={i + 1} />}
          {roomOf.get(l.mint) ? (
            <Link to={`/rooms?open=${rid(roomOf.get(l.mint))}`} className="mt-1 flex items-center justify-between rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm"><span>🔒 Holders room for ${l.symbol}{roomOf.get(l.mint).status === "live" ? " · live now" : ""}</span><span className="font-semibold text-primary">Open</span></Link>
          ) : l.uid === me ? (
            <Link to={`/rooms?host=${l.mint}`} className="mt-1 flex items-center justify-between rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground"><span>Host a holders-only room for ${l.symbol}</span><span className="font-semibold text-primary">Host</span></Link>
          ) : null}
        </div>
      ))}
    </div>
  )
}
