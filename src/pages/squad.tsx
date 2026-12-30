import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { ArrowLeft, Check, Clock, Share2, Users } from "lucide-react"
import { toast } from "sonner"
import { Avatar, Card } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { earn } from "@/lib/bounded"
import { rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { resizeImage } from "@/lib/upload"

type Mem = { u: string; n: string; items: Record<string, boolean>; done: number; last: boolean; ql: boolean }
type View = { id: string; name: string; owner: string; members: Mem[]; streak: number; nextStreak: number; per: number; unlocked: boolean; claimed: boolean; canClaim: boolean; min: number; max: number; full: boolean; allDone: number; daysLeft: number; pic: string; goals: { id: string; label: string; rw: number }[]; items: { id: string; label: string; rw: number }[] }
const DEF = ["checkin", "task", "mission"]
const ITEMS = [{ id: "checkin", label: "Daily check-in on 5 days", rw: 50000 }, { id: "task", label: "Complete 1 task", rw: 60000 }, { id: "faucet", label: "Activate the SKR faucet 3 times", rw: 50000 }, { id: "emos", label: "Open 1 EMOS IOU pack", rw: 150000 }, { id: "mission", label: "Earn weekly mission points", rw: 30000 }]
const toPic = async (f: File) => { const small = await resizeImage(f, 96); return await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error("Could not read that image.")); r.readAsDataURL(small) }) }
function Picker({ sel, set, rw }: { sel: string[]; set: (v: string[]) => void; rw?: Record<string, number> }) {
  const price = (id: string, d: number) => `$${(((rw?.[id]) ?? d) / 1e6).toFixed(2)}`
  const total = ITEMS.filter((i) => sel.includes(i.id)).reduce((a, i) => a + (rw?.[i.id] ?? i.rw), 0)
  return <div className="flex flex-col gap-2">{ITEMS.map((i) => { const on = sel.includes(i.id); return <button key={i.id} type="button" onClick={() => set(on ? sel.filter((x) => x !== i.id) : [...sel, i.id])} className={`flex items-center gap-3 rounded-xl border p-3 text-left text-sm ${on ? "border-primary bg-primary/10" : ""}`}><span className={`flex size-5 items-center justify-center rounded-md border ${on ? "bg-primary text-primary-foreground" : ""}`}>{on && <Check className="size-3.5" />}</span><span className="flex-1">{i.label}</span><span className="text-xs font-semibold text-emerald-300">{price(i.id, i.rw)}</span></button> })}<div className="text-xs text-muted-foreground">Pick at least 1. Each goal pays its own reward. Reward per member: <b className="text-foreground">${(total / 1e6).toFixed(2)}</b></div></div>
}
const Pic = ({ src, size = 40 }: { src?: string; size?: number }) => src ? <img src={src} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} /> : <div className="flex shrink-0 items-center justify-center rounded-full bg-secondary" style={{ width: size, height: size }}><Users className="size-1/2" /></div>
const money = (n: number) => `$${(n / 1e6).toFixed(2)}`

