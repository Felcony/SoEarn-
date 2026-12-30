// The Bounded client, set up for this app.
// Ordinary starter loads do not initialize auth; OAuth returns boot explicitly.
// Components use it through the hooks in src/hooks (useUser, useLive);
// anything else comes from `const sdk = await boot()`.
import { Buffer } from "buffer"
import type { User } from "@bounded-sh/client"

// Must be assigned before any @bounded-sh/client module evaluates.
Object.assign(globalThis, { Buffer })

// index.html binds the MAIN app id at creation. A release build can also set
// VITE_APP_ID; a preview build passes its own id to override the committed main id:
//   VITE_APP_ID=<previewAppId> npm run build
const APP_ID = import.meta.env.VITE_APP_ID || document.querySelector<HTMLMetaElement>('meta[name="bounded-app-id"]')?.content || ""

// Staging apps, previews and local dev talk to the staging network; everything else is production.
const STAGING_HOST = /(^|[-.])staging\.|^localhost$|^127\.0\.0\.1$/

export type Sdk = typeof import("@bounded-sh/client")
export type { User }

let client: Promise<Sdk> | undefined

/** Load and initialise the SDK once; every caller gets the same ready client. */
export function boot(): Promise<Sdk> {
  client ??= import("@bounded-sh/client").then(async (sdk) => {
    const config = {
      appId: APP_ID,
      ...(STAGING_HOST.test(location.hostname) ? { network: "bounded-staging" as const } : {}),
      // Players sign in with email or Google; a Solana wallet is offered as an
      // extra lane. @user.id is the player's account id either way.
      walletLogin: true,
      // Lets email (Turnkey) wallets submit transactions through the platform RPC.
      ...(STAGING_HOST.test(location.hostname) ? {} : { chain: "solana_mainnet" as const }),
    }
    await sdk.init(config)
    return sdk
  })
  return client
}

// A dead click is the worst failure a sign-in can have: the person taps
// Connect, nothing appears, nothing is said. The two guards below keep every
// step of the connect path observable instead of silent.
const BOOT_TIMEOUT_MS = 20_000
const CARD_TIMEOUT_MS = 12_000

/** boot(), but a client that never starts says so instead of hanging the click. */
async function bootOrExplain(): Promise<Sdk> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      boot(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The sign-in service did not respond. Check your connection and try again.")),
          BOOT_TIMEOUT_MS,
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** True when the sign-in card is on screen (it mounts inside a shadow root on body). */
function cardOnScreen(): boolean {
  for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
    const root = el.shadowRoot
    if (root && root.querySelector(".bw-ov")) return true
  }
  return false
}

/**
 * The one sign-in: connect a Solana wallet. The platform's wallet card decides
 * what to offer and how - browser wallets like Phantom, Solflare or Backpack,
 * or a phone's own wallet on Android through @solana-mobile/wallet-standard-mobile.
 * No pre-check here: a browser that looks empty still gets the card, and the
 * card says what it can offer far better than we can guess. The chosen wallet
 * signs the standard sign-in text and the session is minted with that wallet's
 * address as the account. Resolves with the user; rejects with Error("cancelled")
 * when the card is dismissed. Every other failure rejects with an Error whose
 * message tells the person what to do.
 */
