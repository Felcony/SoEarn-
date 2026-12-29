import { useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router"
import { ArrowLeft, Ban, Flag, Send } from "lucide-react"
import { Avatar } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

/** All chats, newest first. */
export function Inbox() {
  const nav = useNavigate()
  const { uid } = useApp()
  const { data, loading } = useLive<any[]>(uid ? `dmInbox/${uid}/list` : null, { sort: { at: -1 }, limit: 50 })
  const rows = [...(data ?? [])].sort((a, b) => b.at - a.at)
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="flex items-center gap-4 px-4 pb-3 pt-4">
        <button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft className="size-6" /></button>
        <h1 className="flex-1 font-heading text-xl font-bold">Messages</h1>
      </div>
      {!rows.length && !loading && <div className="px-6 py-16 text-center text-sm text-muted-foreground">No messages yet. Open a profile and tap Message. You can message people who follow you back, or anyone once you are verified.</div>}
      {rows.map((r) => (
        <button key={rid(r)} onClick={() => nav(`/messages/${rid(r)}`)} className="flex w-full items-center gap-3 border-b px-4 py-3 text-left">
          <Avatar name={r.name ?? "?"} size={44} />
          <div className="min-w-0 flex-1">
            <div className={cn("truncate text-sm", r.unread ? "font-bold" : "font-semibold")}>{r.name}</div>
            <div className={cn("truncate text-sm", r.unread ? "text-foreground" : "text-muted-foreground")}>{r.mine ? "You: " : ""}{r.last}</div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">{ago(r.at)}{!!r.unread && <span className="rounded-full bg-primary px-2 py-0.5 font-bold text-primary-foreground">{r.unread}</span>}</div>
        </button>
      ))}
    </div>
  )
}

/** One chat. Messages are loaded when it opens, not on a timer. */
export function Thread() {
  const nav = useNavigate()
  const { id = "" } = useParams()
  const { uid, run } = useApp()
  const { data: inbox } = useLive<any[]>(uid ? `dmInbox/${uid}/list` : null, { limit: 50 })
  const { data } = useLive<any[]>(uid && id ? `dmMsgs/${uid}/with/${id}/list` : null, { sort: { at: -1 }, limit: 60 })
  const { data: blocks } = useLive<any[]>(uid ? `dmBlocks/${uid}/list` : null, { limit: 200 })
  const { data: prof } = useLive<any>(id ? `users/${id}` : null)
  const name = (inbox ?? []).find((r) => rid(r) === id)?.name ?? prof?.username ?? "Chat"
  const unread = (inbox ?? []).find((r) => rid(r) === id)?.unread ?? 0
  const blocked = (blocks ?? []).some((b) => rid(b) === id)
  const msgs = [...(data ?? [])].sort((a, b) => a.at - b.at)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { if (unread > 0) void run("dmRead", { userId: id }, { quiet: true }) }, [unread, id])
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }) }, [msgs.length])
  async function send() {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    const r = await run("dmSend", { to: id, text: t })
    setBusy(false)
    if (r.ok) setText("")
  }
  return (
    <div className="fixed inset-0 z-50 bg-background"><div className="mx-auto flex h-full w-full max-w-2xl flex-col">
      <div className="flex items-center gap-3 border-b px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft className="size-6" /></button>
        <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => nav(`/u/${id}`)}><Avatar name={name} size={34} /><span className="truncate font-semibold">{name}</span></button>
        <button aria-label="Report" onClick={() => run("dmReport", { userId: id })}><Flag className="size-5 text-muted-foreground" /></button>
        <button aria-label={blocked ? "Unblock" : "Block"} onClick={() => run("dmBlock", { userId: id })}><Ban className={cn("size-5", blocked ? "text-destructive" : "text-muted-foreground")} /></button>
      </div>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-3">
        {!msgs.length && <div className="py-10 text-center text-sm text-muted-foreground">Say hello. Links and wallet addresses are not allowed in messages.</div>}
        {msgs.map((m) => (
          <div key={rid(m)} className={cn("max-w-[80%] break-words rounded-2xl px-3 py-2 text-sm", m.from === uid ? "ml-auto bg-primary text-primary-foreground" : "bg-secondary")}>{m.text}</div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex items-center gap-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Input value={text} maxLength={500} placeholder={blocked ? "You blocked this person" : "Message"} disabled={blocked} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void send() }} aria-label="Message" />
        <Button size="icon" disabled={busy || blocked || !text.trim()} onClick={send} aria-label="Send"><Send /></Button>
      </div>
    </div></div>
  )
}