export function Squad() {
  const { uid, run, refresh, cfg } = useApp()
  const c: any = cfg ?? {}
  const cfgRw = { checkin: c.sqRwCheckin, task: c.sqRwTask, faucet: c.sqRwFaucet, emos: c.sqRwEmos, mission: c.sqRwMission } as Record<string, number>
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const join = sp.get("join") ?? ""
  const [v, setV] = useState<View | null>(null)
  const [member, setMember] = useState(false)
  const [full, setFull] = useState(false)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [pic, setPic] = useState("")
  const [sel, setSel] = useState<string[]>(DEF)
  const [edit, setEdit] = useState(false)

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
  const { data: all } = useLive<any[]>(uid && !member ? "squads" : null, { sort: { at: -1 }, limit: 40 })
  const open = (all ?? []).map((r) => { let m: any[] = []; try { m = JSON.parse(r.members ?? "[]") } catch { m = [] } return { id: rid(r), name: r.name, n: m.length, names: m.map((x) => x.n).slice(0, 3).join(", "), streak: r.streak ?? 0, pic: r.pic ?? "" } }).filter((r) => r.n > 0 && r.n < 5).sort((a, b) => b.streak - a.streak || b.n - a.n)
  const onPic = async (e: React.ChangeEvent<HTMLInputElement>, then?: (p: string) => void) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { const p = await toPic(f); if (then) then(p); else setPic(p) } catch (x) { toast.error((x as Error).message) } }

  return (
    <div className="px-4 pb-10">
      <div className="flex items-center gap-3 py-3"><button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft /></button><h1 className="font-heading text-2xl font-bold">Squads</h1></div>
      {!uid && <Card className="text-sm">Sign in to create or join a squad.</Card>}
      {uid && loading && <div className="h-40 animate-pulse rounded-2xl bg-secondary" />}

      {uid && !loading && !member && (
        <div className="flex flex-col gap-3">
          {v ? (
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-3"><Pic src={v.pic} /><div className="text-lg font-bold">{v.name}</div></div>
              <div className="text-sm font-semibold">Weekly goals</div>
              <ul className="list-disc pl-5 text-sm text-muted-foreground">{v.goals.map((g) => <li key={g.id}>{g.label} · {money(g.rw)}</li>)}</ul>
              <div className="text-sm text-muted-foreground">{v.members.length} of {v.max} members: {v.members.map((m) => m.n).join(", ")}</div>
              <Button disabled={busy || full} onClick={() => act("squadJoin", { id: v.id }, () => nav("/squad", { replace: true }))}>{full ? "Squad is full" : "Join this squad"}</Button>
            </Card>
          ) : (
            <Card className="flex flex-col gap-3">
              <div className="text-lg font-bold">Start a squad</div>
              <div className="text-sm text-muted-foreground">Team up with 4 friends. Choose your weekly goals. Once all 5 spots are filled the goals start. If all 5 of you finish every goal, everyone gets a USDC bonus. Keep the streak going and the bonus grows.</div>
              <label className="flex items-center gap-3"><Pic src={pic} size={56} /><span className="text-sm font-semibold text-primary">{pic ? "Change picture" : "Add a squad picture"}</span><input type="file" accept="image/*" className="hidden" onChange={(e) => void onPic(e)} /></label>
              <input className="h-11 rounded-xl border bg-background px-3 text-sm" maxLength={24} placeholder="Squad name" value={name} onChange={(e) => setName(e.target.value)} />
              <div className="text-sm font-semibold">Weekly goals</div>
              <Picker sel={sel} set={setSel} rw={cfgRw} />
              <Button disabled={busy || name.trim().length < 2 || sel.length < 1} onClick={() => act("squadCreate", { name, pic, goals: sel.join(",") })}>Create squad</Button>
              {join && <div className="text-xs text-muted-foreground">The squad link you opened no longer exists.</div>}
            </Card>
          )}
          {!v && (
            <div className="flex flex-col gap-2">
              <div className="px-1 text-sm font-semibold">Open squads you can join</div>
              {open.length === 0 ? <div className="rounded-2xl border p-4 text-center text-sm text-muted-foreground">No open squads yet. Start the first one.</div> : open.map((q) => (
                <div key={q.id} className="flex items-center gap-3 rounded-2xl border p-3">
                  <Pic src={q.pic} />
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{q.name}</div><div className="truncate text-xs text-muted-foreground">{q.n} of 5 · {q.names}{q.streak > 0 ? ` · ${q.streak} week streak` : ""}</div></div>
                  <Button size="sm" className="shrink-0 rounded-full" disabled={busy} onClick={() => act("squadJoin", { id: q.id })}>Join</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {uid && !loading && member && v && (
        <div className="flex flex-col gap-3">
          <Card className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              {v.owner === uid ? <label className="cursor-pointer"><Pic src={v.pic} size={48} /><input type="file" accept="image/*" className="hidden" onChange={(e) => void onPic(e, (p) => void act("squadSetup", { pic: p }))} /></label> : <Pic src={v.pic} size={48} />}
              <div className="min-w-0 flex-1"><div className="truncate text-lg font-bold">{v.name}</div><div className="text-xs text-muted-foreground">{v.members.length}/{v.max} members</div></div>
            </div>
            <div className="flex gap-1">{Array.from({ length: v.max }).map((_, i) => <div key={i} className={`h-2 flex-1 rounded-full ${i < v.members.length ? "bg-primary" : "bg-secondary"}`} />)}</div>
            {!v.full ? (
              <div className="text-sm text-muted-foreground">Your weekly goals start when the squad is full. Add {v.max - v.members.length} more {v.max - v.members.length === 1 ? "member" : "members"} to begin.</div>
            ) : (
              <div className="text-sm text-muted-foreground">{v.allDone} of 5 finished everything this week · {v.daysLeft} {v.daysLeft === 1 ? "day" : "days"} left. All 5 must finish to win.</div>
            )}
            <div className="text-sm text-muted-foreground">Reward: <b className="text-foreground">{money(v.per)}</b> each{v.streak > 0 ? ` · ${v.streak} week streak` : ""}</div>
          </Card>

          <Card className="flex flex-col gap-2">
            <div className="flex items-center justify-between"><div className="text-sm font-semibold">Weekly goals</div>{v.owner === uid && !v.full && !edit && <button className="text-xs font-semibold text-primary" onClick={() => { setSel(v.goals.map((g) => g.id)); setEdit(true) }}>Change</button>}</div>
            {edit ? (
              <>
                <Picker sel={sel} set={setSel} rw={v ? Object.fromEntries(v.items.map((i) => [i.id, i.rw])) : undefined} />
                <div className="flex gap-2"><Button className="flex-1" disabled={busy || sel.length < 1} onClick={() => act("squadSetup", { goals: sel.join(",") }, () => setEdit(false))}>Save goals</Button><Button variant="outline" onClick={() => setEdit(false)}>Cancel</Button></div>
              </>
            ) : (
              <>
                <ul className="list-disc pl-5 text-sm">{v.goals.map((g) => <li key={g.id}>{g.label} · <b>{money(g.rw)}</b></li>)}</ul>
                {v.owner === uid && v.full && <div className="text-xs text-muted-foreground">Goals are locked because the squad is full.</div>}
              </>
            )}
          </Card>

          {(v.unlocked || v.canClaim || v.claimed) && (
            <Card className="flex flex-col gap-2 border-emerald-400/40 bg-emerald-400/5">
              <div className="font-semibold">{v.unlocked ? "Last week: everyone finished." : "Last week's bonus"}</div>
              {v.claimed ? <div className="text-sm text-emerald-300">You claimed last week's bonus.</div> : v.canClaim ? <Button disabled={busy} onClick={() => act("squadClaim")}>Claim {money(v.per)}</Button> : <div className="text-sm text-muted-foreground">You joined after last week ended, so you can claim from next week.</div>}
            </Card>
          )}

          <Card className="flex flex-col gap-2">
            <div className="text-sm font-semibold">Members</div>
            {v.members.map((m) => (
              <Link key={m.u} to={`/u/${m.u}`} className="flex items-center gap-3 py-1">
                <Avatar name={m.n} size={40} />
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{m.n}{m.u === v.owner ? " · owner" : ""}</div><div className="text-xs leading-5 text-muted-foreground">{v.goals.map((g) => (m.items[g.id] ? "✓ " : "○ ") + g.label.replace("Daily check-in on 5 days", "Check-in").replace("Complete 1 task", "Task").replace("Activate the SKR faucet 3 times", "Faucet").replace("Open 1 EMOS IOU pack", "EMOS").replace("Earn weekly mission points", "Missions")).join("  ")}</div></div>
                <span className={m.done === v.goals.length ? "inline-flex items-center gap-1 text-sm font-semibold text-emerald-300" : "text-sm text-muted-foreground"}>{m.done === v.goals.length ? <><Check className="size-4" />Done</> : `${m.done}/${v.goals.length}`}</span>
              </Link>
            ))}
          </Card>

          <Button variant="outline" onClick={share}><Share2 className="mr-2 size-4" />Invite friends to this squad</Button>
          <div className="text-xs text-muted-foreground">To win, all 5 members must finish every goal in the week. Weeks run Monday to Sunday and you claim the bonus during the following week.</div>
          <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => { if (confirm("Leave this squad?")) void act("squadLeave") }}>Leave squad</Button>
        </div>
      )}
    </div>
  )
}
