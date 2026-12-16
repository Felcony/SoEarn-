import { useNavigate } from "react-router"
import { useRef, useState, type ReactNode } from "react"
import { Camera } from "lucide-react"
import { BadgeCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { rid } from "@/lib/app"
import { useLive } from "@/hooks/use-live"

export function Avatar({ name, color, size = 40 }: { name: string; color?: string; size?: number }) {
  if (color?.startsWith("data:image/")) return <img src={color} alt="" width={size} height={size} loading="lazy" className="inline-block shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-black/80" style={{ width: size, height: size, background: color || "#2FE6A6", fontSize: size * 0.42 }} aria-hidden="true">
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Centre-crop to a small square JPEG that stays well under the 8,000 character limit. */
export async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That file is not an image.")); i.src = url })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    for (const [px, q] of [[96, 0.75], [80, 0.65], [64, 0.6]] as const) {
      const c = document.createElement("canvas"); c.width = c.height = px
      c.getContext("2d")!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px)
      const out = c.toDataURL("image/jpeg", q)
      if (out.length < 7500) return out
    }
    throw new Error("That image is too detailed. Try another one.")
  } finally { URL.revokeObjectURL(url) }
}

export function PhotoPicker({ name, value, onChange, label = "Add profile picture" }: { name: string; value: string; onChange: (v: string) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState("")
  async function pick(f?: File) {
    if (!f) return
    setErr("")
    if (!f.type.startsWith("image/")) return setErr("Choose an image file.")
    try { onChange(await shrink(f)) } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => ref.current?.click()} aria-label={label} className="relative rounded-full focus-visible:outline-2 focus-visible:outline-offset-2">
        <Avatar name={name || "?"} color={value} size={96} />
        <span className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><Camera className="size-4" /></span>
      </button>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = "" }} />
      <button type="button" onClick={() => ref.current?.click()} className="text-sm font-medium text-primary">{value.startsWith("data:") ? "Change picture" : label}</button>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </div>
  )
}
/** A proof photo: scaled to fit and split into pieces that each stay under the field size limit. Returns the pieces. */
export async function shrinkProof(file: File): Promise<string[]> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That file is not an image.")); i.src = url })
    for (const [max, q] of [[720, 0.6], [640, 0.5], [560, 0.45], [480, 0.4], [400, 0.35]] as const) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height)
      const out = c.toDataURL("image/jpeg", q)
      if (out.length <= 29_000) { const parts: string[] = []; for (let i = 0; i < out.length; i += 7500) parts.push(out.slice(i, i + 7500)); return parts }
    }
    throw new Error("That image is too detailed. Try a simpler photo or a screenshot.")
  } finally { URL.revokeObjectURL(url) }
}

