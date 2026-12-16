import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Card, Empty, Money, Page } from "@/components/bits"
import { rid, toMicro, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

type Q = { t: "choice" | "rating" | "text"; q: string; opts: string[] }
type Survey = { _key?: string; creatorId: string; creatorName: string; title: string; description: string; questions: string; reward: number; slots: number; responses: number; escrow: number; minLevel: number; status: string; deadline: number }

function Answer({ s, onClose }: { s: Survey | null; onClose: () => void }) {
  const { run, uid, profile, refresh } = useApp()
  const sid = s ? rid(s) : null
  const { data: mine } = useLive<object | null>(uid && sid ? `surveyResponses/${sid}/list/${uid}` : null)
  const qs: Q[] = s ? JSON.parse(s.questions) : []
  const [ans, setAns] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    const r = await run("surveyRespond", { surveyId: sid, answers: qs.map((_, i) => ans[i] ?? "") })
    setBusy(false)
    if (r.ok) { setAns({}); onClose(); refresh() }
  }
  return (
    <Sheet open={!!s} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="inset-x-0 top-0 mx-auto h-svh max-h-svh max-w-2xl overflow-y-auto rounded-none">
        {s && <>
          <SheetHeader><SheetTitle>{s.title}</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-4 px-4 pb-6">
            {s.description && <p className="text-sm text-muted-foreground">{s.description}</p>}
            {uid === s.creatorId ? <div className="text-sm text-muted-foreground">This is your survey. See results in My surveys.</div> : mine ? <div className="rounded-xl bg-secondary p-3 text-sm">You already answered. Thank you!</div> : (profile?.level ?? 1) < s.minLevel ? <div className="rounded-xl bg-secondary p-3 text-sm">You need level {s.minLevel} for this survey.</div> : <>
              {qs.map((q, i) => (
                <div key={i} className="flex flex-col gap-2"><div className="text-sm font-medium">{i + 1}. {q.q}</div>
                  {q.t === "choice" && q.opts.map((o, j) => <button key={j} onClick={() => setAns({ ...ans, [i]: String(j) })} className={`rounded-xl border px-3 py-2.5 text-left text-sm ${ans[i] === String(j) ? "border-primary bg-primary/10" : ""}`}>{o}</button>)}
                  {q.t === "rating" && <div className="flex gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setAns({ ...ans, [i]: String(n) })} className={`size-11 rounded-full text-sm font-semibold ${ans[i] === String(n) ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{n}</button>)}</div>}
                  {q.t === "text" && <Textarea value={ans[i] ?? ""} onChange={(e) => setAns({ ...ans, [i]: e.target.value })} maxLength={300} aria-label={q.q} />}
                </div>
              ))}
              <Button size="lg" disabled={busy || qs.some((_, i) => !ans[i])} onClick={send}>Submit and earn {(s.reward / 1e6).toFixed(3)} USDC</Button>
            </>}
          </div>
        </>}
      </SheetContent>
    </Sheet>
  )
}

function Results({ s }: { s: Survey }) {
  const sid = rid(s)
  const { run, refresh } = useApp()
  const { data: rs } = useLive<any[]>(`surveyResponses/${sid}/list`, { limit: 200 })
  const qs: Q[] = JSON.parse(s.questions)
  const all = (rs ?? []).map((r) => JSON.parse(r.answers) as (string | number)[])
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2"><div className="font-semibold">{s.title}</div><span className="rounded-full bg-secondary px-2.5 py-1 text-xs capitalize">{s.status}</span></div>
      <div className="text-sm text-muted-foreground">{s.responses}/{s.slots} responses · <Money micro={s.escrow} /> left in escrow</div>
      {qs.map((q, i) => (
        <div key={i} className="rounded-xl bg-secondary/60 p-3 text-sm"><div className="font-medium">{q.q}</div>
          {q.t === "choice" && q.opts.map((o, j) => <div key={j} className="mt-1 flex justify-between"><span>{o}</span><span>{all.filter((a) => a[i] === j).length}</span></div>)}
          {q.t === "rating" && <div className="mt-1">Average {all.length ? (all.reduce((n, a) => n + Number(a[i]), 0) / all.length).toFixed(1) : "-"} / 5 from {all.length}</div>}
          {q.t === "text" && all.slice(0, 5).map((a, k) => <div key={k} className="mt-1 break-words text-muted-foreground">"{String(a[i])}"</div>)}
        </div>
      ))}
      {s.status === "active" && <Button variant="outline" size="sm" className="self-start" onClick={async () => { await run("surveyClose", { surveyId: sid }); refresh() }}>Close and refund the rest</Button>}
    </Card>
  )
}

