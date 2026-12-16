import { Connection, Keypair, PublicKey, SystemProgram, type Transaction } from "@solana/web3.js"
import { rpc, signAndSend, WSOL } from "@/lib/sol"

export const SUPPLY = 100_000
export const GRADUATE_SOL = 10
export const APP_ID = "084d74b5c8b1bb9679f54b6b"
export const metaUri = (id: string) => `https://functions.bounded.sh/apps/${APP_ID}/tokenmeta?id=${id}`
export const postLink = (postId: string) => `https://soearn.emostically.com/p/${postId}`

/** A Connection that sends every request through the SoEarn backend. */
function conn(): Connection {
  const f: any = async (_u: string, init: any) => {
    const one = async (r: any) => {
      try { return { jsonrpc: "2.0", id: r.id, result: await rpc(r.method, r.params ?? []) } }
      catch (e) { return { jsonrpc: "2.0", id: r.id, error: { code: -32000, message: String((e as Error).message) } } }
    }
    const body = JSON.parse(init.body)
    const out = Array.isArray(body) ? await Promise.all(body.map(one)) : await one(body)
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json" } })
  }
  return new Connection("https://soearn.invalid", { commitment: "confirmed", fetch: f })
}

/** The SDK may wrap the pool account as { poolState }; use the plain account either way. */
const pv = (x: any) => (x && x.poolState ? x.poolState : x)

async function sdk() {
  const m = await import("@meteora-ag/dynamic-bonding-curve-sdk")
  const BN = (await import("bn.js")).default
  const c = conn()
  return { m, BN, c, client: new m.DynamicBondingCurveClient(c, "confirmed") }
}

async function ready(tx: Transaction, payer: PublicKey, c: Connection, extra: Keypair[] = []) {
  const bh = await rpc<any>("getLatestBlockhash", [{ commitment: "confirmed" }])
  tx.feePayer = payer
  tx.recentBlockhash = bh.value.blockhash
  tx.lastValidBlockHeight = bh.value.lastValidBlockHeight
  if (extra.length) tx.partialSign(...extra)
  void c
  return tx
}

/** Admin, once: creates the launch config with SoEarn as the launch partner. Returns the config address. */
export async function createLaunchConfig(admin: string, feeClaimer: string): Promise<string> {
  const { m, client, c } = await sdk()
  const curve = m.buildCurve({
    token: { tokenType: m.TokenType.SPLToken, tokenBaseDecimal: m.TokenDecimal.SIX, tokenQuoteDecimal: m.TokenDecimal.NINE, tokenAuthorityOption: m.TokenAuthorityOption.Immutable, totalTokenSupply: SUPPLY, leftover: 0 },
    fee: {
      baseFeeParams: { baseFeeMode: m.BaseFeeMode.FeeSchedulerLinear, feeSchedulerParam: { startingFeeBps: 9000, endingFeeBps: 200, numberOfPeriod: 1, totalDuration: 60 } },
      dynamicFeeEnabled: false, collectFeeMode: m.CollectFeeMode.QuoteToken, creatorTradingFeePercentage: 50, poolCreationFee: 0, enableFirstSwapWithMinFee: true,
    },
    migration: { migrationOption: m.MigrationOption.MET_DAMM_V2, migrationFeeOption: m.MigrationFeeOption.FixedBps100, migrationFee: { feePercentage: 0, creatorFeePercentage: 0 } },
    liquidityDistribution: { partnerLiquidityPercentage: 0, partnerPermanentLockedLiquidityPercentage: 50, creatorLiquidityPercentage: 0, creatorPermanentLockedLiquidityPercentage: 50 },
    lockedVesting: { totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0, totalVestingDuration: 0, cliffDurationFromMigrationTime: 0 },
    activationType: m.ActivationType.Timestamp, percentageSupplyOnMigration: 20, migrationQuoteThreshold: GRADUATE_SOL,
  })
  const config = Keypair.generate()
  const payer = new PublicKey(admin)
  const tx = await client.partner.createConfig({ ...curve, config: config.publicKey, feeClaimer: new PublicKey(feeClaimer), leftoverReceiver: new PublicKey(feeClaimer), quoteMint: new PublicKey(WSOL), payer })
  await ready(tx, payer, c, [config])
  await signAndSend(tx)
  return config.publicKey.toBase58()
}

