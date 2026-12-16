import { useEffect, useState } from "react"
import { Download, Share, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const KEY = "soearn_install_hide2"

/** Offers to install SoEarn as an app when it is opened in a browser tab, so people stop reopening the browser. */
export function InstallBanner() {
  const [ev, setEv] = useState<BIP | null>(() => ((window as any).__bip as BIP) ?? null)
  const [hide, setHide] = useState(true)
  const [mode, setMode] = useState<"" | "ios" | "android">("")
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true
    if (standalone) return
    try { const t = Number(localStorage.getItem(KEY) || 0); if (t && Date.now() - t < 86400_000) return } catch { /* ignore */ }
    const ua = navigator.userAgent
    const on = () => { setEv((window as any).__bip ?? null); setHide(false) }
    const done = () => setHide(true)
    if ((window as any).__bip) on()
    window.addEventListener("soearn-bip", on)
    window.addEventListener("appinstalled", done)
    let t: ReturnType<typeof setTimeout> | undefined
    if (/iphone|ipad|ipod/i.test(ua)) { setMode("ios"); setHide(false) }
    else t = setTimeout(() => { if (!(window as any).__bip) { setMode("android"); setHide(false) } }, 3000)
    return () => { window.removeEventListener("soearn-bip", on); window.removeEventListener("appinstalled", done); if (t) clearTimeout(t) }
  }, [])
  if (hide || (!ev && !mode)) return null
  const close = () => { setHide(true); try { localStorage.setItem(KEY, String(Date.now())) } catch { /* ignore */ } }
  return (
    <div className="fixed inset-x-3 bottom-[84px] z-[60] mx-auto flex max-w-md items-center gap-3 rounded-2xl border bg-card p-3 shadow-lg md:bottom-4">
      <img src="/icon-192.png" alt="" className="size-11 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Install SoEarn</div>
        <div className="text-xs text-muted-foreground">{ev ? "Open it like an app, no browser needed." : mode === "ios" ? <>Tap <Share className="inline size-3.5" /> then "Add to Home Screen".</> : <>Tap the <b>⋮</b> menu, then <b>Install app</b> (or "Add to Home screen").</>}</div>
      </div>
      {ev && <Button size="sm" className="rounded-full" onClick={async () => { try { await (ev as BIP).prompt() } catch { /* ignore */ } ;(window as any).__bip = null; setEv(null); close() }}><Download className="mr-1 size-4" />Install</Button>}
      <button aria-label="Dismiss" onClick={close} className="p-1 text-muted-foreground"><X className="size-4" /></button>
    </div>
  )
}

/** A button that is always available (Settings): installs when the browser allows it, otherwise explains how. */
export function InstallButton() {
  const standalone = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true)
  if (standalone) return null
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  return (
    <Button variant="outline" onClick={async () => {
      const ev = (window as any).__bip as BIP | null
      if (ev) { try { await ev.prompt() } catch { /* ignore */ } (window as any).__bip = null; return }
      toast.message("Install SoEarn", { description: ios ? "Tap the Share button, then Add to Home Screen." : "Tap the ⋮ menu in your browser, then Install app (or Add to Home screen).", duration: 9000 })
    }}><Download />Install the app</Button>
  )
}
