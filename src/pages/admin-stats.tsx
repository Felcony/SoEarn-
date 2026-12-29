import { useEffect, useMemo, useState } from "react"
import { Card, Stat } from "@/components/bits"
import { useLive } from "@/hooks/use-live"
import { rid, useApp } from "@/lib/app"
import { countryName, flag, guessCountry } from "@/lib/countries"

const DAYS = 14
const day = (t: number) => Math.floor(t / 86400)
const parse = (v: unknown) => { const m: Record<string, number> = {}; for (const x of String(v ?? "").split(",")) { const [k, n] = x.split(":"); if (k) m[k] = Number(n) || 0 } return m }
const label = (d: number) => new Date(d * 86400000).toLocaleDateString(undefined, { month: "short", day: "numeric" })
const NAMES: Record<string, string> = { "": "Feed", feed: "Feed", tasks: "Tasks", earn: "Earn", clean: "Clean", wallet: "Wallet", rewards: "Rewards", notifications: "Notifications", surveys: "Surveys", battles: "Battles", gigs: "Gigs", rooms: "Rooms", analytics: "Analytics", u: "Profiles", admin: "Admin" }

function Day({ d, onRows }: { d: number; onRows: (d: number, rows: any[] | undefined) => void }) {
  const { data } = useLive<any[]>(`activity/${d}/by`, { limit: 1000 })
  useEffect(() => { onRows(d, data) }, [d, data]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]))
  if (!rows.length) return <div className="text-sm text-muted-foreground">No data yet.</div>
  return <div className="flex flex-col gap-1.5">{rows.map(([k, n]) => <div key={k} className="flex items-center gap-2 text-sm"><span className="w-28 shrink-0 truncate">{k}</span><div className="h-2.5 flex-1 rounded-full bg-secondary"><div className="h-2.5 rounded-full bg-primary" style={{ width: `${(n / max) * 100}%` }} /></div><span className="w-10 text-right tabular-nums text-muted-foreground">{n}</span></div>)}</div>
}

export function UsageDashboard() {
  const today = day(Date.now() / 1000)
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => today - (DAYS - 1 - i)), [today])
  const [byDay, setByDay] = useState<Record<number, any[] | undefined>>({})
  const [range, setRange] = useState<"1" | "7" | "14">("7")
  const { run } = useApp()
  const [users, setUsers] = useState<{ id: string; joinedAt: number }[] | undefined>()
  useEffect(() => { void (async () => { const r: any = await run("adminJoined", {}, { quiet: true } as any); if (r && r.ok !== false && r.ids) setUsers(r.ids.map((id: string, i: number) => ({ id, joinedAt: r.joined[i] }))) })() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const setRows = (d: number, rows: any[] | undefined) => setByDay((p) => (p[d] === rows ? p : { ...p, [d]: rows }))
  const joined = new Map<string, number>((users ?? []).map((u) => [u.id, u.joinedAt ?? 0]))
  const series = days.map((d) => {
    const rows = byDay[d] ?? []
    const returning = rows.filter((r) => (joined.get(rid(r)) ?? 0) < d * 86400).length
    return { d, dau: rows.length, returning, fresh: rows.length - returning }
  })
  const n = Number(range)
  const win = days.slice(-n)
  const pages: Record<string, number> = {}, acts: Record<string, number> = {}
  const uniq = new Set<string>()
  for (const d of win) for (const r of byDay[d] ?? []) {
    uniq.add(rid(r))
    for (const [k, v] of Object.entries(parse(r.pages))) pages[NAMES[k] ?? k] = (pages[NAMES[k] ?? k] ?? 0) + v
    for (const [k, v] of Object.entries(parse(r.acts))) acts[k] = (acts[k] ?? 0) + v
  }
  const top = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10)
  const t = series[series.length - 1], y = series[series.length - 2]
  const maxDau = Math.max(1, ...series.map((s) => s.dau))
  const wau = new Set(days.slice(-7).flatMap((d) => (byDay[d] ?? []).map((r) => rid(r)))).size
  const totalUsers = users?.length ?? 0
  const newToday = (users ?? []).filter((u) => day(u.joinedAt ?? 0) === today).length
  return (
    <Card className="flex flex-col gap-3">
      {days.map((d) => <Day key={d} d={d} onRows={setRows} />)}
      <div className="font-semibold">Usage</div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Total users" value={totalUsers} sub={`${newToday} new today`} />
        <Stat label="Active today (DAU)" value={t.dau} sub={y ? `${y.dau} yesterday` : ""} />
        <Stat label="Returning today" value={t.returning} sub={`${t.fresh} joined today`} />
        <Stat label="Active, 7 days" value={wau} sub={totalUsers ? `${Math.round((wau / totalUsers) * 100)}% of users` : ""} />
      </div>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Daily active users, last {DAYS} days</div>
      <Bars rows={[...series].reverse().map((x) => [label(x.d), x.dau] as [string, number])} />      <div className="flex gap-2">{(["1", "7", "14"] as const).map((r) => <button key={r} onClick={() => setRange(r)} className={`rounded-full px-3 py-1 text-xs font-semibold ${range === r ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{r === "1" ? "Today" : `${r} days`}</button>)}</div>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Most opened pages ({uniq.size} users)</div>
      <Bars rows={top(pages)} />
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Most used actions</div>
      <Bars rows={top(acts)} />
      <div className="text-xs text-muted-foreground">Tracking starts from today, so earlier days read zero. A person counts as active once the app is open and they touch it. Returning means they joined before that day.</div>
          <GeoStats />
    </Card>
  )
}

function GeoStats() {
  const { run } = useApp()
  const [g, setG] = useState<{ country: string; tz: string }[] | undefined>()
  useEffect(() => { void (async () => { const r: any = await run("adminGeo", {}, { quiet: true } as any); if (r && r.ok !== false && r.ids) setG(r.ids.map((_: string, i: number) => ({ country: r.country[i], tz: r.tz[i] }))) })() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return <div className="text-sm text-muted-foreground">Loading countries…</div>
  const picked = new Map<string, number>(), guessed = new Map<string, number>()
  let mismatch = 0, both = 0, none = 0
  for (const u of g) {
    const gc = guessCountry(u.tz)
    if (u.country) picked.set(u.country, (picked.get(u.country) ?? 0) + 1)
    if (gc) guessed.set(gc, (guessed.get(gc) ?? 0) + 1)
    if (u.country && gc) { both++; if (u.country !== gc) mismatch++ }
    if (!u.country && !gc) none++
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])
  const List = ({ rows }: { rows: [string, number][] }) => <div className="flex max-h-[28rem] flex-col gap-1 overflow-y-auto pr-1 text-sm">{rows.length === 0 && <span className="text-muted-foreground">No data yet</span>}{rows.map(([c, n]) => <div key={c} className="flex justify-between"><span>{flag(c)} {countryName(c)}</span><b>{n}</b></div>)}</div>
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="font-semibold">Signups by country</div>
      <div className="text-xs text-muted-foreground">{g.length - none} of {g.length} users have a country or a timezone on file. {mismatch} of {both} users who have both picked a country that differs from their phone timezone.</div>
      <div className="text-xs text-muted-foreground">{picked.size} countries picked, {guessed.size} by timezone. Scroll each list for all of them.</div>
      <div className="grid grid-cols-2 gap-4">
        <div><div className="mb-1 text-xs font-medium text-muted-foreground">Picked by user</div><List rows={top(picked)} /></div>
        <div><div className="mb-1 text-xs font-medium text-muted-foreground">Phone timezone guess</div><List rows={top(guessed)} /></div>
      </div>
    </div>
  )
}