export type LaunchOut = { sig: string; mint: string; pool: string }
/** Creator launches a token from a draft. The first buy (SOL, optional) skips the launch-window fee. */
export async function launchToken(p: { config: string; metaId: string; name: string; symbol: string; creator: string; firstBuySol: number; fee?: { to: string; lamports: number } }): Promise<LaunchOut> {
  const { m, client, c, BN } = await sdk()
  const baseMint = Keypair.generate()
  const creator = new PublicKey(p.creator)
  const createPoolParam = { baseMint: baseMint.publicKey, config: new PublicKey(p.config), name: p.name, symbol: p.symbol, uri: metaUri(p.metaId), payer: creator, poolCreator: creator }
  const tx = p.firstBuySol > 0
    ? await client.creator.createPoolWithFirstBuy({ createPoolParam, firstBuyParam: { buyer: creator, buyAmount: new BN(Math.round(p.firstBuySol * 1e9)), minimumAmountOut: new BN(1), referralTokenAccount: null } })
    : await client.creator.createPool(createPoolParam)
  if (p.fee && p.fee.lamports > 0) tx.add(SystemProgram.transfer({ fromPubkey: creator, toPubkey: new PublicKey(p.fee.to), lamports: p.fee.lamports }))
  await ready(tx, creator, c, [baseMint])
  const sig = await signAndSend(tx)
  const pool = m.deriveDbcPoolAddress(new PublicKey(WSOL), baseMint.publicKey, new PublicKey(p.config))
  return { sig, mint: baseMint.publicKey.toBase58(), pool: pool.toBase58() }
}

/** Creator claims their share of the trading fees for a pool. */
export async function claimCreatorFees(pool: string, creator: string): Promise<string> {
  const { client, c, BN } = await sdk()
  const who = new PublicKey(creator)
  const max = new BN("18446744073709551615")
  const tx = await client.creator.claimCreatorTradingFee({ creator: who, payer: who, pool: new PublicKey(pool), maxBaseAmount: max, maxQuoteAmount: max })
  await ready(tx, who, c)
  return signAndSend(tx)
}

export type Fees = { creatorSol: number; creatorTok: number; partnerSol: number; partnerTok: number; totalSol: number }
/** Fees waiting to be claimed on a pool (SOL has 9 decimals, the launched token 6). */
export async function poolFees(pool: string): Promise<Fees> {
  const { client } = await sdk()
  const m = await client.state.getPoolFeeMetrics(new PublicKey(pool))
  const n = (b: any, d: number) => Number(b.toString()) / 10 ** d
  return { creatorSol: n(m.current.creatorQuoteFee, 9), creatorTok: n(m.current.creatorBaseFee, 6), partnerSol: n(m.current.partnerQuoteFee, 9), partnerTok: n(m.current.partnerBaseFee, 6), totalSol: n(m.total.totalTradingQuoteFee, 9) }
}

/** SoEarn claims its partner share. Only works when the connected wallet is the fee wallet. */
export async function claimPartnerFees(pool: string, feeWallet: string): Promise<string> {
  const { client, c, BN } = await sdk()
  const who = new PublicKey(feeWallet)
  const max = new BN("18446744073709551615")
  const tx = await client.partner.claimPartnerTradingFee({ feeClaimer: who, payer: who, pool: new PublicKey(pool), maxBaseAmount: max, maxQuoteAmount: max })
  await ready(tx, who, c)
  return signAndSend(tx)
}

/** SOL sitting in the bonding curve: the real liquidity of a launch that has not graduated yet. */
export async function poolLiquiditySol(pool: string): Promise<number> {
  const { client } = await sdk()
  const st: any = pv(await client.state.getPool(new PublicKey(pool)))
  return Number(st.quoteReserve.toString()) / 1e9
}

// ---- Trading a launch straight on its Meteora curve (Jupiter often cannot route a brand new pool) ----
const poolCache = new Map<string, string | null>()
/** The curve pool of a token launched on SoEarn, or null when the mint is not one of ours. */
export async function launchPoolFor(mint: string): Promise<string | null> {
  if (poolCache.has(mint)) return poolCache.get(mint) ?? null
  const { boot } = await import("@/lib/bounded")
  const sdkc: any = await boot()
  const pool = await new Promise<string | null>((resolve) => {
    let off: any, done = false
    const fin = (v: string | null) => { if (done) return; done = true; Promise.resolve(off).then((f) => f?.()).catch(() => {}); resolve(v) }
    setTimeout(() => fin(null), 5000)
    Promise.resolve(sdkc.subscribe(`launches/${mint}`, { onData: (d: any) => fin(d?.pool ?? null), onError: () => fin(null) })).then((f: any) => { off = f; if (done) f?.() }).catch(() => fin(null))
  })
  poolCache.set(mint, pool)
  return pool
}

