import { useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { Crown, Info, ImagePlus, Share2, Star, Swords, Trophy } from "lucide-react"
import { toast } from "sonner"
import { Avatar, Card, Empty, EmosTag, Page, UsdcLogo } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { rid, toMicro, useApp, usd } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { uploadImage } from "@/lib/upload"

type Duel = { creatorId: string; creatorName: string; topic?: string; stake: number; targetId?: string; targetName?: string; challengerId?: string; challengerName?: string; status: string; openUntil: number; endsAt: number; createdAt: number; winnerId?: string; a: number; b: number; votes: number; fee: number; imgA?: string; capA?: string; imgB?: string; capB?: string; v0?: number }

const settling = new Set<string>()

function left(ts: number, now: number) {
  const s = Math.max(0, ts - now)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function Side({ id, name, win, pct, pts, img, cap }: { id?: string; name?: string; win?: boolean; pct?: number; pts?: number; img?: string; cap?: string }) {
  const { data: u } = useLive<any>(id ? `users/${id}` : null)
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      {img
        ? <a href={img} target="_blank" rel="noreferrer" className={`block w-full overflow-hidden rounded-xl p-0.5 ${win ? "bg-amber-400" : "bg-border"}`}><img src={img} alt={cap || name || "Entry"} className="aspect-square w-full rounded-[10px] object-cover" loading="lazy" /></a>
        : <div className={`rounded-full p-0.5 ${win ? "bg-amber-400" : "bg-transparent"}`}><Avatar name={name || "?"} color={u?.avatar} size={56} /></div>}
      <div className="w-full truncate text-sm font-semibold">{name || "Waiting…"}{id && <EmosTag id={id} />}</div>
      {cap && <div className="line-clamp-2 w-full text-xs text-muted-foreground">{cap}</div>}
      {!img && id && <div className="text-xs text-muted-foreground">No entry yet</div>}
      {pct !== undefined && <div className={`text-xs ${win ? "font-bold text-amber-400" : "text-muted-foreground"}`}>{pct}%{pts !== undefined && <span className="font-normal text-muted-foreground"> · {pts.toLocaleString()} pts</span>}</div>}
    </div>
  )
}

function DuelCard({ d, id }: { d: Duel; id: string }) {
  const { uid, run, profile } = useApp()
  const [now, setNow] = useState(Math.floor(Date.now() / 1000))
  const [busy, setBusy] = useState(false)
  const { data: mine } = useLive<{ side: string; w?: number } | null>(uid && d.status === "live" ? `duelVotes/${id}/by/${uid}` : null)
  const nav = useNavigate()
  const { data: eb } = useLive<{ bal?: number; staked?: number } | null>(uid && d.status === "live" ? `emos/${uid}` : null)
  const held = (Number(eb?.bal) || 0) + (Number(eb?.staked) || 0)
  const TIERS: [number, number, string][] = [[100, 1.5, "Holder"], [1000, 2, "Member"], [10000, 3, "Prime"], [50000, 4, "Pro"], [100000, 5, "Elite"], [250000, 6, "Diamond"], [500000, 8, "Royal"], [1000000, 10, "Legend"]]
  const vm = { m: [...TIERS].reverse().find(([n]) => held >= n)?.[1] ?? 1, next: TIERS.find(([n]) => held < n) }
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30000); return () => clearInterval(t) }, [])
  const due = (d.status === "open" && now > d.openUntil) || (d.status === "live" && now >= d.endsAt)
  useEffect(() => {
    if (!due || settling.has(id)) return
    settling.add(id)
    void run("duelSettle", { id }, { quiet: true }).catch(() => settling.delete(id))
  }, [due, id, run])
  const isCreator = uid === d.creatorId, isChallenger = uid === d.challengerId
  const canAccept = d.status === "open" && !due && !!uid && !isCreator && (!d.targetId || d.targetId === uid)
  const go = async (action: string, data: Record<string, unknown>) => { setBusy(true); await run(action, { id, ...data }); setBusy(false) }
  const fileRef = useRef<HTMLInputElement>(null)
  const [cap, setCap] = useState("")
  const mySide = isCreator ? "A" : isChallenger ? "B" : ""
  const myImg = mySide === "A" ? d.imgA : d.imgB
  const canEntry = !!mySide && (d.status === "open" || d.status === "live") && !due && !myImg
  const pick = async (f?: File) => {
    if (!f || !uid) return
    setBusy(true)
    try {
      const up = await uploadImage(f, uid)
      await run("duelEntry", { id, path: up.path, url: up.url, caption: cap })
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed. Try again.") }
    setBusy(false)
  }
  const afileRef = useRef<HTMLInputElement>(null)
  const [afile, setAfile] = useState<File | null>(null), [acap, setAcap] = useState("")
  const accept = async () => {
    setBusy(true)
    try {
      const up = afile && uid ? await uploadImage(afile, uid) : null
      await run("duelAccept", { id, ...(up ? { path: up.path, url: up.url, caption: acap } : {}) })
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed. Try again.") }
    setBusy(false)
  }
  const total = d.a + d.b
  const pa = total ? Math.round((d.a / total) * 100) : 0
  const winA = d.status === "done" && d.winnerId === d.creatorId, winB = d.status === "done" && d.winnerId === d.challengerId
  return (
    <Card className="flex flex-col gap-3 rounded-3xl border-amber-400/25 bg-gradient-to-b from-[#1a1230] via-[#0d0b18] to-black shadow-[0_0_24px_rgba(251,191,36,0.08)]">
      {d.topic && <div className="text-center text-sm font-bold text-amber-200">{d.topic}</div>}
      <div className="flex items-center gap-2">
        <Side id={d.creatorId} name={d.creatorName} img={d.imgA} cap={d.capA} win={winA} pct={d.status === "done" || (d.status === "live" && total > 0) ? pa : undefined} pts={d.status === "done" || (d.status === "live" && total > 0) ? Math.round(d.a / 100) : undefined} />
        <div className="flex flex-col items-center text-xs text-muted-foreground"><Swords className="size-6 text-amber-300" /><UsdcLogo size={16} className="mt-1" /><span className="font-semibold text-foreground">{usd(d.stake * 2)}</span><span>pot</span></div>
        <Side id={d.challengerId} img={d.imgB} cap={d.capB} name={d.challengerName || (d.targetName ? `@${d.targetName}` : undefined)} win={winB} pct={d.status === "done" || (d.status === "live" && total > 0) ? 100 - pa : undefined} pts={d.status === "done" || (d.status === "live" && total > 0) ? Math.round(d.b / 100) : undefined} />
      </div>
      <div className="text-center text-xs text-muted-foreground">
        {d.status === "open" && (due ? "Expired" : <>Open for {left(d.openUntil, now)} · <UsdcLogo size={14} className="mx-0.5 align-[-2px]" />{usd(d.stake)} each{d.targetName ? ` · for @${d.targetName}` : ""}</>)}
        {d.status === "live" && (due ? "Counting votes…" : `Voting ends in ${left(d.endsAt, now)} · ${d.votes || 0} vote${d.votes === 1 ? "" : "s"} so far`)}
        {d.status === "live" && !due && total > 0 && <div className="mt-0.5 text-[11px]">Points = each voter's XP weight (square root of XP)</div>}
        {d.status === "done" && <>{d.votes} votes · winner took <UsdcLogo size={14} className="mx-0.5 align-[-2px]" />{usd(d.stake * 2 - d.fee)}</>}
        {d.status === "tie" && "Tie · both stakes refunded"}
        {d.status === "expired" && "Not accepted · stake refunded"}
        {d.status === "cancelled" && "Cancelled · stake refunded"}
      </div>
      {(d.status === "live" || d.status === "done") && <ShareDuel id={id} d={d} pa={pa} total={total} />}
      {canEntry && (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed p-3">
          <div className="text-sm font-semibold">Your entry for this duel</div>
          <div className="text-xs text-muted-foreground">Upload the picture that answers the topic. Voters judge this, not your profile. You can upload once and it cannot be changed.</div>
          <Input value={cap} onChange={(e) => setCap(e.target.value)} maxLength={120} placeholder="Short caption (optional)" />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = "" }} />
          <Button disabled={busy} onClick={() => fileRef.current?.click()}><ImagePlus />{busy ? "Uploading…" : "Upload my entry"}</Button>
        </div>
      )}
      {canAccept && (
        <div className="flex flex-col gap-2">
          <div className="text-xs text-muted-foreground">Add your entry for "{d.topic || "this duel"}" (optional now, once only).</div>
          <Input value={acap} onChange={(e) => setAcap(e.target.value)} maxLength={120} placeholder="Short caption (optional)" />
          <input ref={afileRef} type="file" accept="image/*" hidden onChange={(e) => { setAfile(e.target.files?.[0] ?? null); e.target.value = "" }} />
          <Button variant="outline" disabled={busy} onClick={() => afileRef.current?.click()}><ImagePlus />{afile ? `Picture chosen: ${afile.name.slice(0, 24)}` : "Choose my entry picture"}</Button>
          <Button disabled={busy} onClick={() => void accept()}>{busy ? "Working…" : <>Accept and stake <UsdcLogo size={16} className="mx-1" />{usd(d.stake)}</>}</Button>
        </div>
      )}
      {d.status === "open" && isCreator && !due && <Button variant="outline" size="sm" disabled={busy} onClick={() => go("duelCancel", {})}>Cancel and get my stake back</Button>}
      {d.status === "live" && !due && !isCreator && !isChallenger && (
        mine ? <div className="rounded-xl bg-secondary/60 p-2 text-center text-sm">You voted for {mine.side === "a" ? d.creatorName : d.challengerName}{mine.w ? ` · your vote counted as ${Math.floor(mine.w / 100)} pts` : ""}</div> : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={busy} className={GOLD} onClick={() => go("duelVote", { side: "a" })}>Vote left</Button>
              <Button disabled={busy} className={GOLD} onClick={() => go("duelVote", { side: "b" })}>Vote right</Button>
            </div>
            {profile && <div className="text-center text-[11px] text-muted-foreground">Your vote counts as {Math.floor(Math.max(1, Math.sqrt(Math.max(0, Number(profile.xp) || 0))) * vm.m)} pts{vm.m > 1 ? ` (x${vm.m} EMOS boost)` : ", hold EMOS to boost it"}</div>}
            <button type="button" onClick={() => nav("/emos")} className="text-center text-[11px] font-semibold text-primary">{vm.next ? `Hold ${vm.next[0].toLocaleString()} EMOS for ${vm.next[2]} (x${vm.next[1]} vote boost)` : "Legend: max EMOS vote boost x10"}</button>
          </div>
        )
      )}
    </Card>
  )
}


