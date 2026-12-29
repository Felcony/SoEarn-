import { LangSelect } from "@/components/lang-select"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ArrowRight, BadgeCheck, Check, ChevronDown, Eye, Heart, ListChecks, Menu, MessageCircle, PenLine, Repeat2, Target, Trophy, Users, Wallet, X, ShieldCheck, Lock, Flag, History, FileCheck2 } from "lucide-react"
import { connectErrorMessage, connectWallet } from "@/lib/bounded"
import { useLive } from "@/hooks/use-live"
import { isInsideCherry } from "@cherrydotfun/miniapp-sdk"
import { useCherryMiniApp } from "@cherrydotfun/miniapp-sdk/react"

function CherryBanner() {
  const { isReady, user } = useCherryMiniApp() as { isReady: boolean; user?: { displayName?: string; publicKey?: string } }
  const w = user?.publicKey
  return (
    <div role="status" className="border-b border-white/10 bg-emerald-500/10 px-5 py-2 text-center text-sm text-white">
      {!isReady ? <span className="inline-block h-4 w-48 animate-pulse rounded bg-white/10 align-middle" /> : <>Signed in with Cherry as <b>{user?.displayName ?? "Cherry user"}</b>{w ? <span className="text-zinc-300"> · {w.slice(0, 4)}…{w.slice(-4)}</span> : null}</>}
    </div>
  )
}

const G = "#2FE6A6"
const card = "rounded-2xl border border-white/10 bg-white/[0.03]"

export function useConnect() {
  const [busy, setBusy] = useState(false)
  async function go(mode?: "all" | "account" | "wallet") {
    setBusy(true)
    try { await connectWallet(mode === "account" || mode === "wallet" ? mode : "all") } catch (e) { const m = connectErrorMessage(e); if (m) toast.error(m) }
    setBusy(false)
  }
  return { busy, go }
}

function Logo({ size = "text-2xl" }: { size?: string }) {
  return <span className={`font-heading font-bold tracking-tight text-white ${size}`}>So<span style={{ color: G }}>Earn</span></span>
}

function Cta({ children, onClick, disabled, variant = "primary", className = "" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; variant?: "primary" | "ghost"; className?: string }) {
  const base = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
  const v = variant === "primary" ? "text-black hover:brightness-110 hover:shadow-[0_0_30px_-4px_#2FE6A6]" : "border border-white/15 text-white hover:bg-white/5"
  return <button onClick={onClick} disabled={disabled} className={`${base} ${v} ${className}`} style={variant === "primary" ? { background: G, outlineColor: G } : { outlineColor: G }}>{children}</button>
}

function Section({ id, eyebrow, title, sub, children }: { id?: string; eyebrow?: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 px-4 py-8 md:py-14">
      <div className="mx-auto max-w-6xl">
        <div className="reveal mx-auto mb-5 max-w-2xl text-center">
          {eyebrow && <div className="mb-3 text-xs font-semibold tracking-[0.2em]" style={{ color: G }}>{eyebrow}</div>}
          <h2 className="font-heading text-2xl font-bold leading-tight text-white md:text-4xl">{title}</h2>
          {sub && <p className="mt-3 text-base text-zinc-400">{sub}</p>}
        </div>
        {children}
      </div>
    </section>
  )
}

const dot = (c: string) => <span className="inline-block size-2 rounded-full" style={{ background: c }} />

