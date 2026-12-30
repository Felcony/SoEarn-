import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react"
import { useSharedFeeds } from "@/lib/shared-feeds"
import { ReceiptCard } from "@/components/tx-receipt"
import { Bookmark, Heart, MoreVertical, Pin, Pencil, MessageCircle, Eye, Trash2, Flag, ImagePlus, Plus, X, ArrowLeft, Share2, BarChart3, Repeat2 } from "lucide-react"
import { Link as RLink, useLocation, useNavigate } from "react-router"
import type { ComponentProps } from "react"
import { earn } from "@/lib/bounded"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Checklist } from "@/components/welcome"
import { TipButton } from "@/components/tip"
import { Avatar, Linkify, Card, Empty, MyStrip, RankBadge, Page, Pill, Skeleton, Tick, EmosTag, Verified, ZoomImage, shrinkProof } from "@/components/bits"
import { postImages, uploadImage } from "@/lib/upload"
import { Tr } from "@/components/translate"
import { SwapOverlay, TokenCard } from "@/components/trade"
import { resolveToken, type Tok } from "@/lib/trade"
import { LaunchButton } from "@/components/launch"
import { StoriesBar } from "@/pages/stories"
import { affinity, learn, knowsAuthor, markSeen, markActed, postPenalty, mergeProfile, exportProfile, isDirty, markClean } from "@/lib/interest"
import { badgeOf } from "@/components/bits"
import { ago, rank, rid, useApp, USD, type Post } from "@/lib/app"
import { useLive, rewake } from "@/hooks/use-live"
import { usePubViews } from "@/lib/pubviews"
import { cn } from "@/lib/utils"

/** A fixed topic list. Posts are matched by keywords in their text, so nobody can create or game a topic. */
const TOPICS: [string, RegExp][] = [
  ["Solana", /\bsolana\b|\bsol\b|\bsolflare\b|\bphantom\b/i],
  ["Memecoins", /\bmeme(coin)?s?\b|\bpump\b|\bbonk\b|\bwif\b/i],
  ["NFTs", /\bnfts?\b|\bmint(ed|ing)?\b|\bcollection\b/i],
  ["DeFi", /\bdefi\b|\bswap\b|\bstak(e|ing)\b|\byield\b|\bliquidity\b/i],
  ["Airdrops", /\bairdrops?\b|\bfarming\b|\bwhitelist\b/i],
  ["Trading", /\btrad(e|ing|er)s?\b|\bchart\b|\bbull(ish)?\b|\bbear(ish)?\b/i],
  ["Dev", /\bdev(eloper)?s?\b|\bcode\b|\bbuild(ing)?\b|\bgithub\b/i],
  ["Tasks", /\btasks?\b|\bearn(ing)?\b|\busdc\b|\bsurvey\b/i],
]

const seen = new Map<string, number>()
/** Posts this person saw before they counted as a genuine viewer; sent again once they qualify. */
const unpaid = new Set<string>()
const ACTION_RE = /\s*(Activate yours|Mint yours|Trade it|Swap now|Swap \$5 or more and open yours|Enter the battle|Vote or start a duel|Open yours now|Join the task|Join the program):\s*https:\/\/soearn\.emostically\.com(\/[^\s]*)/
const ACTION_LABEL: Record<string, string> = { "Activate yours": "Activate your faucet", "Mint yours": "Mint your own NFT", "Trade it": "View and trade the token", "Swap now": "Swap and win SKR", "Swap $5 or more and open yours": "Swap and win SKR", "Enter the battle": "Enter the battle", "Vote or start a duel": "Vote or start a duel", "Open yours now": "Open EMOS packs", "Join the task": "View the task", "Join the program": "Join Original Content Rewards" }
/** Posts made by the app show a button instead of a raw link. */
function FaucetButton({ text }: { text: string }) {
  const nav = useNavigate()
  const m = text.match(ACTION_RE)
  if (!m || m[1] === "Trade it") return null
  return <button onClick={(e) => { e.stopPropagation(); nav(m[2]) }} className="mt-3 w-full rounded-full bg-primary py-2.5 text-sm font-semibold text-primary-foreground">{ACTION_LABEL[m[1]]}</button>
}
/** Text with the author's own @tag turned into a link to their profile. */
function Mentions({ text, authorId, authorName }: { text: string; authorId?: string; authorName?: string }) {
  const tag = authorName ? `@${authorName}` : ""
  if (!tag || !authorId || !text.includes(tag)) return <Linkify text={text} />
  const parts = text.split(tag)
  return <>{parts.map((x, i) => <span key={i}>{i > 0 && <Link to={`/u/${authorId}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-primary">{tag}</Link>}<Linkify text={x} /></span>)}</>
}
/** Loads a receipt only when it scrolls into view, so a long feed does not ask Solana for every one at once. */
function LazyReceipt({ sig }: { sig: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: "300px" })
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return <div ref={ref} className="mt-3 min-h-24" onClick={(e) => e.stopPropagation()}>{seen && <><ReceiptCard sig={sig} /><a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer noopener" className="mt-2 block text-center text-xs text-muted-foreground underline">Full details on Solscan</a></>}</div>
}
function ClampText({ text: raw, authorId, authorName }: { text: string; authorId?: string; authorName?: string }) {
  const proof = /just withdrew/i.test(raw) ? raw.match(/https:\/\/solscan\.io\/tx\/([1-9A-HJ-NP-Za-km-z]{60,90})/) : null
  const text = (proof ? raw.replace(/\n*[^\n]*https:\/\/solscan\.io\/tx\/\S+/, "") : raw).replace(ACTION_RE, "")
  const [open, setOpen] = useState(false)
  const long = text.length > 280 || text.split("\n").length > 6
  return (
    <div>
      <p className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed ${long && !open ? "line-clamp-6" : ""}`}><Mentions text={text} authorId={authorId} authorName={authorName} /></p>
      <FaucetButton text={raw} />
      {proof && <LazyReceipt sig={proof[1]} />}
      {long && <button className="mt-1 text-sm font-semibold text-primary" onClick={(e) => { e.stopPropagation(); setOpen(!open) }}>{open ? "Show less" : "Show more"}</button>}
    </div>
  )
}

type RunFn = (a: string, d: object, o?: object) => Promise<any>
/** Views are collected and sent together every 20 seconds, 12 posts per call. The queue is also saved on the phone, so closing the app never loses views. */
const viewQ = new Set<string>()
let viewTimer: ReturnType<typeof setTimeout> | undefined
let viewRun: RunFn | undefined
const VQ_KEY = "soearn_viewq"
function saveQ() { try { if (viewQ.size) localStorage.setItem(VQ_KEY, JSON.stringify([...viewQ].slice(0, 60))); else localStorage.removeItem(VQ_KEY) } catch { /* storage unavailable */ } }
export async function flushViews(run: RunFn | undefined = viewRun) {
  clearTimeout(viewTimer); viewTimer = undefined
  if (!run) return
  while (viewQ.size) {
    const ids = [...viewQ].slice(0, 12)
    ids.forEach((i) => viewQ.delete(i))
    const r = await run("viewBatch", { postIds: ids }, { quiet: true })
    if (r?.ok && Array.isArray(r.unpaid)) r.unpaid.forEach((i: string) => unpaid.add(i))
    else if (!r?.ok) { ids.forEach((i) => viewQ.add(i)); saveQ(); return }
    saveQ()
  }
}
function queueView(pid: string, run: RunFn) {
  viewRun = run
  viewQ.add(pid)
  saveQ()
  if (viewQ.size >= 12) void flushViews(run)
  else if (!viewTimer) viewTimer = setTimeout(() => void flushViews(run), 20_000)
}
/** Views saved before the app was closed are sent when it opens again. */
export function resumeViews(run: RunFn) {
  viewRun = run
  try { const old = JSON.parse(localStorage.getItem(VQ_KEY) ?? "[]"); if (Array.isArray(old)) old.slice(0, 60).forEach((i: unknown) => typeof i === "string" && viewQ.add(i)) } catch { /* ignore */ }
  if (viewQ.size) void flushViews(run)
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushViews() })
  window.addEventListener("pagehide", () => { void flushViews() })
}
export async function replayViews(run: RunFn) {
  for (const pid of [...unpaid].slice(0, 30)) { unpaid.delete(pid); viewQ.add(pid) }
  await flushViews(run)
}

