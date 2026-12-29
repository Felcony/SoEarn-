import { openTx } from "@/components/tx-receipt"
import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router"
import { Gift, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { rid } from "@/lib/app"

export type SwapWinInfo = { sig: string; sell: string; buy: string; sellAmt: number; buyAmt: number; box: { id: string; min: number; max: number } | null; pending?: boolean; why?: string }
const fmt = (n: number) => (n >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : n >= 1 ? n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "") : n.toPrecision(3))

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 0.8, dur: 2.4 + Math.random() * 1.6, size: 6 + Math.random() * 6, hue: [150, 45, 280, 200, 330][i % 5], rot: Math.random() * 360 })), [])
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <style>{`@keyframes swfall{0%{transform:translateY(-10vh) rotate(0);opacity:0}10%{opacity:1}100%{transform:translateY(105vh) rotate(720deg);opacity:.9}}@keyframes swpop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}@keyframes swwig{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}@keyframes swglow{0%,100%{box-shadow:0 0 0 0 rgba(47,230,166,.5)}50%{box-shadow:0 0 0 18px rgba(47,230,166,0)}}`}</style>
      {bits.map((b) => <span key={b.i} style={{ position: "absolute", top: 0, left: `${b.left}%`, width: b.size, height: b.size * 0.5, background: `hsl(${b.hue} 90% 60%)`, transform: `rotate(${b.rot}deg)`, animation: `swfall ${b.dur}s ${b.delay}s ease-in forwards`, borderRadius: 2 }} />)}
    </div>
  )
}

export function SwapWin() {
  const { uid, run } = useApp()
  const [info, setInfo] = useState<SwapWinInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [won, setWon] = useState<number | null>(null)
  const gone = useRef<Set<string>>(new Set())
  const used = useRef<Set<string>>(new Set())
  const close = () => { if (info?.sig) gone.current.add(info.sig); setInfo(null) }
  const { data: ready } = useLive<any[]>(uid ? `swapBoxes/${uid}/b` : null, { filter: { status: "ready" }, limit: 5 })
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<SwapWinInfo>).detail; if (gone.current.has(d.sig)) return; setInfo((cur) => { if (!cur || cur.sig !== d.sig) setWon(null); return d }) }
    window.addEventListener("swap-win", on)
    return () => window.removeEventListener("swap-win", on)
  }, [])
  const pending = (ready ?? []).filter((b) => !used.current.has(rid(b)) && (!info || rid(b) !== info.box?.id))
  const open = async (id: string) => {
    setBusy(true)
    const r: any = await run("swapBoxOpen", { id })
    setBusy(false)
    if (r?.ok !== false && typeof r?.skr === "number") { used.current.add(id); setWon(r.skr) }
    else if (/already|gone/i.test(String(r?.error ?? ""))) { used.current.add(id); setInfo(null) }
  }
  const chip = !info && pending.length > 0 ? (
    <button onClick={() => setInfo({ sig: "", sell: "", buy: "", sellAmt: 0, buyAmt: 0, box: { id: rid(pending[0]), min: pending[0].min / 1e6, max: pending[0].max / 1e6 } })} className="fixed bottom-24 left-3 z-[250] flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow-lg" style={{ animation: "swglow 1.6s infinite", pointerEvents: "auto" }}>
      <Gift className="size-4" />Open your swap box{pending.length > 1 ? ` (${pending.length})` : ""}
    </button>
  ) : null
  if (!info) return chip
  const swapLine = info.sell ? `${fmt(info.sellAmt)} ${info.sell} → ${fmt(info.buyAmt)} ${info.buy}` : "Your swap went through"
  return (
    <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center gap-5 bg-background/95 p-6 text-center backdrop-blur" role="dialog" aria-label="Swap successful" style={{ pointerEvents: "auto" }}>
      <Confetti />
      <div className="relative flex size-24 items-center justify-center rounded-full bg-primary text-primary-foreground" style={{ animation: "swpop .6s ease-out both, swglow 1.8s 0.6s infinite" }}><Check className="size-12" strokeWidth={3} /></div>
      <div style={{ animation: "swpop .6s .15s ease-out both" }}>
        <div className="text-3xl font-extrabold">Swap successful</div>
        <div className="mt-1 text-base text-muted-foreground">{swapLine}</div>
      </div>
      {info.box ? (
        won == null ? (
          <button disabled={busy} onClick={() => open(info.box!.id)} className="flex w-full max-w-xs flex-col items-center gap-2 rounded-3xl border border-primary/40 bg-primary/10 p-5 active:scale-95" style={{ animation: "swpop .6s .3s ease-out both" }}>
            <Gift className="size-16 text-primary" style={{ animation: "swwig 1s infinite" }} />
            <div className="text-lg font-bold">{busy ? "Opening…" : "Tap to open your box"}</div>
            <div className="text-xs text-muted-foreground">Mystery SKR prize inside</div>
          </button>
        ) : (
          <div className="flex w-full max-w-xs flex-col items-center gap-2 rounded-3xl border border-primary/40 bg-primary/10 p-5" style={{ animation: "swpop .5s ease-out both" }}>
            <div className="text-sm text-muted-foreground">You won</div>
            <div className="text-5xl font-extrabold text-primary">+{won} SKR</div>
            <div className="text-xs text-muted-foreground">Added to your SKR balance. Withdraw it from the faucet.</div>
            <Button asChild size="sm" variant="outline" className="mt-1"><Link to="/faucet" onClick={close}>Go to faucet</Link></Button>
          </div>
        )
      ) : info.pending ? (
        <div className="flex w-full max-w-xs flex-col items-center gap-2 rounded-3xl border border-primary/40 bg-primary/10 p-5" style={{ animation: "swpop .6s .3s ease-out both" }}>
          <Gift className="size-16 text-primary" style={{ animation: "swwig 1s infinite" }} />
          <div className="text-lg font-bold">Preparing your box…</div>
        </div>
      ) : <div className="text-xs text-muted-foreground">{info.why === "budget" ? "Today's swap box prizes are all claimed. Try again tomorrow." : "Swap $5 or more to earn a mystery SKR box."}</div>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild variant="outline"><Link to="/wallet?swap=1" onClick={close}>Swap again</Link></Button>
        {info.sig && <Button variant="outline" onClick={() => openTx(String(info.sig))}>View transaction</Button>}
        <Button onClick={close}>{info.box && won == null ? "Later" : "Done"}</Button>
      </div>
    </div>
  )
}
