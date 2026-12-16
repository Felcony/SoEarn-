import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Page } from "@/components/bits"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

export function Thread({ uid, admin }: { uid: string; admin?: boolean }) {
  const { run } = useApp()
  const { data } = useLive<any[]>(`supportMsgs/${uid}/list`, { sort: { at: 1 }, limit: 200 })
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }) }, [data?.length])
  useEffect(() => { if (admin && data?.length) void run("adminSupportRead", { userId: uid }, { quiet: true }) }, [admin, uid, data?.length]) // eslint-disable-line react-hooks/exhaustive-deps
  async function send() {
    if (!text.trim()) return
    setBusy(true)
    const r: any = await run(admin ? "adminSupportReply" : "supportSend", admin ? { userId: uid, text } : { text })
    setBusy(false)
    if (r?.ok !== false) setText("")
  }
  const mineSide = admin ? "admin" : "user"
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {!data?.length && <div className="rounded-2xl bg-secondary/60 p-4 text-sm text-muted-foreground">{admin ? "No messages yet." : "Need to close a task, get a refund or report a problem? Write it here and support will reply in this chat."}</div>}
        {(data ?? []).map((m) => (
          <div key={rid(m)} className={`flex ${m.from === mineSide ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm ${m.from === mineSide ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>
              <div className="whitespace-pre-wrap break-words">{m.text}</div>
              <div className="mt-1 text-[10px] opacity-70">{m.from === "admin" && !admin ? "Support · " : ""}{ago(m.at)}</div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex items-end gap-2">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} placeholder={admin ? "Reply" : "Write to support"} aria-label="Message" />
        <Button disabled={busy || !text.trim()} onClick={send}>Send</Button>
      </div>
    </div>
  )
}

export function Support() {
  const { uid } = useApp()
  return (
    <Page title="Support">
      {uid ? <Thread uid={uid} /> : <div className="text-sm text-muted-foreground">Sign in to contact support.</div>}
    </Page>
  )
}
