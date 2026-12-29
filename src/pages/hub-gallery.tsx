import { earn } from "@/lib/bounded"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { Heart, ImagePlus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, Card, Tick } from "@/components/bits"
import { rid, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { uploadImage } from "@/lib/upload"
import { mintNft, metadataUri } from "@/lib/mint"

function Item({ it, mine, admin }: { it: any; mine: boolean; admin: boolean }) {
  const { uid, run } = useApp()
  const id = rid(it)
  const { data: liked } = useLive<object | null>(uid ? `galleryLikes/${id}/by/${uid}` : null)
  const { address } = useApp()
  const [ask, setAsk] = useState(false)
  const [big, setBig] = useState(false)
  const [busy, setBusy] = useState(false)
  async function mint() {
    if (!address || !uid) return
    setBusy(true)
    try {
      const uri = await metadataUri(uid, { name: (it.title || "SoEarn Gallery").slice(0, 32), description: `Created on SoEarn by ${it.authorName}`, image: it.url })
      const li = await earn<{ feeClaimer: string }>("launchInfo", {})
      if (!li.ok || !li.feeClaimer) throw new Error("Could not prepare the mint. Try again.")
      const m = await mintNft(address, { name: (it.title || "SoEarn Gallery").slice(0, 32), symbol: "SOEARN", uri }, { to: li.feeClaimer, lamports: 10_000_000 })
      toast.success("NFT minted!")
      for (let i = 0; i < 4; i++) { const r: any = await run("galleryMinted", { id, mint: m.mint }, { quiet: true }); if (r?.ok !== false) break; await new Promise((ok) => setTimeout(ok, 2500)) }
      setAsk(false)
    } catch (e: any) { toast.error(e?.message || "The mint was not completed. Nothing was charged.") }
    setBusy(false)
  }
  return (
    <div className="overflow-hidden rounded-2xl bg-secondary/60">
      <button type="button" className="block w-full" onClick={() => setBig(true)} aria-label="View photo"><img src={it.url} alt={it.title || "Gallery image"} loading="lazy" decoding="async" className="aspect-square w-full object-cover" /></button>
      {big && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-3" onClick={() => setBig(false)}>
          <button type="button" className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white" aria-label="Close" onClick={() => setBig(false)}><X className="size-5" /></button>
          <div className="flex max-h-full max-w-full flex-col items-center gap-2">
            <img src={it.url} alt={it.title || "Gallery image"} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            {(it.title || it.authorName) && <div className="text-center text-sm text-white/80">{it.title}{it.title && it.authorName ? " · " : ""}{it.authorName ? `@${it.authorName}` : ""}</div>}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1 p-2.5">
        {!!it.pinnedAt && <div className="text-[11px] font-semibold text-primary">📌 Pinned by SoEarn</div>}
        {it.title && <div className="truncate text-sm font-semibold">{it.title}</div>}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Avatar name={it.authorName} color={it.avatar} size={18} /><span className="truncate">{it.authorName}</span><Tick id={it.authorId} size={13} /></div>
        <div className="flex items-center justify-between">
          <button className={`flex items-center gap-1 text-sm ${liked ? "text-pink-400" : "text-muted-foreground"}`} onClick={() => run("galleryLike", { id }, { quiet: true })} aria-label="Like"><Heart className={`size-4 ${liked ? "fill-current" : ""}`} />{it.likes ?? 0}</button>
          {it.mint && <a href={`https://solscan.io/token/${it.mint}`} target="_blank" rel="noreferrer" className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">NFT ✓</a>}
          {admin && <button className={it.pinnedAt ? "text-primary" : "text-muted-foreground"} aria-label="Pin" onClick={() => run("adminGalleryPin", { id, pinned: !it.pinnedAt })}>📌</button>}
          {(mine || admin) && <button className="text-muted-foreground" aria-label="Delete" onClick={() => run("galleryDelete", { id })}><Trash2 className="size-4" /></button>}
        </div>
        {mine && <button className="rounded-lg bg-secondary py-1.5 text-xs font-semibold" onClick={() => run("galleryShare", { id })}>Share to feed</button>}
        {admin && it.mint && !it.seoOff && <button className="rounded-lg bg-secondary py-1.5 text-xs font-semibold" onClick={() => run("gallerySeo", { id, on: false })}>Remove from Google Images</button>}
        {admin && it.mint && !!it.seoOff && <button className="rounded-lg bg-secondary py-1.5 text-xs font-semibold" onClick={() => run("gallerySeo", { id, on: true })}>Back on Google Images</button>}
        {mine && !it.mint && !ask && <button className="rounded-lg bg-primary/15 py-1.5 text-xs font-semibold text-primary" onClick={() => setAsk(true)}>Mint as NFT</button>}
        {mine && !it.mint && ask && (
          <div className="flex flex-col gap-1.5 rounded-lg bg-background/70 p-2 text-xs">
            {address ? <div>Mints this image as an NFT to your wallet. You pay about 0.015 SOL in total (network rent and fees). It can't be changed or increased after.</div> : <div>Sign in with a Solana wallet to mint.</div>}
            <div className="flex gap-1.5"><button className="flex-1 rounded-md border py-1.5" onClick={() => setAsk(false)}>Cancel</button><button className="flex-1 rounded-md bg-primary py-1.5 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy || !address} onClick={mint}>{busy ? "Waiting…" : "Mint"}</button></div>
          </div>
        )}
      </div>
    </div>
  )
}

export function Gallery() {
  const { uid, run, admin } = useApp()
  const [limit, setLimit] = useState(60)
  const { data } = useLive<any[]>("gallery", { sort: { createdAt: -1 }, limit })
  const [title, setTitle] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const week = Math.floor(Date.now() / 86400000 / 7)
  const top = useMemo(() => (data ?? []).filter((x) => x.week === week && x.likes > 0).sort((a, b) => b.likes - a.likes).slice(0, 3), [data, week])
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file])
  async function add() {
    if (!file || !uid) return
    setBusy(true)
    try {
      const up = await uploadImage(file, uid)
      const r: any = await run("galleryAdd", { title, file: up })
      if (r?.ok !== false) { setFile(null); setTitle(""); toast.success(r?.message ?? "Added") }
    } catch (e: any) { toast.error(e?.message || "Upload did not finish. Try again.") }
    setBusy(false)
  }
  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-3">
        <div className="font-semibold">Share to the gallery</div>
        <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        {preview ? <img src={preview} alt="Preview" className="max-h-56 w-full rounded-xl object-cover" /> : <button className="flex h-28 items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground" onClick={() => ref.current?.click()}><ImagePlus className="size-5" />Choose an image</button>}
        {file && <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Give it a title (optional)" />}
        {file && <div className="flex gap-2"><Button variant="outline" onClick={() => { setFile(null); if (ref.current) ref.current.value = "" }}>Cancel</Button><Button className="flex-1" disabled={busy} onClick={add}>{busy ? "Uploading…" : "Add to gallery"}</Button></div>}
        <div className="text-xs text-muted-foreground">Art, memes, screenshots. +5 XP for your first 3 adds each day. The most-liked items of the week are shown on top.</div>
      </Card>
      {top.length > 0 && (
        <Card className="flex flex-col gap-2">
          <div className="font-semibold">Top this week</div>
          {top.map((t, i) => <div key={rid(t)} className="flex items-center gap-3 text-sm"><span className="w-5 text-center font-bold">{["🥇", "🥈", "🥉"][i]}</span><img src={t.url} alt="" className="size-10 rounded-lg object-cover" loading="lazy" /><div className="min-w-0 flex-1"><div className="truncate font-medium">{t.title || "Untitled"}</div><div className="truncate text-xs text-muted-foreground">{t.authorName}</div></div><span className="text-muted-foreground">♥ {t.likes}</span></div>)}
        </Card>
      )}
      {!data ? <Card className="text-sm text-muted-foreground">Loading…</Card> : !data.length ? <Card className="text-sm text-muted-foreground">No items yet. Be the first to share something.</Card> : (
        <><div className="grid grid-cols-2 gap-2">{[...data].sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)).map((it) => <Item key={rid(it)} it={it} mine={it.authorId === uid} admin={!!admin} />)}</div>{data.length >= limit && <button onClick={() => setLimit((n) => n + 120)} className="mt-1 w-full rounded-full bg-secondary py-3 text-sm font-semibold">Show older items</button>}</>
      )}
    </div>
  )
}
