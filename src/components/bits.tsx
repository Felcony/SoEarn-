import { useNavigate } from "react-router"
import { useSharedFeeds } from "@/lib/shared-feeds"
import { useRef, useState, type ReactNode } from "react"
import { Camera, Sprout, Link2, HandHeart, Palette, Compass, Map as MapIcon, Hammer, ShieldCheck, Zap, Rocket, Flag, Gem, Crown } from "lucide-react"
import { cn } from "@/lib/utils"
import { tapLink } from "@/components/tx-receipt"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { rid, rankIndex, RANK_LIST } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { boot } from "@/lib/bounded"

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
type Badged = { verified?: boolean; badge?: string; badgeUntil?: number; affOf?: string } | null | undefined
/** "gold" for organizations, "blue" for people, null when not verified or the month has run out. */
export function badgeOf(u: Badged): "blue" | "gold" | null {
  if (!u?.verified) return null
  if (u.badgeUntil && u.badgeUntil < Date.now() / 1000) return null
  return u.badge === "gold" ? "gold" : "blue"
}
/** The official SoEarn account: shows the SoEarn logo beside its gold tick, and carries no EMOS badge. */
export const OFFICIAL_UID = "qJES0azXntYpaOXKJ97NUoA9hjluOIju"
/** Official accounts that never show an EMOS holder badge: SoEarn and the SoEarn Creator account. */
export const NO_EMOS = [OFFICIAL_UID, "2o6wXPxoXnVMrDFZ5f9J5QRLZPKzWLSbw62zdwfj8W4a"]
function TickIcon({ gold, size = 28 }: { gold?: boolean; size?: number }) {
  const c = gold ? "#f5b50a" : "#1d9bf0"
  return (
    <svg viewBox="0 0 24 24" aria-hidden width={size} height={size} className="shrink-0">
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" fill={c} stroke={c} strokeWidth="1" strokeLinejoin="round" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.8" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
/** Small square logo of the gold organization a creator is an affiliate of. Shows only while the organization is gold. Tap for details. */
export function AffBadge({ brandId, size = 16, creator }: { brandId: string; size?: number; creator?: Badged }) {
  const { data: b } = useLive<any>(`users/${brandId}`)
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  if (!b || badgeOf(b) !== "gold") return null
  const img = typeof b.avatar === "string" && b.avatar.startsWith("data:image/")
  const logo = (px: number) => img
    ? <img src={b.avatar} alt="" className="block rounded-[6px] object-cover ring-1 ring-white/20" style={{ width: px, height: px }} />
    : <span className="flex items-center justify-center rounded-[6px] font-bold text-black/80 ring-1 ring-white/20" style={{ width: px, height: px, fontSize: px * 0.5, background: b.avatar || "#f5b50a" }}>{(b.username || "?").slice(0, 1).toUpperCase()}</span>
  const stop = (e: { stopPropagation: () => void; preventDefault?: () => void }) => { e.stopPropagation(); e.preventDefault?.() }
  const kind = badgeOf(creator)
  return (
    <>
      <button type="button" aria-label={`Affiliated with ${b.username}`} onClick={(e) => { stop(e); setOpen(true) }} className="ml-0.5 inline-block shrink-0 align-text-bottom">{logo(size)}</button>
      {open && (
        <Sheet open onOpenChange={setOpen}>
          <SheetContent side="bottom" className="mx-auto max-w-lg gap-0 rounded-t-2xl pb-8" onClick={stop}>
            <SheetHeader><SheetTitle className="text-left text-2xl">Verified account</SheetTitle></SheetHeader>
            <div className="flex flex-col gap-5 px-4 pt-2">
              {kind && (
                <div className="flex items-start gap-4">
                  <TickIcon gold={kind === "gold"} size={32} />
                  <div className="text-base">This account is verified ({kind === "gold" ? "gold" : "blue"} badge) and is an affiliate of <button type="button" className="font-semibold text-sky-400" onClick={() => { setOpen(false); nav(`/u/${brandId}`) }}>@{b.username}</button> on SoEarn.</div>
                </div>
              )}
              <div className="flex items-start gap-4">
                <span className="shrink-0">{logo(32)}</span>
                <div className="text-base">This account is affiliated with <button type="button" className="font-semibold text-sky-400" onClick={() => { setOpen(false); nav(`/u/${brandId}`) }}>{b.username}</button>.</div>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
export function Verified({ u, size = 18 }: { u?: Badged; size?: number }) {
  const b = badgeOf(u)
  const official = b === "gold" && rid(u) === OFFICIAL_UID
  return b ? (
    <>
    <svg viewBox="0 0 24 24" role="img" aria-label={b === "gold" ? "Verified organization" : "Verified"} className="inline shrink-0 align-text-bottom" style={{ width: size, height: size }}>
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" fill={b === "gold" ? "#f5b50a" : "#1d9bf0"} stroke={b === "gold" ? "#f5b50a" : "#1d9bf0"} strokeWidth="1" strokeLinejoin="round" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.8" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    {u?.affOf && !official && <AffBadge brandId={u.affOf} size={size} creator={u} />}
    {official && <img src="/icon-192.png" alt="SoEarn" className="ml-0.5 inline-block shrink-0 rounded-[5px] align-text-bottom ring-1 ring-white/20" style={{ width: size, height: size }} />}
    </>
  ) : null
}
/** EMOS holder ranks. Under 100 EMOS: no badge. 100 and 1,000 are plain entry ranks; crowns start at 10,000. */
export const EMOS_RANKS = [
  { min: 1_000_000, name: "Legend", c: "#fbbf24" },
  { min: 500_000, name: "Royal", c: "#ef4444" },
  { min: 250_000, name: "Diamond", c: "#22d3ee" },
  { min: 100_000, name: "Elite", c: "#ec4899" },
  { min: 50_000, name: "Pro", c: "#8b5cf6" },
  { min: 10_000, name: "Prime", c: "#3b82f6" },
  { min: 1_000, name: "Member", c: "#14b8a6", plain: true },
  { min: 100, name: "Holder", c: "#22c55e", plain: true },
]
function CrownMark({ c, size = 12 }: { c: string; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="shrink-0"><path d="M3 18 2 7l5.5 4.5L12 4l4.5 7.5L22 7l-1 11Z" fill={c} stroke="#fff" strokeOpacity=".55" strokeWidth="1" strokeLinejoin="round" /><rect x="3" y="19" width="18" height="2.4" rx="1.2" fill={c} /></svg>
}
/** EMOS holder badge: crown + rank colour, tap for the exact amount and rank. */
export function EmosTag({ id }: { id?: string }) {
  const data = useSharedFeeds().emos
  const [open, setOpen] = useState(false)
  const u = id ? (data ?? []).find((x) => rid(x) === id) : undefined
  const t = Math.round(u?.total ?? 0)
  const r = EMOS_RANKS.find((x) => t >= x.min)
  const nav = useNavigate()
  if (!r || NO_EMOS.includes(id ?? "")) return null
  const nxt = [...EMOS_RANKS].reverse().find((x) => t < x.min)
  const legend = r.name === "Legend"
  const stop = (e: { stopPropagation: () => void; preventDefault?: () => void }) => { e.stopPropagation(); e.preventDefault?.() }
  return (
    <>
      <button type="button" aria-label={`${r.name} EMOS holder`} onClick={(e) => { stop(e); setOpen(true) }}
        className={cn("ml-1 inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px align-middle text-[10px] font-extrabold leading-4 tracking-wide", legend && "emos-legend")}
        style={{ color: r.c, borderColor: r.c, background: `${r.c}26`, boxShadow: "plain" in r ? undefined : `0 0 ${legend ? 10 : 5}px ${r.c}${legend ? "cc" : "66"}` }}>
        {!("plain" in r) && <CrownMark c={r.c} size={11} />}EMOS
      </button>
      {open && (
        <Sheet open onOpenChange={setOpen}>
          <SheetContent side="bottom" className="mx-auto max-w-sm gap-0 rounded-t-2xl pb-8" onClick={stop}>
            <SheetHeader><SheetTitle className="text-center">EMOS holder</SheetTitle></SheetHeader>
            <div className="flex flex-col items-center gap-3 px-4">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-lg font-extrabold", legend && "emos-legend")} style={{ color: r.c, borderColor: r.c, background: `${r.c}26`, boxShadow: "plain" in r ? undefined : `0 0 14px ${r.c}88` }}>{!("plain" in r) && <CrownMark c={r.c} size={20} />}{r.name}</span>
              <div className="text-3xl font-bold tabular-nums">{t.toLocaleString()} <span className="text-base font-semibold text-muted-foreground">EMOS</span></div>
              {u?.username && <div className="text-sm text-muted-foreground">{u.username}</div>}
              <p className="text-center text-sm text-muted-foreground">{nxt ? <>Hold <b className="text-foreground">{nxt.min.toLocaleString()}</b> EMOS to reach <b style={{ color: nxt.c }}>{nxt.name}</b>. </> : "The highest EMOS rank. "}Get your own EMOS badge and show your rank beside your name.</p>
              <button type="button" className="w-full rounded-full bg-primary px-5 py-3 text-base font-semibold text-primary-foreground" onClick={() => { setOpen(false); nav("/emos") }}>Get EMOS and earn your badge</button>
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
/** Verified check mark for any person, looked up by user id so it can show next to names everywhere. */
export function Tick({ id, size = 16 }: { id?: string; size?: number }) {
  const data = useSharedFeeds().verified
  const u = id ? (data ?? []).find((x) => rid(x) === id) : undefined
  return <>{u ? <Verified u={u} size={size} /> : null}<EmosTag id={id} /></>
}
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl border bg-card p-4 text-card-foreground shadow-sm transition-colors", className)}>{children}</div>
}
/** The USDC coin logo (supplied by the owner), shown beside USDC amounts. */
export function UsdcLogo({ size = 14, className }: { size?: number; className?: string }) {
  return <img src="/usdc.png" alt="" aria-hidden width={size} height={size} className={cn("inline-block shrink-0 rounded-full align-text-bottom", className)} style={{ width: size, height: size }} />
}
export function Money({ micro, className, digits = 2 }: { micro: number; className?: string; digits?: number }) {
  return <span className={cn("tabular-nums", className)}>{(micro / 1_000_000).toFixed(digits)} <span className="text-muted-foreground text-[0.8em]"><UsdcLogo size={14} className="mr-0.5 align-[-2px]" />USDC</span></span>
}
export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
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
  const parts = text.split(/(https?:\/\/[^\s<>"']+|(?<![\w@])@[A-Za-z0-9_]{3,16}\b)/g)
  return (
    <span className={className}>
      {parts.map((x, i) => {
        if (/^@[A-Za-z0-9_]{3,16}$/.test(x)) return <button key={i} type="button" className="font-semibold text-primary" onClick={async (e) => { e.stopPropagation(); try { const sdk: any = await boot(); const r = await sdk.get(`usernames/${x.slice(1).toLowerCase()}`); const id = r?.ownerUserId ?? r?.data?.ownerUserId; if (id) nav(`/u/${id}`) } catch { /* unknown name */ } }}>{x}</button>
        if (!/^https?:\/\//.test(x)) return x
        const m = x.match(/^(.*?)([.,;:!?)\]]*)$/)
        const url = m ? m[1] : x, tail = m ? m[2] : ""
        return <span key={i}><a href={url} target="_blank" rel="noreferrer noopener" className="break-all text-primary underline" onClick={(e) => { if (tapLink(e, url)) return; try { const u = new URL(url); if (u.hostname === "soearn.emostically.com" || u.hostname === location.hostname) { e.preventDefault(); e.stopPropagation(); nav(u.pathname + u.search) } } catch { /* external */ } }}>{url}</a>{tail}</span>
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


const RANK_STYLE: { I: typeof Sprout; a: string; b: string }[] = [
  { I: Sprout, a: "#94a3b8", b: "#64748b" }, { I: Link2, a: "#38bdf8", b: "#0284c7" }, { I: HandHeart, a: "#2dd4bf", b: "#0d9488" },
  { I: Palette, a: "#4ade80", b: "#16a34a" }, { I: Compass, a: "#fbbf24", b: "#d97706" }, { I: MapIcon, a: "#fb923c", b: "#ea580c" },
  { I: Hammer, a: "#f87171", b: "#dc2626" }, { I: ShieldCheck, a: "#60a5fa", b: "#2563eb" }, { I: Zap, a: "#facc15", b: "#ca8a04" },
  { I: Rocket, a: "#f472b6", b: "#db2777" }, { I: Flag, a: "#a78bfa", b: "#7c3aed" }, { I: Gem, a: "#22d3ee", b: "#4f46e5" },
  { I: Crown, a: "#fde047", b: "#b45309" },
]
/** A coloured shield badge for a member's rank. Each of the 13 ranks has its own icon and colours. */
export function RankBadge({ level, size = 22, label = false }: { level: number; size?: number; label?: boolean }) {
  const i = rankIndex(level), { I, a, b } = RANK_STYLE[i]
  return (
    <span className="inline-flex items-center gap-1.5" title={RANK_LIST[i].name}>
      <span className="inline-flex items-center justify-center" style={{ width: size, height: size * 1.12, background: `linear-gradient(145deg, ${a}, ${b})`, clipPath: "polygon(50% 0, 100% 16%, 100% 62%, 50% 100%, 0 62%, 0 16%)", boxShadow: `0 0 0 1px ${b}` }}>
        <I color="#fff" strokeWidth={2.4} style={{ width: size * 0.52, height: size * 0.52, marginTop: -size * 0.08 }} />
      </span>
      {label && <span className="text-xs font-semibold" style={{ color: a }}>{RANK_LIST[i].name}</span>}
    </span>
  )
}

export function MyStrip({ streak, level, rankName, pending }: { streak: number; level: number; rankName: string; pending: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="text-lg font-bold tabular-nums">{streak}<span className="ml-0.5 text-sm">🔥</span></div><div className="text-[11px] text-muted-foreground">day streak</div></div>
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="flex items-center justify-center gap-1.5 text-lg font-bold tabular-nums"><RankBadge level={level} size={20} />Lv {level}</div><div className="text-[11px] text-muted-foreground">{rankName}</div></div>
      <div className="rounded-2xl border bg-card px-2 py-2.5"><div className="text-lg font-bold tabular-nums">{(pending / 1e6).toFixed(3)}</div><div className="text-[11px] text-muted-foreground">pending USDC</div></div>
    </div>
  )
}
