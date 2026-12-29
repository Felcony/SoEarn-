import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { ArrowLeft, Check, Clock, Share2, Users } from "lucide-react"
import { toast } from "sonner"
import { Avatar, Card } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { earn } from "@/lib/bounded"
import { useApp } from "@/lib/app"

type Mem = { u: string; n: string; now: boolean; last: boolean; ql: boolean }
type View = { id: string; name: string; owner: string; members: Mem[]; streak: number; nextStreak: number; per: number; unlocked: boolean; claimed: boolean; canClaim: boolean; min: number; max: number }
const money = (n: number) => `$${(n / 1e6).toFixed(2)}`

export function Squad() {
  const { uid, run, refresh } = useApp()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const join = sp.get("join") ?? ""
  const [v, setV] = useState<View | null>(null)
  const [member, setMember] = useState(false)
  const [full, setFull] = useState(false)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!uid) { setLoading(false); return }
    const r = await earn<{ squad: View | null; member: boolean; full: boolean }>("squadStatus", join ? { join } : {})
    if (r.ok) { setV(r.squad); setMember(!!r.member); setFull(!!r.full) }
    setLoading(false)
  }, [uid, join])
  useEffect(() => { void load() }, [load])

  const act = async (action: string, data: Record<string, unknown> = {}, then?: () => void) => {
    setBusy(true)
    const r = await run(action, data)
    setBusy(false)
    if (r.ok) { then?.(); await load(); refresh() }
  }
  const link = v ? `${location.origin}/squad?join=${v.id}` : ""
  const share = async () => {
    try { if (navigator.share) await navigator.share({ title: "Join my SoEarn squad", text: `Join my squad "${v?.name}" on SoEarn and earn a weekly bonus together.`, url: link }); else { await navigator.clipboard.writeText(link); toast.success("Squad link copied") } } catch { /* cancelled */ }
  }
  const activeNow = v ? v.members.filter((m) => m.now).length : 0

  return (
    <div className="px-4 pb-10">
      <div className="flex items-center gap-3 py-3"><button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft /></button><h1 className="font-heading text-2xl font-bold">Squads</h1></div>
      {!uid && <Card className="text-sm">Sign in to create or join a squad.</Card>}
      {uid && loading && <div className="h-40 animate-pulse rounded-2xl bg-secondary" />}

      {uid && !loading && !member && (
        <div className="flex flex-col gap-3">
          {v ? (
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2"><Users className="size-5" /><div className="text-lg font-bold">{v.name}</div></div>
              <div className="text-sm text-muted-foreground">{v.members.length} of {v.max} members: {v.members.map((m) => m.n).join(", ")}</div>
              <Button disabled={busy || full} onClick={() => act("squadJoin", { id: v.id }, () => nav("/squad", { replace: true }))}>{full ? "Squad is full" : "Join this squad"}</Button>
            </Card>
          ) : (
            <Card className="flex flex-col gap-3">
              <div className="text-lg font-bold">Start a squad</div>
              <div className="text-sm text-muted-foreground">Team up with 2 to 4 friends. When every member is active in the same week, everyone gets a USDC bonus. The longer your squad keeps it up, the bigger the bonus.</div>
              <input className="h-11 rounded-xl border bg-background px-3 text-sm" maxLength={24} placeholder="Squad name" value={name} onChange={(e) => setName(e.target.value)} />
              <Button disabled={busy || name.trim().length < 2} onClick={() => act("squadCreate", { name })}>Create squad</Button>
              {join && <div className="text-xs text-muted-foreground">The squad link you opened no longer exists.</div>}
            </Card>
          )}
        </div>
      )}

      {uid && !loading && member && v && (
        <div className="flex flex-col gap-3">
          <Card className="flex flex-col gap-1">
            <div className="flex items-center justify-between"><div className="text-lg font-bold">{v.name}</div><div className="text-xs text-muted-foreground">{v.members.length}/{v.max} members</div></div>
            <div className="text-sm text-muted-foreground">This week: {activeNow} of {v.members.length} active{v.members.length < v.min ? `. Add ${v.min - v.members.length} more to qualify.` : ""}</div>
            <div className="text-sm text-muted-foreground">Next bonus: <b className="text-foreground">{money(v.per)}</b> each{v.streak > 0 ? ` · ${v.streak} week streak` : ""}</div>
          </Card>

          {(v.unlocked || v.canClaim || v.claimed) && (
            <Card className="flex flex-col gap-2 border-emerald-400/40 bg-emerald-400/5">
              <div className="font-semibold">{v.unlocked ? "Last week: everyone was active." : "Last week's bonus"}</div>
              {v.claimed ? <div className="text-sm text-emerald-300">You claimed last week's bonus.</div> : v.canClaim ? <Button disabled={busy} onClick={() => act("squadClaim")}>Claim {money(v.per)}</Button> : <div className="text-sm text-muted-foreground">You joined after last week ended, so you can claim from next week.</div>}
            </Card>
          )}

          <Card className="flex flex-col gap-2">
            <div className="text-sm font-semibold">Members</div>
            {v.members.map((m) => (
              <Link key={m.u} to={`/u/${m.u}`} className="flex items-center gap-3 py-1">
                <Avatar name={m.n} size={40} />
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{m.n}{m.u === v.owner ? " · owner" : ""}</div><div className="text-xs text-muted-foreground">Last week: {m.last ? "active" : "not active"}</div></div>
                <span className={m.now ? "inline-flex items-center gap-1 text-sm font-semibold text-emerald-300" : "inline-flex items-center gap-1 text-sm text-muted-foreground"}>{m.now ? <><Check className="size-4" />Active</> : <><Clock className="size-4" />Pending</>}</span>
              </Link>
            ))}
          </Card>

          <Button variant="outline" onClick={share}><Share2 className="mr-2 size-4" />Invite friends to this squad</Button>
          <div className="text-xs text-muted-foreground">Being active means earning at least one mission point in the week (claim a daily mission). Weeks run Monday to Sunday and you claim the bonus during the following week.</div>
          <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => { if (confirm("Leave this squad?")) void act("squadLeave") }}>Leave squad</Button>
        </div>
      )}
    </div>
  )
}