function ShareDuel({ id, d, pa, total }: { id: string; d: Duel; pa: number; total: number }) {
  const url = `https://soearn.emostically.com/duels?d=${encodeURIComponent(id)}`
  const text = d.status === "done" && d.winnerId
    ? `${d.winnerId === d.creatorId ? d.creatorName : d.challengerName} won a SoEarn creator duel${d.topic ? `: ${d.topic}` : ""}.`
    : `${d.creatorName} vs ${d.challengerName || "?"} on SoEarn${total ? ` (${pa}% - ${100 - pa}%)` : ""}. Vote in the duel${d.topic ? `: ${d.topic}` : ""}.`
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success("Duel link copied") } catch { toast.error("Could not copy. Long-press the link to copy.") } }
  const nativeShare = async () => { try { if (navigator.share) { await navigator.share({ title: "SoEarn duel", text, url }); return } } catch { return } await copy() }
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" className="flex-1" onClick={() => void nativeShare()}><Share2 className="size-4" />Share duel</Button>
      <Button variant="outline" size="sm" className="flex-1" onClick={() => void copy()}>Copy link</Button>
      <a className="flex-1" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer"><Button variant="outline" size="sm" className="w-full" type="button">Post on X</Button></a>
    </div>
  )
}

type Row = { id: string; name: string; wins: number; played: number; pts: number; streak: number }
function board(all: Duel[], since: number): Row[] {
  const m = new Map<string, Row>()
  const row = (id: string, name: string) => { let r = m.get(id); if (!r) { r = { id, name, wins: 0, played: 0, pts: 0, streak: 0 }; m.set(id, r) } return r }
  const done = all.filter((d) => d.status === "done" && d.challengerId && (d.endsAt || d.createdAt) >= since).sort((a, b) => (a.endsAt || a.createdAt) - (b.endsAt || b.createdAt))
  for (const d of done) {
    const a = row(d.creatorId, d.creatorName), b = row(d.challengerId!, d.challengerName || "?")
    a.played++; b.played++
    a.pts += Math.round(d.a / 100); b.pts += Math.round(d.b / 100)
    const w = d.winnerId === d.creatorId ? a : b, l = w === a ? b : a
    w.wins++; w.streak++; l.streak = 0
  }
  m.delete("qJES0azXntYpaOXKJ97NUoA9hjluOIju")
  return [...m.values()].sort((x, y) => y.wins - x.wins || y.pts - x.pts)
}

