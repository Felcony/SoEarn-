import { VersionedTransaction } from "@solana/web3.js"
import { earn } from "@/lib/bounded"
import { WSOL, signAndSend, tokenAccounts, dexTokens, isAddress, type Pair } from "@/lib/sol"

const JUP = "https://lite-api.jup.ag/swap/v1"
export type Tok = { mint: string; symbol: string; name: string; image?: string; price: number; change24: number; liq: number; vol24: number; mcap: number; pair: string; url?: string; ageMs?: number; fdv?: number }

const cache = new Map<string, { at: number; v: Tok | null }>()

export const KNOWN: Record<string, string> = { SOL: "So11111111111111111111111111111111111111112", USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", SKR: "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3", JTO: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", PYTH: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" }

function toTok(p: any): Tok {
  const sol = p.baseToken.address === "So11111111111111111111111111111111111111112"
  return { mint: p.baseToken.address, symbol: p.baseToken.symbol, name: sol ? "Solana" : p.baseToken.name, image: p.info?.imageUrl || `https://dd.dexscreener.com/ds-data/tokens/solana/${p.baseToken.address}.png`, price: Number(p.priceUsd ?? 0), change24: p.priceChange?.h24 ?? 0, liq: p.liquidity?.usd ?? 0, vol24: p.volume?.h24 ?? 0, mcap: sol ? 0 : p.marketCap ?? p.fdv ?? 0, pair: p.pairAddress, url: p.url, ageMs: p.pairCreatedAt, fdv: p.fdv }
}

/** GeckoTerminal carries the aggregated price, the logo and a market cap for most tokens. */
async function enrich(v: Tok): Promise<Tok> {
  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${v.mint}?include=top_pools`)
    if (!r.ok) return v
    const j = await r.json()
    const a = j?.data?.attributes ?? {}
    const pool = (j?.included ?? [])[0]?.attributes
    const img = typeof a.image_url === "string" && a.image_url.startsWith("http") ? a.image_url : undefined
    const px = Number(a.price_usd)
    const mc = Number(a.market_cap_usd) || Number(a.fdv_usd) || 0
    const ch = pool?.price_change_percentage?.h24
    const fd = Number(a.fdv_usd) || v.fdv
    // Volume and liquidity across every pool of the token, not just the single biggest pair.
    const vol = Number(a.volume_usd?.h24) || v.vol24
    const liq = Number(a.total_reserve_in_usd) || v.liq
    return { ...v, fdv: fd, vol24: Math.max(vol, v.vol24), liq: Math.max(liq, v.liq), image: img ?? v.image, price: px > 0 ? px : v.price, mcap: v.mint === WSOL ? 0 : mc || v.mcap, change24: ch !== undefined && ch !== null ? Number(ch) : v.change24 }
  } catch { return v }
}

/** Resolve a mint address or a $TICKER to the Solana pair with the most liquidity. */
export async function resolveToken(ref: string): Promise<Tok | null> {
  const key = ref.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit.v
  let v: Tok | null = null
  try {
    if (isAddress(ref)) {
      const j = await (await fetch(`https://api.dexscreener.com/latest/dex/tokens/${ref}`)).json()
      const pairs = (j.pairs ?? []).filter((p: any) => p.chainId === "solana" && p.baseToken?.address === ref).sort((a: any, b: any) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
      if (pairs[0]) v = toTok(pairs[0])
    } else {
      const sym = ref.replace(/^\$/, "")
      const known = KNOWN[sym.toUpperCase()]
      if (known) { const r = await resolveToken(known); if (r) { cache.set(key, { at: Date.now(), v: r }); return r } }
      const j = await (await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(sym)}`)).json()
      const pairs = (j.pairs ?? []).filter((p: any) => p.chainId === "solana" && p.baseToken?.symbol?.toLowerCase() === sym.toLowerCase() && (p.liquidity?.usd ?? 0) >= 5000).sort((a: any, b: any) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
      if (pairs[0]) v = toTok(pairs[0])
    }
    if (v) v = await enrich(v)
  } catch { v = null }
  cache.set(key, { at: Date.now(), v })
  return v
}

/** Find the first mint address or $TICKER in a piece of text. */
export function findTokenRef(text: string): string | null {
  const m = text.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)?.find(isAddress)
  if (m) return m
  const t = text.match(/(^|\s)\$([A-Za-z][A-Za-z0-9]{1,9})\b/)
  return t ? `$${t[2]}` : null
}

export type Candle = { t: number; o: number; h: number; l: number; c: number }
export const FRAMES = { "1m": ["minute", 1, 120], "5m": ["minute", 5, 120], "15m": ["minute", 15, 120], "1h": ["hour", 1, 120], "1d": ["day", 1, 90], "1w": ["day", 7, 52], All: ["day", 1, 365] } as const
export type Frame = keyof typeof FRAMES

const candleCache = new Map<string, { at: number; v: Candle[] }>()
/** Same as candles(), remembered for five minutes so many cards in a feed do not hit the rate limit. */
export async function candlesCached(pool: string, f: Frame): Promise<Candle[]> {
  const k = `${pool}:${f}`
  const hit = candleCache.get(k)
  if (hit && Date.now() - hit.at < 300_000) return hit.v
  const v = await candles(pool, f)
  candleCache.set(k, { at: Date.now(), v })
  return v
}

export async function candles(pool: string, f: Frame): Promise<Candle[]> {
  const [unit, agg, limit] = FRAMES[f]
  const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/${unit}?aggregate=${agg}&limit=${limit}&currency=usd`)
  if (!r.ok) throw new Error("chart")
  const j = await r.json()
  const list: number[][] = j?.data?.attributes?.ohlcv_list ?? []
  return list.map(([t, o, h, l, c]) => ({ t, o, h, l, c })).sort((a, b) => a.t - b.t)
}

let solPx: { at: number; v: number } | null = null
export async function solUsd(): Promise<number> {
  if (solPx && Date.now() - solPx.at < 60_000) return solPx.v
  const px = await dexTokens([WSOL]).catch(() => ({} as Record<string, Pair>))
  const v = Number((px as Record<string, Pair>)[WSOL]?.priceUsd ?? 0)
  if (v > 0) solPx = { at: Date.now(), v }
  return v || solPx?.v || 0
}

export async function holdingOf(owner: string, mint: string): Promise<{ amount: number; decimals: number }> {
  const all = await tokenAccounts(owner).catch(() => [])
  const mine = all.filter((h) => h.mint === mint)
  return { amount: mine.reduce((n, h) => n + h.amount, 0), decimals: mine[0]?.decimals ?? 6 }
}

// SoEarn's swap fee: Jupiter takes it inside the swap and pays it to a fee account in either the input or the output token.
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
const extraFee = new Map<string, { at: number; account: string }>()
let feeInfo: { at: number; bps: number; accounts: Record<string, string> } | null = null
export async function swapFee(inMint: string, outMint: string): Promise<{ bps: number; account: string } | null> {
  try {
    if (!feeInfo || Date.now() - feeInfo.at > 600_000) {
      const r: any = await earn("swapFeeInfo", {})
      feeInfo = { at: Date.now(), bps: Number(r?.bps ?? 0), accounts: r?.accounts ?? {} }
    }
    if (!(feeInfo.bps > 0)) return null
    for (const m of [WSOL, USDC_MINT, "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"]) if ((inMint === m || outMint === m) && feeInfo.accounts[m]) return { bps: feeInfo.bps, account: feeInfo.accounts[m] }
    // Any other token: open a fee account for it in the fee wallet (once) and take the fee in that token.
    for (const m of [outMint, inMint]) {
      if (m === WSOL) continue
      const hit = extraFee.get(m)
      if (hit && Date.now() - hit.at < 600_000) { if (hit.account) return { bps: feeInfo.bps, account: hit.account }; continue }
      const r: any = await earn("swapFeeFor", { mint: m }).catch(() => null)
      const account = String(r?.account ?? "")
      extraFee.set(m, { at: Date.now(), account })
      if (account) return { bps: feeInfo.bps, account }
    }
  } catch { /* no fee if the info is unavailable */ }
  return null
}

export async function quote(inMint: string, outMint: string, raw: number, slippageBps: number) {
  try { return await jupQuote(inMint, outMint, raw, slippageBps) } catch (e) {
    // A token launched on SoEarn that Jupiter cannot route yet trades on its own curve.
    const other = inMint === WSOL ? outMint : outMint === WSOL ? inMint : null
    if (!other) throw e
    const { launchPoolFor, curveQuote } = await import("@/lib/launch")
    const pool = await launchPoolFor(other)
    if (!pool) throw e
    return curveQuote(pool, inMint, raw, slippageBps)
  }
}

async function jupQuote(inMint: string, outMint: string, raw: number, slippageBps: number) {
  const base = `${JUP}/quote?inputMint=${inMint}&outputMint=${outMint}&amount=${raw}&slippageBps=${slippageBps}`
  const fee = await swapFee(inMint, outMint)
  let r = await fetch(fee ? `${base}&platformFeeBps=${fee.bps}` : base)
  let j = await r.json()
  // A quote that cannot carry the fee must never stop a swap: fall back to no fee.
  if (fee && (!r.ok || j.error || !j.outAmount)) { r = await fetch(base); j = await r.json(); if (r.ok && j.outAmount) return j }
  if (!r.ok || j.error || !j.outAmount) throw new Error(j.error || "No route found for this token.")
  if (fee && j.platformFee) j._feeAccount = fee.account
  return j
}

export async function swapNow(q0: any, user: string): Promise<string> {
  if (q0?._dbc) { const { curveSwap } = await import("@/lib/launch"); return curveSwap(q0, user) }
  const { _feeAccount, ...q } = q0 ?? {}
  const r = await fetch(`${JUP}/swap`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quoteResponse: q, userPublicKey: user, ...(_feeAccount ? { feeAccount: _feeAccount } : {}), dynamicComputeUnitLimit: true, prioritizationFeeLamports: "auto" }) })
  const j = await r.json()
  if (!r.ok || !j.swapTransaction) throw new Error(j.error || "Could not build the swap.")
  return signAndSend(VersionedTransaction.deserialize(Uint8Array.from(atob(j.swapTransaction), (c) => c.charCodeAt(0))))
}

