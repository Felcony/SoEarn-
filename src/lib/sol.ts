import { IN_CHERRY } from "@/lib/cherry-id"
import { cherrySend } from "@/lib/cherry-wallet"
import { PublicKey, Transaction, TransactionInstruction, VersionedTransaction } from "@solana/web3.js"
import { boot, earn } from "@/lib/bounded"
import { rpc as pubRpc } from "@/lib/rpc"

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
export const WSOL = "So11111111111111111111111111111111111111112"
export const isAddress = (s: string) => { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) && new PublicKey(s).toBytes().length === 32 } catch { return false } }

const cache = new Map<string, { at: number; v: unknown }>()
const READ = new Set(["getBalance", "getTokenAccountsByOwner", "getAccountInfo", "getSignaturesForAddress", "getTransaction", "getTokenLargestAccounts"])

/** Solana lookups go through the SoEarn backend, which holds the RPC connection. */
export async function rpc<T = any>(method: string, params: unknown[] = []): Promise<T> {
  const key = READ.has(method) ? method + JSON.stringify(params) : ""
  const hit = key ? cache.get(key) : undefined
  if (hit && Date.now() - hit.at < 45_000) return hit.v as T
  // Read lookups try the public RPCs from the phone first and only ask the SoEarn server when they fail (src/lib/rpc.ts does exactly that).
  if (READ.has(method)) {
    const v = await pubRpc<T>(method, params)
    if (key) cache.set(key, { at: Date.now(), v })
    return v
  }
  const r = await earn<{ result: T | null; error?: string }>("rpc", { method, params })
  if (!r.ok) throw new Error(r.error || "Solana network is busy. Try again.")
  if (r.error) throw new Error(r.error)
  if (key) cache.set(key, { at: Date.now(), v: r.result })
  return r.result as T
}

export type Pair = { priceUsd?: string; liquidity?: { usd?: number }; volume?: { h24?: number }; fdv?: number; marketCap?: number; pairCreatedAt?: number; baseToken: { address: string; symbol: string; name: string }; priceChange?: { h24?: number }; url?: string; info?: { imageUrl?: string } }

/** Best pair (highest liquidity) per mint from DexScreener. `failed` means the price service could not be reached. */
export async function dexTokens(mints: string[]): Promise<Record<string, Pair> & { __failed?: never }> {
  const out: Record<string, Pair> = {}
  let failed = false
  const take = (arr: Pair[]) => { for (const p of arr ?? []) { const k = p.baseToken?.address; if (k && (!out[k] || (p.liquidity?.usd ?? 0) > (out[k].liquidity?.usd ?? 0))) out[k] = p } }
  for (let i = 0; i < mints.length; i += 30) {
    const batch = mints.slice(i, i + 30)
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`)
      if (!r.ok) throw new Error(String(r.status))
      take(await r.json())
    } catch {
      try {
        const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${batch.join(",")}`)
        if (!r.ok) throw new Error(String(r.status))
        take((await r.json()).pairs ?? [])
      } catch { failed = true }
    }
  }
  Object.defineProperty(out, "__failed", { value: failed, enumerable: false })
  return out as any
}
export const priceFailed = (o: object) => !!(o as any).__failed

export type Holding = { mint: string; amount: number; decimals: number; account: string; program: string }

export async function tokenAccounts(owner: string): Promise<Holding[]> {
  const res = await Promise.all([TOKEN_PROGRAM, TOKEN_2022].map((programId) => rpc("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed" }]).then((r: any) => (r.value as any[]).map((v) => ({ v, programId })))))
  return res.flat().map(({ v, programId }) => {
    const i = v.account.data.parsed.info
    return { mint: i.mint, amount: Number(i.tokenAmount.uiAmount ?? 0), decimals: i.tokenAmount.decimals, account: v.pubkey, program: programId }
  })
}

const snapCache = new Map<string, { at: number; p: Promise<{ sol: number; holdings: Holding[] }> }>()
/** SOL balance plus token holdings in one backend call; the same answer is reused for 60 seconds. */
export function walletSnapshot(owner: string): Promise<{ sol: number; holdings: Holding[] }> {
  const hit = snapCache.get(owner)
  if (hit && Date.now() - hit.at < 60_000) return hit.p
  const p = earn<{ sol: number; t1: any[]; t2: any[] }>("walletSnapshot", { address: owner }).then((r: any) => {
    if (!r?.ok) throw new Error(r?.error || "Solana network is busy. Try again.")
    const map = (arr: any[], program: string): Holding[] => (arr ?? []).map((v) => { const i = v.account.data.parsed.info; return { mint: i.mint, amount: Number(i.tokenAmount.uiAmount ?? 0), decimals: i.tokenAmount.decimals, account: v.pubkey, program } })
    return { sol: Number(r.sol ?? 0) / 1e9, holdings: [...map(r.t1, TOKEN_PROGRAM), ...map(r.t2, TOKEN_2022)] }
  }).catch((e) => { snapCache.delete(owner); throw e })
  snapCache.set(owner, { at: Date.now(), p })
  return p
}
export const clearWalletSnapshot = (owner?: string) => { if (owner) snapCache.delete(owner); else snapCache.clear() }

