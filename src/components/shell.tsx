import { COUNTRIES, countryName, deviceTz, flag, guessCountry } from "@/lib/countries"
import { SwapWin } from "@/components/swap-win"
import { useEffect, useRef, useState } from "react"
import { Suspense } from "react"
import { NavLink, Outlet, Link, useLocation } from "react-router"
import { replayViews, resumeViews } from "@/pages/feed"
import { Bell, Flame, Search, Trophy, MessageSquare, Check, Sparkles, Zap, Wallet as WalletIcon, Compass, Shield, LogOut, UserRound, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { uploadImage } from "@/lib/upload"
import { InstallBanner, InstallButton } from "@/components/install"
import { Avatar, PhotoPicker, Skeleton } from "@/components/bits"
import { TxReceipt } from "@/components/tx-receipt"
import { UserSearch } from "@/components/user-search"
import { restoreScroll, saveSpot } from "@/lib/resume"
import { VerifySheet } from "@/components/verify"
import { Welcome } from "@/components/welcome"
import { boot, connectErrorMessage, connectWallet, signOut } from "@/lib/bounded"
import { ago, rid, takeClicks, useApp } from "@/lib/app"
import { useLive } from "@/hooks/use-live"
import { useBadges } from "@/hooks/use-badges"
import { cn } from "@/lib/utils"
import { LangSelect } from "@/components/lang-select"

const TABS = [
  { to: "/", label: "Feed", Icon: MessageSquare },
  { to: "/tasks", label: "Tasks", Icon: Check },
  { to: "/earn", label: "Mission", Icon: Sparkles },
  { to: "/hub", label: "Hub", Icon: Compass },
  { to: "/wallet", label: "Wallet", Icon: WalletIcon },
]

function StreakChip() {
  const { uid, profile, wallet, cfg } = useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [got, setGot] = useState<{ usdc: number; xp: number } | null>(null)
  const { data: ci } = useLive<{ streak: number; last: number; best?: number; paid?: number }>(uid ? `checkins/${uid}` : null)
  const { run } = useApp()
  const [day, setDay] = useState(() => Math.floor(Date.now() / 86400000))
  useEffect(() => {
    const tick = () => setDay(Math.floor(Date.now() / 86400000))
    const t = setInterval(tick, 30_000)
    document.addEventListener("visibilitychange", tick)
    window.addEventListener("focus", tick)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick) }
  }, [])
  useEffect(() => {
    if (!uid) return
    const k = `${uid}_${day}`
    if (shownKey === k) return
    shownKey = k
    run<{ streak: number; claimed: boolean }>("streakTouch", {}, { quiet: true }).then((r) => { if (r.ok && !(r as any).claimed) setOpen(true) })
  }, [uid, run, day])
  if (!uid) return null
  const today = day
  const streak = ci && (ci.last === today || ci.last === today - 1) ? ci.streak : 0
  const done = (ci?.paid ?? ci?.last) === today
  const pos = streak === 0 ? 0 : ((streak - 1) % 7) + 1
  const best = Math.max(ci?.best ?? 0, streak)
  return (
    <>
      <button aria-label="Streak" onClick={() => setOpen(true)} className="mr-1 flex h-9 items-center gap-1.5 rounded-full bg-orange-500/15 px-3 text-sm font-bold text-orange-400 active:opacity-80"><Flame className="size-4 fill-orange-400" />{streak}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="max-w-sm gap-0 rounded-3xl p-6 text-center">
          <Flame className={cn("mx-auto size-20", streak ? "fill-orange-400 text-orange-500" : "text-muted-foreground")} />
          <DialogTitle className="mt-4 text-3xl font-bold">{streak === 1 ? "First Check-in!" : streak ? `Day ${streak} Streak!` : "No streak yet"}</DialogTitle>
          <div className="mt-2 text-base">{done ? "Checked in today ✓" : "Open SoEarn daily to keep it going"}</div>
          <div className="text-sm text-muted-foreground">Personal best: {best} {best === 1 ? "day" : "days"}</div>
          <div className="mt-5 flex justify-center gap-3">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => <div key={n} className="flex flex-col items-center gap-1"><span className={cn("size-6 rounded-full", n <= pos ? "bg-foreground" : "bg-secondary")} /><span className="text-xs text-muted-foreground">{n}</span></div>)}
          </div>
          <div className="mt-5 text-sm text-muted-foreground">Next milestone: Day 7 · max daily reward</div>
          <div className="mx-auto mt-2 h-1.5 w-3/4 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-foreground" style={{ width: `${(pos / 7) * 100}%` }} /></div>
          {!done && streak > 0 && <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-2xl bg-secondary px-5 py-3 text-lg font-bold"><Zap className="size-5" />+{10 + Math.min(streak, 7)} XP{cfg.checkinBase ? ` · +${(((cfg.checkinBase ?? 0) * Math.min(streak, 7)) / 1e6).toFixed(3)} USDC` : ""}</div>}
          {got && <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-2xl bg-secondary px-5 py-3 text-lg font-bold"><Check className="size-5" />Collected +{got.xp} XP{got.usdc ? ` · +${(got.usdc / 1e6).toFixed(3)} USDC` : ""}</div>}
          <div className="mt-5 flex justify-center gap-6 text-sm"><span><b>Lv {profile?.level ?? 1}</b> <span className="text-muted-foreground">level</span></span><span><b>{((wallet?.pending ?? 0) / 1e6).toFixed(3)}</b> <span className="text-muted-foreground">pending USDC</span></span></div>
          <button disabled={busy} onClick={async () => { if (done) { setOpen(false); setGot(null); return } setBusy(true); const r: any = await run("checkin"); setBusy(false); if (r?.ok !== false) { setGot({ usdc: r?.reward ?? 0, xp: 10 + Math.min(streak, 7) }); setTimeout(() => { setOpen(false); setGot(null) }, 1400) } }} className="mt-6 h-12 w-full rounded-full bg-foreground text-base font-bold text-background disabled:opacity-60">{done ? "Done" : "Collect XP!"}</button>
        </DialogContent>
      </Dialog>
    </>
  )
}

