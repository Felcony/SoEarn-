import { useEffect, useRef, useState } from "react"
import { Radio } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TipButton } from "@/components/tip"
import { Avatar, Card, Empty, Page } from "@/components/bits"
import { boot } from "@/lib/bounded"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

type Room = { _key?: string; gateMint?: string; gateSymbol?: string; gateMin?: number; hostId: string; hostName: string; avatar: string; title: string; status: string; startsAt: number }

function RoomView({ r, onBack }: { r: Room; onBack: () => void }) {
  const { uid, profile, run } = useApp()
  const id = rid(r)
  const gated = !!r.gateMint
  const { data: mem } = useLive<{ ok?: number } | null>(gated && uid ? `roomMembers/${id}/by/${uid}` : null)
  const inside = !gated || mem?.ok === 1
  const { data: msgs } = useLive<any[]>(inside ? `${gated ? "gatedMsgs" : "roomMsgs"}/${id}/list` : null, { sort: { at: -1 }, limit: 60 })
  const [ebusy, setEbusy] = useState(false)
  const { data: pres } = useLive<any[]>(`roomPresence/${id}/by`, { limit: 200 })
  const [text, setText] = useState("")
  const bottom = useRef<HTMLDivElement>(null)
  const live = r.status === "live"
  useEffect(() => {
    if (!uid || !live) return
    let stop = false
    const beat = async () => { const sdk = await boot(); if (!stop) sdk.set(`roomPresence/${id}/by/${uid}`, { name: profile?.username ?? "", at: Math.floor(Date.now() / 1000) }).catch(() => {}) }
    beat()
    const t = setInterval(beat, 25_000)
    return () => { stop = true; clearInterval(t) }
  }, [uid, id, live, profile?.username])
  const here = (pres ?? []).filter((p) => Date.now() / 1000 - p.at < 70).length
  const list = [...(msgs ?? [])].reverse()
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }) }, [msgs?.length])
  async function send() { const t = text; setText(""); const res = await run("roomSay", { roomId: id, text: t }); if (!res.ok) setText(t) }
  return (
    <Page title={r.title} right={<Button variant="ghost" size="sm" onClick={onBack}>Back</Button>}>
      <Card className="flex items-center gap-3"><Avatar name={r.hostName} color={r.avatar} /><div className="flex-1"><div className="font-semibold">{r.hostName}</div><div className="text-xs text-muted-foreground">{live ? `${here} here now` : r.status === "scheduled" ? `Starts ${new Date(r.startsAt * 1000).toLocaleString()}` : "Ended"}</div></div>
        {uid === r.hostId && r.status === "scheduled" && <Button size="sm" onClick={() => run("roomSet", { roomId: id, status: "live" })}>Go live</Button>}
        {uid === r.hostId && live && <Button size="sm" variant="outline" onClick={() => run("roomSet", { roomId: id, status: "ended" })}>End</Button>}</Card>
      <TipButton userId={r.hostId} name={r.hostName} />
      {!inside && <Card className="flex flex-col gap-2 border-primary/40 bg-primary/10"><div className="font-semibold">Holders-only room</div><div className="text-sm text-muted-foreground">Hold at least {r.gateMin ?? 1} ${r.gateSymbol} to enter and chat.</div><Button disabled={ebusy} onClick={async () => { setEbusy(true); await run("roomEnter", { roomId: id }); setEbusy(false) }}>{ebusy ? "Checking…" : "Enter"}</Button></Card>}
      {inside && <Card className="flex h-[48svh] flex-col gap-2 overflow-y-auto">
        {!list.length && <div className="m-auto text-sm text-muted-foreground">{live ? "Say hello." : "No messages."}</div>}
        {list.map((m) => <div key={rid(m)} className="flex gap-2 text-sm"><Avatar name={m.authorName} color={m.avatar} size={24} /><div><span className="font-semibold">{m.authorName}</span>{gated && <span className="ml-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{m.authorId === r.hostId ? "Host" : "Holder"}</span>} <span className="text-xs text-muted-foreground">{ago(m.at)}</span><div className="break-words">{m.text}</div></div></div>)}
        <div ref={bottom} />
      </Card>}
      {live && inside && <div className="flex gap-2"><Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && send()} placeholder="Message" maxLength={200} aria-label="Message" /><Button onClick={send} disabled={!text.trim()}>Send</Button></div>}
    </Page>
  )
}

export function Rooms() {
  const { run } = useApp()
  const [open, setOpen] = useState<Room | null>(null)
  const { uid } = useApp()
  const qs = new URLSearchParams(location.search), openId = qs.get("open"), hostMint = qs.get("host")
  const [title, setTitle] = useState(""), [when, setWhen] = useState("")
  const [gate, setGate] = useState(!!hostMint), [gmin, setGmin] = useState("1")
  const { data: myLaunch } = useLive<any[]>(uid ? "launches" : null, { filter: { uid }, limit: 1 })
  const myTok = myLaunch?.[0]
  const { data } = useLive<Room[]>("rooms", { sort: { createdAt: -1 }, limit: 40 })
  useEffect(() => { if (openId && !open) { const f = (data ?? []).find((x) => rid(x) === openId); if (f) setOpen(f) } }, [openId, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = open ? (data ?? []).find((x) => rid(x) === rid(open)) ?? open : null
  if (cur) return <RoomView r={cur} onBack={() => setOpen(null)} />
  const live = (data ?? []).filter((r) => r.status === "live"), soon = (data ?? []).filter((r) => r.status === "scheduled")
  async function create() { const startsAt = when ? Math.floor(new Date(when).getTime() / 1000) : 0; const r = await run<{ roomId: string }>("roomCreate", { title, gate: gate && !!myTok, ...(hostMint ? { gateMint: hostMint } : {}), gateMin: Number(gmin) || 1, ...(startsAt ? { startsAt } : {}) }); if (r.ok) { setTitle(""); setWhen(""); setGate(false) } }
  return (
    <Page title="Live rooms">
      <Card className="flex flex-col gap-2"><div className="font-semibold">Host a room</div><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Room title" maxLength={60} aria-label="Room title" /><label className="text-xs text-muted-foreground">Start later (optional)<Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="mt-1" /></label>{myTok && <label className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm"><input type="checkbox" checked={gate} onChange={(e) => setGate(e.target.checked)} /><span>Holders-only: hold</span><input value={gmin} onChange={(e) => setGmin(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label="Minimum tokens" className="h-8 w-20 rounded-md border bg-background px-2 text-center" /><span className="font-semibold">${myTok.symbol}</span></label>}<Button disabled={title.length < 4} onClick={create}>{when ? "Schedule event" : "Go live now"}</Button></Card>
      <div className="font-semibold">Live now</div>
      {!live.length && <Empty title="No live rooms" />}
      {live.map((r) => <button key={rid(r)} className="text-left" onClick={() => setOpen(r)}><Card className="flex items-center gap-3 hover:bg-secondary/40"><Radio className="size-5 text-pink-400" /><div className="flex-1"><div className="font-semibold">{r.gateMint ? "🔒 " : ""}{r.title}</div><div className="text-sm text-muted-foreground">Hosted by {r.hostName}</div></div></Card></button>)}
      {!!soon.length && <><div className="font-semibold">Upcoming events</div>{soon.map((r) => <button key={rid(r)} className="text-left" onClick={() => setOpen(r)}><Card className="hover:bg-secondary/40"><div className="font-semibold">{r.title}</div><div className="text-sm text-muted-foreground">{r.hostName} · {new Date(r.startsAt * 1000).toLocaleString()}</div></Card></button>)}</>}
    </Page>
  )
}
