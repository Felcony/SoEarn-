import { useEffect, useRef, useState } from "react"
import { Rocket, Loader2, ImagePlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { uploadImage, postImages } from "@/lib/upload"
import { claimCreatorFees, poolFees, type Fees, createLaunchConfig, launchToken, postLink, SUPPLY, GRADUATE_SOL } from "@/lib/launch"
import { rid, useApp, type Post } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { earn } from "@/lib/bounded"

type Launched = { mint: string; pool: string; symbol: string; name: string; creator: string }

export function LaunchButton({ post }: { post: Post }) {
  const { uid, profile } = useApp()
  const pid = rid(post)
  const mine = !!uid && post.authorId === uid
  const { data: tag } = useLive<{ mint: string } | null>(`launchByPost/${pid}`)
  const { data: info } = useLive<Launched | null>(tag?.mint ? `launches/${tag.mint}` : null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { address } = useApp()
  if (tag && info) {
    return mine && info.creator === address ? <FeesButton info={info} /> : null
  }
  if (!mine) return null
  return (
    <>
      <button className="flex min-h-11 items-center rounded-full px-3 hover:bg-secondary" onClick={() => setOpen(true)} aria-label="Launch token"><Rocket className="size-6" /></button>
      {open && <LaunchDialog post={post} onClose={() => setOpen(false)} />}
    </>
  )
}

function guessName(text: string): string {
  const line = (text ?? "").split("\n").map((x) => x.trim()).find((x) => x.length > 1) ?? ""
  return line.replace(/https?:\/\/\S+/g, "").replace(/[$#@]/g, "").replace(/\s+/g, " ").trim().slice(0, 32)
}
function guessTicker(text: string, name: string): string {
  const m = (text ?? "").match(/\$([A-Za-z][A-Za-z0-9]{1,9})/)
  if (m) return m[1].toUpperCase()
  const w = name.split(" ").filter(Boolean)
  const base = w.length > 1 ? w.slice(0, 4).map((x) => x[0]).join("") : (w[0] ?? "")
  return base.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6)
}
async function makeLogo(letter: string): Promise<Blob | null> {
  const c = document.createElement("canvas"); c.width = c.height = 512
  const g = c.getContext("2d"); if (!g) return null
  g.fillStyle = "#0d1014"; g.fillRect(0, 0, 512, 512)
  g.fillStyle = "#2FE6A6"; g.beginPath(); g.arc(256, 256, 200, 0, Math.PI * 2); g.fill()
  g.fillStyle = "#0d1014"; g.font = "700 240px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"
  g.fillText((letter || "S").slice(0, 1).toUpperCase(), 256, 270)
  return new Promise((r) => c.toBlob((b) => r(b), "image/png"))
}

function LaunchDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const { uid, address, admin } = useApp()
  const pid = rid(post)
  const n0 = guessName(post.text ?? "")
  const [name, setName] = useState(n0)
  const [symbol, setSymbol] = useState(guessTicker(post.text ?? "", n0))
  const [desc, setDesc] = useState((post.text ?? "").slice(0, 200))
  const [image, setImage] = useState(postImages(post).find((u) => /^https:\/\//.test(u)) ?? "")
  const [buy, setBuy] = useState("0")
  const [x, setX] = useState("")
  const [tg, setTg] = useState("")
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState("")
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (image || !uid) return
    let live = true
    ;(async () => {
      const b = await makeLogo(symbol || name)
      if (!b || !live) return
      try { const u = await uploadImage(b, uid); if (live) setImage((cur) => cur || u.url) } catch { /* user can pick one */ }
    })()
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: cfg } = useLive<{ address: string } | null>("launchCfg/v2")

  async function pick(f?: File) {
    if (!f || !uid) return
    setStep("Uploading logo…")
    try { const u = await uploadImage(f, uid); setImage(u.url) } catch { toast.error("Could not upload that image.") }
    setStep("")
  }
  const [cfgMsg, setCfgMsg] = useState("")
  async function setup() {
    if (!address) return toast.error("Connect your wallet first.")
    setBusy(true); setCfgMsg("Approve the transaction in your wallet…")
    try {
      const i = await earn<{ feeClaimer: string }>("launchInfo", {})
      if (!i.ok || !i.feeClaimer) throw new Error("Fee wallet is not set up.")
      const config = await createLaunchConfig(address, i.feeClaimer)
      const r = await earn("adminSetLaunchConfig", { address: config })
      if (!r.ok) throw new Error(r.error)
      toast.success("New launch config is live")
      setCfgMsg(`Done. New config live: ${config.slice(0, 6)}…${config.slice(-4)}. Every launch from now uses it.`)
    } catch (e) { const m = String((e as Error).message || "Setup failed").slice(0, 140); toast.error(m); setCfgMsg(`Failed: ${m}`) }
    setBusy(false)
  }
  async function go() {
    if (!address) return toast.error("Connect your wallet first.")
    const sol = Number(buy) || 0
    if (sol < 0 || sol > 5) return toast.error("First buy must be between 0 and 5 SOL.")
    setBusy(true)
    try {
      setStep("Preparing…")
      const li = await earn<{ feeClaimer: string; admin: boolean }>("launchInfo", {})
      if (!li.ok || !li.feeClaimer) throw new Error("Could not prepare the launch. Try again.")
      const dr = await earn<{ id: string; config: string }>("launchDraft", { postId: pid, name, symbol, description: desc, image, x, tg })
      if (!dr.ok) throw new Error(dr.error || "Could not prepare the launch.")
      setStep("Confirm in your wallet…")
      const out = await launchToken({ config: dr.config, metaId: dr.id, name: name.trim(), symbol: symbol.replace(/^\$/, "").toUpperCase(), creator: address, firstBuySol: sol, fee: li.admin ? undefined : { to: li.feeClaimer, lamports: 10_000_000 } })
      setStep("Finishing…")
      let ok = false
      for (let i = 0; i < 6 && !ok; i++) {
        await new Promise((r) => setTimeout(r, 2500))
        const rr = await earn("launchRecord", { id: dr.id, mint: out.mint, pool: out.pool, creator: address })
        ok = !!rr.ok
      }
      if (!ok) toast.message("Your token is live. It may take a minute to show on your post.")
      else toast.success("Token launched")
      onClose()
    } catch (e) { toast.error(String((e as Error).message || "Launch failed").slice(0, 160)) }
    setBusy(false)
    setStep("")
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md gap-3 overflow-x-hidden overflow-y-auto p-5">
        <DialogTitle className="text-lg font-bold">Launch token</DialogTitle>
        {cfg === null || (cfg !== undefined && !cfg?.address) ? (
          admin ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">Launches are not set up yet. Create the launch config once from your wallet. It costs a small network fee.</p>
              <Button className="w-full" disabled={busy} onClick={setup}>{busy ? <Loader2 className="animate-spin" /> : "Set up launches"}</Button>
            </div>
          ) : <p className="text-sm text-muted-foreground">Token launches are opening soon.</p>
        ) : (
          <>
            <div className="min-w-0 rounded-lg border p-3 text-sm">
              <div className="text-xs text-muted-foreground">Website (your post)</div>
              <div className="truncate text-primary">{postLink(pid).replace("https://", "")}</div>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => file.current?.click()} className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-secondary" aria-label="Choose logo">
                {image ? <img src={image} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6 text-muted-foreground" />}
              </button>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
              <div className="grid min-w-0 flex-1 gap-2">
                <Input placeholder="Token name" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
                <Input placeholder="Ticker" maxLength={10} value={symbol} onChange={(e) => setSymbol(e.target.value.replace(/[^A-Za-z0-9$]/g, ""))} />
              </div>
            </div>
            <Textarea rows={2} className="min-w-0" placeholder="Description" maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} />
            <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
              <Input placeholder="X link (optional)" value={x} onChange={(e) => setX(e.target.value)} />
              <Input placeholder="Telegram (optional)" value={tg} onChange={(e) => setTg(e.target.value)} />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <div><div className="font-medium">Your first buy (optional)</div><div className="text-xs text-muted-foreground">Skips the launch-window fee</div></div>
              <div className="flex items-center gap-1"><Input className="w-20 text-right" inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="First buy in SOL" />SOL</div>
            </div>
            <div className="space-y-1 rounded-lg bg-secondary/60 p-3 text-xs text-muted-foreground [&>div]:gap-3 [&>div>span:last-child]:text-right">
              <div className="flex justify-between"><span>Supply</span><span>{SUPPLY.toLocaleString()}</span></div>
              <div className="flex justify-between"><span>Graduates at</span><span>{GRADUATE_SOL} SOL raised</span></div>
              <div className="flex justify-between"><span>You earn</span><span>50% of trading fees</span></div>
              <div className="flex justify-between"><span>Network, rent and fees</span><span>about 0.03 SOL</span></div>
            </div>
            <Button className="h-11 w-full" disabled={busy || !name.trim() || symbol.replace("$", "").length < 2 || !image} onClick={go}>{busy ? <><Loader2 className="animate-spin" />{step}</> : "Launch token"}</Button>
            <p className="text-center text-xs text-muted-foreground">You sign with your own wallet.</p>
            {admin && <button type="button" disabled={busy} onClick={setup} className="mx-auto block text-xs text-muted-foreground underline">{busy ? "Creating…" : "Admin: create a new launch config"}</button>}
            {admin && cfgMsg && <p className="text-center text-xs text-amber-300">{cfgMsg}</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function FeesButton({ info }: { info: Launched }) {
  const [open, setOpen] = useState(false)
  const [fees, setFees] = useState<Fees | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => poolFees(info.pool).then(setFees).catch(() => setFees(null))
  useEffect(() => { void load() }, [info.pool]) // eslint-disable-line react-hooks/exhaustive-deps
  const f = (n: number, d = 4) => n.toLocaleString(undefined, { maximumFractionDigits: d })
  return (
    <>
      <button className="flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-primary hover:bg-secondary" onClick={() => { setOpen(true); void load() }}>
        {fees && fees.creatorSol > 0 ? `Fees ${f(fees.creatorSol, 4)} SOL` : "Fees"}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm gap-3 p-5">
          <DialogTitle className="text-lg font-bold">Your fees: {info.name}</DialogTitle>
          <div className="space-y-2 rounded-lg bg-secondary/60 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Ready to claim</span><span className="font-semibold">{fees ? `${f(fees.creatorSol)} SOL` : "…"}</span></div>
            {fees && fees.creatorTok > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Ready to claim ({info.symbol})</span><span className="font-semibold">{f(fees.creatorTok, 2)}</span></div>}
            <div className="flex justify-between"><span className="text-muted-foreground">All trading fees so far</span><span>{fees ? `${f(fees.totalSol)} SOL` : "…"}</span></div>
          </div>
          <p className="text-xs text-muted-foreground">You earn 50% of the trading fees on {info.symbol}. Fees are paid to your wallet when you claim.</p>
          <Button disabled={busy || !fees || (fees.creatorSol <= 0 && fees.creatorTok <= 0)} onClick={async () => {
            setBusy(true)
            try { await claimCreatorFees(info.pool, info.creator); toast.success("Fees claimed to your wallet"); setTimeout(load, 4000) } catch (e) { toast.error(String((e as Error).message || "Could not claim fees").slice(0, 120)) }
            setBusy(false)
          }}>{busy ? "Claiming…" : "Claim to my wallet"}</Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
