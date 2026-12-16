import { useState } from "react"
import { Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Avatar, Card, Empty, Money, Page, Pill } from "@/components/bits"
import { ago, rid, toMicro, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

const CATS = ["Graphic design", "Video editing", "Writing", "Translation", "Social media management", "Website testing", "Digital marketing"]
type Gig = { _key?: string; sellerId: string; sellerName: string; avatar: string; title: string; description: string; category: string; price: number; days: number; orders: number; ratingSum: number; ratingCount: number; status: string }
type Order = { _key?: string; gigId: string; gigTitle: string; buyerId: string; buyerName: string; sellerId: string; sellerName: string; price: number; status: string; note: string; delivery: string; rating: number; review: string; createdAt: number; deliveredAt: number }
const STATUS: Record<string, string> = { paid: "In progress", delivered: "Delivered", completed: "Completed", disputed: "In dispute", refunded: "Refunded" }
const Stars = ({ g }: { g: Gig }) => <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Star className="size-3.5 fill-current text-yellow-400" />{g.ratingCount ? (g.ratingSum / g.ratingCount).toFixed(1) : "New"} {g.ratingCount ? `(${g.ratingCount})` : ""}</span>

function Buy({ g, onClose }: { g: Gig | null; onClose: () => void }) {
  const { run, uid, wallet, refresh } = useApp()
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  async function go() { setBusy(true); const r = await run("orderCreate", { gigId: g && rid(g), note }); setBusy(false); if (r.ok) { setNote(""); refresh(); onClose() } }
  return (
    <Sheet open={!!g} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="inset-x-0 top-0 mx-auto h-svh max-h-svh max-w-2xl overflow-y-auto rounded-none">
        {g && <>
          <SheetHeader><SheetTitle>{g.title}</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <div className="text-sm text-muted-foreground">{g.category} · by {g.sellerName} · {g.days} day delivery · <Stars g={g} /></div>
            <p className="whitespace-pre-wrap text-sm">{g.description}</p>
            {uid === g.sellerId ? <div className="text-sm text-muted-foreground">This is your gig.</div> : <>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What do you need? Add details and links." maxLength={300} aria-label="Order details" />
              <div className="text-xs text-muted-foreground">Your payment is held by SoEarn. It goes to the seller only when you accept the delivery. You have {(wallet?.available ?? 0) / 1e6} USDC available.</div>
              <Button size="lg" disabled={busy || note.length < 5 || (wallet?.available ?? 0) < g.price} onClick={go}>Order for {(g.price / 1e6).toFixed(2)} USDC</Button>
            </>}
          </div>
        </>}
      </SheetContent>
    </Sheet>
  )
}

function OrderCard({ o, role }: { o: Order; role: "buyer" | "seller" }) {
  const { run, refresh } = useApp()
  const oid = rid(o)
  const [text, setText] = useState(""), [rating, setRating] = useState(5)
  const act = async (a: string, d: Record<string, unknown> = {}) => { await run(a, { orderId: oid, ...d }); refresh() }
  const canRelease = role === "seller" && o.status === "delivered" && Date.now() / 1000 >= o.deliveredAt + 72 * 3600
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2"><div className="font-semibold">{o.gigTitle}</div><Money micro={o.price} /></div>
      <div className="text-sm text-muted-foreground">{role === "buyer" ? `Seller ${o.sellerName}` : `Buyer ${o.buyerName}`} · {STATUS[o.status]} · {ago(o.createdAt)}</div>
      <div className="break-words rounded-xl bg-secondary/60 p-3 text-sm"><span className="text-muted-foreground">Request: </span>{o.note}</div>
      {o.delivery && <div className="break-words rounded-xl bg-secondary/60 p-3 text-sm"><span className="text-muted-foreground">Delivery: </span>{o.delivery}</div>}
      {o.status === "completed" && o.rating > 0 && <div className="text-sm">Rated {o.rating}/5 {o.review && `· "${o.review}"`}</div>}
      {o.status === "disputed" && <div className="text-sm text-yellow-400">Disputed: {o.review}. An admin will decide.</div>}
      {role === "seller" && o.status === "paid" && <><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Delivery link or message" maxLength={500} aria-label="Delivery" /><div className="flex gap-2"><Button size="sm" disabled={text.length < 5} onClick={() => act("orderDeliver", { delivery: text })}>Deliver</Button><Button size="sm" variant="outline" onClick={() => act("orderCancel")}>Decline and refund</Button></div></>}
      {role === "seller" && canRelease && <Button size="sm" onClick={() => act("orderRelease")}>Release payment (72 hours passed)</Button>}
      {role === "buyer" && o.status === "paid" && <Button size="sm" variant="outline" className="self-start" onClick={() => act("orderCancel")}>Cancel and refund</Button>}
      {role === "buyer" && o.status === "delivered" && <div className="flex flex-col gap-2"><div className="flex gap-1.5">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} stars`} onClick={() => setRating(n)} className={`size-10 rounded-full text-sm font-semibold ${rating === n ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{n}</button>)}</div><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Short review (optional) or the problem if disputing" maxLength={200} aria-label="Review" /><div className="flex gap-2"><Button size="sm" onClick={() => act("orderAccept", { rating, review: text })}>Accept and pay</Button><Button size="sm" variant="outline" disabled={text.length < 5} onClick={() => act("orderDispute", { reason: text })}>Dispute</Button></div></div>}
    </Card>
  )
}