export { Landing } from "@/components/landing"

let shownKey = ""
export function Register() {
  const { run, refresh } = useApp()
  const [name, setName] = useState("")
  const [photo, setPhoto] = useState("")
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [claimed, setClaimed] = useState("")
  useEffect(() => {
    let off = false
    ;(async () => {
      const r = await run<{ exists: boolean; claimed: string }>("profileCheck", {}, { quiet: true })
      if (off) return
      if (r.ok && r.exists) {
        // The account exists, so the profile just has not arrived yet. Ask again instead of reloading the whole app;
        // this screen disappears by itself once the profile loads.
        for (let i = 0; i < 6 && !off; i++) { refresh(); await new Promise((res) => setTimeout(res, 1500)) }
        if (off) return
        let n = 0
        try { n = Number(sessionStorage.getItem("soearn_pc") || 0) } catch { /* ignore */ }
        if (n < 1) { try { sessionStorage.setItem("soearn_pc", "1") } catch { /* ignore */ } location.reload(); return }
      }
      if (r.ok && r.claimed) { setClaimed(r.claimed); setName(r.claimed) }
      setChecking(false)
    })()
    return () => { off = true }
  }, [run, refresh])
  const [country, setCountry] = useState<string>(guessCountry(deviceTz()))
  async function go() {
    setBusy(true)
    const ref = new URLSearchParams(location.search).get("ref") || localStorage.getItem("soearn_ref") || ""
    const r = await run("register", { username: name.trim().toLowerCase(), ref, avatar: photo, tz: deviceTz(), country })
    setBusy(false)
    if (r.ok) refresh()
  }
  if (checking) return <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">Checking your account...</div>
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 px-6">
      <label className="flex items-center justify-between gap-3 text-sm font-medium"><span>Choose your language</span><LangSelect className="max-w-[60%]" /></label>
      <h1 className="font-heading text-3xl font-bold">Set up your profile</h1>
      {claimed && <p className="text-center text-xs text-muted-foreground">Welcome back. Your username is {claimed}. Add a picture to restore it.</p>}
      <PhotoPicker name={name} value={photo} onChange={setPhoto} />
      <p className="text-center text-xs text-muted-foreground">A profile picture is required. It is public.</p>
      <p className="text-sm text-muted-foreground">Username: 3 to 16 characters, letters, numbers and underscores. This is public.</p>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="username" aria-label="Username" autoCapitalize="none" />
      <label className="text-sm font-medium">Country (set once, cannot be changed later)
        <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country" className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm">
          <option value="">Select your country</option>
          {COUNTRIES().map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
        </select>
      </label>
      <Button size="lg" disabled={busy || name.length < 3 || !photo || !country} onClick={go}>{photo ? "Create profile" : "Add a picture to continue"}</Button>
      <Button variant="ghost" onClick={() => signOut()}>Sign out</Button>
    </div>
  )
}