export async function sharePost(id: string, text?: string) {
  const url = `https://soearn.emostically.com/p/${encodeURIComponent(id)}`
  try { if (navigator.share) { await navigator.share({ url, text: (text ?? "").slice(0, 100) }); return } } catch (e) { if ((e as Error)?.name === "AbortError") return }
  try { await navigator.clipboard.writeText(url); toast.success("Link copied") } catch { toast.error("Could not copy link") }
}

/** A profile link that does nothing when you are already on that profile, so Back never loops through duplicates. */
function Link(props: ComponentProps<typeof RLink>) {
  const loc = useLocation()
  const { onClick, ...rest } = props
  return <RLink {...rest} onClick={(e) => { if (typeof props.to === "string" && props.to === loc.pathname) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }) } onClick?.(e) }} />
}

export function PollBox({ post }: { post: Post }) {
  const { uid } = useApp()
  const pid = rid(post)
  const opts = String((post as any).pollOpts ?? "").split("\n").filter(Boolean)
  const base = String((post as any).pollC ?? "").split(",").map((x) => Number(x) || 0)
  const { data: vote } = useLive<{ opt: number }>(uid && opts.length ? `pollVotes/${pid}/by/${uid}` : null)
  const [mine, setMine] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  if (!opts.length) return null
  const myOpt = mine ?? (vote ? vote.opt : null)
  const end = Number((post as any).pollEnd ?? 0)
  const ended = Date.now() / 1000 >= end
  const counts = opts.map((_, i) => (base[i] ?? 0) + (mine !== null && !vote && mine === i ? 1 : 0))
  const total = counts.reduce((a, b) => a + b, 0)
  const show = myOpt !== null || ended
  async function pick(i: number) {
    if (busy || show || !uid) return
    setBusy(true)
    const r: any = await earn("pollVote", { postId: pid, option: i })
    setBusy(false)
    if (r?.ok !== false) setMine(i); else toast.error(r?.error || r?.message || "Could not vote")
  }
  const left = Math.max(0, end - Date.now() / 1000)
  const leftTxt = left > 86400 ? `${Math.ceil(left / 86400)} days left` : left > 3600 ? `${Math.ceil(left / 3600)} hours left` : `${Math.max(1, Math.ceil(left / 60))} min left`
  return (
    <div className="mt-2 flex flex-col gap-2">
      {opts.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0
        const inner = (
          <>
            <div className={cn("absolute inset-y-0 left-0", myOpt === i ? "bg-primary/40" : "bg-secondary")} style={{ width: `${pct}%` }} />
            <div className="relative flex items-center justify-between gap-2"><span className="min-w-0 break-words font-medium">{o}{myOpt === i ? " ✓" : ""}</span><span className="font-semibold">{pct}%</span></div>
          </>
        )
        return show || !uid ? (
          <div key={i} className="relative overflow-hidden rounded-lg border px-3 py-2.5 text-[15px]">{inner}</div>
        ) : (
          <button key={i} disabled={busy} onClick={() => pick(i)} className="relative overflow-hidden rounded-lg border border-primary/60 px-3 py-2.5 text-left text-[15px] text-primary active:opacity-70 disabled:opacity-60">{inner}</button>
        )
      })}
      <div className="text-xs text-muted-foreground">{total} {total === 1 ? "vote" : "votes"} · {ended ? "Final results" : leftTxt}</div>
    </div>
  )
}

export function QuoteCard({ id }: { id: string }) {
  const { data: q } = useLive<Post | null>(`posts/${id}`)
  const { data: au } = useLive<{ avatar?: string }>(q ? `users/${q.authorId}` : null)
  if (!q) return null
  return (
    <Link to={`/p/${id}`} className="block rounded-2xl border p-3 hover:bg-secondary/40">
      <div className="flex items-center gap-2"><Avatar name={q.authorName} color={au?.avatar ?? q.avatar} size={24} /><span className="truncate text-sm font-semibold">{q.authorName}</span><span className="text-xs text-muted-foreground">{ago(q.createdAt)}</span></div>
      {q.text && <p className="mt-1.5 line-clamp-5 whitespace-pre-wrap break-words text-[15px]">{(q as any).gateMint ? "🔒 Holders-only post" : q.text}</p>}
      {(q as any).img0 && <img src={(q as any).img0} alt="" className="mt-2 max-h-48 w-full rounded-xl object-cover" loading="lazy" />}
    </Link>
  )
}

