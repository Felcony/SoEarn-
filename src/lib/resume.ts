// Remember where the user was so a reloaded or discarded tab reopens at the same page and scroll position.
const KEY = "soearn_resume"
const MAX_AGE = 6 * 3600_000

type Saved = { path: string; y: number; at: number }
const read = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) || "null") } catch { return null } }

/** Call before the router mounts: restore the last page when the app was opened at the root. */
export function restorePath() {
  const s = read()
  if (!s || Date.now() - s.at > MAX_AGE) return
  if (location.pathname === "/" && !location.search && s.path && s.path !== "/") history.replaceState(null, "", s.path)
}

export function saveSpot(y = Math.round(window.scrollY)) {
  try {

    const path = location.pathname + location.search
    localStorage.setItem(KEY, JSON.stringify({ path, y, at: Date.now() } satisfies Saved))

  } catch {}
}

/** Scroll back to the saved position once content has had time to load. */
export function restoreScroll() {
  const s = read()
  if (!s || s.y < 40 || s.path !== location.pathname + location.search || Date.now() - s.at > MAX_AGE) return
  let tries = 0
  const t = setInterval(() => {
    tries++
    window.scrollTo(0, s.y)
    if (Math.abs(window.scrollY - s.y) < 4 || tries > 20) clearInterval(t)
  }, 150)
}
