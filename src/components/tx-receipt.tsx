import { useEffect, useState } from "react"
import { ArrowRight, Check, ExternalLink } from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { rpc } from "@/lib/rpc"
import { earn } from "@/lib/bounded"
import { Avatar } from "@/components/bits"

const EV = "soearn:tx"
const SIG = /^[1-9A-HJ-NP-Za-km-z]{60,90}$/
const MINTS: Record<string, { s: string; d: number }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { s: "USDC", d: 6 },
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: { s: "SKR", d: 6 },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { s: "USDT", d: 6 },
}

/** The signature in a Solscan transaction link, or "" for any other link. */
export function txSigOf(url: string): string {
  try {
    const u = new URL(url)
    if (!/(^|\.)solscan\.io$/.test(u.hostname)) return ""
    const m = u.pathname.match(/^\/tx\/([^/]+)/)
    return m && SIG.test(m[1]) ? m[1] : ""
  } catch { return "" }
}
export const openTx = (sig: string) => window.dispatchEvent(new CustomEvent(EV, { detail: sig }))
/** Click handler for links: Solscan transaction links open the in-app receipt, everything else is left alone. */
export function tapLink(e: { preventDefault: () => void; stopPropagation: () => void }, url: string): boolean {
  const sig = txSigOf(url)
  if (!sig) return false
  e.preventDefault(); e.stopPropagation(); openTx(sig)
  return true
}

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-5)}` : a)

export function TxReceipt() {
  const [sig, setSig] = useState("")
  useEffect(() => {
    const h = (e: Event) => setSig(String((e as CustomEvent).detail ?? ""))
    window.addEventListener(EV, h)
    return () => window.removeEventListener(EV, h)
  }, [])
  if (!sig) return null
  return (
    <Sheet open onOpenChange={(o) => { if (!o) setSig("") }}>
      <SheetContent side="bottom" className="mx-auto max-w-lg gap-0 rounded-t-2xl pb-8">
        <SheetHeader className="sr-only"><SheetTitle>Payment receipt</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 px-4 pt-2">
          <ReceiptCard sig={sig} />
          <Button variant="outline" className="rounded-xl" onClick={() => window.open(`https://solscan.io/tx/${sig}`, "_blank")}>Full details on Solscan<ExternalLink /></Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

const txCache = new Map<string, any>()
// Confirmed transactions never change, so they are kept on the device and never fetched twice.
const TXK = "soearn_txc"
function txGet(sig: string): any {
  if (txCache.has(sig)) return txCache.get(sig)
  try { const v = localStorage.getItem(`${TXK}_${sig.slice(0, 40)}`); if (v) { const j = JSON.parse(v); txCache.set(sig, j); return j } } catch { /* ignore */ }
  return undefined
}
function txPut(sig: string, v: any) {
  txCache.set(sig, v)
  try {
    const idx: string[] = JSON.parse(localStorage.getItem(`${TXK}_idx`) || "[]").filter((k: string) => k !== sig.slice(0, 40))
    idx.push(sig.slice(0, 40))
    while (idx.length > 25) { const old = idx.shift(); if (old) localStorage.removeItem(`${TXK}_${old}`) }
    localStorage.setItem(`${TXK}_idx`, JSON.stringify(idx)); localStorage.setItem(`${TXK}_${sig.slice(0, 40)}`, JSON.stringify(v))
  } catch { /* storage full or blocked: memory cache still works */ }
}
// SoEarn's own wallet addresses and wallet-owner lookups are asked once per device, not once per receipt card.
let walP: Promise<string[]> | null = null
function soearnWalletList(): Promise<string[]> {
  if (!walP) {
    try { const c = JSON.parse(localStorage.getItem("soearn_wal") || "null"); if (Array.isArray(c) && c.length) return (walP = Promise.resolve(c)) } catch { /* ignore */ }
    walP = earn<{ treasury?: string; payout?: string; usdcPayout?: string }>("soearnWallets", {}).then((r: any) => {
      const l = [r?.treasury, r?.payout, r?.usdcPayout].filter(Boolean) as string[]
      if (l.length) { try { localStorage.setItem("soearn_wal", JSON.stringify(l)) } catch { /* ignore */ } } else walP = null
      return l
    }).catch(() => { walP = null; return [] as string[] })
  }
  return walP
}
const ownerP = new Map<string, Promise<{ username: string; avatar: string }>>()
function walletOwnerOf(addr: string) {
  let p = ownerP.get(addr)
  if (!p) { p = earn<{ username?: string; avatar?: string }>("walletOwner", { address: addr }).then((r: any) => ({ username: r?.username ?? "", avatar: r?.avatar ?? "" })).catch(() => { ownerP.delete(addr); return { username: "", avatar: "" } }); ownerP.set(addr, p) }
  return p
}