/** Square picture picker for a task icon. */
export function ImagePicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState("")
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => ref.current?.click()} aria-label={label} className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-secondary">
        {value ? <img src={value} alt="" className="size-full object-cover" /> : <Camera className="size-6 text-muted-foreground" />}
      </button>
      <div className="flex flex-col gap-1">
        <button type="button" onClick={() => ref.current?.click()} className="text-left text-sm font-medium text-primary">{value ? "Change image" : label}</button>
        {value && <button type="button" onClick={() => onChange("")} className="text-left text-xs text-muted-foreground underline">Remove</button>}
        {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
      </div>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setErr(""); if (!f.type.startsWith("image/")) return setErr("Choose an image file."); try { onChange(await shrink(f)) } catch (x) { setErr((x as Error).message) } }} />
    </div>
  )
}
type Badged = { verified?: boolean; badge?: string; badgeUntil?: number } | null | undefined
/** "gold" for organizations, "blue" for people, null when not verified or the month has run out. */
export function badgeOf(u: Badged): "blue" | "gold" | null {
  if (!u?.verified) return null
  if (u.badgeUntil && u.badgeUntil < Date.now() / 1000) return null
  return u.badge === "gold" ? "gold" : "blue"
}
export function Verified({ u, size = 18 }: { u?: Badged; size?: number }) {
  const b = badgeOf(u)
  return b ? <BadgeCheck className={cn("inline shrink-0 align-text-bottom", b === "gold" ? "text-amber-400" : "text-sky-500")} style={{ width: size, height: size }} aria-label={b === "gold" ? "Verified organization" : "Verified"} /> : null
}
/** Verified check mark for any person, looked up by user id so it can show next to names everywhere. */
export function Tick({ id, size = 16 }: { id?: string; size?: number }) {
  const { data } = useLive<any[]>("users", { filter: { verified: true }, limit: 300 })
  const u = id ? (data ?? []).find((x) => rid(x) === id) : undefined
  return u ? <Verified u={u} size={size} /> : null
}
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl border bg-card p-4 text-card-foreground shadow-sm transition-colors", className)}>{children}</div>
}
export function Money({ micro, className, digits = 2 }: { micro: number; className?: string; digits?: number }) {
  return <span className={cn("tabular-nums", className)}>{(micro / 1_000_000).toFixed(digits)} <span className="text-muted-foreground text-[0.8em]">USDC</span></span>
}
export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl bg-secondary/60 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-lg font-semibold">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  )
}
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed p-8 text-center">
      <div className="font-medium">{title}</div>
      {hint && <div className="mt-1 text-sm text-muted-foreground">{hint}</div>}
    </div>
  )
}
export function Pill({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors", active ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
  )
}
export function Page({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-4 animate-in fade-in slide-in-from-bottom-1 duration-300">
      {(title || right) && <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-bold tracking-tight">{title}</h1>
        {right}
      </div>}
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  )
}

/** Text with http(s) links made tappable. Everything else stays plain text. */
export function Linkify({ text, className }: { text: string; className?: string }) {
  const nav = useNavigate()
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g)
  return (
    <span className={className}>
      {parts.map((x, i) => {
        if (!/^https?:\/\//.test(x)) return x
        const m = x.match(/^(.*?)([.,;:!?)\]]*)$/)
        const url = m ? m[1] : x, tail = m ? m[2] : ""
        return <span key={i}><a href={url} target="_blank" rel="noreferrer noopener" className="break-all text-primary underline" onClick={(e) => { try { const u = new URL(url); if (u.hostname === "soearn.emostically.com" || u.hostname === location.hostname) { e.preventDefault(); e.stopPropagation(); nav(u.pathname + u.search) } } catch { /* external */ } }}>{url}</a>{tail}</span>
      })}
    </span>
  )
}

/** A picture that opens full screen when tapped, so proof screenshots can actually be read. */
export function ZoomImage({ src, alt = "", className }: { src: string; alt?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <img src={src} alt={alt} loading="lazy" decoding="async" onClick={() => setOpen(true)} className={cn("cursor-zoom-in", className)} />
      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-3" role="dialog" aria-label={alt || "Image"} onClick={() => setOpen(false)}>
          <button aria-label="Close" className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-white/10 px-3 py-1.5 text-sm text-white">Close</button>
          <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </>
  )
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 px-4 pt-4" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-3"><div className="size-10 animate-pulse rounded-full bg-secondary" /><div className="flex-1 space-y-2"><div className="h-3 w-1/3 animate-pulse rounded bg-secondary" /><div className="h-3 w-1/5 animate-pulse rounded bg-secondary" /></div></div>
          <div className="mt-4 space-y-2"><div className="h-3 animate-pulse rounded bg-secondary" /><div className="h-3 w-4/5 animate-pulse rounded bg-secondary" /></div>
        </div>
      ))}
    </div>
  )
}

export function MyStrip({ streak, level, rankName, pending }: { streak: number; level: number; rankName: string; pending: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="text-lg font-bold tabular-nums">{streak}<span className="ml-0.5 text-sm">🔥</span></div><div className="text-[11px] text-muted-foreground">day streak</div></div>
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="text-lg font-bold tabular-nums">Lv {level}</div><div className="text-[11px] text-muted-foreground">{rankName}</div></div>
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="text-lg font-bold tabular-nums">{(pending / 1e6).toFixed(3)}</div><div className="text-[11px] text-muted-foreground">pending USDC</div></div>
    </div>
  )
}