export function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, run, admin, uid } = useApp()
  const [vOpen, setVOpen] = useState(false)
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [coverGone, setCoverGone] = useState(false)
  const coverPrev = coverFile ? URL.createObjectURL(coverFile) : coverGone ? "" : ((profile as any)?.cover ?? "")
  const [bio, setBio] = useState(profile?.bio ?? "")
  const [addr, setAddr] = useState(profile?.address ?? "")
  const [photo, setPhoto] = useState<string>(profile?.avatar?.startsWith("data:") ? profile.avatar : "")
  const [color, setColor] = useState(/^#[0-9a-fA-F]{6}$/.test(profile?.avatar ?? "") ? (profile?.avatar as string) : "#2FE6A6")
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden rounded-t-2xl p-0">
        <SheetHeader className="flex shrink-0 flex-row items-center justify-between border-b px-4 py-3"><SheetTitle>Your profile</SheetTitle><button type="button" aria-label="Close" onClick={onClose} className="flex size-9 items-center justify-center rounded-full bg-secondary"><X className="size-5" /></button></SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-10 pt-3">
          <div>
            <div className="mb-1 text-sm font-medium">Cover photo</div>
            <label className="relative flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed bg-secondary/60 bg-cover bg-center text-sm text-muted-foreground" style={coverPrev ? { backgroundImage: `url(${coverPrev})` } : undefined}>
              {!coverPrev && "Tap to add a cover photo"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setCoverFile(f); setCoverGone(false) } }} />
            </label>
            {coverPrev && <button type="button" className="mt-1 text-xs text-muted-foreground underline" onClick={() => { setCoverFile(null); setCoverGone(true) }}>Remove cover</button>}
          </div>
          <PhotoPicker name={profile?.username ?? ""} value={photo || color} onChange={setPhoto} label="Add profile picture" />
          <label className="text-sm font-medium">Bio<Textarea className="mt-1" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} /></label>
          <label className="text-sm font-medium">Payout Solana address<Input className="mt-1" value={addr} onChange={(e) => setAddr(e.target.value)} /></label>
          <label className="flex items-center gap-3 text-sm font-medium">Avatar color<input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-14 rounded border bg-transparent" /></label>
          <div className="flex justify-center gap-4 text-xs text-muted-foreground"><a className="underline" href="https://portal.cherry.fun/legal/app_6011a43e12af/40b24716-e423-47e0-8bc3-da1102998347/terms" target="_blank" rel="noreferrer">Terms of Service</a><a className="underline" href="https://portal.cherry.fun/legal/app_6011a43e12af/40b24716-e423-47e0-8bc3-da1102998347/privacy" target="_blank" rel="noreferrer">Privacy Policy</a></div>
          <label className="flex items-center justify-between gap-3 text-sm font-medium"><span>Language</span><LangSelect className="max-w-[60%]" /></label>
          <InstallButton />
          <Button variant="outline" onClick={() => setVOpen(true)}>Get verified</Button>
          <Button variant="outline" asChild><Link to="/guide" onClick={onClose}>How SoEarn works</Link></Button>
          <Button variant="outline" asChild><Link to="/support" onClick={onClose}>Contact support</Link></Button>
          <VerifySheet open={vOpen} onClose={() => setVOpen(false)} />
          <Button size="lg" onClick={async () => {
            let cv: object = coverGone ? { removeCover: true } : {}
            if (coverFile && uid) { try { const up = await uploadImage(coverFile, uid); cv = { cover: up.url, coverPath: up.path } } catch (e) { toast.error((e as Error).message); return } }
            const r = await run("updateProfile", { bio, address: addr, avatar: photo || color, ...cv }); if (r.ok) onClose()
          }}>Save</Button>
          <div className="flex gap-2">
            {profile && <Link to={`/u/${(window as any).__uid ?? ""}`} className="hidden" />}
            {admin && <Button variant="outline" asChild className="flex-1"><Link to="/admin" onClick={onClose}><Shield />Admin</Link></Button>}
            <Button variant="outline" className="flex-1" onClick={() => signOut()}><LogOut />Sign out</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** Counts real, active time: only while the app is visible and the person is touching it. */