/** The receipt card for one Solana transaction. Used in the pop-up and inline under withdrawal posts. */
export function ReceiptCard({ sig }: { sig: string }) {
  const [tx, setTx] = useState<any>(txGet(sig) ?? null)
  const [err, setErr] = useState("")
  useEffect(() => {
    if (!sig || txGet(sig)) return
    let off = false
    rpc<any>("getTransaction", [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }])
      .then((r) => { if (off) return; if (!r) setErr("Solana has no record of this transaction yet."); else { txPut(sig, r); setTx(r) } })
      .catch((e) => { if (!off) setErr(String(e?.message ?? "Could not load the transaction.")) })
    return () => { off = true }
  }, [sig])
  const [wal, setWal] = useState<string[]>([])
  useEffect(() => { if (!sig || wal.length) return; let off = false; void soearnWalletList().then((l) => { if (!off && l.length) setWal(l) }); return () => { off = true } }, [sig, wal.length])
  const moves: { who: string; sym: string; amt: number }[] = []
  if (tx) {
    const net = new Map<string, number>()
    const dec = new Map<string, number>()
    for (const [arr, sign] of [[tx.meta?.postTokenBalances ?? [], 1], [tx.meta?.preTokenBalances ?? [], -1]] as [any[], number][])
      for (const b of arr) if (b?.owner && b?.mint) { const k = `${b.owner}|${b.mint}`; net.set(k, (net.get(k) ?? 0) + sign * Number(b.uiTokenAmount?.amount ?? 0)); dec.set(b.mint, Number(b.uiTokenAmount?.decimals ?? 6)) }
    for (const [k, v] of net) if (v !== 0) { const [who, mint] = k.split("|"); const m = MINTS[mint]; moves.push({ who, sym: m?.s ?? short(mint), amt: v / 10 ** (m?.d ?? dec.get(mint) ?? 6) }) }
  }
  const sent = moves.filter((m) => m.amt < 0), got = moves.filter((m) => m.amt > 0)
  const fromAddr = sent[0]?.who ?? "", toAddr = got[0]?.who ?? ""
  const [owners, setOwners] = useState<Record<string, { username: string; avatar: string } | null>>({})
  useEffect(() => {
    for (const a of [fromAddr, toAddr]) {
      if (!a || wal.length === 0 || wal.includes(a) || a in owners) continue
      setOwners((o) => ({ ...o, [a]: null }))
      void walletOwnerOf(a).then((r) => setOwners((o) => ({ ...o, [a]: r })))
    }
  }, [fromAddr, toAddr, wal, owners])
  const fromU = owners[fromAddr], toU = owners[toAddr]
  const party = (addr: string, u: any) => (wal.includes(addr) ? { name: "SoEarn", av: undefined as any } : u === undefined || u === null || wal.length === 0 ? { name: "", av: undefined as any } : u.username ? { name: `@${u.username}`, av: u } : { name: "SoEarn user", av: undefined as any })
  const Party = ({ label, addr, u }: { label: string; addr: string; u: any }) => {
    const p = party(addr, u)
    return (
      <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
        {p.name === "SoEarn" ? <img src="/icon-192.png" alt="" className="size-14 rounded-full ring-2 ring-primary/40" /> : p.av ? <Avatar name={p.av.username} color={p.av.avatar} size={56} /> : <div className="size-14 rounded-full bg-secondary ring-2 ring-border" />}
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="h-5 w-full truncate text-sm font-bold">{p.name || <span className="mx-auto block h-4 w-20 animate-pulse rounded bg-secondary" />}</div>
      </div>
    )
  }
  const failed = !!tx?.meta?.err
  const when = tx?.blockTime ? new Date(tx.blockTime * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : ""
  return (
    <>
          {!tx && !err && <div className="py-10 text-center text-muted-foreground">Loading your receipt…</div>}
          {err && <div className="rounded-xl bg-secondary/60 p-3 text-center text-muted-foreground">{err}</div>}
          {tx && (
            <div className="overflow-hidden rounded-3xl border border-border bg-gradient-to-b from-primary/15 via-card to-card shadow-lg">
              <div className="flex flex-col items-center gap-2 px-5 pb-5 pt-6 text-center">
                <div className="flex items-center gap-2 text-sm font-extrabold tracking-wide"><img src="/icon-192.png" alt="" className="size-6 rounded-md" />SoEarn</div>
                <div className={`mt-1 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${failed ? "bg-destructive/15 text-destructive" : "bg-primary/20 text-primary"}`}><Check className="size-3.5" />{failed ? "Failed" : "Payment successful"}</div>
                {got[0] ? <div className="mt-2 text-4xl font-extrabold tracking-tight">{Math.abs(got[0].amt).toLocaleString(undefined, { maximumFractionDigits: 6 })} <span className="text-2xl text-muted-foreground">{got[0].sym}</span></div> : <div className="mt-2 text-sm text-muted-foreground">No token transfer found in this transaction.</div>}
                {when && <div className="text-xs text-muted-foreground">{when}</div>}
              </div>
              <div className="relative">
                <div className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background" />
                <div className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background" />
                <div className="mx-6 border-t-2 border-dashed border-border" />
              </div>
              <div className="flex flex-col gap-4 px-5 pb-5 pt-5">
                {sent[0] && got[0] && (
                  <div className="flex items-start justify-between gap-2">
                    <Party label="From" addr={fromAddr} u={fromU} />
                    <ArrowRight className="mt-5 size-5 shrink-0 text-muted-foreground" />
                    <Party label="To" addr={toAddr} u={toU} />
                  </div>
                )}
                <div className="flex flex-col gap-2 rounded-2xl bg-secondary/50 p-3 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="font-semibold">{failed ? "Failed" : "Confirmed on Solana"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Network fee</span><span className="font-semibold">{((Number(tx.meta?.fee) || 0) / 1e9).toFixed(6)} SOL</span></div>
                </div>
              </div>
            </div>
          )}
    </>
  )
}
