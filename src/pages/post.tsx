import { useEffect } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { Button } from "@/components/ui/button"
import { Avatar, Card } from "@/components/bits"
import { TokenCard } from "@/components/trade"
import { Comments, PollBox, PostImages, QuoteCard } from "@/pages/feed"
import { useConnect } from "@/components/landing"
import { Tr } from "@/components/translate"
import { ago, useApp, type Post } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { usePubViews } from "@/lib/pubviews"

export function PostPage({ id: pid }: { id?: string }) {
  const p = useParams()
  const id = pid ?? p.id ?? ""
  const { uid } = useApp()
  const nav = useNavigate()
  const loc = useLocation()
  const { busy, go } = useConnect()
  useEffect(() => {
    if (document.querySelector('meta[name="soearn-seo"]')) return
    const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"
    document.head.appendChild(m)
    return () => m.remove()
  }, [id])
  const { data: post, loading } = useLive<Post | null>(id ? `posts/${id}` : null)
  const pub = usePubViews(id)
  useEffect(() => {
    if (uid || !id || !post) return
    try {
      const k = `pv_${id}`, last = Number(localStorage.getItem(k) || 0)
      if (Date.now() - last < 30 * 60_000) return
      localStorage.setItem(k, String(Date.now()))
    } catch { /* storage blocked: count once per load */ }
    fetch(`https://soearn-api.bounded.page/pubview?id=${encodeURIComponent(id)}`, { mode: "no-cors" }).catch(() => {})
  }, [uid, id, !!post]) // eslint-disable-line react-hooks/exhaustive-deps
  if (uid && post) return <Comments post={post} onClose={() => { if (loc.key !== "default") nav(-1); else nav("/", { replace: true }) }} />
  return (
    <div className={`mx-auto min-h-svh w-full max-w-2xl px-4 py-6 ${uid ? "" : "pb-64"}`}>
      <div className="sticky top-0 z-20 -mx-4 mb-4 flex items-center justify-between bg-background/95 px-4 py-3 backdrop-blur">
        <Link to="/" className="text-xl font-bold">So<span className="text-primary">Earn</span></Link>
        {uid ? <Button asChild size="sm"><Link to="/">Open feed</Link></Button> : (
          <div className="flex items-center gap-2">
            <button className="px-2 py-1.5 text-sm font-semibold" disabled={busy} onClick={() => go()}>Log in</button>
            <Button size="sm" className="rounded-full px-4" disabled={busy} onClick={() => go()}>Sign up</Button>
          </div>
        )}
      </div>
      {!post ? (
        <Card className="p-6 text-center text-muted-foreground">{loading ? "Loading…" : "This post is not available."}</Card>
      ) : (
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-3">
            <Link to={`/u/${post.authorId}`}><Avatar name={post.authorName} /></Link>
            <div className="min-w-0 flex-1">
              <Link to={`/u/${post.authorId}`} className="block truncate font-semibold">{post.authorName}</Link>
              <div className="text-sm text-muted-foreground">{ago(post.createdAt)} · {(post.views ?? 0) + pub} views</div>
            </div>
          </div>
          {post.text && <Tr text={post.text}>{(t) => <p className="whitespace-pre-wrap break-words">{t}</p>}</Tr>}
          {post.text && <TokenCard text={post.text} />}
          {!!(post as any).pollOpts && <PollBox post={post} />}
          <PostImages post={post} />
          {!!(post as any).quoteOf && <QuoteCard id={(post as any).quoteOf} />}
        </Card>
      )}
      {!uid && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 text-center backdrop-blur">
          <div className="mx-auto max-w-md">
            <div className="font-heading text-2xl font-bold">Join the conversation</div>
            <div className="mt-1 text-sm text-muted-foreground">Like, reply and earn USDC for your posts, tasks and daily streak.</div>
            <Button className="mt-4 h-12 w-full rounded-full text-base" disabled={busy} onClick={() => go()}>Sign up to SoEarn</Button>
            <button className="mt-3 text-sm text-muted-foreground" disabled={busy} onClick={() => go()}>Already have an account? <span className="font-semibold text-primary">Log in</span></button>
          </div>
        </div>
      )}
    </div>
  )
}
