import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { boot } from "@/lib/bounded"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Crown } from "lucide-react"
import { Card, Empty, badgeOf, EMOS_RANKS, Money, NO_EMOS, Page, Stat, UsdcLogo } from "@/components/bits"
import { ago, rid, toMicro, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { confirmSig, latestBlockhash, rpc, sendRaw, usdcAccounts } from "@/lib/rpc"
import { CHERRY_APP_ID, cherryPayer, cherrySend } from "@/lib/cherry-wallet"
import { ChainWallet } from "@/components/chain-wallet"
import { useCherryApp } from "@cherrydotfun/miniapp-sdk/react"

const KIND: Record<string, string> = { creator: "Creator earnings", task: "Task rewards", task_fund: "Task escrow", task_refund: "Task refund", fee: "Platform fee", faucet: "Test credits", deposit: "USDC deposit", grant: "Admin grant", release: "Pending released", withdraw_hold: "Withdrawal", withdraw_refund: "Withdrawal refund" }


export function Wallet() {
  const { uid, run, wallet, cfg, profile, refresh, address: userAddress, email, inCherry } = useApp()
  const vOk = !!((profile as any)?.verified && (profile as any)?.badge && (!(profile as any)?.badgeUntil || (profile as any).badgeUntil > Date.now() / 1000))
  const minWd = vOk ? Math.min(cfg.minWithdraw ?? 5e6, (cfg as any).minWithdrawVerified ?? 1e6) : (cfg.minWithdraw ?? 5e6)
  const capp = useCherryApp()
  const address = inCherry ? (cherryPayer(capp) ?? userAddress) : userAddress
  const { data: ledger } = useLive<any[]>(uid ? `ledger/${uid}/items` : null, { sort: { at: -1 }, limit: 100 })
  const { data: emosDoc } = useLive<{ bal?: number; staked?: number } | null>(uid ? `emos/${uid}` : null)
  const { data: wds } = useLive<any[]>(uid ? "withdrawals" : null, { filter: { userId: uid }, sort: { at: -1 }, limit: 20 })
  const [open, setOpen] = useState(false)
  const [chainAddr, setChainAddr] = useState<string | null>(null)
  useEffect(() => { if (chainAddr && !addr) setAddr(chainAddr) }, [chainAddr]) // eslint-disable-line react-hooks/exhaustive-deps
  const [amt, setAmt] = useState("")
  const [addr, setAddr] = useState(profile?.address ?? "")
  const [busy, setBusy] = useState(false)
  const [dep, setDep] = useState(false)
  useEffect(() => { if (new URLSearchParams(window.location.search).get("deposit")) setDep(true) }, [])
  const [depAmt, setDepAmt] = useState("")
  const [sig, setSig] = useState(() => { try { return localStorage.getItem("soearn_dep_sig") ?? "" } catch { return "" } })
  async function sendDeposit() {
    const amount = toMicro(depAmt)
    if (!address || !uid || !cfg.treasury) return
    if (amount < (cfg.minDeposit ?? 1e6)) return toast.error(`The minimum deposit is ${(cfg.minDeposit ?? 1e6) / 1e6} USDC.`)
    setBusy(true)
    try {
      const { PublicKey, Transaction, TransactionInstruction, SystemProgram } = await import("@solana/web3.js")
      const B = (globalThis as any).Buffer
      const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
      const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
      const mint = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
      const owner = new PublicKey(address), treasury = new PublicKey(cfg.treasury)
      const ata = (o: InstanceType<typeof PublicKey>) => PublicKey.findProgramAddressSync([o.toBuffer(), TOKEN.toBuffer(), mint.toBuffer()], ATA)[0]
      const to = ata(treasury)
      let accts: { pubkey: string; amount: number }[]
      try { accts = await usdcAccounts(address) } catch { throw new Error("Could not read your USDC balance right now. Try again.") }
      const best = accts[0]
      if (!best || best.amount < amount) throw new Error(`This wallet has ${((best?.amount ?? 0) / 1e6).toFixed(2)} USDC, which is not enough for that deposit.`)
      const from = new PublicKey(best.pubkey)
      const data = B.alloc(10); data[0] = 12; data.writeBigUInt64LE(BigInt(amount), 1); data[9] = 6
      let transfer: any = new TransactionInstruction({ programId: TOKEN, keys: [{ pubkey: from, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: to, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: true, isWritable: false }], data })
      if (inCherry) { try { const { withAppReference } = await import("@cherrydotfun/miniapp-sdk/solana"); transfer = withAppReference(transfer, CHERRY_APP_ID) } catch { /* optional */ } }
      const tx = new Transaction()
      tx.add(new TransactionInstruction({ programId: ATA, keys: [{ pubkey: owner, isSigner: true, isWritable: true }, { pubkey: to, isSigner: false, isWritable: true }, { pubkey: treasury, isSigner: false, isWritable: false }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: TOKEN, isSigner: false, isWritable: false }], data: B.from([1]) }))
      tx.add(transfer)
      tx.add(new TransactionInstruction({ programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), keys: [], data: B.from(`soearn:${uid}`) }))
      tx.recentBlockhash = await latestBlockhash()
      tx.feePayer = owner
      let id: string
      if (inCherry) id = await cherrySend(tx, `Add ${(amount / 1e6).toFixed(2)} USDC to SoEarn`)
      else {
        const sdk = await boot()
        const signed = (await sdk.signTransaction(tx)) as InstanceType<typeof Transaction>
        id = await sendRaw(signed.serialize())
      }
      try { localStorage.setItem("soearn_dep_sig", id) } catch { /* ignore */ }
      setSig(id)
      await confirmSig(id)
      await checkDeposit(id)
    } catch (e: any) {
      toast.error(e?.message?.slice(0, 160) || "The deposit was cancelled. Nothing was sent.")
    }
    setBusy(false)
  }
  const [quote, setQuote] = useState<{ tag: number; treasury: string; wallets: string[] } | null>(null)
  const [polls, setPolls] = useState(0)
  async function syncNow(): Promise<boolean> {
    if (!cfg.treasury) return false
    const { PublicKey } = await import("@solana/web3.js")
    const T = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), A = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), M = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
    const ata = PublicKey.findProgramAddressSync([new PublicKey(cfg.treasury).toBuffer(), T.toBuffer(), M.toBuffer()], A)[0].toBase58()
    const r = await run<{ credited: number }>("syncDeposits", { ata }, { quiet: true })
    if (r.ok && r.credited > 0) { toast.success((r as any).message || "Deposit received."); setDep(false); setDepAmt(""); try { localStorage.removeItem("soearn_dep_sig") } catch { /* ignore */ } setSig(""); refresh(); return true }
    return false
  }
  useEffect(() => {
    if (!dep || !cfg.treasury) return
    let alive = true, n = 0
    if (!inCherry) run<{ tag: number; treasury: string; wallets: string[] }>("depositQuote", { amount: 1 }, { quiet: true }).then((r) => { if (alive && r.ok) setQuote({ tag: r.tag, treasury: r.treasury, wallets: r.wallets }) })
    const t = setInterval(() => { if (++n > 60) { clearInterval(t); return }; setPolls(n); void syncNow() }, 8000)
    return () => { alive = false; clearInterval(t) }
  }, [dep]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (dep && address && (inCherry || !email)) void loadBal() }, [dep, address]) // eslint-disable-line react-hooks/exhaustive-deps
  const [wb, setWb] = useState<{ usdc: number; sol: number } | null>(null)
  async function loadBal() {
    if (!address) return
    try {
      const { PublicKey } = await import("@solana/web3.js")
      const [accts, l] = await Promise.all([usdcAccounts(address), rpc<{ value: number }>("getBalance", [address])])
      setWb({ usdc: accts.reduce((n, x) => n + x.amount, 0) / 1e6, sol: l.value / 1e9 })
    } catch { toast.error("Could not read your wallet balance. Try again.") }
  }
  async function checkDeposit(_id = sig) {
    for (let i = 0; i < 10; i++) {
      if (await syncNow()) return
      await new Promise((res) => setTimeout(res, 4000))
    }
    toast("Your payment is on its way. It is credited automatically once Solana confirms it.")
  }
  // Catch any deposit that confirmed after the app was closed.
  useEffect(() => {
    if (!cfg.treasury || !cfg.deposits) return
    void (async () => {
      try {
        const { PublicKey } = await import("@solana/web3.js")
        const T = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), A = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), M = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
        const ata = PublicKey.findProgramAddressSync([new PublicKey(cfg.treasury).toBuffer(), T.toBuffer(), M.toBuffer()], A)[0].toBase58()
        const r = await run<{ credited: number }>("syncDeposits", { ata }, { quiet: true })
        if (r.ok && r.credited > 0) { if ((r as any).message) toast.success((r as any).message); refresh() }
      } catch { /* ignore */ }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const claimed = (ledger ?? []).some((l) => l.kind === "faucet")
  const mix = useMemo(() => {
    const m: Record<string, number> = {}
    for (const l of ledger ?? []) if (l.amount > 0 && ["creator", "task", "grant", "faucet", "deposit"].includes(l.kind)) m[l.kind] = (m[l.kind] ?? 0) + l.amount
    return Object.entries(m)
  }, [ledger])
  async function withdraw() {
    setBusy(true)
    const r = await run("withdraw", { amount: toMicro(amt), address: addr })
    setBusy(false)
    if (r.ok) { setOpen(false); setAmt(""); refresh() }
  }
  return (
    <Page title="Wallet">
      <ChainWallet address={address} inCherry={inCherry} onAddress={setChainAddr} />
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">SoEarn balance</div>
        <div className="text-sm text-muted-foreground">Balance</div>
        <div className="text-4xl font-bold tabular-nums">{((wallet?.available ?? 0) / 1e6).toFixed(2)} <span className="inline-flex items-center gap-1.5 text-lg font-medium text-muted-foreground"><UsdcLogo size={22} />USDC</span></div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-muted px-3 py-2"><div className="text-xs text-muted-foreground">Withdrawable (earned)</div><div className="font-semibold tabular-nums"><UsdcLogo size={14} className="mr-1 align-[-2px]" />{(Math.max(0, (wallet?.available ?? 0) - (wallet?.locked ?? 0) - (wallet?.hold ?? 0)) / 1e6).toFixed(2)}</div></div>
          <div className="rounded-lg bg-muted px-3 py-2"><div className="text-xs text-muted-foreground">Deposited (use in app)</div><div className="font-semibold tabular-nums"><UsdcLogo size={14} className="mr-1 align-[-2px]" />{((wallet?.locked ?? 0) / 1e6).toFixed(2)}</div></div>
        </div>
        {(wallet?.hold ?? 0) > 0 && (wallet?.holdUntil ?? 0) * 1000 > Date.now() && <div className="rounded-lg bg-muted px-3 py-2 text-sm"><div className="text-xs text-muted-foreground">Under review</div><div className="font-semibold tabular-nums">{((wallet?.hold ?? 0) / 1e6).toFixed(2)} USDC</div></div>}
        <div className="grid grid-cols-2 gap-2"><Stat label="Pending" value={<Money micro={wallet?.pending ?? 0} />} sub={wallet?.pending && wallet.releaseAt ? `releases ${new Date(wallet.releaseAt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : undefined} /><Stat label="Lifetime earnings" value={<Money micro={wallet?.lifetime ?? 0} />} /></div>
        <div className="flex gap-2">{cfg.deposits && cfg.treasury && <Button className="flex-1" size="lg" onClick={() => setDep(true)}>Add from wallet</Button>}<Button className="flex-1" size="lg" variant={cfg.deposits && cfg.treasury ? "outline" : "default"} onClick={() => setOpen(true)}>Move to wallet</Button>{cfg.faucet && !claimed && <Button className="flex-1" size="lg" variant="outline" onClick={async () => { await run("faucet"); refresh() }}>Get {((cfg.faucetAmount ?? 5e6) / 1e6)} test USDC</Button>}</div>
      </Card>
      {(() => {
        const t = Math.round((emosDoc?.bal ?? 0) + (emosDoc?.staked ?? 0))
        const cur = NO_EMOS.includes(uid ?? "") ? undefined : EMOS_RANKS.find((r) => t >= r.min)
        const nxt = [...EMOS_RANKS].reverse().find((r) => t < r.min)
        const pct = nxt ? Math.min(100, Math.round(((t - (cur?.min ?? 0)) / (nxt.min - (cur?.min ?? 0))) * 100)) : 100
        return (
          <Card className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <img src="/emostically-logo.jpg" alt="EMOS" className="size-10 shrink-0 rounded-full ring-1 ring-white/15" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">EMOS IOU</span>{cur && <span className="inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] font-bold" style={{ color: cur.c, borderColor: cur.c, background: `${cur.c}26` }}>{!("plain" in cur) && <Crown className="size-3" />}{cur.name}</span>}</div>
                <div className="text-xs text-muted-foreground">Not withdrawable yet</div>
              </div>
              <div className="text-right"><div className="text-lg font-bold tabular-nums">{t.toLocaleString()}</div><div className="text-xs text-muted-foreground">EMOS</div></div>
            </div>
            <div className="flex gap-2"><Button className="flex-1" variant="secondary" disabled>Withdraw · coming soon</Button><Button asChild className="flex-1" variant="outline"><Link to="/emos">View EMOS</Link></Button></div>
            <div className="text-xs text-muted-foreground">Claimable at launch. {nxt ? <>{Math.ceil(nxt.min - t).toLocaleString()} more EMOS for <b style={{ color: nxt.c }}>{nxt.name}</b>{cur ? "" : " (your first badge)"}.</> : "You hold the top rank."}</div>
            {nxt && <div className="h-1 rounded-full bg-secondary"><div className="h-1 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">EMOS is an IOU balance inside SoEarn. It is not an on-chain token yet.</div>
          </Card>
        )
      })()}
      <Card className="flex flex-col gap-2 text-sm">
        <div className="font-semibold">How you get paid</div>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>Earn from tasks, missions and duels. New earnings show as Pending for about {Math.round((cfg.holdSecs ?? 600) / 60)} minutes, then become Available.</li>
          <li>Minimum withdrawal is {minWd / 1e6} USDC{vOk ? " for verified users" : ", or 1 USDC with a verified badge"}, up to {(cfg.dailyWithdraw ?? 1e8) / 1e6} USDC a day.</li>
          <li>Only money you earned on SoEarn can be withdrawn. Deposits are for use inside the app.</li>
          <li>Each withdrawal is reviewed by an admin, then paid to your Solana address.</li>
        </ol>
        <div className="text-xs text-muted-foreground">Balances live in SoEarn's ledger. XP from check-ins and missions is free and needs no balance.{cfg.faucet ? " Test credits are for trying tasks and are not real money." : ""}</div>
      </Card>
      {mix.length > 0 && <Card className="flex flex-col gap-2"><div className="font-semibold">Earnings breakdown</div>{mix.map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span>{KIND[k] ?? k}</span><Money micro={v} /></div>)}</Card>}
      {!!wds?.length && <Card className="flex flex-col gap-2"><div className="font-semibold">Withdrawals</div>{wds.map((w) => <div key={rid(w)} className="flex justify-between text-sm"><span>{ago(w.at)} ago · <span className="capitalize">{w.status}</span></span><Money micro={w.amount} /></div>)}</Card>}
      <div className="font-semibold">History</div>
      {!ledger?.length && <Empty title="No transactions yet" hint="Earn from tasks, missions and duels." />}
      {ledger?.map((l) => (
        <div key={rid(l)} className="flex items-center justify-between rounded-xl bg-card px-4 py-3 text-sm"><div><div className="font-medium">{l.label || KIND[l.kind]}</div><div className="text-xs text-muted-foreground">{KIND[l.kind] ?? l.kind} · {l.bucket} · {ago(l.at)}</div></div><span className={`tabular-nums font-semibold ${l.amount < 0 ? "" : "text-primary"}`}>{l.amount > 0 ? "+" : ""}<UsdcLogo size={13} className="mx-0.5 align-[-2px]" />{(l.amount / 1e6).toFixed(3)}</span></div>
      ))}
      <Sheet open={dep} onOpenChange={setDep}>
        <SheetContent side="bottom" className="mx-auto max-w-2xl rounded-t-2xl">
          <SheetHeader><SheetTitle>Add funds</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            {!inCherry && <div className="flex flex-col gap-3 rounded-xl bg-secondary/60 p-3 text-sm">
              <div className="font-semibold">Send USDC from any wallet or exchange</div>
              <div className="text-xs text-muted-foreground">Send USDC on Solana to the SoEarn treasury. It is credited to you automatically, usually within a minute.</div>
              <div className="break-all font-mono text-xs">{cfg.treasury}</div>
              <Button size="sm" variant="outline" type="button" onClick={() => { navigator.clipboard?.writeText(cfg.treasury).then(() => toast.success("Treasury address copied"), () => toast.error("Could not copy")) }}>Copy treasury address</Button>
              {quote?.wallets.length ? <div className="rounded-lg bg-primary/10 p-2 text-xs">Deposits from <span className="font-mono">{quote.wallets[0].slice(0, 4)}…{quote.wallets[0].slice(-4)}</span> are recognised as yours. Send any amount from that wallet.</div> : <>
                <div className="text-xs text-muted-foreground">First deposit: SoEarn recognises you by a small code in the amount. Enter how many dollars you will send, then send exactly the amount shown.</div>
                <Input value={depAmt} onChange={(e) => setDepAmt(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder={`Whole dollars (min ${Math.ceil((cfg.minDeposit ?? 1e6) / 1e6)})`} aria-label="Dollars to deposit" />
                {quote && Number(depAmt) >= Math.ceil((cfg.minDeposit ?? 1e6) / 1e6) && <div className="flex flex-col gap-2 rounded-lg bg-background p-3"><div className="text-xs text-muted-foreground">Send exactly</div><div className="text-2xl font-bold tabular-nums text-primary">{((Number(depAmt) * 1e6 + quote.tag) / 1e6).toFixed(6)} USDC</div><Button size="sm" variant="outline" type="button" onClick={() => { navigator.clipboard?.writeText(((Number(depAmt) * 1e6 + quote.tag) / 1e6).toFixed(6)).then(() => toast.success("Amount copied"), () => toast.error("Could not copy")) }}>Copy amount</Button><div className="text-xs text-muted-foreground">A different amount cannot be matched to you. If that happens, contact support with your transaction.</div></div>}
              </>}
              <div className="text-xs text-muted-foreground">{polls ? "Watching for your payment…" : "Checking for payments every few seconds while this is open."}</div>
              <Button size="sm" variant="outline" type="button" onClick={() => { void syncNow().then(() => toast("Checked. Nothing new yet.")) }}>Check now</Button>
            </div>}
            {address && !email && <details className="rounded-xl bg-secondary/40 p-3 text-sm"><summary className="cursor-pointer font-medium">{inCherry ? "Pay from your Cherry wallet" : "Or pay from your SoEarn wallet"}</summary><div className="mt-3 flex flex-col gap-3">
              <div className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3 text-sm">
                <div className="text-xs text-muted-foreground">{inCherry ? "Your Cherry wallet" : "Your SoEarn wallet"}</div>
                <div className="break-all font-mono text-xs">{address}</div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" type="button" onClick={() => { navigator.clipboard?.writeText(address).then(() => toast.success("Address copied"), () => toast.error("Could not copy")) }}>Copy address</Button>
                  <Button size="sm" variant="outline" type="button" onClick={loadBal}>Check balance</Button>
                </div>
                {wb && <div className="text-xs tabular-nums">{wb.usdc.toFixed(2)} USDC · {wb.sol.toFixed(4)} SOL</div>}
                <div className="text-xs text-muted-foreground">This path needs about 0.003 SOL in the wallet for the network fee. Fund it, enter an amount, and approve once.</div>
              </div>
              <Input value={depAmt} onChange={(e) => setDepAmt(e.target.value)} inputMode="decimal" placeholder={`Amount in USDC (min ${(cfg.minDeposit ?? 1e6) / 1e6})`} aria-label="Deposit amount" />
              <Button size="lg" disabled={busy || !depAmt} onClick={sendDeposit}>{busy ? "Working…" : "Deposit USDC"}</Button>
            </div></details>}
            {sig && <div className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3 text-xs"><div>Sent a deposit that is not credited yet? Check it again.</div><Button variant="outline" size="sm" disabled={busy} onClick={() => checkDeposit()}>Check my deposit</Button></div>}
            <p className="text-xs text-muted-foreground">Only send USDC on Solana. The deposit is tied to your account and only counted once.</p>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-2xl rounded-t-2xl">
          <SheetHeader><SheetTitle>Move USDC to your wallet</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <Input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder={`Amount (min ${minWd / 1e6})`} aria-label="Amount" />
            <Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Solana address" aria-label="Solana address" />
            <div className="text-xs text-muted-foreground">Limit {((cfg.dailyWithdraw ?? 1e8) / 1e6)} USDC per day. New accounts can withdraw after 10 minutes. An admin reviews each request.</div>
            <Button size="lg" disabled={busy || !amt || !addr} onClick={withdraw}>Request withdrawal</Button>
          </div>
        </SheetContent>
      </Sheet>
    </Page>
  )
}