function PreviewFeed({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-[#0f1311] p-4 shadow-2xl`}>
      <div className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-full text-sm font-bold text-black" style={{ background: G }}>M</div>
        <div><div className="text-sm font-semibold text-white">@maya_builds</div><div className="text-xs text-zinc-500">Sample post · 2h</div></div>
      </div>
      <p className="mt-3 text-sm text-zinc-200">Shipped my first Solana mini app today. What should I build next?</p>
      {!compact && <div className="mt-3 h-24 rounded-xl bg-gradient-to-br from-emerald-500/30 via-teal-500/10 to-transparent" aria-hidden />}
      <div className="mt-3 flex items-center gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1"><Heart className="size-4" />128</span>
        <span className="flex items-center gap-1"><MessageCircle className="size-4" />24</span>
        {!compact && <span className="flex items-center gap-1"><Repeat2 className="size-4" />9</span>}
        <span className="ml-auto flex items-center gap-1" style={{ color: G }}><Eye className="size-4" />Eligible views</span>
      </div>
    </div>
  )
}

function PreviewTask() {
  return (
    <div className={`rounded-2xl border border-white/10 bg-[#0f1311] p-4 shadow-2xl`}>
      <div className="flex items-center justify-between"><span className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-zinc-300">Research</span><span className="rounded-full px-2 py-0.5 text-xs text-black" style={{ background: G }}>Open</span></div>
      <div className="mt-3 text-sm font-semibold text-white">Website feedback</div>
      <div className="mt-1 text-xs text-zinc-500">Reward: sample amount</div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full w-2/3 rounded-full" style={{ background: G }} /></div>
      <div className="mt-1 text-xs text-zinc-500">12 of 20 spots filled</div>
    </div>
  )
}

function PreviewEarn() {
  return (
    <div className={`rounded-2xl border border-white/10 bg-[#0f1311] p-4 shadow-2xl`}>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><div className="text-xs text-zinc-500">Available</div><div className="font-semibold text-white">$0.00</div></div>
        <div><div className="text-xs text-zinc-500">Pending</div><div className="font-semibold text-white">$0.00</div></div>
      </div>
      <div className="mt-3 flex flex-col gap-1.5 text-xs text-zinc-400">
        <div className="flex items-center gap-2">{dot(G)}Task approved</div>
        <div className="flex items-center gap-2">{dot("#a1a1aa")}Views reward collected</div>
      </div>
    </div>
  )
}

const FEATURES = [
  { Icon: PenLine, t: "Create & Earn", d: "Publish content and earn from eligible views and meaningful engagement." },
  { Icon: ListChecks, t: "Complete Tasks", d: "Complete funded tasks, submit proof and receive USDC after approval." },
  { Icon: Target, t: "Create Your Own Tasks", d: "Launch campaigns, set your budget and reward people for approved work." },
]

const STEPS = [
  { n: "1", t: "Join", d: "Create an account or connect your wallet." },
  { n: "2", t: "Participate", d: "Create content, complete tasks or launch campaigns." },
  { n: "3", t: "Earn", d: "Receive eligible rewards and track your USDC balance." },
]

type LiveTask = { title: string; category?: string; reward: number; slots: number; filled: number; deadline: number; status: string; creatorName?: string }
/** Real open tasks, readable by anyone, so guests can look before they sign in. */
function LiveTasks({ go, busy }: { go: () => void; busy: boolean }) {
  const { data } = useLive<LiveTask[]>("tasks", { filter: { status: "active" }, sort: { createdAt: -1 }, limit: 30 })
  const now = Date.now() / 1000
  const open = (data ?? []).filter((t) => t.slots > t.filled && t.deadline > now).slice(0, 3)
  if (data && !open.length) return (
    <div className={`${card} mx-auto max-w-md p-5 text-center`}>
      <div className="font-semibold text-white">No open tasks right now</div>
      <p className="mt-1 text-sm text-zinc-400">New tasks are added all the time. Join to get started, or fund the first task yourself.</p>
      <div className="mt-4"><Cta onClick={go} disabled={busy}>Join SoEarn</Cta></div>
    </div>
  )
  if (!data) return <div className="py-6 text-center text-sm text-zinc-500">Loading tasks…</div>
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        {open.map((t, i) => (
          <div key={i} className={`hover-lift ${card} p-4`}>
            <div className="flex items-center justify-between"><span className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-zinc-300">{t.category ?? "Task"}</span><span className="text-xs" style={{ color: G }}>{t.slots - t.filled} slots left</span></div>
            <h3 className="mt-2 line-clamp-2 text-base font-semibold text-white">{t.title}</h3>
            <div className="mt-1 text-sm text-zinc-300">Reward: <b>{(t.reward / 1e6).toFixed(3)}</b> <img src="/usdc.png" alt="" className="inline size-4 rounded-full align-text-bottom" /> <b>USDC</b></div>
            <button onClick={go} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold" style={{ color: G }}>View Task <ArrowRight className="size-4" /></button>
          </div>
        ))}
      </div>
      <div className="mt-5 text-center"><Cta variant="ghost" onClick={go} disabled={busy}>View All Tasks</Cta></div>
    </>
  )
}

const FAQ = [
  ["What is SoEarn?", "SoEarn is a social platform with a paid task marketplace on Solana. You can post, complete tasks other people fund, and create your own tasks."],
  ["How can I earn?", "Complete approved tasks, join creator duels and missions, and create content for SoEarn Creators. Amounts depend on each task and on platform rules."],
  ["How do paid tasks work?", "The task budget is reserved before a task opens. You submit proof, the creator approves it, and the USDC reward is credited to your balance."],
  ["Do I need a Solana wallet?", "No. You can sign in with email or a supported login, and add a Solana address when you withdraw."],
]

