import { useEffect, useState } from "react"
import { Link } from "react-router"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Avatar, Tick } from "@/components/bits"
import { useApp } from "@/lib/app"

type Hit = { id: string; username: string; avatar?: string }

export function UserSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { run } = useApp()
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState(false)
  const term = q.trim().replace(/^@/, "")
  useEffect(() => {
    if (term.length < 2) { setHits([]); setBusy(false); return }
    setBusy(true)
    let dead = false
    const t = setTimeout(async () => {
      const r: any = await run("userSearch", { q: term }, { quiet: true } as any)
      if (dead) return
      setBusy(false)
      if (r && r.ok !== false) setHits(r.users ?? [])
    }, 350)
    return () => { dead = true; clearTimeout(t) }
  }, [term]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="top" className="max-h-[85vh] overflow-y-auto">
        <SheetHeader><SheetTitle>Find people</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-6">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus className="pl-9" placeholder="Search by username" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {term.length < 2 && <div className="py-4 text-center text-sm text-muted-foreground">Type at least 2 letters.</div>}
          {term.length >= 2 && busy && !hits.length && <div className="py-4 text-center text-sm text-muted-foreground">Searching...</div>}
          {term.length >= 2 && !busy && !hits.length && <div className="py-4 text-center text-sm text-muted-foreground">No users found.</div>}
          <div className="flex flex-col divide-y">
            {hits.map((h) => (
              <Link key={h.id} to={`/u/${h.id}`} onClick={() => onOpenChange(false)} className="flex items-center gap-3 py-3">
                <Avatar name={h.username} color={h.avatar} size={44} />
                <div className="flex min-w-0 flex-1 items-center gap-1.5"><span className="truncate font-semibold">{h.username}</span><span className="flex shrink-0 items-center gap-1"><Tick id={h.id} size={16} /></span></div>
              </Link>
            ))}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