function usePresence() {
  const { uid, run } = useApp()
  const { pathname } = useLocation()
  const tab = useRef("feed")
  tab.current = pathname.split("/")[1] || "feed"
  const lastTouch = useRef(Date.now())
  const was = useRef(false)
  // Pages opened are counted here and sent with the next heartbeat, instead of one call per navigation.
  const visited = useRef<Record<string, number>>({})
  useEffect(() => {
    if (!uid) return
    const k = (pathname.split("/")[1] || "feed").replace(/[^a-z0-9_-]/gi, "").slice(0, 20) || "feed"
    visited.current[k] = (visited.current[k] ?? 0) + 1
  }, [uid, pathname])
  useEffect(() => {
    if (!uid) return
    // No timer: a real action (tap, scroll, key) sends the heartbeat, at most once every 10 minutes.
    let lastBeat = 0, sending = false
    const beat = async () => {
      if (sending || document.visibilityState !== "visible") return
      sending = true
      lastBeat = Date.now()
      try {
        const seenTabs = visited.current
        visited.current = {}
        const r = await run<{ qualified: boolean }>("presence", { tab: tab.current, visited: seenTabs, clicks: takeClicks() }, { quiet: true })
        if (r.ok && r.qualified && !was.current) { was.current = true; void replayViews(run as never) }
      } finally { sending = false }
    }
    const touch = () => { lastTouch.current = Date.now(); if (Date.now() - lastBeat >= 600000) void beat() }
    const ev = ["pointerdown", "scroll", "keydown", "touchmove"]
    ev.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    resumeViews(run as never)
    void beat()
    return () => { ev.forEach((e) => window.removeEventListener(e, touch)) }
  }, [uid, run])
}

