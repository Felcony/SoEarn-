import { openTx } from "@/components/tx-receipt"
import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { ArrowLeftRight, Download, Send as SendIcon, Copy } from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { boot } from "@/lib/bounded"
import { WSOL, dexTokens, isAddress, signAndSend, walletSnapshot, clearWalletSnapshot, type Holding, type Pair } from "@/lib/sol"
import { Swap } from "@/pages/hub-swap"
import { useLive } from "@/hooks/use-live"
import { cherrySend } from "@/lib/cherry-wallet"

type Row = { mint: string; symbol: string; name: string; image?: string; amount: number; decimals: number; price: number; usd: number; program?: string; account?: string }
const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`
const KNOWN_NAMES: Record<string, [string, string]> = { [WSOL]: ["SOL", "Solana"], EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: ["USDC", "USD Coin"], Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: ["USDT", "Tether"] }

function Logo({ r }: { r: Row }) {
  const [bad, setBad] = useState(false)
  return r.image && !bad ? <img src={r.image} alt="" onError={() => setBad(true)} className="size-12 rounded-full bg-black object-cover" loading="lazy" /> : <span className="grid size-12 place-items-center rounded-full bg-secondary text-sm font-bold">{r.symbol.slice(0, 2)}</span>
}

export function ChainWallet({ address: given, inCherry, onAddress }: { address: string | null; inCherry: boolean; onAddress?: (a: string) => void }) {
  const [address, setAddress] = useState<string | null>(given)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [all, setAll] = useState(false)
  const [rx, setRx] = useState(false)
  const [tx, setTx] = useState(false)
  const [sw, setSw] = useState(() => new URLSearchParams(location.search).get("swap") === "1")
  const [creating, setCreating] = useState(false)
  const { data: lns } = useLive<{ mint: string; image: string; name: string; symbol: string }[]>("launches", { limit: 200 })
  useEffect(() => { if (given) setAddress(given) }, [given])
  useEffect(() => { if (address) onAddress?.(address) }, [address]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!address) return
    try {
      const { sol, holdings: hold } = await walletSnapshot(address)
      const held = hold.filter((h) => h.amount > 0)
      const px = await dexTokens([WSOL, ...held.map((h) => h.mint)])
      const make = (mint: string, amount: number, decimals: number, h?: Holding): Row => {
        const p: Pair | undefined = px[mint]
        const k = KNOWN_NAMES[mint]
        const price = Number(p?.priceUsd ?? (mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" || mint === "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" ? 1 : 0))
        return { mint, symbol: k?.[0] ?? p?.baseToken?.symbol ?? mint.slice(0, 4), name: k?.[1] ?? p?.baseToken?.name ?? "Unknown token", image: p?.info?.imageUrl || `https://dd.dexscreener.com/ds-data/tokens/solana/${mint}.png`, amount, decimals, price, usd: amount * price, program: h?.program, account: h?.account }
      }
      const list = [make(WSOL, sol, 9), ...held.map((h) => make(h.mint, h.amount, h.decimals, h))]
      list.sort((a, b) => b.usd - a.usd || b.amount - a.amount)
      setRows(list)
    } catch { setRows((r) => r ?? []); toast.error("Could not load your wallet balances. Pull to try again.") }
  }, [address])
  // After a send or swap the cached snapshot is dropped so the new balance shows.
  const reload = () => { clearWalletSnapshot(address ?? undefined); void load() }
  useEffect(() => {
    // Refresh when the screen opens, then every 3 minutes, and only while the app is on screen.
    let last = Date.now()
    void load()
    const run = () => { if (document.visibilityState === "visible") { last = Date.now(); void load() } }
    const t = setInterval(run, 180_000)
    const vis = () => { if (document.visibilityState === "visible" && Date.now() - last > 90_000) run() }
    document.addEventListener("visibilitychange", vis)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis) }
  }, [load])

  const total = useMemo(() => (rows ?? []).reduce((n, r) => n + r.usd, 0), [rows])

  async function createWallet() {
    setCreating(true)
    try { const sdk: any = await boot(); const w = await sdk.getOrCreateTurnkeyWallet(); setAddress(w.address) } catch (e: any) { toast.error(e?.message?.slice(0, 140) || "Could not create your wallet. Try again.") }
    setCreating(false)
  }

  if (!address) {
    return (
      <div className="rounded-3xl bg-card p-5">
        <div className="text-sm text-muted-foreground">Your Solana wallet</div>
        <div className="mt-1 text-xl font-bold">Hold tokens, swap and send</div>
        <p className="mt-2 text-sm text-muted-foreground">Create a wallet that only you control. SoEarn never sees your keys, and you can export them any time.</p>
        <Button className="mt-4 w-full" size="lg" disabled={creating} onClick={createWallet}>{creating ? "Creating…" : "Create my wallet"}</Button>
      </div>
    )
  }

  const lm = new Map((lns ?? []).map((l) => [l.mint, l]))
  const withLogos = (rows ?? []).map((r) => { const l = lm.get(r.mint); return l ? { ...r, image: l.image, name: l.name, symbol: l.symbol } : r })
  const shown = all ? withLogos : withLogos.slice(0, 5)
  const Action = ({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) => (
    <button onClick={onClick} className="flex flex-1 flex-col items-center gap-2"><span className="grid h-16 w-full place-items-center rounded-3xl bg-white text-black">{icon}</span><span className="text-sm text-muted-foreground">{label}</span></button>
  )
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="text-sm text-muted-foreground">Wallet balance</div>
        <div className="mt-1 text-5xl font-bold tabular-nums tracking-tight">{rows === null ? "…" : usd(total)}</div>
        <button className="mt-2 text-xs text-muted-foreground" onClick={() => { navigator.clipboard?.writeText(address).then(() => toast.success("Address copied"), () => toast.error("Could not copy")) }}>{short(address)} <Copy className="ml-1 inline size-3" /></button>
      </div>
      <div className="flex gap-3">
        <Action icon={<ArrowLeftRight className="size-7" />} label="Swap" onClick={() => setSw(true)} />
        <Action icon={<Download className="size-7" />} label="Receive" onClick={() => setRx(true)} />
        <Action icon={<SendIcon className="size-7" />} label="Send" onClick={() => setTx(true)} />
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between"><div className="text-2xl font-bold">Tokens</div>{(rows?.length ?? 0) > 5 && <button className="text-sm text-muted-foreground" onClick={() => setAll(!all)}>{all ? "Show less" : "View all"}</button>}</div>
        {rows === null && <div className="py-6 text-sm text-muted-foreground">Loading your tokens…</div>}
        {rows?.length === 0 && <div className="py-6 text-sm text-muted-foreground">No tokens yet. Use Receive to add some.</div>}
        {shown.map((r) => (
          <div key={r.mint} className="flex items-center gap-3 border-b border-white/5 py-3 last:border-0">
            <Logo r={r} />
            <div className="min-w-0 flex-1"><div className="truncate text-lg font-semibold">{r.name}</div><div className="truncate text-sm text-muted-foreground">{r.amount.toLocaleString(undefined, { maximumFractionDigits: Math.min(r.decimals, 6) })} {r.symbol}</div></div>
            <div className="text-lg font-semibold tabular-nums">{r.price > 0 ? usd(r.usd) : "—"}</div>
          </div>
        ))}
      </div>
      <Sheet open={sw} onOpenChange={(o) => { setSw(o); if (!o) setTimeout(reload, 3000) }}>
        <SheetContent side="bottom" showCloseButton={false} className="h-dvh max-w-none gap-0 rounded-none border-0 p-0">
          <SheetHeader className="sr-only"><SheetTitle>Swap</SheetTitle></SheetHeader>
          <Swap onClose={() => { setSw(false); setTimeout(reload, 3000) }} />
        </SheetContent>
      </Sheet>
      <Receive open={rx} onClose={() => setRx(false)} address={address} />
      <SendSheet open={tx} onClose={() => setTx(false)} address={address} rows={rows ?? []} inCherry={inCherry} onDone={() => { setTimeout(reload, 4000); setTimeout(reload, 12000) }} />
    </div>
  )
}

