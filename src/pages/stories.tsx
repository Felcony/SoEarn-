import { useEffect, useMemo, useRef, useState } from "react"
import { Plus, X, Eye, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { useApp, rid } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { Avatar, Tick } from "@/components/bits"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { uploadImage } from "@/lib/upload"

type Story = { id: string; authorId: string; authorName: string; avatar: string; url: string; caption: string; createdAt: number; expiresAt: number; views: number }

function ago(t: number) {
  const m = Math.max(1, Math.floor((Date.now() / 1000 - t) / 60))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`
}

export function StoriesBar() {
  const { uid, profile, run } = useApp()
  const { data } = useLive<any[]>("stories", { sort: { createdAt: -1 }, limit: 150 })
  const [seen, setSeen] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem("soearn_seen") || "{}") } catch { return {} } })
  const [view, setView] = useState<{ ids: string[]; i: number } | null>(null)
  const [add, setAdd] = useState(false)
  const now = Date.now() / 1000
  const stories: Story[] = useMemo(() => (data ?? []).map((x) => ({ ...x, id: rid(x) })).filter((x) => x.expiresAt > now), [data, now > 0 ? Math.floor(now / 60) : 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => {
    const m = new Map<string, Story[]>()
    for (const s of [...stories].sort((a, b) => a.createdAt - b.createdAt)) m.set(s.authorId, [...(m.get(s.authorId) ?? []), s])
    const arr = [...m.entries()].map(([id, list]) => ({ id, list, fresh: list.some((s) => !seen[s.id]) }))
    return arr.sort((a, b) => (a.id === uid ? -1 : b.id === uid ? 1 : Number(b.fresh) - Number(a.fresh)))
  }, [stories, seen, uid])
  function markSeen(id: string) {
    setSeen((p) => { const n = { ...p, [id]: 1 }; try { localStorage.setItem("soearn_seen", JSON.stringify(n)) } catch { /* ignore */ } return n })
  }
  if (!uid) return null
  const open = (gi: number) => { const all = groups.flatMap((g) => g.list.map((s) => s.id)); const start = groups.slice(0, gi).reduce((a, g) => a + g.list.length, 0); setView({ ids: all, i: start }) }
  const mine = groups.find((g) => g.id === uid)
  return (
    <>
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 py-1" aria-label="Stories">
        <button onClick={() => setAdd(true)} className="flex w-16 shrink-0 flex-col items-center gap-1" aria-label="Add story">
          <span className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-primary/60 bg-secondary"><Plus className="size-6 text-primary" /></span>
          <span className="text-[11px] text-muted-foreground">Add story</span>
        </button>
        {groups.map((g, gi) => {
          const s0 = g.list[g.list.length - 1]
          return (
            <button key={g.id} onClick={() => open(gi)} className="flex w-16 shrink-0 flex-col items-center gap-1" aria-label={`${s0.authorName} story`}>
              <span className={`rounded-full p-[3px] ${g.fresh ? "bg-gradient-to-tr from-primary to-sky-400" : "bg-muted"}`}><span className="block rounded-full bg-background p-[2px]"><Avatar name={s0.authorName} color={s0.avatar} size={48} /></span></span>
              <span className="w-full truncate text-center text-[11px]">{g.id === uid ? "Your story" : s0.authorName}</span>
            </button>
          )
        })}
      </div>
      <AddStory open={add} onClose={() => setAdd(false)} used={mine?.list.length ?? 0} uid={uid} run={run} verified={!!profile?.verified} />
      {view && <Viewer ids={view.ids} start={view.i} stories={stories} uid={uid} onSeen={markSeen} onClose={() => setView(null)} run={run} />}
    </>
  )
}

function AddStory({ open, onClose, uid, run, used, verified }: { open: boolean; onClose: () => void; uid: string; run: any; used: number; verified: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [cap, setCap] = useState("")
  const [busy, setBusy] = useState(false)
  const prev = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file])
  async function go() {
    if (!file) return
    setBusy(true)
    try {
      const up = await uploadImage(file, uid)
      const r = await run("storyAdd", { file: up, caption: cap })
      if (r.ok) { setFile(null); setCap(""); onClose() }
    } catch (e: any) { toast.error(e?.message ?? "Upload failed.") }
    setBusy(false)
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="flex max-h-[92svh] flex-col gap-3 overflow-y-auto rounded-t-2xl">
        <SheetHeader><SheetTitle>New story</SheetTitle></SheetHeader>
        <p className="px-4 text-xs text-muted-foreground">Disappears after 24 hours. Free accounts post 1 story, blue check 2, gold check 4.{used ? ` You have ${used} live.` : ""}{verified ? "" : ""}</p>
        <div className="flex flex-col gap-3 px-4 pb-4">
          {prev ? <img src={prev} alt="" className="max-h-[50svh] w-full rounded-xl object-contain" /> : (
            <label className="flex h-48 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed text-sm text-muted-foreground">
              Choose a photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}
          <Input value={cap} onChange={(e) => setCap(e.target.value)} maxLength={120} placeholder="Add a caption (optional)" />
          <Button disabled={!file || busy} onClick={go}>{busy ? "Posting..." : "Post story"}</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Viewer({ ids, start, stories, uid, onSeen, onClose, run }: { ids: string[]; start: number; stories: Story[]; uid: string; onSeen: (id: string) => void; onClose: () => void; run: any }) {
  const [i, setI] = useState(start)
  const [p, setP] = useState(0)
  const byId = useMemo(() => new Map(stories.map((s) => [s.id, s])), [stories])
  const s = byId.get(ids[i])
  const timer = useRef<number>(0)
  useEffect(() => {
    if (!s) { onClose(); return }
    onSeen(s.id)
    if (s.authorId !== uid) void run("storyView", { id: s.id }, { quiet: true })
    setP(0)
    const t0 = Date.now()
    timer.current = window.setInterval(() => {
      const v = (Date.now() - t0) / 5000
      if (v >= 1) { clearInterval(timer.current); if (i + 1 < ids.length) setI(i + 1); else onClose() } else setP(v)
    }, 60)
    return () => clearInterval(timer.current)
  }, [i]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    history.pushState({ soearnStory: 1 }, "")
    const pop = () => onClose()
    window.addEventListener("popstate", pop)
    return () => { window.removeEventListener("popstate", pop) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null
  const same = ids.filter((x) => byId.get(x)?.authorId === s.authorId)
  const pos = same.indexOf(s.id)
  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white">
      <div className="flex gap-1 px-2 pt-3">
        {same.map((x, k) => <div key={x} className="h-1 flex-1 overflow-hidden rounded bg-white/30"><div className="h-full bg-white" style={{ width: k < pos ? "100%" : k === pos ? `${p * 100}%` : "0%" }} /></div>)}
      </div>
      <div className="flex items-center gap-2 px-3 py-2">
        <Avatar name={s.authorName} color={s.avatar} size={32} />
        <span className="font-semibold">{s.authorName}</span><Tick id={s.authorId} />
        <span className="text-xs text-white/60">{ago(s.createdAt)}</span>
        <span className="flex-1" />
        {s.authorId === uid && <span className="flex items-center gap-1 text-xs text-white/70"><Eye className="size-4" />{s.views}</span>}
        {(s.authorId === uid) && <button aria-label="Delete story" onClick={async () => { await run("storyDelete", { id: s.id }); onClose() }}><Trash2 className="size-5" /></button>}
        <button aria-label="Close" onClick={onClose}><X className="size-6" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <img src={s.url} alt="" className="max-h-full max-w-full object-contain" />
        <button aria-label="Previous" className="absolute inset-y-0 left-0 w-1/3" onClick={() => setI(Math.max(0, i - 1))} />
        <button aria-label="Next" className="absolute inset-y-0 right-0 w-2/3" onClick={() => (i + 1 < ids.length ? setI(i + 1) : onClose())} />
      </div>
      {s.caption && <div className="px-4 pb-8 pt-3 text-center text-sm">{s.caption}</div>}
    </div>
  )
}
