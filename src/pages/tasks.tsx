import { Markdown } from "@/components/md"
import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router"
import { ImagePlus, ShieldCheck, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, Empty, badgeOf, ImagePicker, Money, Page, Pill, Stat, shrinkProof, Linkify, ZoomImage, UsdcLogo } from "@/components/bits"
import { ago, rid, toMicro, useApp, usd, type Task } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { uploadImage } from "@/lib/upload"

const CATS = ["Brand campaign", "Watch a video", "Website testing", "Product feedback", "Survey", "Community", "Social media", "Research", "App testing", "Content engagement", "Quiz"]
const STATUS: Record<string, string> = { joined: "In progress", submitted: "Under review", approved: "Approved", rejected: "Rejected" }

function TaskCard({ t, onOpen, status }: { t: Task; onOpen: () => void; status?: string }) {
  const left = t.slots - t.filled
  return (
    <button onClick={onOpen} className="w-full text-left">
      <Card className="flex flex-col gap-2 transition-colors hover:bg-secondary/40">
        <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3">{t.icon && <img src={t.icon} alt="" loading="lazy" decoding="async" className="size-10 shrink-0 rounded-lg bg-secondary object-cover" />}<div className="font-semibold">{t.title}</div></div><Money micro={t.reward} digits={3} className="shrink-0 font-bold text-primary" /></div>
        <div className="text-sm text-muted-foreground">{t.category} · by {t.creatorName} · {left} of {t.slots} slots left · {t.verify === "auto" ? "auto-verified" : "manual review"}</div>
        <div className="flex items-center gap-2 text-xs"><span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-1 text-violet-300"><ShieldCheck className="size-3.5" />Funds in escrow</span>{status && <span className="rounded-full bg-secondary px-2.5 py-1">{STATUS[status] ?? status}</span>}</div>
      </Card>
    </button>
  )
}

function SurveyBanner() {
  const { data } = useLive<any[]>("surveys", { filter: { status: "active" }, sort: { createdAt: -1 }, limit: 20 })
  const open = (data ?? []).filter((s) => s.deadline > Date.now() / 1000 && s.slots > s.responses)
  if (!open.length) return null
  const best = Math.max(...open.map((s) => s.reward))
  return (
    <Link to="/surveys" className="flex items-center justify-between rounded-2xl border border-primary/40 bg-primary/10 p-3 text-sm">
      <span><b>{open.length} paid survey{open.length > 1 ? "s" : ""}</b> open · answer and earn up to {(best / 1e6).toFixed(3)} USDC</span>
      <span className="font-medium text-primary">Answer →</span>
    </Link>
  )
}

function PayoutRules() {
  const { cfg, profile } = useApp()
  const hold = Math.round((cfg.holdSecs ?? 600) / 60)
  return (
    <div className="rounded-2xl border bg-card p-3 text-xs text-muted-foreground">
      <div className="mb-1 font-medium text-foreground">How payouts work</div>
      Approved rewards are held as pending for about {hold} min, then move to your balance. Minimum withdrawal is {(cfg.minWithdraw ?? 5e6) / 1e6} USDC, up to {(cfg.dailyWithdraw ?? 100e6) / 1e6} USDC a day. Instant tasks are approved at once. Others are paid when the creator approves your proof.
    </div>
  )
}

