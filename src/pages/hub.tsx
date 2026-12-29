import { useEffect, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { Page } from "@/components/bits"
import { useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { Gallery } from "@/pages/hub-gallery"
import { CreatorsPanel } from "@/pages/creators"
import { OriginalRewards } from "@/pages/original"
import { Launches } from "@/pages/hub-launches"
import { TradeSheet } from "@/components/trade"
import { resolveToken, type Tok } from "@/lib/trade"

const TABS = [["gallery", "Gallery"], ["launches", "Launches"], ["creators", "Creators"], ["original", "Rewards"]] as const
type Tab = (typeof TABS)[number][0]

const SKR = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"

function FaucetCard() {
  const { uid } = useApp()
  const { data: f } = useLive<{ banked: number; start: number; done?: boolean }>(uid ? `skrFaucet/${uid}` : null)
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t) }, [])
  const [logo, setLogo] = useState(`https://dd.dexscreener.com/ds-data/tokens/solana/${SKR}.png`)
  const [ok, setOk] = useState(true)
  useEffect(() => { resolveToken(SKR).then((t) => { if (t?.image) { setLogo(t.image); setOk(true) } }).catch(() => {}) }, [])
  const running = !!f && now < f.start + 86400
  const left = f ? Math.max(0, f.start + 86400 - now) : 0
  const hms = [Math.floor(left / 3600), Math.floor((left % 3600) / 60), Math.floor(left % 60)].map((n) => String(n).padStart(2, "0")).join(":")
  const total = f ? ((f.banked ?? 0) + (f.done ? 0 : Math.min(86400, Math.max(0, now - f.start)) / 86400 * 1e6)) / 1e6 : 0
  return (
    <Link to="/faucet" className="flex items-center justify-between rounded-2xl border border-primary/40 bg-card px-4 py-4">
      <div className="flex items-center gap-3">
        {ok ? <img src={logo} alt="SKR" onError={() => setOk(false)} className="size-11 shrink-0 rounded-full bg-black ring-2 ring-white/10" /> : <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold">SKR</span>}
      <div><div className="font-semibold">SKR faucet</div><div className="text-xs text-muted-foreground">{running ? `Running · ${hms} left · ${total.toFixed(4)} SKR` : f ? "Finished. Activate again for the next 1 SKR." : "Activate daily and collect 1 SKR, free."}</div></div></div>
      <span className="text-sm font-semibold text-primary">{running ? "Running" : f ? "Activate" : "Open"}</span>
    </Link>
  )
}

export function Hub() {
  const [tab, setTab] = useState<Tab>(() => { const q = new URLSearchParams(location.search).get("tab"); return TABS.some(([k]) => k === q) ? (q as Tab) : "gallery" })
  const [sel, setSel] = useState<Tok | null>(null)
  const view = async (m: string) => {
    const t = await resolveToken(m)
    if (t) setSel(t)
    else toast.error("Could not load that token right now. Try again.")
  }
  return (
    <Page title="Hub">
      <FaucetCard />
      <Link to="/emos" className="flex items-center justify-between rounded-2xl border border-amber-500/40 bg-card px-4 py-4">
        <div className="flex items-center gap-3"><img src="/emostically-logo.jpg" alt="EMOS" className="size-11 shrink-0 rounded-full ring-2 ring-white/10" /><div><div className="font-semibold">EMOS IOU</div><div className="text-xs text-muted-foreground">Ecosystem token powering everything Emostically build</div></div></div>
        <span className="text-sm font-semibold text-primary">Open</span>
      </Link>
      <Link to="/duels" className="flex items-center justify-between rounded-2xl border border-primary/40 bg-card px-4 py-4">
        <div className="flex items-center gap-3"><img src="/duels-logo.png" alt="Creator duels" className="size-11 shrink-0 rounded-full ring-2 ring-white/10" /><div><div className="font-semibold">Creator duels</div><div className="text-xs text-muted-foreground">Stake USDC against another creator. 48 hours of votes, winner takes the pot.</div></div></div>
        <span className="text-sm font-semibold text-primary">Open</span>
      </Link>
      <div data-tabs className="grid grid-cols-4 gap-1.5">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`rounded-xl px-1 py-2.5 text-[13px] font-semibold ${tab === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{l}</button>)}
      </div>
      {tab === "launches" && <Launches />}
      {tab === "gallery" && <Gallery />}
      {tab === "creators" && <CreatorsPanel />}
      {tab === "original" && <OriginalRewards />}
      {sel && <TradeSheet tok={sel} onClose={() => setSel(null)} />}
    </Page>
  )
}
