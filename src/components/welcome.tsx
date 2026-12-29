import { useState } from "react"
import { Link } from "react-router"
import { Check, ChevronRight, Coins, Sparkles, Wallet, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

const SLIDES = [
  { Icon: Coins, title: "Earn on Solana", body: "Do paid tasks, post and comment, answer surveys, sell small services and join creator duels. Everything is paid in USDC." },
  { Icon: Wallet, title: "How money moves", body: "New earnings are held for a short time, then move to your available balance. From there you can use them for your own tasks or withdraw to your Solana address." },
  { Icon: Sparkles, title: "Level up", body: "Posting, commenting, checking in and finishing tasks earn XP. XP raises your level. It isn't money, but it shows you're active." },
]
const key = (uid: string) => `soearn_welcome_${uid}`

/** Three short screens, shown once to a new person. */
export function Welcome() {
  const { uid } = useApp()
  const [i, setI] = useState(0)
  const [open, setOpen] = useState(() => { try { return !!uid && !localStorage.getItem(key(uid)) } catch { return false } })
  if (!open || !uid) return null
  const close = () => { try { localStorage.setItem(key(uid), "1") } catch { /* ignore */ } setOpen(false) }
  const s = SLIDES[i], last = i === SLIDES.length - 1
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]" role="dialog" aria-label="Welcome">
      <div className="flex justify-end"><button className="rounded-full p-2 text-sm text-muted-foreground" onClick={close} aria-label="Skip">Skip</button></div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 text-center">
        <div className="flex size-24 items-center justify-center rounded-3xl bg-primary/15 text-primary"><s.Icon className="size-12" /></div>
        <h1 className="font-heading text-3xl font-bold">{s.title}</h1>
        <p className="text-base text-muted-foreground">{s.body}</p>
        <div className="flex gap-2">{SLIDES.map((_, n) => <span key={n} className={cn("h-2 rounded-full transition-all", n === i ? "w-6 bg-primary" : "w-2 bg-secondary")} />)}</div>
      </div>
      <div className="mx-auto w-full max-w-md"><Button size="lg" className="w-full" onClick={() => (last ? close() : setI(i + 1))}>{last ? "Get started" : "Next"}</Button></div>
    </div>
  )
}

const dkey = (uid: string) => `soearn_checklist_off_${uid}`

/** First steps for a new person on the feed; goes away once done or dismissed. */
export function Checklist() {
  const { uid, profile } = useApp()
  const { data: ci } = useLive<{ total?: number }>(uid ? `checkins/${uid}` : null)
  const { data: works } = useLive<any[]>(uid ? `works/${uid}/list` : null, { limit: 20 })
  const [off, setOff] = useState(() => { try { return !!uid && !!localStorage.getItem(dkey(uid)) } catch { return false } })
  if (!uid || !profile || off) return null
  const steps = [
    { done: !!profile.avatar?.startsWith("data:"), label: "Add a profile picture", to: "" },
    { done: (profile.posts ?? 0) > 0, label: "Write your first post", to: "" },
    { done: (works ?? []).length > 0, label: "Join a paid task", to: "/tasks" },
    { done: (ci?.total ?? 0) > 0, label: "Check in on Earn", to: "/earn" },
  ]
  const n = steps.filter((x) => x.done).length
  if (n === steps.length) return null
  const dismiss = () => { try { localStorage.setItem(dkey(uid), "1") } catch { /* ignore */ } setOff(true) }
  return (
    <div className="my-3 rounded-2xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between"><div className="font-semibold">Get started · {n}/{steps.length}</div><button aria-label="Dismiss" onClick={dismiss} className="rounded-full p-1 text-muted-foreground"><X className="size-4" /></button></div>
      <div className="mb-3 h-1.5 rounded-full bg-secondary"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      <div className="flex flex-col gap-1.5">
        {steps.map((x) => {
          const row = <><span className={cn("flex size-5 items-center justify-center rounded-full border", x.done && "border-primary bg-primary text-primary-foreground")}>{x.done && <Check className="size-3" />}</span><span className={cn("flex-1 text-sm", x.done && "text-muted-foreground line-through")}>{x.label}</span>{!x.done && x.to && <ChevronRight className="size-4 text-muted-foreground" />}</>
          return !x.done && x.to ? <Link key={x.label} to={x.to} className="flex items-center gap-3 py-1">{row}</Link> : <div key={x.label} className="flex items-center gap-3 py-1">{row}</div>
        })}
      </div>
      <div className="mt-2 text-xs text-muted-foreground"><Link to="/guide" className="underline">How SoEarn works</Link></div>
    </div>
  )
}
