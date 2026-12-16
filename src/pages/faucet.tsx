import { useEffect, useState } from "react"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { resolveToken, type Tok } from "@/lib/trade"

const SKR = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"
const DAY = 86400
const R = 138, C = 2 * Math.PI * R


function FaucetHistory() {
  const { data } = useLive<{ uid: string; name: string; kind: string; amount: number; at: number }[]>("wins", { sort: { at: -1 }, limit: 60 })
  const list = (data ?? []).filter((w) => w.kind === "skr" || w.kind === "skr_on").slice(0, 25)
  return (
    <div className="mt-3 flex w-full flex-col gap-1 rounded-2xl border border-border bg-card px-4 py-4 text-left text-sm">
      <div className="mb-1 font-semibold">Faucet activity</div>
      {!list.length && <div className="text-xs text-muted-foreground">No activity yet. Be the first to activate.</div>}
      {list.map((w) => (
        <Link key={`${w.uid}${w.kind}${w.at}`} to={`/u/${w.uid}`} className="flex items-center justify-between gap-2 rounded-lg py-1.5 text-xs hover:bg-secondary/60">
          <span className="min-w-0 truncate"><span className="font-semibold">{w.name}</span> <span className="text-muted-foreground">{w.kind === "skr" ? `withdrew ${(w.amount / 1e6).toFixed(2)} SKR` : "activated the faucet"}</span></span>
          <span className="shrink-0 text-muted-foreground">{ago(w.at)}</span>
        </Link>
      ))}
    </div>
  )
}
export function Faucet() {
  const { uid, run, address, profile } = useApp()
  const { data: f } = useLive<{ banked: number; start: number; runs: number; done?: boolean }>(uid ? `skrFaucet/${uid}` : null)
  const [now, setNow] = useState(() => Date.now() / 1000)
  const [busy, setBusy] = useState(false)
  const [tok, setTok] = useState<Tok | null>(null)
  const [img, setImg] = useState(true)
  useEffect(() => { resolveToken(SKR).then((t) => { if (t) { setTok(t); setImg(true) } }).catch(() => {}) }, [])
  const logo = tok?.image ?? `https://dd.dexscreener.com/ds-data/tokens/solana/${SKR}.png`
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 250); return () => clearInterval(t) }, [])
  const { data: em } = useLive<{ staked?: number; accAt?: number } | null>(uid ? `emos/${uid}` : null)
  const stakeEarned = em && (em.staked ?? 0) > 0 && (em.accAt ?? 0) > 0 ? Math.floor(((em.staked ?? 0) * 1000 * Math.max(0, now * 1000 - (em.accAt ?? 0))) / 604_800_000) : 0
  const banked = (f?.banked ?? 0) + stakeEarned
  const el = f ? Math.max(0, Math.min(DAY, now - f.start)) : 0
  const running = !!f && now < f.start + DAY
  const finishedUnbanked = !!f && !running && !f.done
  const total = (banked + (f && !f.done ? (el / DAY) * 1_000_000 : 0)) / 1e6
  const claimable = (banked + (finishedUnbanked ? 1_000_000 : 0)) / 1e6
  const dest = address || profile?.address || ""
  const { data: pays } = useLive<any[]>(uid ? "skrPayouts" : null, { filter: { userId: uid }, sort: { at: -1 }, limit: 10 })
  const [hasAcc, setHasAcc] = useState<boolean | null>(null)
  useEffect(() => {
    if (!dest) { setHasAcc(null); return }
    let off = false
    run<any>("rpc", { method: "getTokenAccountsByOwner", params: [dest, { mint: SKR }, { encoding: "jsonParsed" }] }, { quiet: true }).then((r: any) => { if (!off && r?.ok !== false) setHasAcc(((r?.result?.value ?? []) as unknown[]).length > 0) }).catch(() => {})
    return () => { off = true }
  }, [dest]) // eslint-disable-line react-hooks/exhaustive-deps
  async function claim() { setBusy(true); await run("skrClaim", { address: dest }); setBusy(false) }
  const left = f ? Math.max(0, f.start + DAY - now) : 0
  const hms = [Math.floor(left / 3600), Math.floor((left % 3600) / 60), Math.floor(left % 60)].map((n) => String(n).padStart(2, "0")).join(":")
  const frac = running ? el / DAY : f ? 1 : 0
  async function go() { setBusy(true); await run("skrActivate", {}); setBusy(false) }
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center px-6 pb-16 pt-8 text-center">
      <div className="self-start text-sm text-muted-foreground"><Link to="/hub">Hub</Link> / Faucet</div>
      <h1 className="mt-8 font-heading text-4xl font-bold">SKR faucet</h1>
      <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${running ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"}`}><span className={`size-1.5 rounded-full ${running ? "animate-pulse bg-primary" : "bg-muted-foreground"}`} />{running ? "Running" : "Idle"}</span>
      <p className="mt-3 text-muted-foreground">Activate it every day and collect 1 SKR, free.</p>
      <div className="relative mt-10 grid size-72 place-items-center">
        <svg viewBox="0 0 300 300" className="absolute inset-0 -rotate-90">
          <circle cx="150" cy="150" r={R} fill="none" stroke="#161a2b" strokeWidth="16" />
          <circle cx="150" cy="150" r={R} fill="none" stroke="url(#fg)" strokeWidth="16" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(frac, running ? 0.012 : 0))} />
          <defs><linearGradient id="fg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#6aa8ff" /><stop offset="1" stopColor="#a07bff" /></linearGradient></defs>
        </svg>
        <div className="flex flex-col items-center gap-2">
          {img ? <img src={logo} alt="SKR" onError={() => setImg(false)} className={`size-20 rounded-full bg-black ring-2 ring-white/10 ${running ? "" : "grayscale"}`} /> : <span className="grid size-20 place-items-center rounded-full bg-secondary text-xl font-bold">SKR</span>}
          <div className="font-heading text-5xl font-bold tabular-nums">{total.toFixed(5)}</div>
          <div className="text-muted-foreground">SKR</div>
        </div>
      </div>
      {running ? (
        <div className="mt-10"><div className="text-xl font-semibold">Earning now</div><div className="mt-1 text-muted-foreground">Activate again in {hms}</div></div>
      ) : (
        <div className="mt-10 flex flex-col items-center gap-3">
          <Button size="lg" className="h-14 px-12 text-lg" disabled={busy || !uid} onClick={go}>{busy ? "Starting…" : "Activate"}</Button>
          <div className="text-muted-foreground">{f ? "It stopped. Activate to keep earning." : "Tap to start your first day."}</div>
        </div>
      )}
      <div className="mt-10 grid w-full grid-cols-3 gap-2 text-left">
        {[["Price", tok && tok.price ? `$${tok.price < 1 ? tok.price.toFixed(4) : tok.price.toFixed(2)}` : "—"], ["Your value", tok && tok.price ? `$${(total * tok.price).toFixed(4)}` : "—"], ["Days run", String(f?.runs ?? 0)]].map(([k, v]) => <div key={k} className="rounded-2xl border border-border bg-card px-3 py-3"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">{k}</div><div className="mt-1 font-semibold tabular-nums">{v}</div></div>)}
      </div>
      <div className="mt-3 w-full rounded-2xl border border-primary/40 bg-card px-4 py-4 text-left text-sm">
        <div className="flex items-center justify-between"><div className="font-semibold">Withdraw SKR</div><div className="text-lg font-bold tabular-nums">{claimable.toFixed(2)} SKR</div></div>
        <div className="mt-1 truncate text-xs text-muted-foreground">{dest ? `To ${dest.slice(0, 6)}…${dest.slice(-6)}` : "No wallet linked yet. Open Wallet to create or connect one."}</div>
        {dest && hasAcc === false && (
          <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3">
            <div className="font-semibold text-amber-300">Do this once before your first withdraw</div>
            <div className="mt-2 flex flex-col gap-1.5 text-xs">
              <div className="flex gap-2"><span className="font-bold text-amber-300">1</span><span>Tap <b>Open Swap</b> below.</span></div>
              <div className="flex gap-2"><span className="font-bold text-amber-300">2</span><span>Swap about <b>0.005 SOL</b> into <b>SKR</b>. Your wallet needs a little SOL.</span></div>
              <div className="flex gap-2"><span className="font-bold text-amber-300">3</span><span>Come back here and tap <b>Withdraw</b>.</span></div>
            </div>
            <Button asChild variant="outline" className="mt-3 h-10 w-full border-amber-400/50"><Link to="/wallet?swap=1">Open Swap</Link></Button>
          </div>
        )}
        <Button className="mt-3 h-11 w-full" disabled={busy || !dest || claimable < 1 || hasAcc === false} onClick={claim}>{busy ? "Sending…" : claimable < 1 ? "Reach 1 SKR to withdraw" : hasAcc === false ? "Set up your SKR account first" : "Withdraw to my wallet"}</Button>
        {(pays ?? []).length > 0 && <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3 text-xs">{(pays ?? []).map((p: any) => <div key={p._key ?? p._id ?? p.at} className="flex justify-between text-muted-foreground"><span>{new Date(p.at * 1000).toLocaleDateString()} · {p.status}</span><span>{(p.amount / 1e6).toFixed(2)} SKR{p.sig ? <a className="ml-2 text-primary" href={`https://solscan.io/tx/${p.sig}`} target="_blank" rel="noreferrer">view</a> : null}</span></div>)}</div>}
      </div>
      <div className="mt-3 flex w-full flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-4 text-left text-sm">
        <div className="font-semibold">How it works</div>
        <div className="flex gap-3"><span className="font-semibold text-primary">1</span><span className="text-muted-foreground">Tap Activate to start a 24-hour window.</span></div>
        <div className="flex gap-3"><span className="font-semibold text-primary">2</span><span className="text-muted-foreground">1 SKR builds up second by second while it runs.</span></div>
        <div className="flex gap-3"><span className="font-semibold text-primary">3</span><span className="text-muted-foreground">Come back after 24 hours and activate again.</span></div>
      </div>
      <FaucetHistory />
      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">Your SKR builds up as the timer runs and it stops after 24 hours until you activate it again. Claims are sent to the wallet linked to your SoEarn account.</p>
    </div>
  )
}
