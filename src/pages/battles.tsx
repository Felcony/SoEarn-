import { useState } from "react"
import { Trophy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Avatar, Card, Empty, Money, Page } from "@/components/bits"
import { rid, toMicro, useApp, usd } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { uploadImage } from "@/lib/upload"
import { toast } from "sonner"

const CATS = ["Meme battle", "Creative writing", "Photography", "Video", "Knowledge challenge", "Community"]
type Comp = { _key?: string; creatorId: string; creatorName: string; title: string; description: string; category: string; prize: number; entries: number; status: string; endsAt: number; winners: string }

function Detail({ c, onClose }: { c: Comp | null; onClose: () => void }) {
  const { uid, run, refresh } = useApp()
  const cid = c ? rid(c) : null
  const { data: entries } = useLive<any[]>(cid ? `compEntries/${cid}/list` : null, { sort: { votes: -1 }, limit: 100 })
  const { data: myVote } = useLive<{ entry: string } | null>(uid && cid ? `compVotes/${cid}/by/${uid}` : null)
  const [text, setText] = useState(""), [link, setLink] = useState(""), [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const ended = !!c && Date.now() / 1000 >= c.endsAt
  const mine = (entries ?? []).some((e) => rid(e) === uid)
  async function go(a: string, d: Record<string, unknown>) { setBusy(true); const r = await run(a, { compId: cid, ...d }); setBusy(false); if (r.ok) { setText(""); setLink(""); setFile(null); refresh() } }
  async function enter() {
    setBusy(true)
    try {
      let l = link
      if (file && uid) l = (await uploadImage(file, uid)).url
      const r = await run("compEnter", { compId: cid, text, link: l })
      if (r.ok) { setText(""); setLink(""); setFile(null); refresh() }
    } catch (e: any) { toast.error(e?.message || "Upload did not finish. Try again.") }
    setBusy(false)
  }
  const winners: { name: string; prize: number; votes: number }[] = c?.winners ? JSON.parse(c.winners) : []
  return (
    <Sheet open={!!c} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="inset-x-0 top-0 mx-auto h-svh max-h-svh max-w-2xl overflow-y-auto rounded-none">
        {c && <>
          <SheetHeader><SheetTitle>{c.title}</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <div className="text-sm text-muted-foreground">{c.category} · by {c.creatorName} · prize <Money micro={c.prize} /> · {c.status === "open" ? (ended ? "ended, waiting for payout" : `ends ${new Date(c.endsAt * 1000).toLocaleString()}`) : "finished"}</div>
            <p className="whitespace-pre-wrap text-sm">{c.description}</p>
            {c.status === "finished" && <div className="rounded-xl bg-primary/10 p-3 text-sm"><div className="font-semibold">Winners</div>{winners.length ? winners.map((w, i) => <div key={i}>#{i + 1} {w.name} · {w.votes} votes · {usd(w.prize)} USDC</div>) : "No votes were cast. The prize returned to the organizer."}</div>}
            {c.status === "open" && ended && <Button disabled={busy} onClick={() => go("compFinalize", {})}>Finalize and pay winners</Button>}
            {c.status === "open" && !ended && uid !== c.creatorId && !mine && <div className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3"><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Your entry" maxLength={500} aria-label="Entry" /><label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed px-3 py-2 text-sm"><span className="truncate">{file ? file.name : "Upload your image (optional)"}</span><span className="font-semibold text-primary">{file ? "Change" : "Choose"}</span><input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>{file && <img src={URL.createObjectURL(file)} alt="Preview" className="max-h-48 w-full rounded-lg object-cover" />}{!file && <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or a link to a video (https://)" aria-label="Entry link" />}<Button disabled={busy || text.length < 5} onClick={enter}>{busy ? "Submitting…" : "Enter the battle"}</Button></div>}
            <div className="font-semibold">Entries ({entries?.length ?? 0})</div>
            {!entries?.length && <Empty title="No entries yet" />}
            {entries?.map((e) => (
              <div key={rid(e)} className="flex gap-3 rounded-xl bg-secondary/60 p-3"><Avatar name={e.authorName} color={e.avatar} size={32} />
                <div className="min-w-0 flex-1 text-sm"><div className="font-semibold">{e.authorName}</div><div className="whitespace-pre-wrap break-words">{e.text}</div>{e.link && (/storage\/object|\.(png|jpe?g|webp|gif)(\?|$)/i.test(e.link) ? <a href={e.link} target="_blank" rel="noreferrer noopener"><img src={e.link} alt={`Entry by ${e.authorName}`} loading="lazy" className="mt-2 max-h-72 w-full rounded-lg object-cover" /></a> : <a className="text-primary underline" href={e.link} target="_blank" rel="noreferrer noopener">Open link</a>)}</div>
                <div className="flex flex-col items-center gap-1"><div className="text-lg font-bold">{e.votes}</div>{c.status === "open" && !ended && uid !== rid(e) && <Button size="xs" variant={myVote?.entry === rid(e) ? "default" : "outline"} disabled={busy || !!myVote} onClick={() => go("compVote", { entryId: rid(e) })}>{myVote?.entry === rid(e) ? "Voted" : "Vote"}</Button>}</div></div>
            ))}
          </div>
        </>}
      </SheetContent>
    </Sheet>
  )
}

function Create({ onDone }: { onDone: () => void }) {
  const { run, cfg, wallet, refresh } = useApp()
  const [f, setF] = useState({ title: "", description: "", category: CATS[0], prize: "5", days: "3" })
  const [busy, setBusy] = useState(false)
  const prize = toMicro(f.prize), fee = Math.ceil((prize * (cfg.taskFeeBps ?? 1000)) / 10000)
  const short = (wallet?.available ?? 0) < prize + fee
  async function go() { setBusy(true); const r = await run("compCreate", { ...f, prize, days: Number(f.days) }); setBusy(false); if (r.ok) { refresh(); onDone() } }
  return (
    <Card className="flex flex-col gap-3">
      <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Battle title" aria-label="Title" maxLength={80} />
      <select className="h-10 rounded-md border bg-background px-3 text-sm" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category">{CATS.map((c) => <option key={c}>{c}</option>)}</select>
      <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Rules and what you are looking for" maxLength={400} className="min-h-24" aria-label="Description" />
      <div className="grid grid-cols-2 gap-2 text-xs font-medium"><label className="flex flex-col gap-1">Prize pool (USDC)<Input value={f.prize} onChange={(e) => setF({ ...f, prize: e.target.value })} inputMode="decimal" /></label><label className="flex flex-col gap-1">Days open<Input value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} inputMode="numeric" /></label></div>
      <div className="rounded-xl bg-secondary/60 p-3 text-xs text-muted-foreground">The community votes (one vote each). When time is up, anyone can finalize: top 3 split the prize 50/30/20. If nobody votes, the prize comes back to you.</div>
      <div className="rounded-xl bg-secondary/60 p-3 text-sm"><div className="flex justify-between"><span>Prize + {(cfg.taskFeeBps ?? 1000) / 100}% fee</span><Money micro={prize + fee} /></div>{short && <div className="mt-1 text-destructive">Add funds in Wallet first.</div>}</div>
      <Button size="lg" disabled={busy || short || f.title.length < 4 || f.description.length < 10 || prize < 100000} onClick={go}>Fund and launch</Button>
    </Card>
  )
}

export function Battles() {
  const [tab, setTab] = useState<"open" | "done" | "create">("open")
  const [open, setOpen] = useState<Comp | null>(null)
  const { data } = useLive<Comp[]>("comps", { sort: { createdAt: -1 }, limit: 60 })
  const list = (data ?? []).filter((c) => (tab === "open" ? c.status === "open" : c.status !== "open"))
  return (
    <Page title="Creator battles">
      <div data-tabs className="flex rounded-full bg-secondary p-1 text-sm">{([["open", "Live"], ["done", "Finished"], ["create", "Create"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 font-medium ${tab === k ? "bg-foreground text-background" : "text-muted-foreground"}`}>{l}</button>)}</div>
      {tab !== "create" && !list.length && <Empty title={tab === "open" ? "No live battles" : "Nothing finished yet"} hint="Launch one with a funded prize pool." />}
      {tab !== "create" && list.map((c) => <button key={rid(c)} className="text-left" onClick={() => setOpen(c)}><Card className="flex flex-col gap-1 hover:bg-secondary/40"><div className="flex justify-between gap-2"><span className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-primary" />{c.title}</span><Money micro={c.prize} className="font-bold text-primary" /></div><div className="text-sm text-muted-foreground">{c.category} · {c.entries} entries · by {c.creatorName}</div></Card></button>)}
      {tab === "create" && <Create onDone={() => setTab("open")} />}
      <Detail c={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