function RepostButton({ post, pid }: { post: Post; pid: string }) {
  const { uid, run } = useApp()
  const [open, setOpen] = useState(false)
  const [quote, setQuote] = useState(false)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const root = post.quoteOf && !post.text ? post.quoteOf : pid
  async function send(t: string) {
    if (!uid) return toast.error("Sign in first.")
    setBusy(true)
    const r: any = await run("repost", { postId: root, text: t })
    setBusy(false)
    if (r?.ok) { toast.success(t ? "Quote posted" : "Reposted"); setOpen(false); setQuote(false); setText("") }
    else toast.error(r?.error || r?.message || "Could not repost.")
  }
  return (
    <>
      <button className="flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-secondary" onClick={() => { setQuote(false); setOpen(true) }} aria-label="Repost"><Repeat2 className="size-6" />{post.reposts ? post.reposts : ""}</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side={quote ? "top" : "bottom"} className="mx-auto max-w-2xl rounded-2xl">
          <SheetHeader><SheetTitle>{quote ? "Quote post" : "Repost"}</SheetTitle></SheetHeader>
          {!quote ? (
            <div className="flex flex-col gap-2 px-4 pb-6">
              <Button variant="outline" size="lg" className="justify-start" disabled={busy} onClick={() => send("")}><Repeat2 />Repost</Button>
              <Button variant="outline" size="lg" className="justify-start" onClick={() => setQuote(true)}><Pencil />Quote</Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 px-4 pb-6">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Add a comment" className="min-h-24 max-h-[30dvh] overflow-y-auto [field-sizing:fixed]" aria-label="Quote text" />
              <QuoteCard id={root} />
              <Button disabled={busy || !text.trim()} onClick={() => send(text)}>{busy ? "Posting…" : "Post"}</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

/** Pinned post ids, read once by the feed and shared with every card. */
const PinCtx = createContext<string[]>([])
/** True while the element is within about two screens of the viewport. Cards subscribe to their own documents only then. */
function useNear(ref: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "900px 0px" })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return near
}

export function PostCard({ post, onComment }: { post: Post; onComment: (p: Post) => void }) {
  const { uid, run } = useApp()
  const isRp = !!post.quoteOf && !post.text
  const { data: orig } = useLive<Post | null>(isRp ? `posts/${post.quoteOf}` : null)
  if (!isRp) return <PostCardBase post={post} onComment={onComment} />
  if (!orig) return null
  const mine = post.authorId === uid
  return (
    <div>
      <div className="flex items-center gap-2 pt-3 text-xs font-medium text-muted-foreground">
        <Repeat2 className="size-3.5" />{mine ? "You" : post.authorName} reposted
        {mine && <button className="ml-auto rounded-full border px-2.5 py-0.5" onClick={() => run("deletePost", { postId: rid(post) })}>Undo</button>}
      </div>
      <PostCardBase post={{ ...orig, _key: post.quoteOf } as Post} onComment={onComment} />
    </div>
  )
}

function PostCardBase({ post, onComment }: { post: Post; onComment: (p: Post) => void }) {
  const { uid, run, admin, profile } = useApp()
  const [editing, setEditing] = useState(false)
  const [etext, setEtext] = useState("")
  const [menu, setMenu] = useState(false)
  const [delArm, setDelArm] = useState(false)
  const bk = badgeOf(profile as any)
  const elim = bk === "gold" ? 4000 : 2500
  const pinnedMine = (profile as any)?.pinnedPost === (post._key ?? post.id)
  const pid = rid(post)
  const ref = useRef<HTMLDivElement>(null)
  const near = useNear(ref)
  const { data: liked } = useLive<object | null>(near && uid ? `postLikes/${pid}/by/${uid}` : null)
  const { data: saved } = useLive<object | null>(near && uid ? `bookmarks/${uid}/list/${pid}` : null)
  const { data: author } = useLive<{ verified?: boolean; badge?: string; badgeUntil?: number; avatar?: string; level?: number }>(near ? `users/${post.authorId}` : null)
  const { data: following } = useLive<object | null>(near && uid && post.authorId !== uid ? `follows/${uid}/list/${post.authorId}` : null)
  // Like, save and follow are toggles: until the card knows the real state, a tap does nothing instead of flipping the wrong way.
  const likeKnown = !uid || liked !== undefined, saveKnown = !uid || saved !== undefined, followKnown = !uid || following !== undefined
  useEffect(() => {
    if (!uid || !ref.current) return
    let timer: ReturnType<typeof setTimeout>
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(timer)
      if (e.isIntersecting) timer = setTimeout(() => { const t = Date.now(); if (t - (seen.get(pid) ?? 0) > 30 * 60_000) { seen.set(pid, t); if (post.authorId !== uid) learn("view", post); markSeen(pid); queueView(pid, run as never) } }, 1500)
    }, { threshold: 0.6 })
    io.observe(ref.current)
    return () => { clearTimeout(timer); io.disconnect() }
  }, [uid, pid, post.authorId, run])
  const gm = (post as any).gateMint as string | undefined
  const [unlocked, setUnlocked] = useState("")
  const [ubusy, setUbusy] = useState(false)
  const [swapTok, setSwapTok] = useState<Tok | null>(null)
  const { data: myUnlock } = useLive<any>(near && gm && uid ? `unlocks/${uid}/list/${pid}` : null)
  useEffect(() => {
    if (!gm || unlocked || !(myUnlock || post.authorId === uid)) return
    void (async () => { const r: any = await earn("unlockPost", { postId: pid }); if (r?.ok !== false && r?.text) setUnlocked(r.text) })()
  }, [gm, !!myUnlock, uid]) // eslint-disable-line react-hooks/exhaustive-deps
  async function unlock(afterSwap = false) {
    setUbusy(true)
    const r: any = await earn("unlockPost", { postId: pid })
    if (r?.ok !== false && r?.text) { setUbusy(false); setUnlocked(r.text); return }
    if (afterSwap) { setUbusy(false); return }
    const msg = String(r?.error || r?.message || "Could not unlock.")
    // Not holding enough of the token: take them straight to buying it.
    if (gm && /^Hold at least/i.test(msg)) {
      const t = await resolveToken(gm).catch(() => null)
      setUbusy(false)
      if (t) { toast.message(`You need ${(post as any).gateMin ?? 1} $${(post as any).gateSymbol ?? t.symbol} to unlock this. Buy it here, then tap Unlock again.`); setSwapTok(t); return }
    }
    setUbusy(false)
    toast.error(msg)
  }
  const mine = post.authorId === uid
  const pinIds = useContext(PinCtx)
  const isPinned = pinIds.includes(pid)
  return (
    <div ref={ref} className="border-b">
      {isPinned && <div className="flex items-center gap-1 pt-3 text-xs font-medium text-muted-foreground"><Pin className="size-3.5" />Pinned by SoEarn</div>}
      <div className="flex flex-col gap-3 py-4">
        <div className="flex items-center gap-3">
          <Link to={`/u/${post.authorId}`}><Avatar name={post.authorName} color={author?.avatar ?? post.avatar} size={48} /></Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Link to={`/u/${post.authorId}`} className="min-w-0 break-words text-lg font-semibold leading-tight">{post.authorName}</Link>
              <Verified u={author} /><EmosTag id={post.authorId} />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>{ago(post.createdAt)}{(post as any).editedAt ? " · edited" : ""}</span>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-1.5 py-0.5 text-xs font-semibold"><RankBadge level={author?.level ?? 1} size={16} />Lv {author?.level ?? 1}</span>
              {!mine && !following && <button className="rounded-full border px-3 py-0.5 text-xs font-semibold" onClick={() => { if (!followKnown) return; learn("follow", post); run("follow", { userId: post.authorId }, { quiet: true }) }}>Follow</button>}
            </div>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="More options" onClick={() => { setDelArm(false); setMenu(true) }}><MoreVertical /></Button>
          <Sheet open={menu} onOpenChange={setMenu}>
            <SheetContent side="bottom" className="mx-auto max-w-2xl gap-0 rounded-t-2xl pb-6">
              <SheetHeader className="pb-1"><SheetTitle className="text-left">Post options</SheetTitle></SheetHeader>
              <div className="flex flex-col px-2">
                {admin && <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base hover:bg-secondary" onClick={() => { setMenu(false); void run("adminPin", { postId: pid, pinned: !isPinned }) }}><Pin className="size-5" />{isPinned ? "Unpin from the top of the feed" : "Pin to the top of the feed"}</button>}
                {mine && bk && !gm && <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base hover:bg-secondary" onClick={() => { setMenu(false); setEtext(post.text); setEditing(true) }}><Pencil className="size-5" />Edit post</button>}
                {mine && bk && <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base hover:bg-secondary" onClick={async () => { setMenu(false); const r = await run("pinPost", { postId: pinnedMine ? "" : pid }); if (r.ok) toast.success(pinnedMine ? "Unpinned" : "Pinned to your profile") }}><Pin className="size-5" />{pinnedMine ? "Unpin from profile" : "Pin to profile"}</button>}
                {(mine || admin) && <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-destructive hover:bg-secondary" onClick={() => { if (!delArm) { setDelArm(true); return } setMenu(false); void run("deletePost", { postId: pid }) }}><Trash2 className="size-5" />{delArm ? "Tap again to delete this post" : "Delete post"}</button>}
                {!mine && <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base hover:bg-secondary" onClick={async () => { setMenu(false); const r = await run("report", { target: `posts/${pid}`, reason: "Reported from feed" }); if (r.ok) toast.success("Reported") }}><Flag className="size-5" />Report post</button>}
              </div>
            </SheetContent>
          </Sheet>
        </div>
        {swapTok && <SwapOverlay buy={swapTok} onClose={() => { setSwapTok(null); void unlock(true) }} />}
        {gm && !unlocked && <div className="mt-3 flex flex-col gap-2 rounded-xl border border-primary/40 bg-primary/10 p-3"><div className="text-sm font-semibold">{post.text}</div>{uid && <Button size="sm" disabled={ubusy} onClick={() => void unlock()}>{ubusy ? "Checking…" : "Unlock"}</Button>}</div>}
        {gm && !!unlocked && <div className="mt-3 rounded-xl border border-primary/40 bg-primary/10 p-3"><div className="mb-1 text-xs font-semibold text-primary">Holders-only</div><p className="whitespace-pre-wrap break-words text-[15px]">{unlocked}</p></div>}
        {!gm && post.text && <div className="cursor-pointer" onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a")) onComment(post) }}><Tr text={post.text}>{(t) => <ClampText text={t} authorId={post.authorId} authorName={post.authorName} />}</Tr></div>}
        {!gm && post.text && <TokenCard text={post.text} />}
        {!gm && !!(post as any).pollOpts && <PollBox post={post} />}
        <PostImages post={post} />
        {!!post.quoteOf && <QuoteCard id={post.quoteOf} />}
        <Sheet open={editing} onOpenChange={setEditing}>
          <SheetContent side="top" className="mx-auto max-w-2xl rounded-b-2xl">
            <SheetHeader><SheetTitle>Edit post</SheetTitle></SheetHeader>
            <div className="flex flex-col gap-3 px-4 pb-6">
              <Textarea value={etext} onChange={(e) => setEtext(e.target.value)} maxLength={elim} className="min-h-32 max-h-[40dvh] overflow-y-auto [field-sizing:fixed]" aria-label="Edit text" />
              <div className="text-right text-xs text-muted-foreground">{etext.length}/{elim}</div>
              <Button disabled={!etext.trim()} onClick={async () => { const r = await run("editPost", { postId: pid, text: etext }); if (r.ok) { toast.success("Post updated"); setEditing(false) } }}>Save</Button>
            </div>
          </SheetContent>
        </Sheet>
        <div className="-mx-3 flex items-center justify-between text-sm text-muted-foreground">
          <button className={cn("flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-secondary", liked && "text-pink-400")} onClick={() => { if (!likeKnown) return; if (!liked) { learn("like", post); markActed(pid) } run("like", { postId: pid }, { quiet: true }) }} aria-label="Like"><Heart className={cn("size-6", liked && "fill-current")} />{post.likes}</button>
          <button className="flex min-h-11 items-center gap-2 rounded-full px-3 hover:bg-secondary" onClick={() => onComment(post)} aria-label="Comments"><MessageCircle className="size-6" />{post.comments}</button>
          {!gm && <RepostButton post={post} pid={pid} />}
          <span className="flex min-h-11 items-center gap-2 px-3"><Eye className="size-6" />{post.views}</span>
          <TipButton userId={post.authorId} name={post.authorName} compact />
          <LaunchButton post={post} />
          <button className="flex min-h-11 items-center rounded-full px-3 hover:bg-secondary" onClick={() => sharePost(pid, post.text)} aria-label="Share"><Share2 className="size-6" /></button>
          <button className={cn("flex min-h-11 items-center rounded-full px-3 hover:bg-secondary", saved && "text-primary")} onClick={() => { if (!saveKnown) return; if (!saved) { learn("save", post); markActed(pid) } run("bookmark", { postId: pid }, { quiet: true }) }} aria-label="Save"><Bookmark className={cn("size-6", saved && "fill-current")} /></button>
        </div>
      </div>
    </div>
  )
}

export function Comments({ post, onClose }: { post: Post | null; onClose: () => void }) {
  const { run, uid, profile, admin } = useApp()
  const [delC, setDelC] = useState<{ id: string } | null>(null)
  const [delArmC, setDelArmC] = useState(false)
  const pid = post ? rid(post) : null
  const pubN = usePubViews(pid)
  const { data: list } = useLive<any[]>(pid ? `comments/${pid}/list` : null, { sort: { at: 1 }, limit: 100 })
  const { data: cl } = useLive<any[]>(pid ? `commentLikes/${pid}/list` : null, { limit: 1000 })
  const gated = !!(post as any)?.gateMint && post?.authorId !== uid
  const { data: myUnlockC } = useLive<any>(gated && uid ? `unlocks/${uid}/list/${pid}` : null)
  const lockedOut = gated && !myUnlockC
  const likeCount = useMemo(() => { const m = new Map<string, number>(); for (const x of cl ?? []) m.set(x.cid, (m.get(x.cid) ?? 0) + 1); return m }, [cl])
  const likedByMe = useMemo(() => new Set((cl ?? []).filter((x) => x.uid === uid).map((x) => x.cid as string)), [cl, uid])
  const keep = () => { try { if (pid && location.pathname === "/") sessionStorage.setItem("soearn_reopen", pid) } catch { /* ignore */ }; if (location.pathname.startsWith("/u/")) onClose() }
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [to, setTo] = useState<{ id: string; name: string } | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!pid) return
    let popped = false
    history.pushState({ soearnPost: pid }, "", `/p/${pid}`)
    const onPop = () => { popped = true; closeRef.current() }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      if (!popped && history.state?.soearnPost === pid) history.back()
    }
  }, [pid])
  const boxRef = useRef<HTMLTextAreaElement>(null)
  // On phones the keyboard covers the bottom of the page. Follow the visible area so the reply bar stays above it.
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null)
  useEffect(() => {
    const v = window.visualViewport
    if (!v || !post) return
    const sync = () => setVv({ h: v.height, top: v.offsetTop })
    sync()
    v.addEventListener("resize", sync); v.addEventListener("scroll", sync)
    return () => { v.removeEventListener("resize", sync); v.removeEventListener("scroll", sync) }
  }, [post])
  useEffect(() => { setText(""); setTo(null) }, [pid])
  useEffect(() => {
    if (!post) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = prev }
  }, [post])
  async function send() {
    if (!pid) return
    setBusy(true)
    const r = await run<{ paid: number; why?: string }>("comment", { postId: pid, text, ...(to ? { replyTo: to.id } : {}) })
    if (r.ok && post) { learn("comment", post); markActed(rid(post)) }
    setBusy(false)
    if (r.ok) {
      setText("")
      setTo(null)
    }
  }
  if (!post) return null
  return (
    <div className="fixed inset-x-0 top-0 z-50 flex flex-col bg-background" style={vv ? { height: vv.h, transform: `translateY(${vv.top}px)` } : { height: "100dvh" }} role="dialog" aria-label="Post">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-4 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <button aria-label="Back" onClick={onClose} className="rounded-full p-2 hover:bg-secondary"><ArrowLeft className="size-6" /></button>
        <div className="text-xl font-bold">Post</div>
        <button aria-label="Share" className="ml-auto rounded-full p-2 hover:bg-secondary" onClick={() => pid && sharePost(pid, post.text)}><Share2 className="size-6" /></button>
      </div>
      <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-4 pb-6">
        <div className="flex items-center gap-3">
          <Link to={`/u/${post.authorId}`} onClick={keep}><Avatar name={post.authorName} color={post.avatar} size={48} /></Link>
          <div className="min-w-0"><div className="truncate text-lg font-semibold"><Link to={`/u/${post.authorId}`} onClick={keep}>{post.authorName}</Link> <Tick id={post.authorId} size={18} /></div><div className="text-sm text-muted-foreground">{ago(post.createdAt)}</div></div>
        </div>
        {post.text && <div className="mt-3"><Tr text={post.text}>{(t) => <div><p className="whitespace-pre-wrap break-words text-[17px] leading-relaxed"><Mentions text={t.replace(ACTION_RE, "")} authorId={post.authorId} authorName={post.authorName} /></p><FaucetButton text={t} /></div>}</Tr></div>}
        <div className="mt-3"><PostImages post={post} /></div>
        {!!(post as any).pollOpts && <PollBox post={post} />}
        {!!post.quoteOf && <div className="mt-3"><QuoteCard id={post.quoteOf} /></div>}
        <div className="mt-3 flex gap-5 border-y py-3 text-sm text-muted-foreground"><span><b className="text-foreground">{post.likes ?? 0}</b> likes</span><span><b className="text-foreground">{list?.length ?? post.comments ?? 0}</b> replies</span><span><b className="text-foreground">{(post.views ?? 0) + pubN}</b> views</span></div>
        <div className="mt-4 flex flex-col gap-4">
        {lockedOut && <div className="py-8 text-center text-sm text-muted-foreground">🔒 Unlock this post to see the replies.</div>}
         {!lockedOut && !!list?.length && <div className="flex flex-col gap-4">
          {(() => {
            const kids = new Map<string, any[]>()
            const tops: any[] = []
            for (const c of list) { const p = c.replyTo && list.some((x) => rid(x) === c.replyTo) ? c.replyTo : ""; if (p) kids.set(p, [...(kids.get(p) ?? []), c]); else tops.push(c) }
            const row = (c: any, depth: number): any => (
              <div key={rid(c)} className={depth ? "ml-9 border-l pl-3" : ""}>
                <div className="flex gap-3">
                  <Link to={`/u/${c.authorId}`} aria-label={`${c.authorName} profile`} onClick={keep}><Avatar name={c.authorName} color={c.avatar} size={depth ? 26 : 32} /></Link>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold"><Link to={`/u/${c.authorId}`} onClick={keep}>{c.authorName}</Link> <Tick id={c.authorId} size={14} /> <span className="font-normal text-muted-foreground">{ago(c.at)}</span></div>
                    <Tr text={c.text}>{(t) => <p className="whitespace-pre-wrap break-words text-sm">{t}</p>}</Tr>
                    <div className="mt-1 flex items-center gap-4">
                    {uid && <button aria-label="Like reply" aria-pressed={likedByMe.has(rid(c))} className={cn("flex items-center gap-1 py-1 text-xs font-semibold", likedByMe.has(rid(c)) ? "text-rose-500" : "text-muted-foreground")} onClick={() => run("commentLike", { postId: pid, commentId: rid(c) }, { quiet: true })}><Heart className={cn("size-4", likedByMe.has(rid(c)) && "fill-current")} />{likeCount.get(rid(c)) || ""}</button>}
                    {uid && <button className="py-1 text-xs font-semibold text-muted-foreground hover:text-primary" onClick={() => { setTo({ id: rid(c), name: c.authorName }); setText((t) => (t.startsWith(`@${c.authorName} `) ? t : `@${c.authorName} ${t}`)); boxRef.current?.focus() }}>Reply</button>}
                    {(uid === c.authorId || admin) && <button aria-label="Reply options" className="ml-auto py-1 text-muted-foreground hover:text-foreground" onClick={() => { setDelArmC(false); setDelC({ id: rid(c) }) }}><MoreVertical className="size-4" /></button>}
                    </div>
                  </div>
                </div>
                {(kids.get(rid(c)) ?? []).map((k) => row(k, 1))}
              </div>
            )
            return tops.map((c) => row(c, 0))
          })()}
        </div>}
          {!lockedOut && list && !list.length && <div className="py-8 text-center text-sm text-muted-foreground">No replies yet. Start the conversation.</div>}
        </div>
      </div>
      <div className={`border-t bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))] ${lockedOut ? "hidden" : ""}`}>
        <div className="mx-auto w-full max-w-2xl px-4 pt-2">
          {to && <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">Replying to <span className="text-primary">@{to.name}</span><button aria-label="Cancel reply" className="rounded-full p-1 hover:bg-secondary" onClick={() => setTo(null)}><X className="size-4" /></button></div>}
          <div className="flex items-end gap-2">
            <Avatar name={profile?.username ?? "?"} color={profile?.avatar} size={36} />
            <Textarea ref={boxRef} rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={to ? `Reply to ${to.name}` : "Post your reply"} maxLength={280} aria-label="Comment" className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl bg-secondary px-4 py-2 text-base shadow-none" />
            <Button className="rounded-full px-5" disabled={busy || !uid || !text.trim()} onClick={send}>Reply</Button>
          </div>
        </div>
      </div>
      <Sheet open={!!delC} onOpenChange={(o) => { if (!o) setDelC(null) }}>
        <SheetContent side="bottom" className="mx-auto max-w-2xl gap-0 rounded-t-2xl pb-6">
          <SheetHeader className="pb-1"><SheetTitle className="text-left">Reply options</SheetTitle></SheetHeader>
          <div className="flex flex-col px-2">
            <button className="flex items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-destructive hover:bg-secondary" onClick={() => { if (!delArmC) { setDelArmC(true); return } const id = delC?.id; setDelC(null); if (id && pid) void run("deleteComment", { postId: pid, commentId: id }) }}><Trash2 className="size-5" />{delArmC ? "Tap again to delete this reply" : "Delete reply"}</button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

export function PostImages({ post }: { post: Post }) {
  const imgs = postImages(post)
  if (!imgs.length) return null
  return (
    <div className={`grid gap-1 overflow-hidden rounded-2xl ${imgs.length > 1 ? "grid-cols-2" : ""}`}>
      {imgs.map((src, i) => <ZoomImage key={i} src={src} alt="Post photo" className={imgs.length === 1 ? "h-auto max-h-[30rem] w-full bg-secondary object-contain" : "aspect-[4/3] w-full bg-secondary object-cover"} />)}
    </div>
  )
}

function TodayStrip() {
  const { uid, profile, wallet } = useApp()
  const { data: ci } = useLive<{ streak: number; last: number }>(uid ? `checkins/${uid}` : null)
  if (!uid) return null
  const today = Math.floor(Date.now() / 86400000)
  const streak = ci && (ci.last === today || ci.last === today - 1) ? ci.streak : 0
  const lvl = profile?.level ?? 1
  return <MyStrip streak={streak} level={lvl} rankName={rank(lvl)} pending={wallet?.pending ?? 0} />
}


type Win = { uid: string; name: string; avatar?: string; kind: string; amount: number; at: number }
function WinsStrip() {
  const { data } = useLive<Win[]>("wins", { sort: { at: -1 }, limit: 200 })
  const nav = useNavigate()
  const list = (data ?? []).filter((w) => w.kind === "usdc" || w.kind === "skr" || w.kind === "mission").slice(0, 40)
  if (!list.length) return null
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Recent payouts">
      {list.map((w) => (
        <button key={`${w.uid}${w.kind}${w.at}`} onClick={() => nav(w.kind === "skr" ? "/faucet" : w.kind === "mission" ? "/earn" : "/wallet")} className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs">
          <span aria-hidden>{w.kind === "skr" ? "🚰" : w.kind === "mission" ? "🏆" : "💸"}</span>
          <span className="max-w-24 truncate font-semibold">{w.name}</span>
          <span className="text-muted-foreground">{w.kind === "skr" ? `claimed ${(w.amount / 1e6).toFixed(2)} SKR` : w.kind === "mission" ? `won $${(w.amount / USD).toFixed(2)} on the mission board` : `withdrew $${(w.amount / USD).toFixed(2)}`}</span>
          <span className="text-muted-foreground">· {ago(w.at)}</span>
        </button>
      ))}
    </div>
  )
}
export function Feed() {
  const { uid, run, profile } = useApp()
  const [tab, setTab] = useState<"foryou" | "following" | "trending" | "latest">("foryou")
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([])
  const [gate, setGate] = useState(false), [gateMin, setGateMin] = useState("1")
  const [poll, setPoll] = useState(false), [pOpts, setPOpts] = useState(["", ""]), [pDays, setPDays] = useState(1)
  const { data: myLaunch } = useLive<any[]>(uid ? "launches" : null, { filter: { uid }, limit: 1 })
  const myTok = myLaunch?.[0]
  const [pErr, setPErr] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [cpost, setCpost] = useState<Post | null>(null)
  const [lim, setLim] = useState(60)
  const { data: posts0, loading } = useLive<Post[]>("posts", { sort: { createdAt: -1 }, limit: lim })
  // Keep the posts already on screen while a bigger page loads, so the feed never blanks.
  const lastPosts = useRef<Post[] | undefined>(undefined)
  if (posts0) lastPosts.current = posts0
  const posts = posts0 ?? lastPosts.current
  // Load the next page when the end of the feed comes into view.
  const moreRef = useRef<HTMLDivElement>(null)
  const canMore = !!posts0 && posts0.length >= lim && lim < 1000
  useEffect(() => {
    const el = moreRef.current
    if (!el || !canMore) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLim((n) => n + 60) }, { rootMargin: "700px" })
    io.observe(el)
    return () => io.disconnect()
  }, [canMore, lim])
  // An empty feed right after the app wakes is usually a connection that has not caught up: reconnect once, then twice more if needed.
  const retries = useRef(0)
  useEffect(() => {
    if (loading || (posts && posts.length) || retries.current >= 2) return
    const t = setTimeout(() => { retries.current++; rewake() }, retries.current < 3 ? 3000 : 6000)
    return () => clearTimeout(t)
  }, [loading, posts])
  // Coming back from a profile opened out of a post's replies puts that post back on screen.
  useEffect(() => {
    if (!posts?.length) return
    try {
      const id = sessionStorage.getItem("soearn_reopen")
      if (!id) return
      sessionStorage.removeItem("soearn_reopen")
      const p = posts.find((x) => rid(x) === id)
      if (p) setCpost(p)
    } catch { /* ignore */ }
  }, [posts])
  const { data: follows } = useLive<any[]>(uid ? `follows/${uid}/list` : null, { limit: 200 })
  const vu = useSharedFeeds().verified
  const verified = useMemo(() => new Map((vu ?? []).map((u) => [rid(u), u])), [vu])
  const { data: pin } = useLive<{ ids?: string }>("config/pinned")
  const pinned = useMemo(() => new Set((pin?.ids ?? "").split(",").filter(Boolean)), [pin])
  const pinIds = useMemo(() => [...pinned], [pinned])
  const { data: pp0 } = useLive<Post | null>(pinIds[0] ? `posts/${pinIds[0]}` : null)
  const { data: pp1 } = useLive<Post | null>(pinIds[1] ? `posts/${pinIds[1]}` : null)
  const { data: pp2 } = useLive<Post | null>(pinIds[2] ? `posts/${pinIds[2]}` : null)
  const pinnedPosts = useMemo(() => [pp0, pp1, pp2].filter((x): x is Post => !!x), [pp0, pp1, pp2])
  const [tick, setTick] = useState(0)
  // Interests follow the account: merged in from the saved copy, and saved back at most every 10 minutes (and when the app is hidden).
  const { data: myInt } = useLive<any>(uid ? `interests/${uid}` : null)
  useEffect(() => { if (myInt?.data) { mergeProfile(myInt.data); setTick((n) => n + 1) } }, [myInt?.at]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!uid) return
    const save = () => { if (isDirty()) { markClean(); void earn("interestSave", { data: exportProfile() }) } }
    const t = setInterval(save, 600_000)
    const vis = () => { if (document.visibilityState === "hidden") save() }
    document.addEventListener("visibilitychange", vis)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis) }
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 120_000); return () => clearInterval(t) }, [])
  const ranked = useMemo(() => {
    const p = [...(posts ?? [])]
    const ids = new Set((follows ?? []).map(rid))
    if (tab === "following") return p.filter((x) => ids.has(x.authorId) || x.authorId === uid)
    const now = Date.now() / 1000
    // Weights taken from X's published For You scoring (reply 5, like 0.5, click 0.4, dwell 0.05).
    // X multiplies them by predicted probabilities; we only have counts, so they are applied to counts and decayed with age.
    const ageH = (x: Post) => Math.max(0, now - x.createdAt) / 3600
    const decay = (x: Post, halfLifeH: number) => Math.pow(0.5, ageH(x) / halfLifeH)
    // Verified creators get clearly more reach: blue 2x, gold 3x, plus a longer fresh-post lift.
    // Tier boost and the fresh-post lift are only for original, unique posts. Very short posts, mostly-link posts,
    // repetitive filler and near-copies of an author's earlier post (80%+ the same words) get neither.
    const words = (t: string) => String(t ?? "").toLowerCase().replace(/https?:\/\/\S+/g, " ").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean)
    const junk = new Set<string>()
    const byAuthor = new Map<string, { id: string; at: number; w: Set<string>; n: number }[]>()
    for (const x of p) {
      const w = words(x.text), set = new Set(w)
      const poor = w.join("").length < 15 || set.size < 3 || set.size / Math.max(1, w.length) < 0.4
      if (poor) { junk.add(rid(x)); continue }
      const list = byAuthor.get(x.authorId) ?? []
      byAuthor.set(x.authorId, list)
      list.push({ id: rid(x), at: x.createdAt, w: set, n: set.size })
    }
    for (const list of byAuthor.values()) {
      list.sort((a, b) => a.at - b.at)
      for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) {
        if (junk.has(list[j].id)) continue
        let inter = 0
        for (const w of list[i].w) if (list[j].w.has(w)) inter++
        if (inter / (list[i].n + list[j].n - inter) >= 0.8) { junk.add(list[i].id); break }
      }
    }
    const boost = (x: Post) => { if (junk.has(rid(x))) return 1; const b = badgeOf(verified.get(x.authorId)); return b === "gold" ? 3 : b === "blue" ? 2 : 1 }
    // Any post can take off: a fresh post gets an exploration lift for its first 90 minutes, and a post that
    // collects reactions fast gets a velocity multiplier (reactions per hour), so quality beats follower count.
    const base = (x: Post) => {
      const eng = 0.5 * x.likes + 5 * x.comments + 0.4 * (x.eligibleViews ?? 0) + 0.05 * x.views
      const vf = badgeOf(verified.get(x.authorId)) && !junk.has(rid(x)) ? 2 : 1
      const fresh = junk.has(rid(x)) ? 0 : ageH(x) < 1.5 * vf ? 4 * vf * (1 - ageH(x) / (1.5 * vf)) : 0
      const velocity = 1 + Math.min(1.5, (x.likes + 3 * x.comments) / (ageH(x) + 1) / 4)
      return (eng * velocity + 1 + fresh) * boost(x)
    }
    const top = (list: Post[], v: (x: Post) => number) => {
      const seen = new Map<string, number>() // X's author diversity: extra posts from one author score lower
      return list.map((x) => ({ x, v: v(x) })).sort((a, b) => b.v - a.v)
        .map(({ x, v: s0 }) => { const n = seen.get(x.authorId) ?? 0; seen.set(x.authorId, n + 1); return { x, v: s0 * Math.pow(0.7, n) } })
        .sort((a, b) => b.v - a.v).map((r) => r.x)
    }
    const pinFirst = (list: Post[]) => [...pinnedPosts, ...list.filter((x) => !pinned.has(rid(x)))]
    if (tab === "trending") return pinFirst(top(p.filter((x) => now - x.createdAt < 3 * 86400), (x) => base(x) * decay(x, 24)))
    // For You is personal: it adds how well a post matches what this person has liked, commented on, saved and followed.
    if (tab === "foryou") {
      // Personal weight is up to 5x. About 1 post in 5 is a discovery pick: an author you have not met, matched to your topics,
      // chosen differently for each person (and changing daily).
      const main = top(p, (x) => base(x) * decay(x, 8) * (ids.has(x.authorId) ? 1.5 : 1) * (1 + 4 * affinity(x)) * postPenalty(rid(x)))
      if (!uid) return pinFirst(main)
      let seed = 2166136261
      for (const c of `${uid}${Math.floor(now / 86400)}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
      const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
      const pool = main.filter((x) => x.authorId !== uid && !ids.has(x.authorId) && !knowsAuthor(x.authorId) && !junk.has(rid(x)) && ageH(x) < 72)
      const cand = pool.map((x) => ({ x, v: base(x) * decay(x, 24) * (1 + 4 * affinity(x)) * postPenalty(rid(x)) * (0.5 + rng()) })).sort((a, b) => b.v - a.v).slice(0, 30)
      const want = Math.min(cand.length, Math.floor(main.length / 5))
      const picks = cand.slice(0, want).map((r) => r.x)
      const taken = new Set(picks.map(rid))
      const rest = main.filter((x) => !taken.has(rid(x)))
      const out: Post[] = []
      let k = 0
      rest.forEach((x, n) => { out.push(x); if ((n + 1) % 4 === 0 && k < picks.length) out.push(picks[k++]) })
      return pinFirst(out)
    }
    if (tab === "latest") return pinFirst(p)
    return p
  }, [posts, follows, tab, uid, verified, pinned, pinnedPosts, tick])
  const topic = ""
  const list = useMemo(() => { const t = TOPICS.find(([k]) => k === topic); return t ? ranked.filter((x) => t[1].test(x.text)) : ranked }, [ranked, topic])
  async function publish() {
    setBusy(true)
    let files: { path: string; url: string }[] | undefined
    try {
      if (photos.length && uid) files = await Promise.all(photos.map((p) => uploadImage(p.file, uid)))
    } catch (e) { setBusy(false); setPErr((e as Error).message); return }
    const r = await run("post", { text, files, gate: gate && !!myTok, gateMin: Number(gateMin) || 1, ...(poll ? { poll: true, pollOpts: pOpts.map((x) => x.trim()).filter(Boolean), pollDays: pDays } : {}) })
    setBusy(false)
    if (r.ok) { photos.forEach((p) => URL.revokeObjectURL(p.preview)); setText(""); setPhotos([]); setGate(false); setPoll(false); setPOpts(["", ""]); setPDays(1); setPErr(""); setOpen(false) }
  }
  return (
    <Page title="">
      <div data-tabs className="no-scrollbar sticky top-14 z-20 -mx-4 flex gap-2 overflow-x-auto bg-background px-4 py-2">
        {([["foryou", "For you"], ["following", "Following"], ["trending", "Trending"], ["latest", "Latest"]] as const).map(([k, l]) => <Pill key={k} active={tab === k} onClick={() => setTab(k)}>{l}</Pill>)}
      </div>
      <StoriesBar />
      <WinsStrip />
      <Checklist />
      {loading && <Skeleton rows={2} />}
      {!loading && !list.length && <Empty title={tab === "following" ? "Nothing from people you follow" : "No posts yet"} hint={tab === "following" ? "Follow people to see their posts here." : "Tap + to publish the first post."} />}
      {!loading && !list.length && tab !== "following" && <button onClick={() => { retries.current = 0; rewake() }} className="mt-2 w-full rounded-full bg-secondary py-3 text-sm font-semibold">Tap to reload</button>}
      <PinCtx.Provider value={pinIds}>{list.map((p) => <PostCard key={rid(p)} post={p} onComment={setCpost} />)}</PinCtx.Provider>
      {(posts?.length ?? 0) >= lim && lim < 1000 && <div ref={moreRef} className="py-4 text-center text-xs text-muted-foreground">{posts0 ? "Loading older posts…" : "Loading…"}</div>}
      <button onClick={() => setOpen(true)} aria-label="New post" className="fixed bottom-24 right-4 z-30 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg md:bottom-8 md:right-8"><Plus className="size-7" /></button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="top" className="mx-auto max-w-2xl rounded-b-2xl">
          <SheetHeader><SheetTitle>New post</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={badgeOf(profile as any) ? (badgeOf(profile as any) === "gold" ? 4000 : 2500) : 1000} placeholder="What's happening on Solana?" className="min-h-32 max-h-[40dvh] overflow-y-auto [field-sizing:fixed]" aria-label="Post text" />
            {photos.length > 0 && (
              <div className="flex gap-2">
                {photos.map((p, i) => (
                  <div key={p.preview} className="relative size-20 overflow-hidden rounded-xl bg-secondary">
                    <img src={p.preview} alt="" className="size-full object-cover" />
                    <button aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white" onClick={() => { URL.revokeObjectURL(p.preview); setPhotos(photos.filter((_, j) => j !== i)) }}><X className="size-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => {
              const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 4 - photos.length)
              setPhotos([...photos, ...picked.map((file) => ({ file, preview: URL.createObjectURL(file) }))])
              e.target.value = ""
            }} />
            {poll && <div className="flex flex-col gap-2 rounded-xl border p-3">
              {pOpts.map((o, i) => <div key={i} className="flex items-center gap-2"><input value={o} maxLength={40} onChange={(e) => setPOpts(pOpts.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Choice ${i + 1}`} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm" />{i >= 2 ? <button type="button" aria-label="Remove choice" className="text-muted-foreground" onClick={() => setPOpts(pOpts.filter((_, j) => j !== i))}><X className="size-4" /></button> : null}</div>)}
              {pOpts.length < 4 && <button type="button" className="flex items-center gap-1 self-start text-sm font-semibold text-primary" onClick={() => setPOpts([...pOpts, ""])}><Plus className="size-4" />Add choice</button>}
              <div className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Poll length</span><select value={pDays} onChange={(e) => setPDays(Number(e.target.value))} className="h-9 rounded-lg border bg-background px-2"><option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option></select><button type="button" className="ml-auto text-xs font-semibold text-destructive" onClick={() => { setPoll(false); setPOpts(["", ""]) }}>Remove poll</button></div>
            </div>}
            {myTok && <label className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm"><input type="checkbox" checked={gate} onChange={(e) => { setGate(e.target.checked); if (e.target.checked) setPhotos([]) }} /><span>Holders-only: readable by people who hold</span><input value={gateMin} onChange={(e) => setGateMin(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label="Minimum tokens" className="h-8 w-20 rounded-md border bg-background px-2 text-center" /><span className="font-semibold">${myTok.symbol}</span></label>}
            {pErr && <div className="text-xs text-destructive">{pErr}</div>}
            <div className="flex items-center justify-between"><div className="flex items-center gap-3"><Button type="button" variant="outline" size="sm" disabled={photos.length >= 4 || gate} onClick={() => fileRef.current?.click()}><ImagePlus />Photo</Button><Button type="button" variant={poll ? "default" : "outline"} size="sm" disabled={gate} onClick={() => setPoll(!poll)}><BarChart3 />Poll</Button><span className="text-xs text-muted-foreground">{text.length}/{badgeOf(profile as any) ? (badgeOf(profile as any) === "gold" ? 4000 : 2500) : 1000}</span></div><Button disabled={busy || (!text.trim() && !photos.length) || (poll && (!text.trim() || pOpts.filter((x) => x.trim()).length < 2))} onClick={publish}>Post</Button></div>
          </div>
        </SheetContent>
      </Sheet>
      <Comments post={cpost} onClose={() => setCpost(null)} />
    </Page>
  )
}