function RAv({ id, name, size }: { id: string; name: string; size: number }) {
  const { data: u } = useLive<any>(`users/${id}`)
  return <Avatar name={name} color={u?.avatar} size={size} />
}

const GOLD = "bg-gradient-to-b from-amber-300 to-amber-500 text-black"
const RING = ["from-amber-300 to-amber-600", "from-slate-200 to-indigo-400", "from-orange-300 to-red-500"]

function Podium({ r, place }: { r: Row; place: 1 | 2 | 3 }) {
  const first = place === 1
  const ring = RING[place === 1 ? 0 : place === 2 ? 1 : 2]
  const crown = place === 1 ? "text-amber-300" : place === 2 ? "text-slate-200" : "text-orange-400"
  return (
    <div className={`flex min-w-0 flex-1 flex-col items-center ${first ? "" : "mt-6"}`}>
      <Crown className={`${first ? "size-7" : "size-5"} ${crown} drop-shadow-[0_0_8px_currentColor]`} />
      <div className={`rounded-full bg-gradient-to-b ${ring} p-[3px] shadow-[0_0_24px_rgba(251,191,36,0.35)]`}><div className="rounded-full bg-black p-0.5"><RAv id={r.id} name={r.name} size={first ? 76 : 60} /></div></div>
      <div className={`-mt-3 flex ${first ? "size-8" : "size-7"} items-center justify-center rounded-lg border border-white/20 bg-black/80 text-sm font-bold ${first ? "text-amber-300" : "text-white"}`}>{place}</div>
      <div className="mt-1 w-full truncate text-center text-sm font-semibold">@{r.name}</div>
      <div className="text-[11px] text-muted-foreground">{r.wins} win{r.wins === 1 ? "" : "s"} of {r.played}</div>
      <div className="mt-1 inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-xs font-bold text-amber-300"><Star className="size-3 fill-amber-300" />{r.pts.toLocaleString()}</div>
    </div>
  )
}