export async function connectWallet(mode: "all" | "account" | "wallet" = "all"): Promise<User> {
  try { sessionStorage.removeItem("soearn_signout") } catch { /* ignore */ }
  const sdk = await bootOrExplain()
  const opening = sdk.openBoundedWidget({
    methods: mode === "wallet" ? [] : ["email", "google"],
    wallet: mode !== "account",
    title: mode === "wallet" ? "Connect your wallet" : mode === "account" ? "Sign in to SoEarn" : "Join SoEarn",
    subtitle: mode === "wallet" ? "Use your Solana wallet to sign in." : mode === "account" ? "Sign in with your email or Google account." : "Sign in with email, Google or a Solana wallet.",
  })
  // The card mounts as soon as the platform's configuration answers; if it
  // never appears, say so rather than leaving the click dead forever.
  opening.catch(() => {}) // the race below owns reporting
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      opening,
      new Promise<never>((_, reject) => {
        const deadline = Date.now() + CARD_TIMEOUT_MS
        const watch = () => {
          if (cardOnScreen()) return
          if (Date.now() >= deadline) {
            reject(new Error("The wallet card did not open. Reload the page and try connecting again."))
            return
          }
          timer = setTimeout(watch, 150)
        }
        watch()
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
  return opening
}

export async function signOut(): Promise<void> {
  try { sessionStorage.setItem("soearn_signout", "1") } catch { /* ignore */ }
  return (await boot()).logout()
}

/** Calls back with the user, or null, now and on every change. Resolves to an unsubscribe function. */
export async function onUser(callback: (user: User | null) => void): Promise<() => void> {
  return (await boot()).onAuthStateChanged(callback)
}

/** True when the only thing that went wrong is the person closing the wallet card. */
export function isDismissed(error: unknown): boolean {
  return error instanceof Error && error.message === "cancelled"
}

/** The message to show when connecting fails: the error's own words, or a plain fallback. */
export function connectErrorMessage(error: unknown): string {
  if (isDismissed(error)) return ""
  const message = error instanceof Error && error.message ? error.message : ""
  // The phone wallet path fails with the adapter's own words when no wallet app
  // answers. A person holding a phone needs what to do next, not protocol talk.
  if (message && /mobile wallet protocol/i.test(message)) return mobileWalletGuidance()
  return message || "Connecting the wallet did not finish. Try again."
}

/** Plain, platform-specific guidance when no wallet app answered the mobile protocol. */
function mobileWalletGuidance(): string {
  const ua = navigator.userAgent
  const iphone = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && "ontouchend" in document)
  if (iphone) {
    return "iPhone wallet apps do not support this wallet protocol. Open SoEarn inside the Phantom or Solflare in-app browser, or use a desktop browser with a wallet extension."
  }
  if (/Android/i.test(ua)) {
    return "No wallet app answered. Install or update Phantom or Solflare, then open SoEarn inside the wallet's in-app browser."
  }
  return "No installed wallet answered. On a phone, open SoEarn inside the Phantom or Solflare in-app browser; on a computer, install a wallet extension."
}

/** The message to show when a write is refused: the policy's own words when it gave some. */
export function refusalMessage(error: unknown): string {
  const decline = (error as { decline?: { message?: string } } | null)?.decline
  if (decline?.message) return decline.message
  return error instanceof Error && error.message ? error.message : "That did not save. Try again."
}

export type Res<T = Record<string, unknown>> = { ok: boolean; error?: string; message?: string; now?: number; retry?: boolean } & T

function requestId(): string {
  const a = new Uint8Array(12)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** One server action. Every balance change is decided by the server. */
export async function earn<T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}): Promise<Res<T>> {
  const sdk = await boot()
  // ONE request id for the whole call: the server applies it at most once. Only the idempotency header changes, and only when
  // the server asked for a retry (a version conflict) or said the header was already used.
  const id = requestId()
  let header = 0, replayed = false, waits = 0
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = (await sdk.functions.invoke("earn", { action, data, requestId: id }, { headers: { "Idempotency-Key": `earn:${id}:${header}` } } as never)) as Res<T>
      if (res?.retry && attempt < 4) {
        header++
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)))
        continue
      }
      return res
    } catch (error) {
      const e = error as { status?: number; code?: string; body?: { code?: string } }
      const code = String(e?.code ?? e?.body?.code ?? ""), status = Number(e?.status ?? 0)
      // Wrong credentials, no credit, forbidden, rate limited: repeating cannot help.
      if ([401, 402, 403, 429].includes(status)) return { ok: false, error: refusalMessage(error) } as Res<T>
      if (code === "invocation_replayed") {
        // This header was used before. Send the same request once more under a new header; the server answers "Already done." if it applied.
        if (replayed) return { ok: false, error: refusalMessage(error) } as Res<T>
        replayed = true; header++
        continue
      }
      if (code === "invocation_in_progress") {
        // The first copy is still running: wait and ask again with the same header.
        if (++waits > 4) return { ok: false, error: "That is still being processed. Check again in a moment." } as Res<T>
        await new Promise((r) => setTimeout(r, 800 * waits))
        continue
      }
      // Network, timeout or server error: the same header, so it can never apply twice.
      if (attempt === 4) return { ok: false, error: refusalMessage(error) } as Res<T>
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
    }
  }
  return { ok: false, error: "SoEarn did not answer. Try again." } as Res<T>
}

/** Cherry users are already signed in to Cherry, so SoEarn gives them a guest session with no prompt. */
export async function guestSignIn(): Promise<User | null> {
  const sdk = await bootOrExplain()
  const existing = (await sdk.waitForAuthReady().catch(() => null)) ?? sdk.getCurrentUser?.() ?? null
  if (existing) return existing
  return await Promise.race([
    sdk.signInAnonymously(),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Cherry sign-in timed out. Tap Try again.")), 15_000)),
  ])
}