function TaskSheet({ t, onClose }: { t: Task | null; onClose: () => void }) {
  const { uid, run, profile } = useApp()
  const tid = t ? rid(t) : null
  // Phone back gesture closes the open task instead of leaving the Tasks tab.
  const open = !!t
  useEffect(() => {
    if (!open) return
    let popped = false
    history.pushState({ ...(history.state ?? {}), soearnTask: true }, "")
    const onPop = () => { popped = true; onClose() }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      if (!popped && history.state?.soearnTask) history.back()
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: sub } = useLive<any>(uid && tid ? `submissions/${tid}/list/${uid}` : null)
  const [proof, setProof] = useState("")
  const [shot, setShot] = useState<string[]>([])
  const [shotErr, setShotErr] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [et, setEt] = useState("")
  const [ei, setEi] = useState("")
  async function go(a: string, extra: Record<string, unknown> = {}) {
    setBusy(true)
    const r = await run(a, { taskId: tid, ...extra })
    setBusy(false)
    if (r.ok && a === "taskSubmit") { setProof(""); setShot([]) }
  }
  return (
    t ? <div className="fixed inset-0 z-50 overflow-y-auto bg-background" role="dialog" aria-label={t.title}>
      <div className="mx-auto w-full max-w-2xl">
        <>
          <div className="sticky top-0 z-10 flex items-center gap-3 bg-background/95 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
            <button aria-label="Close" onClick={onClose} className="rounded-full p-2 hover:bg-secondary"><X className="size-6" /></button>
            {t.icon && <img src={t.icon} alt="" decoding="async" className="size-9 shrink-0 rounded-lg bg-secondary object-cover" />}
            <h2 className="min-w-0 flex-1 truncate font-heading text-lg font-semibold">{t.title}</h2>
          </div>
          <div className="flex flex-col gap-4 px-4 pb-10">
            {edit && t && (
              <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
                <div className="text-sm font-semibold">Edit task</div>
                <Input value={et} maxLength={80} onChange={(e) => setEt(e.target.value)} aria-label="Title" />
                <Textarea value={ei} maxLength={2000} onChange={(e) => setEi(e.target.value)} className="min-h-40 max-h-[40dvh] overflow-y-auto [field-sizing:fixed]" aria-label="Instructions" />
                <div className="text-xs text-muted-foreground">Markdown works: **bold**, - bullets, 1. steps, [link](https://…). Reward and slots can't change.</div>
                <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={() => setEdit(false)}>Cancel</Button><Button className="flex-1" disabled={busy || et.trim().length < 4 || ei.trim().length < 10} onClick={async () => { const r = await run("taskEdit", { taskId: tid, title: et, instructions: ei }); if (r.ok) setEdit(false) }}>Save</Button></div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2"><Stat label="Reward" value={usd(t.reward, 3)} sub={<span className="inline-flex items-center gap-1"><UsdcLogo size={12} />USDC</span>} /><Stat label="Slots left" value={t.slots - t.filled} sub={`of ${t.slots}`} /><Stat label="Ends" value={new Date(t.deadline * 1000).toLocaleDateString()} /></div>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
              {["1 Do the steps below", "2 Upload your proof", "3 Get paid when approved"].map((x) => <div key={x} className="rounded-xl bg-secondary/60 px-2 py-2">{x}</div>)}
            </div>
            <div><div className="text-xs font-medium text-muted-foreground">Instructions</div><Markdown text={t.instructions} className="mt-1 text-sm" />{t && uid === t.creatorId && <button className="mt-2 text-xs font-semibold text-primary underline" onClick={() => { setEt(t.title); setEi(t.instructions); setEdit(true) }}>Edit task</button>}{t.link && <a className="mt-2 inline-block text-sm text-primary underline" href={t.link} target="_blank" rel="noreferrer noopener">Open reference link</a>}</div>
            <PayoutRules />
            <div className="text-xs text-muted-foreground">Proof: {t.imageProof ? "an image (screenshot or photo)" : t.proof === "link" ? "a link (https://)" : "written proof"} · {t.verify === "auto" ? "approved instantly, reward is held as pending for a short review window" : "the creator reviews your proof"}</div>
            {uid === t.creatorId ? <div className="text-sm text-muted-foreground">This is your task. Review submissions in My tasks.</div> : !sub ? (
              <>
                <Button size="lg" disabled={busy || t.status !== "active" || t.filled >= t.slots} onClick={() => go("taskJoin")}>Join task</Button>
              </>
            ) : sub.status === "joined" ? (
              <div className="flex flex-col gap-2">
                <div className="rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">Finish within 30 minutes of joining ({Math.max(0, Math.ceil((sub.at + 1800 - Math.floor(Date.now() / 1000)) / 60))} min left), or your spot is released for someone else.</div>
                {t.imageProof && <div className="flex flex-col gap-2">
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setShotErr(""); try { setShot(await shrinkProof(f)) } catch (x) { setShot([]); setShotErr((x as Error).message) } }} />
                  {shot.length > 0 && <img src={shot.join("")} alt="Your proof" className="max-h-64 w-full rounded-xl object-contain" />}
                  <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>{shot.length ? "Change image" : "Add image proof"}</Button>
                  {shotErr && <p role="alert" className="text-sm text-destructive">{shotErr}</p>}
                </div>}
                <Textarea value={proof} onChange={(e) => setProof(e.target.value)} placeholder={t.imageProof ? "Add a short note (optional)" : t.proof === "link" ? "https://..." : "Describe what you did"} maxLength={500} aria-label="Proof" />
                <div className="flex gap-2"><Button className="flex-1" size="lg" disabled={busy || (t.imageProof ? shot.length === 0 : proof.trim().length < 5)} onClick={() => go("taskSubmit", t.imageProof ? { proof, image: shot } : { proof })}>Submit proof</Button><Button variant="outline" size="lg" disabled={busy} onClick={() => go("taskLeave")}>Leave</Button></div>
              </div>
            ) : (
              <div className="rounded-xl bg-secondary p-3 text-sm"><b>{STATUS[sub.status]}</b>{sub.reason ? `: ${sub.reason}` : ""}<div className="mt-1 break-words text-muted-foreground">Your proof: {sub.proof}</div>{sub.img0 && <ZoomImage src={[sub.img0, sub.img1, sub.img2, sub.img3].filter(Boolean).join("")} alt="Your proof" className="mt-2 max-h-48 rounded-lg object-contain" />}</div>
            )}
          </div>
        </>
      </div>
    </div> : null
  )
}

// Reviews run one at a time across the whole page: two at once change the same task and one is refused.
let reviewChain: Promise<unknown> = Promise.resolve()
const queueReview = (fn: () => Promise<unknown>) => { const p = reviewChain.then(fn, fn); reviewChain = p.catch(() => undefined); return p }

function Review({ t }: { t: Task }) {
  const { run } = useApp()
  const tid = rid(t)
  const [busy, setBusy] = useState<string[]>([])
  const { data: all } = useLive<any[]>(`submissions/${tid}/list`, { limit: 100 })
  const subs = (all ?? []).filter((x) => x.status === "submitted")
  const done = (all ?? []).filter((x) => x.status === "approved" || x.status === "rejected")
  const [showDone, setShowDone] = useState(false)
  const [why, setWhy] = useState("")
  const review = (wid: string, approve: boolean) => {
    if (busy.includes(wid)) return
    setBusy((b) => [...b, wid])
    const data = { taskId: tid, workerId: wid, approve, ...(approve ? {} : { reason: why }) }
    void queueReview(async () => {
      let r = await run("taskReview", data, { quiet: true })
      if (!r.ok && /denied by policy|try again/i.test(String(r.error ?? ""))) { await new Promise((x) => setTimeout(x, 1500)); r = await run("taskReview", data, { quiet: true }) }
      if (r.ok) toast.success(r.message ?? "Done.")
      else toast.error(r.error ?? "That did not work.")
    }).finally(() => setBusy((b) => b.filter((x) => x !== wid)))
  }
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2"><div className="font-semibold">{t.title}</div><span className="rounded-full bg-secondary px-2.5 py-1 text-xs capitalize">{t.status}</span></div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Budget" value={<span className="inline-flex items-center gap-1.5"><UsdcLogo size={18} />{usd(t.budget)}</span>} sub={<span className="inline-flex items-center gap-1"><UsdcLogo size={12} />{usd(t.escrow)} left</span>} /><Stat label="Joined" value={t.filled} sub={`of ${t.slots}`} /><Stat label="Approved" value={t.approved} sub={`${t.pending} pending · ${t.rejected} rejected`} />
      </div>
      {subs?.map((s) => (
        <div key={rid(s)} className="rounded-xl bg-secondary/60 p-3 text-sm">
          <div className="font-medium">{s.workerName} <span className="font-normal text-muted-foreground">{ago(s.at)}</span></div>
          <div className="mt-1 break-words"><Linkify text={s.proof} /></div>{s.img0 && <ZoomImage src={[s.img0, s.img1, s.img2, s.img3].filter(Boolean).join("")} alt="Submitted proof" className="mt-2 max-h-72 w-full rounded-lg object-contain" />}
          <Input className="mt-2" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason if rejecting" aria-label="Rejection reason" />
          <div className="mt-2 flex gap-2"><Button size="sm" disabled={busy.includes(rid(s))} onClick={() => review(rid(s), true)}>{busy.includes(rid(s)) ? "Working…" : "Approve and pay"}</Button><Button size="sm" variant="outline" disabled={busy.includes(rid(s))} onClick={() => review(rid(s), false)}>Reject</Button></div>
        </div>
      ))}
      {!subs.length && <div className="text-sm text-muted-foreground">No submissions waiting for review.</div>}
      {done.length > 0 && <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowDone((v) => !v)}>{showDone ? "Hide" : "Show"} reviewed ({done.length})</Button>}
      {showDone && done.map((s) => (
        <div key={rid(s)} className="rounded-xl bg-secondary/40 p-3 text-sm">
          <div className="font-medium">{s.workerName} <span className="font-normal capitalize text-muted-foreground">· {s.status}{s.reason ? `: ${s.reason}` : ""}</span></div>
          <div className="mt-1 break-words"><Linkify text={s.proof} /></div>{s.img0 && <ZoomImage src={[s.img0, s.img1, s.img2, s.img3].filter(Boolean).join("")} alt="Submitted proof" className="mt-2 max-h-48 w-full rounded-lg object-contain" />}
        </div>
      ))}
      {t.status === "active" && <div className="text-xs text-muted-foreground">Need to close this task or get a refund? Message <Link className="underline" to="/support">support</Link> in the app and they will do it for you.</div>}
    </Card>
  )
}