function Leaderboard({ all }: { all: Duel[] }) {
  const { uid } = useApp()
  const [per, setPer] = useState<"week" | "all">("week")
  const since = per === "week" ? Math.floor(Date.now() / 1000) - 7 * 86400 : 0
  const rows = board(all, since)
  const me = rows.findIndex((r) => r.id === uid)
  const top3 = rows.slice(0, 3), rest = rows.slice(3, 20)
  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#1a1230] via-[#0d0b18] to-black p-4 shadow-[0_0_32px_rgba(251,191,36,0.12)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-bold"><Trophy className="size-5 text-amber-300" />Duel leaderboard</div>
        <div className="flex gap-1.5 text-xs">{([["week", "Last 7 days"], ["all", "All time"]] as const).map(([k, l]) => <button key={k} onClick={() => setPer(k)} className={`rounded-full border px-3 py-1.5 font-semibold ${per === k ? "border-amber-400/60 bg-amber-400/15 text-amber-300" : "border-white/10 text-muted-foreground"}`}>{l}</button>)}</div>
      </div>
      {me >= 0 && <div className="grid grid-cols-3 gap-2 text-center">{[["Your rank", `#${me + 1}`], ["Wins", rows[me].wins], ["Streak", rows[me].streak]].map(([l, v]) => <div key={String(l)} className="rounded-xl border border-white/10 bg-white/5 p-2"><div className="text-[11px] text-muted-foreground">{l}</div><div className="text-lg font-bold text-amber-300">{v}</div></div>)}</div>}
      {!rows.length && <div className="py-8 text-center text-sm text-muted-foreground">No finished duels in this period yet.</div>}
      {top3.length > 0 && (
        <div className="flex items-end gap-2 rounded-2xl bg-gradient-to-b from-amber-400/10 to-transparent px-1 pb-3 pt-2">
          {top3[1] && <Podium r={top3[1]} place={2} />}
          <Podium r={top3[0]} place={1} />
          {top3[2] && <Podium r={top3[2]} place={3} />}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {rest.map((r, i) => <div key={r.id} className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${r.id === uid ? "border-emerald-400/60 bg-emerald-400/10 shadow-[0_0_16px_rgba(52,211,153,0.2)]" : "border-white/10 bg-white/5"}`}>
          <span className="w-5 text-center text-sm font-bold text-muted-foreground">{i + 4}</span>
          <RAv id={r.id} name={r.name} size={38} />
          <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">@{r.name}</div><div className="text-xs text-muted-foreground">{r.wins} win{r.wins === 1 ? "" : "s"} of {r.played}{r.streak > 1 ? ` · ${r.streak} streak` : ""}</div></div>
          <span className="inline-flex items-center gap-1 text-sm font-bold text-amber-300"><Star className="size-3.5 fill-amber-300" />{r.pts.toLocaleString()}</span>
        </div>)}
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[11px] text-muted-foreground"><Info className="size-4 shrink-0 text-violet-300" />Ranked by wins, then vote points received.</div>
    </div>
  )
}

function Shared({ id }: { id: string }) {
  const { data } = useLive<Duel | null>(`duels/${id}`)
  if (!data) return null
  return <DuelCard d={data} id={id} />
}

function Create({ onDone }: { onDone: () => void }) {
  const { run, wallet } = useApp()
  const [stake, setStake] = useState("1"), [topic, setTopic] = useState(""), [opp, setOpp] = useState(""), [busy, setBusy] = useState(false)
  const free = Math.max(0, (wallet?.available ?? 0))
  const { uid } = useApp()
  const cfileRef = useRef<HTMLInputElement>(null)
  const [cfile, setCfile] = useState<File | null>(null), [ccap, setCcap] = useState("")
  const submit = async () => {
    const st = toMicro(stake)
    if (st < 1_000_000) { toast.error("The minimum stake is 1 USDC."); return }
    setBusy(true)
    try {
      const up = cfile && uid ? await uploadImage(cfile, uid) : null
      const r = await run("duelCreate", { stake: st, topic, opponent: opp.replace(/^@/, ""), ...(up ? { path: up.path, url: up.url, caption: ccap } : {}) })
      if (r.ok) onDone()
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed. Try again.") }
    setBusy(false)
  }
  return (
    <Card className="flex flex-col gap-3">
      <div className="text-sm text-muted-foreground">Stake 1 to 25 USDC. Your opponent matches it. Voting runs 48 hours, each vote counts as the square root of the voter's XP. The winner takes the pot minus a 10% fee.</div>
      <label className="flex flex-col gap-1.5 text-sm font-medium"><span className="inline-flex items-center gap-1.5">Stake <UsdcLogo size={16} />USDC</span><Input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" /></label>
      <div className="-mt-2 text-xs text-muted-foreground">You can stake up to <UsdcLogo size={13} className="mx-0.5 align-[-2px]" />{usd(free)} (your balance).</div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">What is the duel about? (optional)<Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="Best meme this week" /></label>
      <div className="flex flex-col gap-2 rounded-xl border border-dashed p-3">
        <div className="text-sm font-medium">Your entry (optional now, once only)</div>
        <div className="text-xs text-muted-foreground">Upload the picture that answers your topic so voters judge it, not your profile. If you skip it you can upload once later.</div>
        <Input value={ccap} onChange={(e) => setCcap(e.target.value)} maxLength={120} placeholder="Short caption (optional)" />
        <input ref={cfileRef} type="file" accept="image/*" hidden onChange={(e) => { setCfile(e.target.files?.[0] ?? null); e.target.value = "" }} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => cfileRef.current?.click()}><ImagePlus />{cfile ? `Picture chosen: ${cfile.name.slice(0, 24)}` : "Choose my entry picture"}</Button>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Challenge a creator (optional)<Input value={opp} onChange={(e) => setOpp(e.target.value)} maxLength={17} placeholder="@username, or leave empty for anyone" /></label>
      <Button disabled={busy} onClick={submit}>{busy ? "Posting…" : "Post challenge"}</Button>
    </Card>
  )
}

export function Duels() {
  const [tab, setTab] = useState<"live" | "open" | "done" | "board" | "create">("live")
  const [sp] = useSearchParams()
  const shared = sp.get("d") ?? ""
  const { data } = useLive<Duel[]>("duels", { sort: { createdAt: -1 }, limit: 300 })
  const all = data ?? []
  const list = all.slice(0, 60).filter((d) => (tab === "live" ? d.status === "live" : tab === "open" ? d.status === "open" : !["live", "open"].includes(d.status)))
  const tabs = [["live", "Live"], ["open", "Open"], ["done", "Finished"], ["board", "Ranks"], ["create", "Challenge"]] as const
  return (
    <Page title="">
      <div className="relative overflow-hidden rounded-3xl border border-amber-400/30 bg-gradient-to-r from-[#2a1a05] via-[#120d1f] to-[#1a1040] px-4 py-5 shadow-[0_0_28px_rgba(251,191,36,0.12)]">
        <div className="flex items-center gap-3">
          <Trophy className="size-12 shrink-0 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.6)]" />
          <div className="min-w-0 flex-1 text-center"><h1 className="font-heading text-2xl font-extrabold italic tracking-tight">Creator <span className="text-amber-300">duels</span></h1><p className="text-xs text-muted-foreground">Compete. Win. Earn more rewards!</p></div>
          <Swords className="size-12 shrink-0 text-amber-200 drop-shadow-[0_0_12px_rgba(167,139,250,0.7)]" />
        </div>
      </div>
      <div data-tabs className="flex rounded-full border border-white/10 bg-black/40 p-1 text-sm">{tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-1 rounded-full py-2 font-semibold ${tab === k ? `${GOLD} shadow-[0_0_14px_rgba(251,191,36,0.5)]` : "text-muted-foreground"}`}>{k === "board" && <Crown className="size-3.5" />}{l}</button>)}</div>
      {shared && /^[A-Za-z0-9_-]+$/.test(shared) && <Shared id={shared} />}
      {tab !== "create" && tab !== "board" && !list.length && <Empty title={tab === "live" ? "No live duels" : tab === "open" ? "No open challenges" : "Nothing finished yet"} hint="Challenge a creator: both stake USDC and the community votes." />}
      {tab !== "create" && tab !== "board" && list.map((d) => <DuelCard key={rid(d)} d={d} id={rid(d)} />)}
      {tab === "board" && <Leaderboard all={all} />}
      {tab === "create" && <Create onDone={() => setTab("open")} />}
    </Page>
  )
}