function Receive({ open, onClose, address }: { open: boolean; onClose: () => void; address: string }) {
  const [qr, setQr] = useState("")
  useEffect(() => { if (open) void import("qrcode").then((q) => q.toDataURL(address, { margin: 1, width: 360, color: { dark: "#000000", light: "#ffffff" } })).then(setQr).catch(() => setQr("")) }, [open, address])
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-w-2xl rounded-t-2xl">
        <SheetHeader><SheetTitle>Receive</SheetTitle></SheetHeader>
        <div className="flex flex-col items-center gap-3 px-4 pb-6">
          {qr ? <img src={qr} alt="Wallet address QR code" className="size-56 rounded-2xl bg-white p-2" /> : <div className="grid size-56 place-items-center text-sm text-muted-foreground">Making your QR code…</div>}
          <div className="break-all text-center font-mono text-xs">{address}</div>
          <Button variant="outline" className="w-full" onClick={() => { navigator.clipboard?.writeText(address).then(() => toast.success("Address copied"), () => toast.error("Could not copy")) }}>Copy address</Button>
          <p className="text-center text-xs text-muted-foreground">Only send Solana tokens to this address. Tokens from other networks, like Ethereum or BNB, will be lost. Keep a little SOL for network fees.</p>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function SendSheet({ open, onClose, address, rows, inCherry, onDone }: { open: boolean; onClose: () => void; address: string; rows: Row[]; inCherry: boolean; onDone: () => void }) {
  const [mint, setMint] = useState(WSOL)
  const [to, setTo] = useState("")
  const [amt, setAmt] = useState("")
  const [busy, setBusy] = useState(false)
  const row = rows.find((r) => r.mint === mint) ?? rows[0]
  const sendable = rows.filter((r) => r.amount > 0)
  const n = Number(amt)
  const solRow = rows.find((r) => r.mint === WSOL)
  const bad = !isAddress(to) ? "Enter a valid Solana address." : to === address ? "That is your own address." : !(n > 0) ? "Enter an amount." : row && n > row.amount ? "That is more than you have." : row?.mint === WSOL && n > row.amount - 0.001 ? "Leave about 0.001 SOL for the network fee." : (row?.mint !== WSOL && (solRow?.amount ?? 0) < 0.003) ? "You need about 0.003 SOL for the network fee." : ""
  async function go() {
    if (!row || bad) return
    setBusy(true)
    try {
      const { PublicKey, SystemProgram, Transaction, TransactionInstruction } = await import("@solana/web3.js")
      const B = (globalThis as any).Buffer
      const owner = new PublicKey(address), dest = new PublicKey(to)
      const tx = new Transaction()
      const raw = BigInt(Math.round(n * 10 ** row.decimals))
      if (row.mint === WSOL) tx.add(SystemProgram.transfer({ fromPubkey: owner, toPubkey: dest, lamports: raw }))
      else {
        const prog = new PublicKey(row.program!), mintPk = new PublicKey(row.mint)
        const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
        const to_ata = PublicKey.findProgramAddressSync([dest.toBuffer(), prog.toBuffer(), mintPk.toBuffer()], ATA)[0]
        tx.add(new TransactionInstruction({ programId: ATA, keys: [{ pubkey: owner, isSigner: true, isWritable: true }, { pubkey: to_ata, isSigner: false, isWritable: true }, { pubkey: dest, isSigner: false, isWritable: false }, { pubkey: mintPk, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: prog, isSigner: false, isWritable: false }], data: B.from([1]) }))
        const data = B.alloc(10); data[0] = 12; data.writeBigUInt64LE(raw, 1); data[9] = row.decimals
        tx.add(new TransactionInstruction({ programId: prog, keys: [{ pubkey: new PublicKey(row.account!), isSigner: false, isWritable: true }, { pubkey: mintPk, isSigner: false, isWritable: false }, { pubkey: to_ata, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: true, isWritable: false }], data }))
      }
      tx.feePayer = owner
      const sig = inCherry ? await cherrySend(tx, `Send ${n} ${row.symbol}`) : await signAndSend(tx)
      toast.success(`Sent ${n} ${row.symbol}.`, { action: { label: "View", onClick: () => openTx(sig) } })
      setAmt(""); setTo(""); onClose(); onDone()
    } catch (e: any) { toast.error(e?.message?.slice(0, 160) || "The transfer was cancelled. Nothing was sent.") }
    setBusy(false)
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-w-2xl rounded-t-2xl">
        <SheetHeader><SheetTitle>Send</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-6">
          <div className="flex gap-2 overflow-x-auto pb-1">{sendable.map((r) => <button key={r.mint} onClick={() => setMint(r.mint)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${row?.mint === r.mint ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{r.symbol}</button>)}</div>
          <Input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="Recipient Solana address" aria-label="Recipient address" autoCapitalize="none" />
          <div className="flex gap-2"><Input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder={`Amount in ${row?.symbol ?? ""}`} aria-label="Amount" /><Button type="button" variant="outline" onClick={() => row && setAmt(String(row.mint === WSOL ? Math.max(0, row.amount - 0.002) : row.amount))}>Max</Button></div>
          <div className="text-xs text-muted-foreground">Balance {row ? row.amount.toLocaleString(undefined, { maximumFractionDigits: 6 }) : 0} {row?.symbol}. Transfers cannot be undone, so check the address and network.</div>
          {bad && (to || amt) && <div className="text-xs text-red-400">{bad}</div>}
          <Button size="lg" disabled={busy || !!bad} onClick={go}>{busy ? "Confirm in your wallet…" : "Send"}</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