function Create({ onDone }: { onDone: () => void }) {
  const { run, cfg, wallet, refresh } = useApp()
  const [f, setF] = useState({ title: "", description: "", reward: "0.03", slots: "50", minLevel: "1", days: "7" })
  const [qs, setQs] = useState<Q[]>([{ t: "rating", q: "", opts: [] }])
  const [busy, setBusy] = useState(false)
  const total = toMicro(f.reward) * (Number(f.slots) || 0)
  const fee = Math.ceil((total * (cfg.taskFeeBps ?? 1000)) / 10000)
  const short = (wallet?.available ?? 0) < total + fee
  const upd = (i: number, p: Partial<Q>) => setQs(qs.map((q, k) => (k === i ? { ...q, ...p } : q)))
  async function go() {
    setBusy(true)
    const r = await run("surveyCreate", { ...f, reward: toMicro(f.reward), slots: Number(f.slots), minLevel: Number(f.minLevel), days: Number(f.days), questions: qs.map((q) => ({ ...q, opts: q.opts })) })
    setBusy(false)
    if (r.ok) { refresh(); onDone() }
  }
  return (
    <Card className="flex flex-col gap-3">
      <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Survey title" aria-label="Title" maxLength={80} />
      <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What is this for? (optional)" maxLength={300} aria-label="Description" />
      {qs.map((q, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3">
          <div className="flex gap-2"><select className="h-10 rounded-md border bg-background px-2 text-sm" value={q.t} onChange={(e) => upd(i, { t: e.target.value as Q["t"], opts: e.target.value === "choice" ? ["", ""] : [] })} aria-label="Question type"><option value="rating">Rating 1-5</option><option value="choice">Multiple choice</option><option value="text">Written answer</option></select>{qs.length > 1 && <Button variant="ghost" size="sm" onClick={() => setQs(qs.filter((_, k) => k !== i))}>Remove</Button>}</div>
          <Input value={q.q} onChange={(e) => upd(i, { q: e.target.value })} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} maxLength={140} />
          {q.t === "choice" && <>{q.opts.map((o, j) => <Input key={j} value={o} onChange={(e) => upd(i, { opts: q.opts.map((x, k) => (k === j ? e.target.value : x)) })} placeholder={`Option ${j + 1}`} aria-label={`Option ${j + 1}`} maxLength={60} />)}{q.opts.length < 6 && <Button variant="ghost" size="sm" className="self-start" onClick={() => upd(i, { opts: [...q.opts, ""] })}>Add option</Button>}</>}
        </div>
      ))}
      {qs.length < 5 && <Button variant="outline" onClick={() => setQs([...qs, { t: "rating", q: "", opts: [] }])}>Add question</Button>}
      <div className="grid grid-cols-4 gap-2 text-xs font-medium">{([["reward", "Reward USDC"], ["slots", "Responses"], ["minLevel", "Min level"], ["days", "Days"]] as const).map(([k, l]) => <label key={k} className="flex flex-col gap-1">{l}<Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode="decimal" /></label>)}</div>
      <div className="rounded-xl bg-secondary/60 p-3 text-sm"><div className="flex justify-between"><span>Escrow + {(cfg.taskFeeBps ?? 1000) / 100}% fee</span><Money micro={total + fee} /></div>{short && <div className="mt-1 text-destructive">Add funds in Wallet first.</div>}</div>
      <Button size="lg" disabled={busy || short || f.title.length < 4 || qs.some((q) => q.q.length < 3 || (q.t === "choice" && q.opts.filter(Boolean).length < 2)) || total <= 0} onClick={go}>Fund and publish</Button>
    </Card>
  )
}

export function Surveys() {
  const { uid } = useApp()
  const [tab, setTab] = useState<"browse" | "mine" | "create">("browse")
  const [open, setOpen] = useState<Survey | null>(null)
  const { data, loading } = useLive<Survey[]>("surveys", { filter: { status: "active" }, sort: { createdAt: -1 }, limit: 40 })
  const { data: mine } = useLive<Survey[]>(uid ? "surveys" : null, { filter: { creatorId: uid }, sort: { createdAt: -1 }, limit: 30 })
  return (
    <Page title="Paid surveys">
      <div data-tabs className="flex rounded-full bg-secondary p-1 text-sm">{([["browse", "Answer"], ["mine", "My surveys"], ["create", "Create"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 font-medium ${tab === k ? "bg-foreground text-background" : "text-muted-foreground"}`}>{l}</button>)}</div>
      {tab === "browse" && <>{loading && <div className="h-24 animate-pulse rounded-2xl bg-secondary" />}{!loading && !data?.length && <Empty title="No open surveys" hint="Create one to get answers." />}
        {data?.filter((s) => s.deadline > Date.now() / 1000).map((s) => <button key={rid(s)} className="text-left" onClick={() => setOpen(s)}><Card className="flex flex-col gap-1 hover:bg-secondary/40"><div className="flex justify-between gap-2"><span className="font-semibold">{s.title}</span><Money micro={s.reward} digits={3} className="font-bold text-primary" /></div><div className="text-sm text-muted-foreground">{JSON.parse(s.questions).length} questions · by {s.creatorName} · {s.slots - s.responses} left{s.minLevel > 1 ? ` · level ${s.minLevel}+` : ""}</div></Card></button>)}</>}
      {tab === "mine" && (!mine?.length ? <Empty title="No surveys yet" /> : mine.map((s) => <Results key={rid(s)} s={s} />))}
      {tab === "create" && <Create onDone={() => setTab("mine")} />}
      <Answer s={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
