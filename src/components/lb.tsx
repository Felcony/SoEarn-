import { Link } from "react-router"
import { Award, Trophy, Medal } from "lucide-react"
import { Avatar, Tick, UsdcLogo } from "@/components/bits"
import { rid } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

/** Avatar from the row when it carries one, otherwise looked up from the user's profile. */
export function RowAvatar({ r, size }: { r: any; size: number }) {
  const { data: u } = useLive<any>(r.avatar === undefined ? `users/${rid(r)}` : null)
  return <Avatar name={r.username} color={r.avatar ?? u?.avatar} size={size} />
}

export function Podium({ rows, fmt, sub }: { rows: any[]; fmt: (r: any) => string; sub: (r: any) => string }) {
  const order = [rows[1], rows[0], rows[2]]
  const Ic = [Award, Trophy, Medal]
  return (
    <div className="grid grid-cols-3 items-end gap-1 py-4">
      {order.map((r, i) => r ? (
        <Link key={rid(r)} to={`/u/${rid(r)}`} className={cn("flex flex-col items-center gap-1 rounded-2xl px-1 py-4 text-center", i === 1 && "bg-amber-500/10 pb-6")}>
          {(() => { const I = Ic[i]; return <I className={cn("size-6", i === 1 ? "text-amber-400" : "text-muted-foreground")} /> })()}
          <div className={cn("rounded-full p-0.5", i === 1 ? "bg-amber-400" : "bg-muted-foreground/40")}><RowAvatar r={r} size={i === 1 ? 84 : 64} /></div>
          <div className="w-full truncate text-sm font-semibold">{r.username}</div>
          <div className="flex min-h-5 flex-wrap items-center justify-center gap-1"><Tick id={rid(r)} size={14} /></div>
          <div className={cn("text-sm font-bold", i === 1 && "text-amber-400")}>{fmt(r)}</div>
          <div className="text-xs text-muted-foreground">{sub(r)}</div>
        </Link>
      ) : <div key={i} />)}
    </div>
  )
}

export function LbRows({ rows, from = 3, fmt, sub, mineId }: { rows: any[]; from?: number; fmt: (r: any) => string; sub: (r: any) => string; mineId?: string }) {
  return (
    <>
      {rows.slice(from).map((r, i) => (
        <Link key={rid(r)} to={`/u/${rid(r)}`} className={cn("flex items-center gap-3 py-4", mineId && rid(r) === mineId && "rounded-2xl bg-emerald-500/10 px-2")}>
          <span className="w-6 text-center font-bold text-muted-foreground">{i + from + 1}</span>
          <RowAvatar r={r} size={48} />
          <div className="min-w-0 flex-1"><div className="flex min-w-0 items-center gap-1.5"><span className="truncate font-semibold">{r.username}</span><span className="flex shrink-0 items-center gap-1"><Tick id={rid(r)} size={16} /></span></div><div className="text-xs text-muted-foreground">{sub(r)}</div></div>
          <span className="inline-flex items-center gap-1 font-bold tabular-nums">{(() => { const f = String(fmt(r)); return f.endsWith(" USDC") ? <>{f.slice(0, -5)}<UsdcLogo size={14} />USDC</> : f })()}</span>
        </Link>
      ))}
    </>
  )
}
