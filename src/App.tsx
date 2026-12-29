import Creators from "@/pages/creators"
import { lazy as rlazy, useEffect, useState, type ComponentType } from "react"

// After a deploy, an open tab may request page chunks that no longer exist. Reload once to pick up the new build.
function lazy<T extends ComponentType<any>>(f: () => Promise<{ default: T }>) {
  return rlazy(() => f().catch((e) => {
    try {
      if (!sessionStorage.getItem("chunk-reload")) { sessionStorage.setItem("chunk-reload", "1"); location.reload(); return new Promise<never>(() => {}) }
    } catch {}
    throw e
  }))
}
import { Navigate, Route, Routes } from "react-router"
import { ErrorBoundary } from "@/components/error-boundary"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Landing, Register, Shell } from "@/components/shell"
import { CherrySignIn } from "@/components/cherry"
import { AppProvider, useApp } from "@/lib/app"
import { Feed } from "@/pages/feed"
const Tasks = lazy(() => import("@/pages/tasks").then((m) => ({ default: m.Tasks })))
const Hub = lazy(() => import("@/pages/hub").then((m) => ({ default: m.Hub })))
const Earn = lazy(() => import("@/pages/earn").then((m) => ({ default: m.Earn })))
const Wallet = lazy(() => import("@/pages/wallet").then((m) => ({ default: m.Wallet })))
const Emos = lazy(() => import("@/pages/emos").then((m) => ({ default: m.Emos })))
const EmosPaper = lazy(() => import("@/pages/emos").then((m) => ({ default: m.EmosPaper })))
const Faucet = lazy(() => import("@/pages/faucet").then((m) => ({ default: m.Faucet })))
const Admin = lazy(() => import("@/pages/admin").then((m) => ({ default: m.Admin })))
const Profile = lazy(() => import("@/pages/profile").then((m) => ({ default: m.Profile })))
const Squad = lazy(() => import("@/pages/squad").then((m) => ({ default: m.Squad })))
const Rewards = lazy(() => import("@/pages/rewards").then((m) => ({ default: m.Rewards })))
const Support = lazy(() => import("@/pages/support").then((m) => ({ default: m.Support })))
const Guide = lazy(() => import("@/pages/guide").then((m) => ({ default: m.Guide })))
const Inbox = lazy(() => import("@/pages/messages").then((m) => ({ default: m.Inbox })))
const Thread = lazy(() => import("@/pages/messages").then((m) => ({ default: m.Thread })))
const Notifications = lazy(() => import("@/pages/notifications").then((m) => ({ default: m.Notifications })))
const Surveys = lazy(() => import("@/pages/surveys").then((m) => ({ default: m.Surveys })))
const Duels = lazy(() => import("@/pages/duels").then((m) => ({ default: m.Duels })))
const Gigs = lazy(() => import("@/pages/gigs").then((m) => ({ default: m.Gigs })))
const Rooms = lazy(() => import("@/pages/rooms").then((m) => ({ default: m.Rooms })))
const Analytics = lazy(() => import("@/pages/analytics").then((m) => ({ default: m.Analytics })))
import { AgentDocs } from "@/pages/agents"
import { PostPage } from "@/pages/post"
import { NotFound } from "@/pages/not-found"

export function Splash() {
  const [slow, setSlow] = useState(false)
  // If the app was away a long time its connection can be dead: reload once by itself, then offer a button.
  useEffect(() => {
    const a = setTimeout(() => setSlow(true), 5000)
    const b = setTimeout(() => {
      try { const last = Number(sessionStorage.getItem("soearn_splash_rl") || 0); if (Date.now() - last > 60_000) { sessionStorage.setItem("soearn_splash_rl", String(Date.now())); location.reload() } } catch { /* ignore */ }
    }, 9000)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-[#0d1014]">
      <svg className="animate-pulse" width="88" height="88" viewBox="0 0 100 100" aria-label="SoEarn"><rect width="100" height="100" rx="24" fill="#0d1014" /><path d="M71 33C71 24 60 19 50 19C38 19 29 25 29 34C29 54 72 46 72 66C72 76 62 82 50 82C38 82 28 76 28 66" fill="none" stroke="#2FE6A6" strokeWidth="11" strokeLinecap="round" /><circle cx="79" cy="21" r="6" fill="#fff" /></svg>
      {slow && <button onClick={() => location.reload()} className="rounded-full bg-white/10 px-5 py-2 text-sm font-semibold text-white">Taking long? Tap to reload</button>}
    </div>
  )
}

function Gate() {
  if (typeof location !== "undefined" && location.pathname.replace(/\/+$/, "") === "/agents") return <AgentDocs />
  const { uid, loading, profile, suspended, inCherry, cherryErr, run } = useApp()
  const pm = typeof location !== "undefined" ? location.pathname.match(/^\/p\/([A-Za-z0-9_-]+)\/?$/) : null
  if (pm && !uid && !loading && !inCherry) return <PostPage id={pm[1]} />
  if (inCherry && (!uid || profile === null || cherryErr)) return <CherrySignIn error={cherryErr} />
  if (loading) return <Splash />
  if (!uid) return <Landing />
  if (profile === null) return <Register />
  if (suspended) return <div className="p-8 text-center">This account is suspended. Contact support.</div>
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Feed />} />
        <Route path="/feed" element={<Navigate to="/" replace />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/earn" element={<Earn />} />
        <Route path="/hub" element={<Hub />} />
        <Route path="/clean" element={<Navigate to="/hub" replace />} />
        <Route path="/wallet" element={<Wallet />} />
        <Route path="/faucet" element={<Faucet />} />
        <Route path="/emos" element={<Emos />} />
        <Route path="/emos/paper" element={<EmosPaper />} />
        <Route path="/rewards" element={<Rewards />} />
        <Route path="/squad" element={<Squad />} />
        <Route path="/creators" element={<Creators />} />
        <Route path="/guide" element={<Guide />} />
        <Route path="/support" element={<Support />} />
        <Route path="/messages" element={<Inbox />} />
        <Route path="/messages/:id" element={<Thread />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/leaderboard" element={<Navigate to="/rewards" replace />} />
        <Route path="/surveys" element={<Surveys />} />
        <Route path="/battles" element={<Navigate to="/duels" replace />} />
        <Route path="/duels" element={<Duels />} />
        <Route path="/gigs" element={<Gigs />} />
        <Route path="/rooms" element={<Rooms />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/u/:id" element={<Profile />} />
        <Route path="/p/:id" element={<PostPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

try { setTimeout(() => sessionStorage.removeItem("chunk-reload"), 15000) } catch {}

export function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <AppProvider><Gate /></AppProvider>
        <Toaster />
      </TooltipProvider>
    </ErrorBoundary>
  )
}
