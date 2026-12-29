import { earn } from "@/lib/bounded"

// Public Solana RPCs tried in order, so one busy or blocked endpoint never breaks a scan or a payment.
const RPCS = ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"]

export async function rpc<T = any>(method: string, params: unknown[]): Promise<T> {
  let last = "Could not reach Solana. Check your connection and try again."
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })
      const j = await r.json()
      if (j?.error) { last = String(j.error.message ?? last).slice(0, 160); continue }
      // Public nodes forget older transactions and answer null; the SoEarn server has the full history, so ask it before giving up.
      if (j.result === null && method === "getTransaction") continue
      return j.result as T
    } catch { /* try the next endpoint */ }
  }
  // Browsers inside some hosts cannot reach public RPCs: ask the SoEarn server, which looks it up for us.
  try {
    const r = await earn<{ result: T; error?: string }>("rpc", { method, params })
    if (r.ok) { if (r.error) throw new Error(r.error); return (r.result ?? null) as T }
    last = r.error ?? last
  } catch (e: any) { if (e?.message) last = String(e.message) }
  throw new Error(last)
}
export const latestBlockhash = async () => (await rpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "finalized" }])).value.blockhash
export async function sendRaw(bytes: Uint8Array): Promise<string> {
  let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return rpc<string>("sendTransaction", [btoa(s), { encoding: "base64", preflightCommitment: "confirmed" }])
}
export async function confirmSig(sig: string, tries = 30): Promise<void> {
  for (let i = 0; i < tries; i++) {
    const r = await rpc<{ value: ({ confirmationStatus?: string; err?: unknown } | null)[] }>("getSignatureStatuses", [[sig], { searchTransactionHistory: true }]).catch(() => null)
    const st = r?.value?.[0]
    if (st?.err) throw new Error("The transaction failed on Solana.")
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return
    await new Promise((res) => setTimeout(res, 1500))
  }
  throw new Error("Solana has not confirmed it yet. If you approved it, check again in a minute.")
}

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
/** Every USDC token account the wallet owns (not only the standard one), largest first. */
export async function usdcAccounts(owner: string): Promise<{ pubkey: string; amount: number }[]> {
  const r = await rpc<{ value: any[] }>("getTokenAccountsByOwner", [owner, { mint: USDC_MINT }, { encoding: "jsonParsed" }])
  return (r.value ?? []).map((v) => ({ pubkey: String(v.pubkey), amount: Number(v.account?.data?.parsed?.info?.tokenAmount?.amount ?? 0) })).sort((a, b) => b.amount - a.amount)
}