export async function solBalance(owner: string): Promise<number> {
  const r: any = await rpc("getBalance", [owner])
  return (r.value ?? 0) / 1e9
}

export async function recentActivity(owner: string, limit = 8) {
  const sigs: any[] = await rpc("getSignaturesForAddress", [owner, { limit }])
  const txs = await Promise.all(sigs.map((s) => rpc("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]).catch(() => null)))
  return sigs.map((s, i) => {
    const t: any = txs[i]
    let delta = 0
    if (t?.meta) {
      const keys: string[] = t.transaction.message.accountKeys.map((k: any) => (typeof k === "string" ? k : k.pubkey))
      const ix = keys.indexOf(owner)
      if (ix >= 0) delta = (t.meta.postBalances[ix] - t.meta.preBalances[ix]) / 1e9
    }
    const progs = new Set<string>((t?.transaction?.message?.instructions ?? []).map((x: any) => x.program ?? x.programId))
    const kind = [...progs].some((p) => /jup|whirlpool|raydium|9W959|JUP|675k|CAMM/i.test(String(p))) ? "Swap" : progs.has("spl-token") ? "Token" : progs.has("system") ? "Transfer" : "Program call"
    return { sig: s.signature as string, at: (s.blockTime ?? 0) as number, ok: !s.err, delta, kind, fee: (t?.meta?.fee ?? 0) / 1e9 }
  })
}

export type MintInfo = { supply: number; decimals: number; mintAuthority: string | null; freezeAuthority: string | null; program: string }
export async function mintInfo(mint: string): Promise<MintInfo> {
  const r: any = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }])
  const info = r.value?.data?.parsed?.info
  if (!info || r.value.data.parsed.type !== "mint") throw new Error("That address is not a token mint.")
  return { supply: Number(info.supply) / 10 ** info.decimals, decimals: info.decimals, mintAuthority: info.mintAuthority, freezeAuthority: info.freezeAuthority, program: r.value.owner }
}

/** Sign with the person's wallet and submit through the platform. It sets the blockhash and sends. */
export async function signAndSend(tx: Transaction | VersionedTransaction): Promise<string> {
  // Inside Cherry the person's Cherry wallet signs; a guest sign-in cannot sign on-chain.
  if (IN_CHERRY) return cherrySend(tx, "SoEarn")
  const sdk: any = await boot()
  await sdk.prepareToSign?.()
  return sdk.signAndSubmitTransaction(tx)
}

/** Close empty token accounts and return the rent to the owner. */
export function closeIx(account: string, owner: string, program: string) {
  return new TransactionInstruction({ programId: new PublicKey(program), keys: [{ pubkey: new PublicKey(account), isSigner: false, isWritable: true }, { pubkey: new PublicKey(owner), isSigner: false, isWritable: true }, { pubkey: new PublicKey(owner), isSigner: true, isWritable: false }], data: (globalThis as any).Buffer.from([9]) })
}
export async function buildClose(accounts: Holding[], owner: string): Promise<Transaction> {
  const tx = new Transaction()
  tx.feePayer = new PublicKey(owner)
  for (const a of accounts) tx.add(closeIx(a.account, owner, a.program))
  return tx
}
export const RENT_PER_ACCOUNT = 0.00203928

export function riskOf(m: MintInfo, p: Pair | undefined, priceDown: boolean) {
  const flags: { bad: boolean; text: string }[] = []
  flags.push(m.mintAuthority ? { bad: true, text: "Mint authority is still active: more supply can be created." } : { bad: false, text: "Mint authority is revoked." })
  flags.push(m.freezeAuthority ? { bad: true, text: "Freeze authority is active: wallets can be frozen." } : { bad: false, text: "No freeze authority." })
  if (priceDown) return { flags: [...flags, { bad: true, text: "Price and liquidity data could not be loaded. Try again." }], level: "Unknown" } as const
  const liq = p?.liquidity?.usd ?? 0
  flags.push(!p ? { bad: true, text: "No trading pair found on DexScreener." } : liq < 10000 ? { bad: true, text: `Low liquidity: $${Math.round(liq).toLocaleString()}.` } : { bad: false, text: `Liquidity $${Math.round(liq).toLocaleString()}.` })
  if (p?.pairCreatedAt && Date.now() - p.pairCreatedAt < 3 * 86400000) flags.push({ bad: true, text: "Trading for less than 3 days." })
  const bad = flags.filter((f) => f.bad).length
  return { flags, level: bad >= 3 ? "High" : bad >= 1 ? "Medium" : "Low" } as const
}
