import { useState } from "react"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, Card, badgeOf } from "@/components/bits"
import { rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"


/** Own-profile panel: accept or decline an invitation, leave an organization, or (gold) manage your affiliates. */
export function AffiliatePanel() {
  const { uid, profile, run } = useApp()
  const me: any = profile
  const gold = badgeOf(me) === "gold"
  const { data: inv } = useLive<any>(me?.affInv ? `users/${me.affInv}` : null)
  const { data: org } = useLive<any>(me?.affOf ? `users/${me.affOf}` : null)
  const { data: mine } = useLive<any[]>(gold && uid ? "users" : null, { filter: { affOf: uid }, limit: 60 })
  const { data: pend } = useLive<any[]>(gold && uid ? "users" : null, { filter: { affInv: uid }, limit: 60 })
  const [name, setName] = useState("")
  const { data: ver } = useLive<any[]>(gold ? "users" : null, { filter: { verified: true }, limit: 500 })
  const [busy, setBusy] = useState(false)
  if (!me) return null
  const [arm, setArm] = useState("")
  const twice = (k: string, fn: () => void) => () => { if (arm === k) { setArm(""); fn() } else { setArm(k); setTimeout(() => setArm((x) => (x === k ? "" : x)), 4000) } }
  const act = async (a: string, d: Record<string, unknown> = {}) => { setBusy(true); try { return await run(a, d) } finally { setBusy(false) } }
  const rows = mine ?? []
  const waiting = pend ?? []
  const q = name.trim().toLowerCase()
  const taken = new Set([...rows, ...waiting].map((r) => rid(r)))
  const matches = q ? (ver ?? []).filter((r) => rid(r) !== uid && !r.affOf && !r.affInv && !taken.has(rid(r)) && String(r.username ?? "").toLowerCase().includes(q)).sort((x, y) => String(x.username).toLowerCase().indexOf(q) - String(y.username).toLowerCase().indexOf(q)).slice(0, 6) : []
  if (!me.affInv && !me.affOf && !gold) return null
  return (
    <div className="flex flex-col gap-3 px-4 pb-3">
      {me.affInv && (
        <Card className="flex flex-col gap-2 border-amber-400/40">
          <div className="text-sm"><b>{inv?.username ?? "An organization"}</b> invited you to be an affiliate. Their logo will show beside your name.</div>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => act("affAccept")}>Accept</Button>
            <Button className="flex-1" variant="outline" disabled={busy} onClick={() => act("affDecline")}>Decline</Button>
          </div>
          <div className="text-xs text-muted-foreground">You need an active verified badge to accept.</div>
        </Card>
      )}
      {me.affOf && (
        <Card className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-sm">Affiliated with <Link className="font-semibold" to={`/u/${me.affOf}`}>@{org?.username ?? "…"}</Link></div>
          <Button size="sm" variant="outline" disabled={busy} onClick={twice("leave", () => void act("affLeave"))}>{arm === "leave" ? "Tap again to leave" : "Leave"}</Button>
        </Card>
      )}
      {gold && (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between"><div className="font-semibold">Affiliates</div><div className="text-xs text-muted-foreground">{rows.length}</div></div>
          <div className="text-xs text-muted-foreground">Search and invite verified creators who promote you. Your logo shows beside their name. They must accept, and you can remove them any time.</div>
          <Input value={name} onChange={(e) => setName(e.target.value.replace(/^@/, ""))} placeholder="Search a verified creator by username" maxLength={40} aria-label="Search creators" />
          {q.length > 0 && (
            <div className="flex flex-col gap-1">
              {matches.map((r) => (
                <div key={rid(r)} className="flex items-center gap-2 rounded-xl bg-secondary/50 px-2 py-1.5">
                  <Avatar name={r.username} color={r.avatar} size={32} />
                  <div className="min-w-0 flex-1 truncate text-sm font-semibold">@{r.username}</div>
                  <Button size="sm" disabled={busy} onClick={async () => { const x = await act("affInvite", { username: r.username }); if (x.ok) setName("") }}>Invite</Button>
                </div>
              ))}
              {!matches.length && <div className="px-1 text-xs text-muted-foreground">No verified creator matches. Only verified users can be affiliates.</div>}
            </div>
          )}
          {rows.map((r) => (
            <div key={rid(r)} className="flex items-center gap-2">
              <Avatar name={r.username} color={r.avatar} size={32} />
              <Link to={`/u/${rid(r)}`} className="min-w-0 flex-1 truncate text-sm font-semibold">@{r.username}</Link>
              <Button size="sm" variant="outline" disabled={busy} onClick={twice("rm" + rid(r), () => void act("affRemove", { userId: rid(r) }))}>{arm === "rm" + rid(r) ? "Tap again to remove" : "Remove"}</Button>
            </div>
          ))}
          {waiting.map((r) => (
            <div key={rid(r)} className="flex items-center gap-2 text-muted-foreground">
              <Avatar name={r.username} color={r.avatar} size={32} />
              <div className="min-w-0 flex-1 truncate text-sm">@{r.username} · invited</div>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act("affRemove", { userId: rid(r) })}>Cancel</Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