const L = ({ l, children }: { l: string; children: React.ReactNode }) => <label className="flex flex-col gap-1.5 text-sm font-medium">{l}{children}</label>

function Create({ onDone }: { onDone: () => void }) {
  const { run, cfg, wallet, uid } = useApp()
  const [f, setF] = useState({ title: "", instructions: "", category: CATS[0], reward: "0.10", slots: "20", verify: "manual", proof: "text", days: "7", link: "", campaign: false, minFollowers: "0", imageProof: false, icon: "" })
  const [busy, setBusy] = useState(false)
  const [iconFile, setIconFile] = useState<File | null>(null)
  const iconRef = useRef<HTMLInputElement>(null)
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }))
  const total = toMicro(f.reward) * (Number(f.slots) || 0)
  const fee = Math.ceil((total * (cfg.taskFeeBps ?? 1000)) / 10000)
  const short = (wallet?.available ?? 0) < total + fee
  async function go() {
    const minR = uid === "qJES0azXntYpaOXKJ97NUoA9hjluOIju" ? 10000 : 100000
    if (toMicro(f.reward) < minR) { toast.error(minR < 100000 ? "Minimum reward is 0.01 USDC per task." : "Minimum reward is 0.10 USDC per task."); return }
    setBusy(true)
    let iconUp: { path: string; url: string } | undefined
    try { if (iconFile && uid) iconUp = await uploadImage(iconFile, uid) } catch (e) { setBusy(false); toast.error((e as Error).message); return }
    const r = await run("taskCreate", { ...f, icon: "", iconFile: iconUp, reward: toMicro(f.reward), slots: Number(f.slots), days: Number(f.days), minFollowers: Number(f.minFollowers) })
    setBusy(false)
    if (r.ok) onDone()
  }
  return (
    <Card className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={f.campaign} onChange={(e) => set("campaign", e.target.checked)} className="size-4" />Brand campaign (creators submit a content link, you approve and pay)</label>
      <L l="Task image (optional)">
        <div className="flex items-center gap-3">
          {iconFile && <img src={URL.createObjectURL(iconFile)} alt="" className="size-12 rounded-lg object-cover" />}
          <input ref={iconRef} type="file" accept="image/*" hidden onChange={(e) => { setIconFile(e.target.files?.[0] ?? null); e.target.value = "" }} />
          <Button type="button" variant="outline" size="sm" onClick={() => iconRef.current?.click()}><ImagePlus />{iconFile ? "Change" : "Add image"}</Button>
          {iconFile && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setIconFile(null)}>Remove</button>}
        </div>
      </L>
      <L l="Title"><Input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={80} /></L>
      <L l="Category"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={f.category} onChange={(e) => set("category", e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></L>
      <L l="Instructions"><Textarea value={f.instructions} onChange={(e) => set("instructions", e.target.value)} maxLength={800} className="min-h-28" placeholder={"1. Open the link below\n2. Do the action (follow, like, sign up...)\n3. Upload a screenshot as proof"} /><div className="mt-1 text-xs text-muted-foreground">Tip: Markdown works: **bold**, - bullets, 1. numbered steps, [link](https://…). Say exactly what proof people should upload. Clear tasks get approved faster.</div></L>
      <L l="Reference link (optional)"><Input value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://" inputMode="url" /></L>
      <div className="grid grid-cols-3 gap-2">
        <L l={`Reward per task (USDC, min ${uid === "qJES0azXntYpaOXKJ97NUoA9hjluOIju" ? "0.01" : "0.10"})`}><Input value={f.reward} onChange={(e) => set("reward", e.target.value)} inputMode="decimal" /></L>
        <L l="Slots"><Input value={f.slots} onChange={(e) => set("slots", e.target.value)} inputMode="numeric" /></L>
        <L l="Days open"><Input value={f.days} onChange={(e) => set("days", e.target.value)} inputMode="numeric" /></L>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <L l="Verification"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={f.imageProof ? "manual" : f.verify} disabled={f.imageProof} onChange={(e) => set("verify", e.target.value)}><option value="manual">I review proofs</option><option value="auto">Automatic</option></select></L>
        <L l="Proof type"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={f.proof} onChange={(e) => set("proof", e.target.value)}><option value="text">Written proof</option><option value="link">A link</option></select></L>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={f.imageProof} onChange={(e) => set("imageProof", e.target.checked)} className="size-4" />Workers must upload an image as proof (you review each one)</label>
      <div className="rounded-xl bg-secondary/60 p-3 text-sm">
        <div className="flex justify-between"><span>Escrow</span><Money micro={total} /></div>
        <div className="flex justify-between"><span>Platform fee ({(cfg.taskFeeBps ?? 1000) / 100}%)</span><Money micro={fee} /></div>
        <div className="mt-1 flex justify-between border-t pt-1 font-semibold"><span>Total from your balance</span><Money micro={total + fee} /></div>
        {short && <div className="mt-1 text-destructive">Your available balance is {usd(wallet?.available)} USDC. Add funds in Wallet first.</div>}
      </div>
      <Button size="lg" disabled={busy || short || f.title.length < 4 || f.instructions.length < 10 || total <= 0} onClick={go}>Fund and publish</Button>
    </Card>
  )
}

/** True once per 15 minutes per key on this device, so list housekeeping does not call the backend on every visit. */
const due = (kind: string) => (id: string) => {
  const k = `hk_${kind}_${id}`
  try { const last = Number(localStorage.getItem(k) || 0); if (Date.now() - last < 900_000) return false; localStorage.setItem(k, String(Date.now())) } catch { /* storage blocked: allow */ }
  return true
}
export function Tasks() {
  const { uid, run } = useApp()
  const [tab, setTab] = useState<"browse" | "work" | "mine" | "create">("browse")
  const [cat, setCat] = useState("All")
  const [sort, setSort] = useState<"new" | "reward">("new")
  const [open, setOpen] = useState<Task | null>(null)
  const { data: tasks, loading } = useLive<Task[]>("tasks", { filter: { status: "active" }, sort: { createdAt: -1 }, limit: 60 })
  const { data: mine } = useLive<Task[]>(uid ? "tasks" : null, { filter: { creatorId: uid }, sort: { createdAt: -1 }, limit: 40 })
  const { data: works } = useLive<any[]>(uid ? `works/${uid}/list` : null, { limit: 100 })
  // Housekeeping runs as ONE backend call per list, and each task is only re-checked every 15 minutes per device.
  useEffect(() => {
    const ids = (works ?? []).filter((x) => x.status === "submitted").map((w) => rid(w)).filter(due("sw")).slice(0, 5)
    if (ids.length) void run("taskSweepMany", { taskIds: ids }, { quiet: true })
  }, [works?.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const staleKey = (tasks ?? []).filter((x) => x.filled > (x.approved ?? 0) + (x.pending ?? 0)).slice(0, 12).map((x) => rid(x)).join(",")
  useEffect(() => {
    const ids = staleKey.split(",").filter(Boolean).filter(due("tr"))
    if (ids.length) void run("taskReleaseMany", { taskIds: ids }, { quiet: true })
  }, [staleKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const statusOf = useMemo(() => new Map((works ?? []).map((w) => [rid(w), w.status as string])), [works])
  const shown = useMemo(() => {
    const l = (tasks ?? []).filter((t) => (cat === "All" || t.category === cat) && t.slots > t.filled && t.deadline > Date.now() / 1000)
    return sort === "reward" ? l.sort((a, b) => b.reward - a.reward) : l
  }, [tasks, cat, sort])
  return (
    <Page title="Tasks">
      <div data-tabs className="flex rounded-full bg-secondary p-1 text-sm">
        {([["browse", "Browse"], ["work", "My work"], ["mine", "My tasks"], ["create", "Create"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 font-medium ${tab === k ? "bg-foreground text-background" : "text-muted-foreground"}`}>{l}</button>)}
      </div>
      {tab === "browse" && <>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">{["All", ...CATS].map((c) => <Pill key={c} active={cat === c} onClick={() => setCat(c)}>{c}</Pill>)}</div>
        <div className="flex items-center gap-2 text-sm"><span className="text-xs text-muted-foreground">Sort</span><Pill active={sort === "new"} onClick={() => setSort("new")}>Newest</Pill><Pill active={sort === "reward"} onClick={() => setSort("reward")}>Highest reward</Pill></div>
        <SurveyBanner />
        <PayoutRules />
        {loading && <div className="h-28 animate-pulse rounded-2xl bg-secondary" />}
        {!loading && !shown.length && <Empty title="No open tasks here" hint="New tasks appear here, like following an account or sharing feedback. Tap Join, do the step, upload proof and get paid. Or create your own in the Create tab." />}
        {shown.map((t) => <TaskCard key={rid(t)} t={t} status={statusOf.get(rid(t))} onOpen={() => setOpen(t)} />)}
      </>}
      {tab === "work" && (!works?.length ? <Empty title="You have not joined a task yet" hint="Browse tasks and tap Join." /> : [...works].sort((a, b) => b.at - a.at).map((w) => (
        <button key={rid(w)} className="text-left" onClick={() => { const t = (tasks ?? []).find((x) => rid(x) === rid(w)); if (t) setOpen(t) }}>
          <Card className="flex items-center justify-between gap-3"><div><div className="font-semibold">{w.title}</div><div className="text-sm text-muted-foreground">{STATUS[w.status]}</div></div><Money micro={w.reward} digits={3} /></Card>
        </button>
      )))}
      {tab === "mine" && (!mine?.length ? <Empty title="You have not created a task" hint="Fund a task and let people complete it." /> : mine.map((t) => <Review key={rid(t)} t={t} />))}
      {tab === "create" && <Create onDone={() => setTab("mine")} />}
      <TaskSheet t={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
