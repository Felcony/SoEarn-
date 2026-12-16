import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"

import "@fontsource-variable/space-grotesk"
import "./index.css"
import { CherryMiniAppProvider } from "@cherrydotfun/miniapp-sdk/react"
import { App } from "./App"
import { restorePath, saveSpot } from "./lib/resume"
import { startI18n } from "./lib/i18n"

// Catch the browser's install offer as early as possible; it can fire before the app has finished loading.
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); (window as any).__bip = e; dispatchEvent(new Event("soearn-bip")) })
// Make sure the browser always sees the app manifest, even if the page shell was served without the tag.
if (!document.querySelector('link[rel="manifest"]')) { const l = document.createElement("link"); l.rel = "manifest"; l.href = "/manifest.webmanifest"; document.head.appendChild(l) }
// No service worker is needed for installing; remove the one an earlier version added.
if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {})
restorePath()
startI18n()
addEventListener("pagehide", () => saveSpot())
addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveSpot() })
let st: ReturnType<typeof setTimeout>
addEventListener("scroll", () => { clearTimeout(st); st = setTimeout(() => saveSpot(), 400) }, { passive: true })

{ const ref = new URLSearchParams(location.search).get("ref"); if (ref) try { localStorage.setItem("soearn_ref", ref) } catch {} }

function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <CherryMiniAppProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </CherryMiniAppProvider>
    </StrictMode>
  )
}

// The blank starter has no auth hook. Boot returns explicitly so completion
// never depends on which page/component the app happens to render.
const query = new URLSearchParams(location.search)
if ((query.get("code") || query.get("error")) && query.get("state")) {
  import("./lib/bounded").then(({ boot }) => boot()).then(render).catch((error: unknown) => {
    document.getElementById("root")!.textContent = error instanceof Error ? error.message : "Sign-in failed. Reload to retry."
  })
} else {
  render()
}
