import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, Empty, Money, Page, Stat } from "@/components/bits"
import { ago, rid, toMicro, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { Thread } from "@/pages/support"
import { UsageDashboard } from "@/pages/admin-stats"
import { dataUriToBlob, uploadImage } from "@/lib/upload"
import type { Post } from "@/lib/app"

const FIELDS: [string, string, number][] = [["viewRate", "Per eligible view ($)", 1000000], ["commentRate", "Per comment ($)", 1000000], ["dailyViewCap", "Paid views per creator per day", 1], ["dailyCommentCap", "Paid comments per user per day", 1], ["minViewerAge", "Viewer account age (secs)", 1], ["holdSecs", "Pending hold (secs)", 1], ["taskFeeBps", "Task fee (%)", 100], ["minWithdraw", "Min withdrawal ($)", 1000000], ["dailyWithdraw", "Daily withdrawal limit ($)", 1000000], ["faucetAmount", "Test credits ($)", 1000000], ["missionReward", "Mission reward base ($)", 1000000], ["refReward", "Referral reward ($)", 1000000], ["missionPool", "Weekly mission board prize pool ($)", 1000000], ["swapFeeBps", "Swap fee (%)", 100]]

const SECTIONS: [string, string, string][] = [
  ["overview", "Overview", "Usage, users, posts, reward pool"],
  ["members", "Members", "Verified users and people who deposited"],
  ["payments", "Payments", "Give USDC, fund the pool, review withdrawals"],
  ["reports", "Reports", "Reported posts and orders"],
  ["users", "Users", "Search and manage users"],
  ["support", "Support", "Messages from users"],
  ["faucet", "Faucet", "SKR faucet users and totals"],
  ["creators", "Creators", "Review Creator posts, scores and view bonuses"],
  ["tasks", "Tasks", "Active tasks and community challenges"],
  ["settings", "Settings", "Rates, treasury, images, test credits"],
]

const NAMES: Record<string, string> = { So11111111111111111111111111111111111111112: "SOL (wrapped)", EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC", SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: "SKR" }
function CreatorQueue() {
  const { run, refresh } = useApp()
  const { data: all } = useLive<any[]>("creatorPosts", { sort: { at: -1 }, limit: 100 })
  const { data: wk } = useLive<any>(`creatorWeek/${Math.floor((Math.floor(Date.now() / 1000 / 86400) + 3) / 7)}`)
  const [score, setScore] = useState<Record<string, string>>({})
  const [views, setViews] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const go = async (a: string, d: Record<string, unknown>) => { setBusy(true); await run(a, d); setBusy(false); refresh() }
  const now = Math.floor(Date.now() / 1000)
  const pend = (all ?? []).filter((p) => p.status === "pending").reverse()
  const hold = (all ?? []).filter((p) => p.status === "approved")
  const paid = (all ?? []).filter((p) => p.status === "paid").slice(0, 15)
  const lastWeek = Math.floor((Math.floor(now / 86400) + 3) / 7) - 1
  return (
    <>
      <Card className="flex flex-col gap-2"><div className="font-semibold">Original Content Rewards</div><div className="text-sm text-muted-foreground">Settle last week (week {lastWeek}). Shares the weekly pool by verified engagement. Each reward holds for 7 days.</div><Button disabled={busy} onClick={() => go("ocSettle", { week: lastWeek })}>Settle week {lastWeek}</Button></Card>
      <Card className="flex flex-col gap-1"><div className="font-semibold">Creators</div><div className="text-sm text-muted-foreground">Approved this week: {((wk?.spent ?? 0) / 1e6).toFixed(2)} USDC · {pend.length} waiting · {hold.length} on hold</div></Card>
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Waiting for review</div>
        {pend.length === 0 && <div className="text-sm text-muted-foreground">Nothing waiting.</div>}
        {pend.map((p) => {
          const id = rid(p)
          return (
            <div key={id} className="flex flex-col gap-2 rounded-lg bg-secondary/50 p-3 text-sm">
              <div>@{p.username} · {p.platform} · {ago(p.at)}</div>
              <a href={p.url} target="_blank" rel="noreferrer noopener" className="break-all text-primary underline">{p.url}</a>
              <div className="flex gap-2"><Input inputMode="numeric" placeholder="Score 0-100" value={score[id] ?? ""} onChange={(e) => setScore({ ...score, [id]: e.target.value })} aria-label="Score" />
                <Button size="sm" disabled={busy} onClick={() => go("creatorReview", { id, decision: "approve", score: Number(score[id]) })}>Approve</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => go("creatorReview", { id, decision: "approve", score: Number(score[id]), force: true })}>Force</Button>
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => go("creatorReview", { id, decision: "reject", note: "Did not meet the Creator rules." })}>Reject</Button></div>
            </div>
          )
        })}
      </Card>
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">On hold (check the post is still public)</div>
        {hold.length === 0 && <div className="text-sm text-muted-foreground">None.</div>}
        {hold.map((p) => <div key={rid(p)} className="flex items-center justify-between gap-2 text-sm"><a href={p.url} target="_blank" rel="noreferrer noopener" className="truncate underline">@{p.username} · {(p.reward / 1e6).toFixed(2)} USDC · {p.releaseAt > now ? `${Math.ceil((p.releaseAt - now) / 86400)}d left` : "unlockable"}</a><Button size="sm" variant="destructive" disabled={busy} onClick={() => go("creatorCancel", { id: rid(p), note: "The post was removed or broke the rules." })}>Cancel</Button></div>)}
      </Card>
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Paid: add a view bonus</div>
        {paid.length === 0 && <div className="text-sm text-muted-foreground">None yet.</div>}
        {paid.map((p) => <div key={rid(p)} className="flex items-center gap-2 text-sm"><a href={p.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate underline">@{p.username} · {((p.reward + (p.bonus ?? 0)) / 1e6).toFixed(2)} USDC</a><Input className="w-24" inputMode="numeric" placeholder="Views" value={views[rid(p)] ?? ""} onChange={(e) => setViews({ ...views, [rid(p)]: e.target.value })} aria-label="Views" /><Button size="sm" disabled={busy} onClick={() => go("creatorBonus", { id: rid(p), views: Number(views[rid(p)]) })}>Bonus</Button></div>)}
      </Card>
    </>
  )
}
function SkrWallet() {
  const { run } = useApp()
  const [st, setSt] = useState<{ address: string; sol: number; skr: number; tokens: { mint: string; amount: number; decimals: number }[] } | null>(null)
  const [to, setTo] = useState("")
  const [ex, setEx] = useState<{ secret: string } | null>(null)
  const [exAsk, setExAsk] = useState(false)
  const [exText, setExText] = useState("")
  const load = async () => { const r: any = await run("adminSkrStatus", {}, { quiet: true }); if (r?.address) setSt({ address: r.address, sol: r.sol, skr: r.skr, tokens: r.tokens ?? [] }) }
  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card className="flex flex-col gap-2">
      <div className="font-semibold">SKR payout wallet</div>
      <div className="text-xs text-muted-foreground">Claims are paid automatically from this wallet. Keep SKR and a little SOL in it.</div>
      {st ? <>
        <div className="break-all rounded-xl bg-secondary/60 p-3 font-mono text-xs">{st.address}</div>
        <div className="flex gap-2"><Button size="xs" variant="outline" onClick={() => void navigator.clipboard?.writeText(st.address)}>Copy address</Button><Button size="xs" variant="outline" onClick={load}>Refresh</Button></div>
        <div className="grid grid-cols-2 gap-2"><Stat label="SKR" value={(st.skr / 1e6).toFixed(2)} /><Stat label="SOL (fees)" value={(st.sol / 1e9).toFixed(4)} sub={st.sol < 5_000_000 ? "Add a little SOL" : ""} /></div>
        <div className="text-xs font-semibold text-muted-foreground">Everything this wallet holds (swap fees land here)</div>
        {st.tokens.map((t) => <div key={t.mint} className="flex items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm"><span className="min-w-0 truncate"><b>{NAMES[t.mint] ?? t.mint.slice(0, 6) + "…"}</b> <span className="tabular-nums">{(t.amount / 10 ** t.decimals).toFixed(t.amount / 10 ** t.decimals < 1 ? 6 : 4)}</span></span><span className="flex gap-1.5">{t.mint === "So11111111111111111111111111111111111111112" && <Button size="xs" onClick={async () => { await run("adminUnwrap", {}); void load() }}>Unwrap to SOL</Button>}<Button size="xs" variant="outline" disabled={!to.trim()} onClick={async () => { await run("adminSweep", { mint: t.mint, address: to.trim() }); void load() }}>Send all</Button></span></div>)}
        <Button size="sm" variant="outline" onClick={async () => { await run("adminFeeSetup", {}); void load() }}>Set up swap fee accounts (once)</Button>
        <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Your wallet address (to receive fees, or for a test)" aria-label="Destination address" />
        <Button size="sm" disabled={!to.trim() || st.sol < 11_000_000} onClick={async () => { await run("adminSendSol", { address: to.trim() }); void load() }}>Send SOL (keeps 0.01 for fees)</Button>
        <Button size="sm" variant="outline" disabled={!to.trim()} onClick={() => run("adminSkrTest", { address: to.trim(), amount: 10000 })}>Send test (0.01 SKR)</Button>
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-destructive/40 p-3">
          <div className="text-sm font-semibold">Export this wallet</div>
          <div className="text-xs text-muted-foreground">Shows the private key so you can import the wallet into Phantom or Solflare. Anyone with the key controls everything in it, and SoEarn pays claims from it. Never share it.</div>
          {ex ? <>
            <div className="break-all rounded-xl bg-secondary/60 p-3 font-mono text-xs">{ex.secret}</div>
            <div className="flex gap-2"><Button size="xs" variant="outline" onClick={() => void navigator.clipboard?.writeText(ex.secret)}>Copy key</Button><Button size="xs" onClick={() => { setEx(null); setExAsk(false); setExText("") }}>Hide</Button></div>
          </> : exAsk ? <>
            <Input value={exText} onChange={(e) => setExText(e.target.value)} placeholder="Type EXPORT to confirm" aria-label="Type EXPORT" />
            <Button size="sm" variant="destructive" disabled={exText !== "EXPORT"} onClick={async () => { const r: any = await run("adminWalletExport", { confirm: exText }); if (r?.secret) setEx({ secret: r.secret }) }}>Show private key</Button>
          </> : <Button size="sm" variant="outline" onClick={() => setExAsk(true)}>Export wallet</Button>}
        </div>
      </> : <div className="text-sm text-muted-foreground">Loading…</div>}
    </Card>
  )
}

function MoveImages() {
  const { uid, run } = useApp()
  const { data: posts } = useLive<Post[]>("posts", { sort: { createdAt: -1 }, limit: 200 })
  const [state, setState] = useState("")
  const old = (posts ?? []).filter((p) => p.img0?.startsWith("data:"))
  async function go() {
    if (!uid) return
    let ok = 0
    for (const p of old) {
      setState(`Moving ${ok + 1} of ${old.length}...`)
      try {
        const uri = [p.img0, p.img1, p.img2, p.img3].filter(Boolean).join("")
        const up = await uploadImage(dataUriToBlob(uri), uid)
        const r = await run("adminPostImages", { postId: rid(p), url: up.url }, { quiet: true })
        if (r.ok) ok++
      } catch { /* keep going; the post stays as it was */ }
    }
    setState(`Moved ${ok} of ${old.length} images to storage.`)
  }
  return (
    <Card className="flex flex-col gap-2">
      <div className="font-semibold">Move old images to storage</div>
      <div className="text-xs text-muted-foreground">{old.length} post{old.length === 1 ? "" : "s"} still keep their photo inside the post record. This uploads each photo to public file storage and swaps in its link.</div>
      <Button disabled={!old.length || state.startsWith("Moving")} onClick={go}>{old.length ? "Move them now" : "Nothing to move"}</Button>
      {state && <div className="text-xs text-muted-foreground">{state}</div>}
    </Card>
  )
}


function Members() {
  const { run, refresh } = useApp()
  const { data: users } = useLive<any[]>("users", { limit: 1000 })
  const { data: deps } = useLive<any[]>("deposits", { limit: 1000 })
  const [who, setWho] = useState<Record<string, string>>({})
  const byId = new Map((users ?? []).map((u) => [rid(u), u]))
  const now = Math.floor(Date.now() / 1000)
  const verified = (users ?? []).filter((u) => u.verified && u.badge).sort((a, b) => (b.badgeUntil ?? 0) - (a.badgeUntil ?? 0))
  const per = new Map<string, { total: number; n: number; last: number }>()
  for (const d of deps ?? []) {
    if (!d.userId || d.userId === "dust" || d.userId === "unmatched") continue
    const e = per.get(d.userId) ?? { total: 0, n: 0, last: 0 }
    e.total += d.amount ?? 0; e.n++; e.last = Math.max(e.last, d.at ?? 0); per.set(d.userId, e)
  }
  const depositors = [...per.entries()].sort((a, b) => b[1].total - a[1].total)
  const unmatched = (deps ?? []).filter((d) => d.userId === "unmatched").sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  return (
    <>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Verified users ({verified.length})</div>
        {!verified.length && <div className="text-sm text-muted-foreground">No verified users yet.</div>}
        {verified.map((u) => {
          const live = !u.badgeUntil || u.badgeUntil > now
          return (
            <a key={rid(u)} href={`/u/${rid(u)}`} className="flex items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-semibold">{u.username}</span>
              <span className="shrink-0 text-xs text-muted-foreground"><span className={u.badge === "gold" ? "text-amber-400" : "text-sky-400"}>{u.badge === "gold" ? "Gold" : "Blue"}</span>{u.badgeUntil ? ` · ${live ? "until" : "expired"} ${new Date(u.badgeUntil * 1000).toLocaleDateString()}` : ""}</span>
            </a>
          )
        })}
      </Card>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Users who deposited ({depositors.length})</div>
        {!depositors.length && <div className="text-sm text-muted-foreground">No deposits yet.</div>}
        {depositors.map(([id, e]) => (
          <a key={id} href={`/u/${id}`} className="flex items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-sm">
            <span className="min-w-0 truncate font-semibold">{byId.get(id)?.username ?? id.slice(0, 8)}</span>
            <span className="shrink-0 text-xs text-muted-foreground"><b className="text-foreground">{(e.total / 1e6).toFixed(2)} USDC</b> · {e.n}x · {ago(e.last)}</span>
          </a>
        ))}
      </Card>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Unmatched deposits ({unmatched.length})</div>
        <div className="text-xs text-muted-foreground">USDC that reached the treasury but could not be matched to a user. Type the username and credit it.</div>
        {unmatched.map((d) => (
          <div key={d.sig} className="flex flex-col gap-1.5 rounded-xl bg-secondary/60 px-3 py-2 text-sm">
            <div className="flex justify-between"><b>{(d.amount / 1e6).toFixed(3)} USDC</b><span className="text-xs text-muted-foreground">{ago(d.at)}</span></div>
            <a className="truncate text-xs text-primary underline" href={`https://solscan.io/tx/${d.sig}`} target="_blank" rel="noreferrer noopener">{d.sig}</a>
            <div className="flex gap-2">
              <Input value={who[d.sig] ?? ""} onChange={(e) => setWho({ ...who, [d.sig]: e.target.value })} placeholder="Username to credit" aria-label="Username to credit" />
              <Button size="sm" disabled={!who[d.sig]} onClick={async () => { const u = (users ?? []).find((x) => String(x.username).toLowerCase() === (who[d.sig] ?? "").trim().toLowerCase()); if (!u) return alert("No user with that username."); if (!confirm(`Credit ${(d.amount / 1e6).toFixed(3)} USDC to ${u.username}?`)) return; await run("adminCreditDeposit", { sig: d.sig, userId: rid(u) }); refresh() }}>Credit</Button>
            </div>
          </div>
        ))}
      </Card>
    </>
  )
}

export function Admin() {
  const { admin, run, cfg, refresh } = useApp()
  const { data: pool } = useLive<{ balance: number; revenue: number; paidOut: number }>("config/pool")
  const { data: users } = useLive<any[]>(admin ? "users" : null, { sort: { joinedAt: -1 }, limit: 1000 })
  const { data: posts } = useLive<any[]>(admin ? "posts" : null, { limit: 200 })
  const { data: tasks } = useLive<any[]>(admin ? "tasks" : null, { sort: { createdAt: -1 }, limit: 100 })
  const { data: wds } = useLive<any[]>(admin ? "withdrawals" : null, { filter: { status: "pending" }, sort: { at: 1 }, limit: 50 })
  const { data: reports } = useLive<any[]>(admin ? "reports" : null, { filter: { status: "open" }, limit: 50 })
  const { data: fau } = useLive<any[]>(admin ? "skrFaucet" : null, { limit: 1000 })
  const { data: threads } = useLive<any[]>(admin ? "supportThreads" : null, { sort: { at: -1 }, limit: 100 })
  const { data: skrPays } = useLive<any[]>(admin ? "skrPayouts" : null, { filter: { status: "pending" }, sort: { at: 1 }, limit: 50 })
  const [chat, setChat] = useState<string | null>(null)
  const [sec, setSec] = useState<string>("overview")
  const [tre, setTre] = useState(cfg.treasury ?? "")
  const [fund, setFund] = useState("10")
  const [gift, setGift] = useState<{ id: string; name: string } | null>(null)
  const [giftAmt, setGiftAmt] = useState("1")
  const [giftNote, setGiftNote] = useState("")
  const [giftQ, setGiftQ] = useState("")
  const [vals, setVals] = useState<Record<string, string>>({})
  const [sig, setSig] = useState<Record<string, string>>({})
  const [q, setQ] = useState("")
  const [ch, setCh] = useState({ title: "", kind: "post", goal: "100", days: "7", reward: "0.05" })
  if (!admin) return <Page title="Admin"><Empty title="Admins only" /></Page>
  const act = async (a: string, d: Record<string, unknown>) => { await run(a, d); refresh() }
  const found = (users ?? []).filter((u) => !q || u.username?.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Page title="Admin">
      <div data-tabs className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="tablist">
        {SECTIONS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={sec === k} onClick={() => setSec(k)} className={`relative shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${sec === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>
            {l}{k === "support" && (threads ?? []).some((t) => t.unread) && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-500" />}{k === "payments" && (wds?.length ?? 0) > 0 && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-500" />}
          </button>
        ))}
      </div>
      <>
          {sec === "members" && <Members />}
          {sec === "overview" && <>
      <UsageDashboard />
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Users" value={users?.length ?? 0} /><Stat label="Posts" value={posts?.length ?? 0} /><Stat label="Tasks" value={tasks?.length ?? 0} sub={`${(tasks ?? []).filter((t) => t.status === "active").length} active`} /><Stat label="Pending withdrawals" value={wds?.length ?? 0} />
        <Stat label="Reward pool" value={<Money micro={pool?.balance ?? 0} />} /><Stat label="Platform revenue" value={<Money micro={pool?.revenue ?? 0} />} sub={`paid out ${((pool?.paidOut ?? 0) / 1e6).toFixed(2)}`} />
      </div>
          </>}
          {sec === "payments" && <>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Give USDC to a user</div>
        <div className="text-xs text-muted-foreground">Paid from the reward pool ({((pool?.balance ?? 0) / 1e6).toFixed(2)} USDC available). The user sees it in their balance right away.</div>
        {gift ? <div className="flex items-center justify-between rounded-xl bg-secondary/60 px-3 py-2 text-sm"><span>To <b>{gift.name}</b></span><Button size="xs" variant="ghost" onClick={() => setGift(null)}>Change</Button></div> : <>
          <Input value={giftQ} onChange={(e) => setGiftQ(e.target.value)} placeholder="Search username" aria-label="Search user to pay" />
          {giftQ.length > 0 && (users ?? []).filter((u) => u.username?.toLowerCase().includes(giftQ.trim().toLowerCase())).slice(0, 6).map((u) => <button key={rid(u)} className="rounded-xl bg-secondary/60 px-3 py-2 text-left text-sm" onClick={() => { setGift({ id: rid(u), name: u.username }); setGiftQ("") }}>{u.username} <span className="text-muted-foreground">Lv {u.level}</span></button>)}
        </>}
        <Input value={giftAmt} onChange={(e) => setGiftAmt(e.target.value)} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount in USDC" />
        <Input value={giftNote} onChange={(e) => setGiftNote(e.target.value)} maxLength={80} placeholder="Note shown in their history (optional)" aria-label="Note" />
        <Button disabled={!gift || !(Number(giftAmt) > 0)} onClick={async () => { if (!gift) return; if (!confirm(`Send ${giftAmt} USDC to ${gift.name}?`)) return; await act("adminGrant", { userId: gift.id, amount: toMicro(giftAmt), note: giftNote }); setGift(null); setGiftNote("") }}>Send USDC</Button>
      </Card>
      <Card className="flex flex-col gap-2"><div className="font-semibold">Fund the reward pool</div><div className="flex gap-2"><Input value={fund} onChange={(e) => setFund(e.target.value)} inputMode="decimal" aria-label="USDC" /><Button onClick={() => act("adminFundPool", { amount: toMicro(fund) })}>Add USDC</Button></div></Card>
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Withdrawals to review</div>
        {!wds?.length && <div className="text-sm text-muted-foreground">None waiting.</div>}
        {wds?.map((w) => (
          <div key={rid(w)} className="rounded-xl bg-secondary/60 p-3 text-sm"><div className="font-medium">{w.username}: <Money micro={w.amount} /></div><div className="break-all text-xs text-muted-foreground">{w.address} · {ago(w.at)}</div>
            <Input className="mt-2" placeholder="Payout transaction signature" value={sig[rid(w)] ?? ""} onChange={(e) => setSig({ ...sig, [rid(w)]: e.target.value })} aria-label="Signature" />
            <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => act("adminWithdrawal", { id: rid(w), decision: "paid", signature: sig[rid(w)] })}>Mark paid</Button><Button size="sm" variant="outline" onClick={() => act("adminWithdrawal", { id: rid(w), decision: "reject", note: "Rejected by admin" })}>Reject and refund</Button></div></div>
        ))}
      </Card>
          </>}
          {sec === "reports" && <>
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Reports</div>
        {!reports?.length && <div className="text-sm text-muted-foreground">No open reports.</div>}
        {reports?.map((r) => {
          const pid = r.target?.startsWith("posts/") ? r.target.slice(6) : ""
          const post = pid ? posts?.find((p: any) => rid(p) === pid) : undefined
          const imgs = post ? [post.img0, post.img1, post.img2, post.img3].filter(Boolean) : []
          const uname = r.target?.startsWith("users/") ? users?.find((u: any) => rid(u) === r.target.slice(6))?.username : ""
          return (
            <div key={rid(r)} className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3 text-sm">
              <div className="flex justify-between gap-2"><span className="font-medium">Reported by {r.reporterName}</span><span className="shrink-0 text-xs text-muted-foreground">{r.at ? ago(r.at) + " ago" : ""}</span></div>
              <div>Reason: {r.reason}</div>
              {pid && (post ? <div className="rounded-lg bg-background/60 p-2"><div className="text-xs text-muted-foreground">Post by <span className="font-medium text-foreground">{post.authorName}</span> · {ago(post.createdAt)} ago · {post.views} views</div>{post.text && <div className="mt-1 whitespace-pre-wrap break-words">{post.text}</div>}{imgs.length > 0 && <div className="mt-2 flex gap-2">{imgs.map((u: string, i: number) => <img key={i} src={u} alt="" className="size-20 rounded-md object-cover" loading="lazy" />)}</div>}</div> : <div className="text-xs text-muted-foreground">This post is no longer available (already removed).</div>)}
              {uname && <div className="text-xs text-muted-foreground">User: {uname}</div>}
              {!pid && !uname && <div className="break-all text-xs text-muted-foreground">{r.target}</div>}
              <div className="flex flex-wrap gap-2">{r.target?.startsWith("orders/") && <><Button size="sm" variant="outline" onClick={() => act("adminOrder", { orderId: r.target.slice(7), decision: "refund" })}>Refund buyer</Button><Button size="sm" variant="outline" onClick={() => act("adminOrder", { orderId: r.target.slice(7), decision: "pay" })}>Pay seller</Button></>}{pid && post && <Button size="sm" variant="outline" onClick={() => act("deletePost", { postId: pid })}>Remove post</Button>}<Button size="sm" onClick={() => act("adminReport", { id: rid(r) })}>Close</Button></div>
            </div>
          )
        })}
      </Card>
          </>}
          {sec === "users" && <>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Users</div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search username" aria-label="Search users" />
        {found.slice(0, 20).map((u) => <div key={rid(u)} className="flex items-center justify-between gap-2 text-sm"><span>{u.username} <span className="text-muted-foreground">Lv {u.level}</span></span><span className="flex gap-1"><Button size="xs" variant="outline" onClick={() => act("adminVerify", { userId: rid(u), verified: !u.verified })}>{u.verified ? "Unverify" : "Blue tick"}</Button>{!u.verified && <Button size="xs" variant="outline" onClick={() => act("adminVerify", { userId: rid(u), verified: true, kind: "gold" })}>Gold tick</Button>}<Button size="xs" variant="outline" onClick={() => act("adminSuspend", { userId: rid(u), suspended: true })}>Suspend</Button><Button size="xs" variant="ghost" onClick={() => act("adminSuspend", { userId: rid(u), suspended: false })}>Restore</Button></span></div>)}
      </Card>
          </>}
          {sec === "support" && (chat ? <>
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setChat(null)}>‹ All messages</Button>
            <Thread uid={chat} admin />
          </> : <div className="flex flex-col gap-2">
            {!(threads ?? []).length && <div className="text-sm text-muted-foreground">No messages yet.</div>}
            {(threads ?? []).map((t) => <button key={rid(t)} onClick={() => setChat(rid(t))} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-card px-4 py-3 text-left"><span className="min-w-0"><span className="block font-semibold">{t.name}</span><span className="block truncate text-xs text-muted-foreground">{t.lastBy === "admin" ? "You: " : ""}{t.last}</span></span><span className="flex shrink-0 flex-col items-end gap-1"><span className="text-[10px] text-muted-foreground">{ago(t.at)}</span>{t.unread && <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">New</span>}</span></button>)}
          </div>)}
          {sec === "faucet" && (() => {
            const nowS = Date.now() / 1000
            const rows = (fau ?? []).map((f) => {
              const live = nowS < f.start + 86400
              const part = live ? Math.max(0, nowS - f.start) / 86400 * 1e6 : 0
              const done = (f.banked ?? 0) + (live || f.done ? 0 : 1e6)
              return { id: rid(f), name: (users ?? []).find((u) => rid(u) === rid(f))?.username ?? rid(f).slice(0, 8), runs: f.runs ?? 0, live, total: done + part, start: f.start }
            }).sort((a, b) => b.total - a.total)
            const owed = rows.reduce((n, r) => n + r.total, 0)
            return <>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Users" value={String(rows.length)} />
                <Stat label="Running now" value={String(rows.filter((r) => r.live).length)} />
                <Stat label="SKR accrued" value={(owed / 1e6).toFixed(2)} />
              </div>
              <SkrWallet />
              <Card className="flex flex-col gap-2">
                <div className="font-semibold">SKR payouts waiting ({(skrPays ?? []).length})</div>
                {!(skrPays ?? []).length && <div className="text-sm text-muted-foreground">No claims waiting.</div>}
                {(skrPays ?? []).map((k) => <div key={rid(k)} className="flex flex-col gap-2 rounded-xl bg-secondary/60 p-3 text-sm">
                  <div className="flex justify-between"><b>{k.username}</b><span className="tabular-nums">{(k.amount / 1e6).toFixed(2)} SKR</span></div>
                  <div className="break-all font-mono text-xs text-muted-foreground">{k.address}</div>
                  <div className="flex gap-2"><Button size="xs" onClick={() => act("adminSkrPay", { id: rid(k), sig: "" })}>Mark paid</Button><Button size="xs" variant="outline" onClick={() => act("adminSkrReject", { id: rid(k) })}>Return to faucet</Button></div>
                </div>)}
              </Card>
              <Card className="flex flex-col gap-2">
                <div className="font-semibold">Faucet users</div>
                {rows.length === 0 && <div className="text-sm text-muted-foreground">Nobody has activated the faucet yet.</div>}
                {rows.slice(0, 100).map((r) => <div key={r.id} className="flex items-center justify-between gap-2 text-sm"><span>{r.name} <span className="text-muted-foreground">{r.runs} run{r.runs === 1 ? "" : "s"} · {r.live ? "running" : "idle"}</span></span><span className="tabular-nums">{(r.total / 1e6).toFixed(4)} SKR</span></div>)}
              </Card>
            </>
          })()}
          {sec === "creators" && <CreatorQueue />}
          {sec === "tasks" && <>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Tasks</div>
        {(tasks ?? []).filter((t) => t.status === "active").slice(0, 15).map((t) => <div key={rid(t)} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{t.title}</span><Button size="xs" variant="outline" onClick={() => act("taskCancel", { taskId: rid(t) })}>Close and refund</Button></div>)}
      </Card>
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Start a community challenge</div>
        <Input placeholder="Title" value={ch.title} onChange={(e) => setCh({ ...ch, title: e.target.value })} aria-label="Challenge title" />
        <div className="grid grid-cols-2 gap-2"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={ch.kind} onChange={(e) => setCh({ ...ch, kind: e.target.value })} aria-label="Activity"><option value="post">Posts</option><option value="comment">Comments</option><option value="task">Tasks completed</option><option value="checkin">Check-ins</option></select><Input placeholder="Community goal" value={ch.goal} onChange={(e) => setCh({ ...ch, goal: e.target.value })} inputMode="numeric" aria-label="Goal" /><Input placeholder="Days" value={ch.days} onChange={(e) => setCh({ ...ch, days: e.target.value })} inputMode="numeric" aria-label="Days" /><Input placeholder="Reward (USDC each)" value={ch.reward} onChange={(e) => setCh({ ...ch, reward: e.target.value })} inputMode="decimal" aria-label="Reward" /></div>
        <Button onClick={() => act("adminChallenge", { title: ch.title, kind: ch.kind, goal: Number(ch.goal), days: Number(ch.days), reward: toMicro(ch.reward), minContrib: 1 })}>Start challenge</Button>
      </Card>
          </>}
          {sec === "settings" && <>
      <MoveImages />
      <Card className="flex flex-col gap-2">
        <div className="font-semibold">Settings</div>
        {FIELDS.map(([k, l, sc]) => <label key={k} className="flex items-center justify-between gap-3 text-sm"><span>{l}</span><Input className="w-32" value={vals[k] ?? String(Number(((cfg[k] ?? 0) / sc).toFixed(6)))} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} inputMode="decimal" aria-label={l} /></label>)}
        <Button onClick={() => act("adminConfig", Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Math.round(Number(v) * (FIELDS.find((f) => f[0] === k)?.[2] ?? 1))])))}>Save settings</Button>
        <label className="flex flex-col gap-1 text-sm">Treasury Solana address (receives deposits)<Input value={tre} onChange={(e) => setTre(e.target.value)} placeholder="Wallet address that holds the USDC" aria-label="Treasury address" /></label>
        <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => act("adminConfig", { treasury: tre.trim() })}>Save treasury</Button><Button variant="outline" size="sm" onClick={() => act("adminConfig", { deposits: !cfg.deposits })}>Deposits: {cfg.deposits ? "on" : "off"}</Button></div>
        <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => act("adminConfig", { faucet: !cfg.faucet })}>Test credits: {cfg.faucet ? "on" : "off"}</Button><Button variant="outline" size="sm" onClick={() => act("adminConfig", { signups: !cfg.signups })}>Sign-ups: {cfg.signups ? "open" : "paused"}</Button></div>
      </Card>
          </>}
      </>
    </Page>
  )
}
