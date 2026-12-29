import { useEffect, useState } from "react"
import { countryName, flag } from "@/lib/countries"
import { AffiliatePanel } from "@/components/affiliates"
import { earn } from "@/lib/bounded"
import { ArrowLeft, CalendarDays, Pin, Share2 } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { TipButton } from "@/components/tip"
import { Avatar, Empty, EmosTag, Verified, RankBadge, badgeOf } from "@/components/bits"
import { MissionMedals } from "@/pages/earn-extras"
import { VerifySheet } from "@/components/verify"
import { Settings } from "@/components/shell"
import { Comments, PostCard } from "@/pages/feed"
import { rank, rid, useApp, type Post, type Profile as P } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { cn } from "@/lib/utils"

function MiniAvatar({ pid, name }: { pid: string; name: string }) {
  const { data: u } = useLive<P | null>(`users/${pid}`)
  return <span className="rounded-full border-2 border-background"><Avatar name={u?.username ?? name} color={u?.avatar} size={26} /></span>
}

function PersonRow({ pid, name, onGo }: { pid: string; name: string; onGo: () => void }) {
  const { data: u } = useLive<P | null>(`users/${pid}`)
  return (
    <Link to={`/u/${pid}`} onClick={onGo} className="flex items-center gap-3 border-b py-3">
      <Avatar name={u?.username ?? name} color={u?.avatar} size={44} />
      <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 font-semibold"><span className="truncate">{u?.username ?? name}</span><Verified u={u} /><EmosTag id={pid} /></div>{u?.bio && <div className="truncate text-sm text-muted-foreground">{u.bio}</div>}</div>
    </Link>
  )
}

