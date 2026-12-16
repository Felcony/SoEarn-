import { useState } from "react"
import { useNavigate } from "react-router"
import { ArrowLeft, Heart, MessageCircle, UserPlus, Gift, Wallet, ListChecks, Bell, Coins } from "lucide-react"
import { Avatar } from "@/components/bits"
import { boot } from "@/lib/bounded"
import { ago, rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

const SOCIAL = ["like", "comment", "follow", "tip", "referral"]
const ICON: Record<string, { I: typeof Bell; c: string }> = {
  like: { I: Heart, c: "bg-red-500 text-white" },
  comment: { I: MessageCircle, c: "bg-secondary text-foreground" },
  follow: { I: UserPlus, c: "bg-foreground text-background" },
  tip: { I: Coins, c: "bg-primary text-primary-foreground" },
  referral: { I: Gift, c: "bg-violet-500 text-white" },
  deposit: { I: Wallet, c: "bg-primary text-primary-foreground" },
  withdraw: { I: Wallet, c: "bg-secondary text-foreground" },
  task: { I: ListChecks, c: "bg-secondary text-foreground" },
}

export function Notifications() {
  const nav = useNavigate()
  const { uid, profile } = useApp()
  const [tab, setTab] = useState<"you" | "system">("you")
  const { data } = useLive<any[]>(uid ? `notifications/${uid}/items` : null, { sort: { at: -1 }, limit: 80 })
  const rows = (data ?? []).filter((n) => (SOCIAL.includes(n.kind) ? "you" : "system") === tab)
  const unread = (data ?? []).filter((x) => !x.read)
  async function readAll() {
    const sdk = await boot()
    for (const n of unread) await sdk.set(`notifications/${uid}/items/${rid(n)}`, { kind: n.kind, text: n.text, at: n.at, read: true, link: n.link ?? "" }).catch(() => {})
  }
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="flex items-center gap-4 px-4 pb-3 pt-4">
        <button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft className="size-6" /></button>
        <h1 className="flex-1 font-heading text-xl font-bold">Notifications</h1>
        {!!unread.length && <button className="text-sm text-primary" onClick={readAll}>Mark all read</button>}
      </div>
      <div data-tabs className="grid grid-cols-2 border-b">
        {(["you", "system"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={cn("relative py-3 text-center text-sm font-semibold capitalize", tab === t ? "text-foreground" : "text-muted-foreground")}>{t === "you" ? "You" : "System"}{tab === t && <span className="absolute inset-x-1/4 bottom-0 h-0.5 rounded bg-foreground" />}</button>)}
      </div>
      {!rows.length && <div className="py-16 text-center text-sm text-muted-foreground">Nothing yet.</div>}
      {rows.map((n) => {
        const { I, c } = ICON[n.kind] ?? { I: Bell, c: "bg-secondary text-foreground" }
        return (
          <div key={rid(n)} className="flex items-center gap-3 border-b px-4 py-4">
            <div className="relative shrink-0">
              {SOCIAL.includes(n.kind) ? <Avatar name={profile?.username ?? "?"} color={profile?.avatar} size={48} /> : <div className="size-12 rounded-full bg-secondary" />}
              <span className={cn("absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full border-2 border-background", c)}><I className="size-3.5" /></span>
            </div>
            <div className="min-w-0 flex-1"><div className={cn("text-sm", !n.read && "font-semibold")}>{n.text}</div><div className="text-xs text-muted-foreground">{ago(n.at)}</div></div>
            {!n.read && <span className="size-2.5 rounded-full bg-primary" />}
          </div>
        )
      })}
    </div>
  )
}