function useTz() {
  const { uid, run } = useApp()
  useEffect(() => { const tz = deviceTz(); if (uid && tz) { try { if (sessionStorage.getItem("tzSent") === tz) return; sessionStorage.setItem("tzSent", tz) } catch { /* ignore */ } void run("seenTz", { tz }, { quiet: true } as any) } }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
}

export function Shell() {
  usePresence()
  useTz()
  const [find, setFind] = useState(false)
  const loc = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; restoreScroll(); return }
    saveSpot(0)
  }, [loc.pathname])
  const { uid, profile } = useApp()
  const [me, setMe] = useState(false)
  const badges = useBadges() as Record<string, number>
  const { data: allNotes } = useLive<any[]>(uid ? `notifications/${uid}/items` : null, { sort: { at: -1 }, limit: 200 })
  const notes = (allNotes ?? []).filter((n) => !n.read)
  const { data: dms } = useLive<any[]>(uid ? `dmInbox/${uid}/list` : null, { limit: 50 })
  const dmUnread = (dms ?? []).reduce((a, r) => a + (r.unread ?? 0), 0)
  return (
    <div className="min-h-svh md:pl-52">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-52 flex-col gap-1 border-r bg-background p-4 md:flex">
        <div className="mb-4 font-heading text-2xl font-bold">So<span className="text-primary">Earn</span></div>
        {TABS.map(({ to, label, Icon }) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", isActive ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary")}><Icon className="size-5" />{label}{!!badges[to.slice(1)] && <span className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold text-primary-foreground">{badges[to.slice(1)]}</span>}</NavLink>)}
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:justify-end">
        <div className="font-heading text-xl font-bold md:hidden">So<span className="text-primary">Earn</span></div>
        <div className="flex items-center gap-1">
          <StreakChip />
          <Button variant="ghost" size="icon" aria-label="Search users" onClick={() => setFind(true)}><Search /></Button>
          <Button variant="ghost" size="icon" aria-label="Rewards" asChild><Link to="/rewards"><Trophy /></Link></Button>
          {uid && <Button variant="ghost" size="icon" aria-label="Messages" asChild className="relative"><Link to="/messages"><MessageSquare />{dmUnread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold leading-none text-primary-foreground">{dmUnread > 99 ? "99+" : dmUnread}</span>}</Link></Button>}
          <Button variant="ghost" size="icon" aria-label="Notifications" asChild className="relative"><Link to="/notifications"><Bell />{!!notes?.length && <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold leading-none text-primary-foreground">{notes.length > 99 ? "99+" : notes.length}</span>}</Link></Button>
          {uid && <Link to={`/u/${uid}`} aria-label="My profile"><UserRound className="mx-0.5 size-5 text-muted-foreground" /></Link>}
          <button aria-label="Settings" onClick={() => setMe(true)}><Avatar name={profile?.username ?? "?"} color={profile?.avatar} size={32} /></button>
        </div>
      </header>
      <ScrollMemory />
      <main className="pb-24 md:pb-8"><Suspense fallback={<Skeleton />}><Outlet /></Suspense></main>
      <TxReceipt />
      <UserSearch open={find} onOpenChange={setFind} />
      <SwapWin />
      <nav className="fixed inset-x-0 bottom-0 z-40 flex h-[72px] items-center justify-around border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {TABS.map(({ to, label, Icon }) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn("flex w-14 flex-col items-center gap-1 py-2 text-[11px] font-semibold", isActive ? "text-primary" : "text-muted-foreground")}><span className="relative"><Icon className="size-6" />{!!badges[to.slice(1)] && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-primary-foreground">{badges[to.slice(1)] > 9 ? "9+" : badges[to.slice(1)]}</span>}</span>{label}</NavLink>)}
      </nav>
      {me && <Settings open={me} onClose={() => setMe(false)} />}
      <Welcome />
      <InstallBanner />
    </div>
  )
}

/** Each tab keeps its own scroll position, so scrolling one never moves another. */
const scrollAt = new Map<string, number>()
function ScrollMemory() {
  const { pathname } = useLocation()
  // Switching a tab inside a page always starts that tab at the top.
  useEffect(() => {
    const h = (e: MouseEvent) => { if ((e.target as HTMLElement | null)?.closest?.("[data-tabs] button")) requestAnimationFrame(() => window.scrollTo(0, 0)) }
    document.addEventListener("click", h)
    return () => document.removeEventListener("click", h)
  }, [])
  useEffect(() => {
    const y = scrollAt.get(pathname) ?? 0
    window.scrollTo(0, y)
    // Pages fill in after their data loads, so try again briefly if the page was too short the first time.
    const t1 = y ? setTimeout(() => window.scrollTo(0, y), 250) : undefined
    const t2 = y ? setTimeout(() => window.scrollTo(0, y), 700) : undefined
    const save = () => scrollAt.set(pathname, window.scrollY)
    // Do not record positions while restoring, or a short page would overwrite the saved one.
    const t3 = setTimeout(() => window.addEventListener("scroll", save, { passive: true }), y ? 800 : 0)
    return () => { window.removeEventListener("scroll", save); clearTimeout(t3); if (t1) clearTimeout(t1); if (t2) clearTimeout(t2) }
  }, [pathname])
  return null
}