function PeopleSheet({ id, kind, onClose, mutual }: { id: string; kind: "followers" | "following" | "mutual" | null; onClose: () => void; mutual: any[] }) {
  const path = kind === "followers" ? `followers/${id}/list` : `follows/${id}/list`
  const { data: raw, loading: l0 } = useLive<any[]>(kind && kind !== "mutual" ? path : null, { sort: { at: -1 }, limit: 200 })
  const data = kind === "mutual" ? mutual : raw
  const loading = kind === "mutual" ? false : l0
  return (
    <Sheet open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto flex h-[70dvh] max-h-[70dvh] max-w-2xl flex-col gap-0 overflow-hidden rounded-t-2xl p-0">
        <SheetHeader className="shrink-0 border-b px-4 py-3"><SheetTitle>{kind === "followers" ? "Followers" : kind === "mutual" ? "Followers you know" : "Following"}</SheetTitle></SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
          {(data ?? []).map((r) => <PersonRow key={rid(r)} pid={rid(r)} name={r.name} onGo={onClose} />)}
          {!loading && !data?.length && <div className="py-10"><Empty title={kind === "followers" ? "No followers yet" : kind === "mutual" ? "None of your follows follow them yet" : "Not following anyone yet"} /></div>}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function HolderCard({ uid: creator, name }: { uid: string; name: string }) {
  const { uid } = useApp()
  const { data: ls } = useLive<any[]>(creator ? "launches" : null, { filter: { uid: creator }, limit: 1 })
  const tok = ls?.[0]
  const [hold, setHold] = useState<number | null>(null)
  const [top, setTop] = useState<{ name: string; amount: number }[] | null>(null)
  useEffect(() => {
    if (!tok?.mint || !uid) return
    cached(`hs_${tok.mint}`, () => earn<any>("holderStatus", { mint: tok.mint })).then((r: any) => setHold(Number(r?.hold ?? 0))).catch(() => {})
    cached(`th_${tok.mint}`, () => earn<any>("tokenHolders", { mint: tok.mint })).then((r: any) => setTop(r?.holders ?? [])).catch(() => {})
  }, [tok?.mint, uid])
  if (!tok) return null
  return (
    <div className="mx-4 mt-4 flex flex-col gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-4">
      <div className="flex items-center justify-between"><div className="font-semibold">${tok.symbol} · {tok.name}</div>{hold !== null && hold > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">Holder ✓</span>}</div>
      <div className="text-sm text-muted-foreground">{hold === null ? "Checking your balance…" : hold > 0 ? `You hold ${hold.toLocaleString()} $${tok.symbol}. You can read ${name}'s holders-only posts.` : `Hold $${tok.symbol} to read ${name}'s holders-only posts and get the Holder badge.`}</div>
      {!!top?.length && <div className="flex flex-col gap-1 text-sm"><div className="text-xs font-semibold text-muted-foreground">Top holders on SoEarn</div>{top.slice(0, 5).map((h, i) => <div key={i} className="flex justify-between"><span>#{i + 1} {h.name}</span><span className="text-muted-foreground">{Math.round(h.amount).toLocaleString()}</span></div>)}</div>}
    </div>
  )
}

/** Same answer for 3 minutes, so opening several profiles does not repeat identical backend calls. */
const memo = new Map<string, { t: number; v: Promise<any> }>()
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const h = memo.get(key)
  if (h && Date.now() - h.t < 180_000) return h.v
  const v = fn().catch((e) => { memo.delete(key); throw e })
  memo.set(key, { t: Date.now(), v })
  return v
}
export function Profile() {
  const { id } = useParams()
  const nav = useNavigate()
  const { uid, run, profile: me } = useApp()
  const [later, setLater] = useState(() => { try { return Date.now() - Number(localStorage.getItem("vp_later") || 0) < 86400_000 } catch { return false } })
  const [vOpen, setVOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [tab, setTab] = useState<"posts" | "supporters" | "affiliates">("posts")
  const [cpost, setCpost] = useState<Post | null>(null)
  const [people, setPeople] = useState<"followers" | "following" | "mutual" | null>(null)
  const { data: u, loading } = useLive<P | null>(id ? `users/${id}` : null)
  const { data: following } = useLive<object | null>(uid && id ? `follows/${uid}/list/${id}` : null)
  const { data: affRaw } = useLive<any[]>(id && u && badgeOf(u as any) === "gold" ? "users" : null, { filter: { affOf: id }, limit: 500 })
  const affs = (affRaw ?? []).filter((a) => badgeOf(a))
  const { data: theirFollowers } = useLive<any[]>(id && uid && uid !== id ? `followers/${id}/list` : null, { limit: 500 })
  const { data: myFollowing } = useLive<any[]>(id && uid && uid !== id ? `follows/${uid}/list` : null, { limit: 500 })
  const mine = new Set((myFollowing ?? []).map((r) => rid(r)))
  const mutual = (theirFollowers ?? []).filter((r) => mine.has(rid(r)) && rid(r) !== uid)
  const pinId = (u as any)?.pinnedPost as string | undefined
  const { data: pinned } = useLive<Post | null>(pinId ? `posts/${pinId}` : null)
  const { data: sup } = useLive<any[]>(id ? `supporters/${id}/list` : null, { sort: { total: -1 }, limit: 20 })
  const { data: posts } = useLive<Post[]>(id ? "posts" : null, { filter: { authorId: id }, sort: { createdAt: -1 }, limit: 50 })
  if (loading && !u) return <div className="mx-auto max-w-2xl p-4"><div className="h-40 animate-pulse rounded-2xl bg-secondary" /></div>
  if (!u) return <div className="mx-auto max-w-2xl p-4"><Empty title="User not found" /></div>
  const own = !!uid && uid === id
  const color = /^#[0-9a-fA-F]{6}$/.test(u.avatar ?? "") ? u.avatar : "#2FE6A6"
  const bk = badgeOf(u as any)
  const joined = (u as any).joinedAt ? new Date((u as any).joinedAt * 1000).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : ""
  const list = (posts ?? []).filter((p) => rid(p) !== pinId)
  const showPinned = !!pinned && !!bk && pinned.authorId === id
  async function share() {
    const url = `${location.origin}/u/${id}`
    try { if (navigator.share) await navigator.share({ title: u!.username, url }); else { await navigator.clipboard.writeText(url); toast.success("Link copied") } } catch { /* cancelled */ }
  }
  return (
    <div className="mx-auto w-full max-w-2xl pb-8 animate-in fade-in duration-300">
      <div className="relative h-36 bg-cover bg-center" style={(u as any).cover ? { backgroundImage: `url(${(u as any).cover})` } : { background: `linear-gradient(135deg, ${color} 0%, #0a2a22 70%, #05080a 100%)` }}>
        <button aria-label="Back" onClick={() => nav(-1)} className="absolute left-3 top-3 flex size-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur"><ArrowLeft className="size-5" /></button>
        <button aria-label="Share profile" onClick={share} className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur"><Share2 className="size-4" /></button>
      </div>
      <div className="px-4">
        <div className="relative z-10 -mt-12 flex items-end justify-between">
          <div className="flex size-24 items-center justify-center rounded-full border-4 border-background bg-background"><Avatar name={u.username} color={u.avatar} size={88} /></div>
          <div className="flex items-center gap-2 pb-1">
            {own ? <Button variant="outline" className="rounded-full font-semibold" onClick={() => setEditOpen(true)}>Edit profile</Button> : <>
              {uid && <TipButton userId={id!} name={u.username} compact />}
              {uid && <Button className="rounded-full font-semibold" variant="outline" onClick={() => nav(`/messages/${id}`)}>Message</Button>}
              {uid && <Button className="rounded-full font-semibold" variant={following ? "outline" : "default"} onClick={() => run("follow", { userId: id }, { quiet: true })}>{following ? "Following" : "Follow"}</Button>}
            </>}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{u.username}</h1>
          <Verified u={u} size={22} /><EmosTag id={id} />
          {own && <button onClick={() => setVOpen(true)} className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold">{bk ? "Manage verification" : <><Verified u={{ verified: true, badge: "blue" } as any} size={16} />Get verified</>}</button>}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground"><span>@{u.username}</span><RankBadge level={u.level ?? 1} size={20} label /><span>Lv {u.level}</span></div>
        <div className="mt-2"><MissionMedals uid={id!} /></div>
        {u.bio && <p className="mt-3 whitespace-pre-wrap break-words text-[15px]">{u.bio}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {(u as any).country && <span className="flex items-center gap-1.5"><span className="text-base leading-none">{flag((u as any).country)}</span>{countryName((u as any).country)}</span>}
          {joined && <span className="flex items-center gap-1.5"><CalendarDays className="size-4" />Joined {joined}</span>}
        </div>
        <div className="mt-3 flex gap-5 text-sm"><button onClick={() => setPeople("following")}><b>{u.following}</b> <span className="text-muted-foreground">Following</span></button><button onClick={() => setPeople("followers")}><b>{u.followers}</b> <span className="text-muted-foreground">Followers</span></button></div>
        {own && <div className="-mx-4 mt-3"><AffiliatePanel /></div>}
        {!own && mutual.length > 0 && (
          <button onClick={() => setPeople("mutual")} className="mt-3 flex items-center gap-2 text-left text-sm text-muted-foreground">
            <span className="flex -space-x-2">{mutual.slice(0, 3).map((m) => <MiniAvatar key={rid(m)} pid={rid(m)} name={m.name} />)}</span>
            <span>Followed by <b className="text-foreground">{mutual[0].name}</b>{mutual.length > 1 ? <>{mutual.length === 2 ? " and " : ", "}<b className="text-foreground">{mutual[1].name}</b></> : null}{mutual.length > 2 ? <> and {mutual.length - 2} {mutual.length - 2 === 1 ? "other" : "others"} you follow</> : " you follow"}</span>
          </button>
        )}
      </div>
      {!own && uid && bk && me && !badgeOf(me as any) && !later && (
        <div className="mx-4 mt-4 rounded-2xl bg-secondary/70 p-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0"><Avatar name={me.username} color={me.avatar} size={72} /><span className="absolute -bottom-1 -right-1 rounded-full bg-background p-0.5"><Verified u={{ verified: true, badge: "blue" } as any} size={24} /></span></div>
            <div className="min-w-0">
              <div className="text-lg font-bold">Verified looks good on you</div>
              <div className="text-sm text-muted-foreground">Get verified like <b className="text-foreground">@{u.username}</b> to stand out, edit your posts and launch tokens.</div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Button variant="secondary" className="rounded-full" onClick={() => { try { localStorage.setItem("vp_later", String(Date.now())) } catch { /* ignore */ } setLater(true) }}>Maybe Later</Button>
            <Button className="rounded-full" onClick={() => setVOpen(true)}>Get Verified</Button>
          </div>
        </div>
      )}
      {id && <HolderCard uid={id} name={u.username} />}
      <div className="mt-4 flex border-b">
        {([["posts", `Posts${u.posts ? ` · ${u.posts}` : ""}`], ...(affs.length ? [["affiliates", `Affiliates · ${affs.length}`]] : []), ["supporters", "Supporters"]] as [typeof tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("relative flex-1 py-3 text-sm font-semibold", tab === k ? "text-foreground" : "text-muted-foreground")}>{l}{tab === k && <span className="absolute inset-x-6 bottom-0 h-1 rounded-full bg-primary" />}</button>
        ))}
      </div>
      <div className="px-4">
        {tab === "posts" && <>
          {showPinned && <div><div className="flex items-center gap-1 pt-3 text-xs font-medium text-muted-foreground"><Pin className="size-3.5" />Pinned</div><PostCard post={pinned!} onComment={setCpost} /></div>}
          {list.map((p) => <PostCard key={rid(p)} post={p} onComment={setCpost} />)}
          {!list.length && !showPinned && <div className="py-10"><Empty title="No posts yet" /></div>}
        </>}
        {tab === "affiliates" && affs.map((a) => (
          <Link key={rid(a)} to={`/u/${rid(a)}`} className="flex items-start gap-3 border-b py-3">
            <Avatar name={a.username} color={a.avatar} size={48} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1 font-semibold">{a.username}<Verified u={a} size={16} /></div>
              {a.bio && <div className="line-clamp-2 break-words text-sm text-muted-foreground">{a.bio}</div>}
            </div>
          </Link>
        ))}
        {tab === "supporters" && (sup?.length ? sup.map((s) => (
          <div key={rid(s)} className="flex items-center justify-between border-b py-3 text-sm"><span className="flex items-center gap-2"><Avatar name={s.name} color={s.avatar} size={32} />{s.name}{s.total >= 1_000_000 && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">Supporter</span>}</span><span>{(s.total / 1e6).toFixed(2)} USDC</span></div>
        )) : <div className="py-10"><Empty title="No supporters yet" /></div>)}
      </div>
      <PeopleSheet id={id!} kind={people} onClose={() => setPeople(null)} mutual={mutual} />
      <VerifySheet open={vOpen} onClose={() => setVOpen(false)} />
      {own && editOpen && <Settings open={editOpen} onClose={() => setEditOpen(false)} />}
      <Comments post={cpost} onClose={() => setCpost(null)} />
    </div>
  )
}