/** Quote a buy or sell on the curve. Returns a Jupiter-shaped quote carrying what the swap needs. */
export async function curveQuote(pool: string, inMint: string, rawIn: number, slippageBps: number) {
  const { client, c, BN } = await sdk()
  const poolKey = new PublicKey(pool)
  const raw: any = await client.state.getPool(poolKey)
  if (!raw) throw new Error("Pool not found.")
  const vp: any = pv(raw)
  if (vp.isMigrated) throw new Error("This token has graduated. Trade it on Jupiter.")
  const cfg: any = await client.state.getPoolConfig(vp.config)
  const buying = inMint === WSOL
  const slot: number = await rpc<number>("getSlot", [{ commitment: "confirmed" }])
  let point = new BN(slot)
  if (Number(cfg.activationType) === 1) { const t = await rpc<number>("getBlockTime", [slot]); point = new BN(t) }
  const r: any = client.pool.swapQuote({ virtualPool: raw, config: cfg, swapBaseForQuote: !buying, amountIn: new BN(rawIn), slippageBps, hasReferral: false, currentPoint: point })
  const out = r.outputAmount ?? r.amountOut
  const min = r.minimumAmountOut ?? out
  void c
  return { outAmount: out.toString(), otherAmountThreshold: min.toString(), priceImpactPct: "0", _dbc: { pool, buying, amountIn: String(rawIn), minOut: min.toString() } }
}

/** Sign and send a curve swap built from curveQuote. */
export async function curveSwap(q: any, user: string): Promise<string> {
  const { client, c, BN } = await sdk()
  const owner = new PublicKey(user)
  const tx = await client.pool.swap({ owner, pool: new PublicKey(q._dbc.pool), amountIn: new BN(q._dbc.amountIn), minimumAmountOut: new BN(q._dbc.minOut), swapBaseForQuote: !q._dbc.buying, referralTokenAccount: null, payer: owner })
  await ready(tx, owner, c)
  return signAndSend(tx)
}

/** Launches that were removed from the app but whose pools still earn SoEarn fees. */
export const EXTRA_POOLS = [
  { mint: "EGCvdHMXSwgaLHqPar29i6XUhzXzKjgaakxTXz6BNWjr", symbol: "YPCN", config: "J3nxueZHiMMZvYJMRoCgBYtgheskjsZFFiGhKnZ9p3pG", pool: "" },
  { mint: "AJBKX5Rc9Pxf5zLEahuq2jEsgD456xqJPA4M1aBQetWr", symbol: "STEST", config: "", pool: "N9unj7LnAZDrvWT9vzciuTWajQQs636zf5AKbN2TkTd" },
  { mint: "Htt8U14ag9ACCKEP1tyDhLg4LvXmNkYfZroriYw2htRT", symbol: "YPCN", config: "", pool: "8SLSxc3Jdjb2JosDVaoib3bAV7p6i41Pd4p5fJWRkuzk" },
]
export async function derivePool(mint: string, config: string): Promise<string> {
  const { m } = await sdk()
  return m.deriveDbcPoolAddress(new PublicKey(WSOL), new PublicKey(mint), new PublicKey(config)).toBase58()
}

/** SoEarn claims its share with the server-held fee wallet. The admin only taps a button. */
export async function claimPartnerFeesServer(pool: string, feeWallet: string): Promise<string> {
  const { client, c, BN } = await sdk()
  const { earn } = await import("@/lib/bounded")
  const who = new PublicKey(feeWallet)
  const max = new BN("18446744073709551615")
  const tx = await client.partner.claimPartnerTradingFee({ feeClaimer: who, payer: who, pool: new PublicKey(pool), maxBaseAmount: max, maxQuoteAmount: max })
  await ready(tx, who, c)
  const raw = tx.serializeMessage()
  let b64 = ""; for (let i = 0; i < raw.length; i += 3000) b64 += String.fromCharCode(...raw.subarray(i, i + 3000))
  const r = await earn<{ sig: string }>("adminSignFees", { message: btoa(b64) })
  if (!r.ok || !r.sig) throw new Error(r.error || "Could not claim.")
  return r.sig
}