export function Landing() {
  const { busy, go } = useConnect()
  const [open, setOpen] = useState(false)
  const inCherry = isInsideCherry()

  useEffect(() => {
    document.title = "SoEarn — Social Earning & Paid Tasks on Solana"
    const set = (sel: string, attr: string, val: string, mk: () => HTMLElement) => {
      let el = document.head.querySelector(sel) as HTMLElement | null
      if (!el) { el = mk(); document.head.appendChild(el) }
      el.setAttribute(attr, val)
    }
    const meta = (k: "name" | "property", n: string, v: string) => set(`meta[${k}="${n}"]`, "content", v, () => { const m = document.createElement("meta"); m.setAttribute(k, n); return m })
    meta("name", "description", "SoEarn is where social interaction meets real earning opportunities. Create content, complete paid tasks and earn on Solana.")
    meta("property", "og:title", "SoEarn — More Than Social Media. A Place Where Participation Pays.")
    meta("property", "og:description", "Create content, connect with communities, complete paid tasks and earn rewards, powered by Solana.")
    meta("property", "og:type", "website")
    meta("name", "twitter:card", "summary")
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 })
    document.querySelectorAll(".reveal").forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [])

  const scrollTo = (id: string) => { setOpen(false); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }) }
  const NAV: [string, () => void][] = [["Explore", () => scrollTo("earn")], ["Tasks", () => scrollTo("tasks")]]
  const FOOT: [string, () => void][] = [["Explore", () => scrollTo("earn")], ["Tasks", () => scrollTo("tasks")], ["How It Works", () => scrollTo("how")], ["FAQ", () => scrollTo("faq")]]

  return (
    <div className="landing min-h-svh overflow-x-hidden bg-[#070908] text-zinc-300" style={{ colorScheme: "dark" }}>
      <style>{`
        .landing .reveal{opacity:0;transform:translateY(16px);transition:opacity .6s ease,transform .6s ease}
        .landing .reveal.in{opacity:1;transform:none}
        .landing .hover-lift{transition:transform .25s ease,border-color .25s ease,box-shadow .25s ease}
        .landing .hover-lift:hover{transform:translateY(-4px);border-color:rgba(47,230,166,.4);box-shadow:0 10px 40px -16px rgba(47,230,166,.35)}
        .landing details>summary{list-style:none}.landing details>summary::-webkit-details-marker{display:none}
        .landing details[open] .chev{transform:rotate(180deg)}
        .landing .chev{transition:transform .25s ease}
        .landing .faq-body{animation:fq .25s ease}
        @keyframes fq{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
        @keyframes fl{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
        .landing .float{animation:fl 6s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.landing *{animation:none!important;transition:none!important}.landing .reveal{opacity:1;transform:none}}
        html{scroll-behavior:smooth}
      `}</style>

      {inCherry && <CherryBanner />}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070908]/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Logo size="text-xl" />
          <nav className="ml-6 hidden gap-6 md:flex" aria-label="Main">
            {NAV.map(([l, f]) => <button key={l} onClick={f} className="text-sm text-zinc-400 transition hover:text-white">{l}</button>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangSelect className="!h-9 max-w-[7.5rem] border-white/15 bg-transparent text-white" />
            {!inCherry && <button onClick={() => go("account")} disabled={busy} className="hidden rounded-lg px-3 py-2 text-sm text-white hover:bg-white/5 md:block">Sign In</button>}
            {!inCherry && <Cta onClick={() => go()} disabled={busy} className="!min-h-9 !px-4 !text-sm">Get Started</Cta>}
            <button className="grid size-10 place-items-center rounded-lg text-white md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
          </div>
        </div>
        {open && (
          <div className="border-t border-white/10 px-4 pb-3 md:hidden">
            {NAV.map(([l, f]) => <button key={l} onClick={f} className="block w-full py-2.5 text-left text-base text-zinc-200">{l}</button>)}
            {!inCherry && <button onClick={() => { setOpen(false); void go("account") }} disabled={busy} className="block w-full py-2.5 text-left text-base text-zinc-200">Sign In</button>}
          </div>
        )}
      </header>

      <main>
        {/* HERO */}
        <section className="relative px-4 pb-8 pt-8 md:pb-16 md:pt-14">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_60%_at_70%_0%,rgba(47,230,166,.16),transparent)]" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 md:grid-cols-2">
            <div>
              <h1 className="font-heading text-4xl font-bold leading-[1.05] text-white sm:text-5xl lg:text-6xl">Your Time. Your Creativity. <span style={{ color: G }}>Your Rewards.</span></h1>
              <p className="mt-4 max-w-xl text-base text-zinc-400 md:text-lg">Create content, complete paid tasks and earn USDC. Everything you need to participate and earn in one place.</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Cta onClick={() => go()} disabled={busy}>{inCherry ? "Continue" : "Get Started"} <ArrowRight className="size-5" /></Cta>
                <Cta variant="ghost" onClick={() => scrollTo("tasks")}>Explore Tasks</Cta>
              </div>
            </div>
            <div className="relative" aria-label="Product preview (illustrative sample content)">
              <div className="grid gap-3 md:hidden"><PreviewFeed compact /><div className="grid grid-cols-2 gap-3"><PreviewTask /><PreviewEarn /></div></div>
              <div className="relative hidden h-[400px] md:block">
                <div className="float absolute left-0 top-0 w-[66%]"><PreviewFeed /></div>
                <div className="float absolute right-0 top-20 w-[52%]" style={{ animationDelay: "1s" }}><PreviewTask /></div>
                <div className="float absolute bottom-0 left-[14%] w-[52%]" style={{ animationDelay: "2s" }}><PreviewEarn /></div>
              </div>
              <p className="mt-2 text-center text-[11px] text-zinc-600">Illustrative sample content, not real platform data.</p>
            </div>
          </div>
        </section>

        <Section id="earn" title="One Platform. Multiple Ways to Earn.">
          <div className="grid gap-3 md:grid-cols-3">
            {FEATURES.map(({ Icon, t, d }) => (
              <div key={t} className={`reveal hover-lift ${card} flex items-start gap-3 p-4 md:block`}>
                <div className="grid size-10 shrink-0 place-items-center rounded-xl md:mb-3" style={{ background: "rgba(47,230,166,.12)", color: G }}><Icon className="size-5" /></div>
                <div><h3 className="text-base font-semibold text-white">{t}</h3><p className="mt-1 text-sm text-zinc-400">{d}</p></div>
              </div>
            ))}
          </div>
          <p className="mt-4 flex items-center justify-center gap-2 text-center text-xs text-zinc-500"><Lock className="size-3.5 shrink-0" style={{ color: G }} />Task budgets are reserved before work starts. Rewards are paid in USDC after approval.</p>
        </Section>

        <Section id="tasks" title="Explore Available Tasks.">
          <LiveTasks go={() => go()} busy={busy} />
        </Section>

        <Section id="how" title="Start Earning in Three Steps.">
          <div className="grid gap-3 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className={`reveal ${card} flex items-center gap-4 p-4`}>
                <div className="grid size-10 shrink-0 place-items-center rounded-full font-bold text-black" style={{ background: G }}>{s.n}</div>
                <div><h3 className="text-base font-semibold text-white">{s.t}</h3><p className="text-sm text-zinc-400">{s.d}</p></div>
              </div>
            ))}
          </div>
        </Section>

        <Section id="faq" title="Frequently Asked Questions">
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {FAQ.map(([q, a]) => (
              <details key={q} className={`${card} px-4 py-3`}>
                <summary className="flex min-h-8 cursor-pointer items-center justify-between gap-4 text-base font-medium text-white">{q}<ChevronDown className="chev size-5 shrink-0 text-zinc-500" /></summary>
                <p className="faq-body mt-2 text-sm text-zinc-400">{a}</p>
              </details>
            ))}
          </div>
        </Section>

        <section className="px-4 pb-10">
          <div className="reveal mx-auto max-w-3xl rounded-3xl border p-6 text-center md:p-10" style={{ borderColor: "rgba(47,230,166,.3)", background: "radial-gradient(80% 100% at 50% 0%,rgba(47,230,166,.16),transparent)" }}>
            <h2 className="font-heading text-2xl font-bold text-white md:text-4xl">Your Next Opportunity Starts Here.</h2>
            <p className="mx-auto mt-3 max-w-xl text-zinc-400">Join SoEarn and turn your creativity, time and participation into opportunities.</p>
            <div className="mt-5"><Cta onClick={() => go()} disabled={busy}>Join SoEarn</Cta></div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 px-4 py-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 md:flex-row md:justify-between">
          <div className="max-w-sm"><Logo size="text-xl" /><p className="mt-2 text-sm text-zinc-500">A social platform where you can earn USDC from content and paid tasks.</p></div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {FOOT.map(([l, f]) => <button key={l} onClick={f} className="text-zinc-400 hover:text-white">{l}</button>)}
            <a href="/terms.html" className="text-zinc-400 hover:text-white">Terms of Service</a>
            <a href="/privacy.html" className="text-zinc-400 hover:text-white">Privacy Policy</a>
            <a href="/agents" className="text-zinc-400 hover:text-white">For AI Agents</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