// Cost basis kept on this device: what you paid in USD and how many tokens you got.
type Basis = { cost: number; tokens: number }
const bk = (m: string) => `soearn_basis_${m}`
export function getBasis(mint: string): Basis | null { try { return JSON.parse(localStorage.getItem(bk(mint)) || "null") } catch { return null } }
export function addBuy(mint: string, usd: number, tokens: number) { const b = getBasis(mint) ?? { cost: 0, tokens: 0 }; try { localStorage.setItem(bk(mint), JSON.stringify({ cost: b.cost + usd, tokens: b.tokens + tokens })) } catch { /* ignore */ } }
export function addSell(mint: string, tokens: number) { const b = getBasis(mint); if (!b || b.tokens <= 0) return; const keep = Math.max(0, 1 - tokens / b.tokens); try { localStorage.setItem(bk(mint), JSON.stringify({ cost: b.cost * keep, tokens: b.tokens * keep })) } catch { /* ignore */ } }
export { WSOL }

/** Tells SoEarn about a finished swap so it counts for the swap missions, then shows the celebration. It retries while the transaction confirms. */
export function countSwap(sig: string, show?: { sell: string; buy: string; sellAmt: number; buyAmt: number }) {
  const base = { sig, sell: show?.sell ?? "", buy: show?.buy ?? "", sellAmt: show?.sellAmt ?? 0, buyAmt: show?.buyAmt ?? 0 }
  // Show the celebration at once; the reward box fills in as soon as the swap is confirmed.
  window.dispatchEvent(new CustomEvent("swap-win", { detail: { ...base, box: null, pending: true } }))
  void (async () => {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, i === 0 ? 1200 : 2000))
      try {
        const r: any = await earn("swapDone", { sig })
        if (r?.ok) { window.dispatchEvent(new CustomEvent("swap-win", { detail: { ...base, box: r.box ?? null, why: r.why ?? "", pending: false } })); return }
        if (/already|not made|not a swap|failed|too old/i.test(String(r?.error ?? ""))) { window.dispatchEvent(new CustomEvent("swap-win", { detail: { ...base, box: null, pending: false } })); return }
      } catch { /* try again */ }
    }
    window.dispatchEvent(new CustomEvent("swap-win", { detail: { ...base, box: null, pending: false } }))
  })()
}