function Create({ onDone }: { onDone: () => void }) {
  const { run } = useApp()
  const [f, setF] = useState({ title: "", description: "", category: CATS[0], price: "5", days: "3" })
  const [busy, setBusy] = useState(false)
  async function go() { setBusy(true); const r = await run("gigCreate", { ...f, price: toMicro(f.price), days: Number(f.days) }); setBusy(false); if (r.ok) onDone() }
  return (
    <Card className="flex flex-col gap-3">
      <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="I will design your logo" aria-label="Title" maxLength={80} />
      <select className="h-10 rounded-md border bg-background px-3 text-sm" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category">{CATS.map((c) => <option key={c}>{c}</option>)}</select>
      <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What you deliver, what you need from the buyer" maxLength={600} className="min-h-28" aria-label="Description" />
      <div className="grid grid-cols-2 gap-2 text-xs font-medium"><label className="flex flex-col gap-1">Price (USDC)<Input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" /></label><label className="flex flex-col gap-1">Delivery days<Input value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} inputMode="numeric" /></label></div>
      <div className="text-xs text-muted-foreground">SoEarn keeps a platform fee from the price when the order completes.</div>
      <Button size="lg" disabled={busy || f.title.length < 4 || f.description.length < 10 || toMicro(f.price) < 100000} onClick={go}>Publish gig</Button>
    </Card>
  )
}

export function Gigs() {
  const { uid, run, refresh } = useApp()
  const [tab, setTab] = useState<"browse" | "buying" | "selling" | "create">("browse")
  const [cat, setCat] = useState("All")
  const [open, setOpen] = useState<Gig | null>(null)
  const { data: gigs, loading } = useLive<Gig[]>("gigs", { sort: { createdAt: -1 }, limit: 60 })
  const { data: buying } = useLive<Order[]>(uid ? "orders" : null, { filter: { buyerId: uid }, sort: { createdAt: -1 }, limit: 30 })
  const { data: selling } = useLive<Order[]>(uid ? "orders" : null, { filter: { sellerId: uid }, sort: { createdAt: -1 }, limit: 30 })
  const shown = (gigs ?? []).filter((g) => g.status === "active" && (cat === "All" || g.category === cat))
  const mine = (gigs ?? []).filter((g) => g.sellerId === uid)
  return (
    <Page title="Mini freelance">
      <div data-tabs className="flex rounded-full bg-secondary p-1 text-sm">{([["browse", "Browse"], ["buying", "Buying"], ["selling", "Selling"], ["create", "Offer"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 font-medium ${tab === k ? "bg-foreground text-background" : "text-muted-foreground"}`}>{l}</button>)}</div>
      {tab === "browse" && <>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">{["All", ...CATS].map((c) => <Pill key={c} active={cat === c} onClick={() => setCat(c)}>{c}</Pill>)}</div>
        {loading && <div className="h-24 animate-pulse rounded-2xl bg-secondary" />}
        {!loading && !shown.length && <Empty title="No gigs here yet" hint="Offer a small digital service in the Offer tab." />}
        {shown.map((g) => <button key={rid(g)} className="text-left" onClick={() => setOpen(g)}><Card className="flex gap-3 hover:bg-secondary/40"><Avatar name={g.sellerName} color={g.avatar} /><div className="min-w-0 flex-1"><div className="font-semibold">{g.title}</div><div className="text-sm text-muted-foreground">{g.sellerName} · {g.category} · {g.days}d · <Stars g={g} /></div></div><Money micro={g.price} className="font-bold text-primary" /></Card></button>)}
      </>}
      {tab === "buying" && (!buying?.length ? <Empty title="No orders yet" /> : buying.map((o) => <OrderCard key={rid(o)} o={o} role="buyer" />))}
      {tab === "selling" && <>
        {mine.map((g) => <Card key={rid(g)} className="flex items-center justify-between gap-2"><div><div className="font-semibold">{g.title}</div><div className="text-sm text-muted-foreground">{g.orders} orders · <Stars g={g} /> · {g.status}</div></div><Button size="sm" variant="outline" onClick={async () => { await run("gigToggle", { gigId: rid(g) }); refresh() }}>{g.status === "active" ? "Pause" : "Resume"}</Button></Card>)}
        {!selling?.length ? <Empty title="No orders yet" hint="Orders for your gigs appear here." /> : selling.map((o) => <OrderCard key={rid(o)} o={o} role="seller" />)}
      </>}
      {tab === "create" && <Create onDone={() => setTab("selling")} />}
      <Buy g={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
