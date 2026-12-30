// The one server-authoritative entry point for SoEarn.
// Every balance change happens here and nowhere else: the policy only accepts writes to wallets,
// the ledger, tasks and the reward pool that come from this function. Money is whole micro-USDC
// (1 USDC = 1,000,000). Wallets and the pool carry a version that must rise by exactly one, so two
// racing requests can never both apply to the same snapshot. Ledger and accrual ids are derived from
// the request, so a repeated request can never pay twice.
const ADMIN = "qJES0azXntYpaOXKJ97NUoA9hjluOIju"
const USD = 1_000_000

type Op = { path: string; document: Record<string, unknown> | null }
type Ctx = {
  user: { id: string | null; isAnonymous?: boolean }
  services: { invoke: (name: string, args: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<any> }
  bounded: {
    get: (path: string, opts?: Record<string, unknown>) => Promise<any>
    set: (path: string, doc: Record<string, unknown>) => Promise<unknown>
    setMany: (ops: Op[]) => Promise<unknown>
  }
}
class Refuse extends Error {}
/** A Cherry token that failed verification: answered with a real error status, not a 200. */
class CherryDeny extends Error { code = "invalid_token"; status = 401 }
const fail = (m: string): never => { throw new Refuse(m) }

const META = new Set(["id", "pathId", "relativePath", "absolutePath"])
function unwrap(doc: any): any {
  if (!doc) return null
  const d = doc.data && typeof doc.data === "object" && !("username" in doc) && !("status" in doc) && !("version" in doc) && !("text" in doc) ? doc.data : doc
  if (d && typeof d === "object") {
    const rest: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(d)) if (!META.has(k) && !k.startsWith("_")) rest[k] = v
    return rest
  }
  return d
}

const CREATOR_TIERS: [number, number][] = [[90, 4_000_000], [80, 2_000_000], [65, 1_000_000], [50, 400_000], [35, 150_000], [20, 50_000]]
const CREATOR_VIEW_TIERS: [number, number][] = [[50000, 30_000_000], [20000, 15_000_000], [5000, 5_000_000]]
export const DEFAULTS = {
  viewRate: 2000, commentRate: 1000, dailyViewCap: 100, dailyCommentCap: 10, minViewerAge: 60,
  holdSecs: 600, taskFeeBps: 1000, minReward: 100000, maxSlots: 1000,
  missionReward: 0, missionPool: 1 * USD, missionMin: 1000, refReward: 50000, cbPool: 40 * USD, cbMin: 20, cbWindow: 14, squadBase: 100000, squadStep: 50000, squadMax: 250000, squadBudget: 50 * USD, squadMinPts: 1, squadsOn: true, squadGoal: 500, squadItem: 20000, sqRwCheckin: 50000, sqRwTask: 60000, sqRwFaucet: 50000, sqRwEmos: 150000, sqRwMission: 30000, cbPostPts: 5, cbFollowPts: 1, cbInvitePts: 50, cbEmosPer: 10, cbEmosCap: 1000000000, cbPostDay: 5, tipFeeBps: 0, swapFeeBps: 50, minWithdraw: 5 * USD, minWithdrawVerified: 1 * USD, dailyWithdraw: 100 * USD, faucet: true, faucetAmount: 5 * USD, checkinBase: 0, welcomeBonus: 0, welcomeBonusPool: 500 * USD, welcomeBonusDays: 7, welcomeBonusTasks: 3, signups: true, deposits: false, minDeposit: 1 * USD, treasury: "", creatorOn: true, creatorBudget: 20 * USD, creatorDaily: 20,
  swapBoxOn: true, swapBoxCap: 3000 * 1_000_000,
  ocOn: true, ocAuto: true, ocPool: 5 * USD, ocFollowers: 25, ocViews: 100, ocPosts: 3, ocMin: 20, ocCapPct: 40,
}
type Cfg = typeof DEFAULTS

// Levels are harder now (400 XP x (level-1)^2). Existing members keep the level they had under the old curve (50 XP x (level-1)^2): their first XP gain
// after the change records that level and the XP at that moment (lvBase, xpBase), and only XP earned after it counts on the new curve.
const oldLevel = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1
export const levelFor = (xp: number, u?: { lvBase?: number; xpBase?: number }) =>
  u && u.xpBase !== undefined ? (u.lvBase ?? 1) + Math.floor(Math.sqrt(Math.max(0, xp - u.xpBase) / 400)) : Math.floor(Math.sqrt(Math.max(0, xp) / 400)) + 1
/** Records the old-curve level for a member who has not been snapshotted yet. Returns the fields to merge into their profile. */
const lvSnap = (u: any) => (u.xpBase === undefined && (u.xp ?? 0) > 0 ? { lvBase: oldLevel(u.xp), xpBase: u.xp } : {})
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|fun|app|me|gg|co|net)\b|t\.me)/i
const PROMO = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|fun|app|me|gg|co|net)\b|t\.me|@\w{3,}|\b(dm me|inbox me|follow me|follow back|f4f|sub4sub|check (out )?my|join (my|us|the)|airdrop|giveaway|whitelist|presale|pump|moon|100x|1000x|gem|buy now|send me|referral|ref code|invite code|promo|earn \$|earn (free|money|usdc|sol|skr|crypto|daily|fast|more|here)|earning (tips|tricks|method)|make money|free money)\b)/i
/** Returns why a comment should not earn, or "" when it reads as a genuine reply. */
export function commentIssue(text: string): string {
  if (LINK.test(text)) return "Links are not allowed in comments."
  const plain = text.replace(/[\p{Extended_Pictographic}\u200d\ufe0f#]/gu, " ").replace(/\s+/g, " ").trim()
  const words = plain.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
  if (words.length < 4 || plain.length < 20) return "Write at least a full sentence (4+ words) to earn."
  if (new Set(words).size < Math.ceil(words.length * 0.6)) return "Repeated words do not count as a genuine comment."
  if (/(.)\1{5,}/.test(plain)) return "Repeated characters do not count as a genuine comment."
  if (/^(gm|gn|nice|great|good|wow|cool|lol|amazing|awesome|first|up|yes|true|facts)\b/i.test(plain) && words.length < 6) return "One-line reactions do not earn. Add your own thoughts."
  return ""
}
/** Returns why a post should not earn from views: "Links..." means it is refused outright, anything else means it is allowed but unpaid. */
export function postIssue(text: string): string {
  if (LINK.test(text)) return "Links are not allowed in posts."
  if (PROMO.test(text)) return "Promotional wording does not earn. Post is allowed but unpaid."
  const plain = text.replace(/[\p{Extended_Pictographic}\u200d\ufe0f#]/gu, " ").replace(/\s+/g, " ").trim()
  const words = plain.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
  if (words.length < 4 || plain.length < 20) return "Write at least a full sentence (4+ words) to earn."
  if (new Set(words).size < Math.ceil(words.length * 0.6)) return "Repeated words do not count as a genuine post."
  if (/(.)\1{5,}/.test(plain)) return "Repeated characters do not count as a genuine post."
  return ""
}
export const REPLY_RATE = 0 // micro-USDC: $0.0002 per genuine reply
export const MAX_POSTS_DAY = 15
export const MAX_VIEWS_PER_PAIR = 3
export const VIEWER_SECS = 300
export const VIEWER_TABS = 3
export const dayOf = (t: number) => Math.floor(t / 86400)
export const feeFor = (total: number, bps: number) => Math.ceil((total * bps) / 10000)
export const weekOf = (t: number) => Math.floor((dayOf(t) + 3) / 7)
export const streakNext = (last: number, today: number, streak: number) => (last === today ? streak : last === today - 1 ? streak + 1 : 1)

type Wallet = { ownerUserId: string; available: number; pending: number; lifetime: number; releaseAt: number; version: number; updatedAt: number; locked?: number; spent?: number; hold?: number; holdUntil?: number; hspent?: number }
type Pool = { balance: number; revenue: number; paidOut: number; version: number; updatedAt: number }

class Session {
  ops: Op[] = []
  seq = 0
  boards = new Map<string, Record<string, any>>()
  wallets = new Map<string, Wallet>()
  walletNew = new Set<string>()
  cherry: { cid: string; wallet: string; name: string; accountId: string } | null = null
  guest = ""
  cherryWallet = ""
  constructor(public c: Ctx, public uid: string, public now: number, public rid: string, public cfg: Cfg) {}
  get b() { return this.c.bounded }
  async read(path: string): Promise<any> { return unwrap(await this.b.get(path)) }
  async list(path: string, opts: Record<string, unknown>): Promise<any[]> {
    const res = await this.b.get(path, opts)
    const rows = Array.isArray(res) ? res : (res?.data ?? [])
    return rows.map((r: any) => ({ ...unwrap(r), _key: r.id ?? String(r._id ?? "").split("/").pop() }))
  }
  async listAll(path: string, pages = 8): Promise<any[]> {
    const out: any[] = []
    let cursor: string | undefined
    for (let i = 0; i < pages; i++) {
      const res: any = await this.b.get(path, cursor ? { limit: 1000, cursor } : { limit: 1000 })
      const rows = Array.isArray(res) ? res : (res?.data ?? [])
      for (const r of rows) out.push({ ...unwrap(r), _key: r.id ?? String(r._id ?? "").split("/").pop() })
      cursor = Array.isArray(res) ? undefined : (res?.nextCursor ?? undefined)
      if (!cursor || !rows.length) break
    }
    return out
  }
  async readFresh(path: string): Promise<any> { for (let i = this.ops.length - 1; i >= 0; i--) if (this.ops[i].path === path) return this.ops[i].document; return this.read(path) }
  put(path: string, document: Record<string, unknown> | null) { const i = this.ops.findIndex((o) => o.path === path); if (i >= 0) this.ops[i] = { path, document }; else this.ops.push({ path, document }) }
  id(salt: string) { return `${salt}_${this.rid}${this.seq++}` }
  async wallet(uid: string): Promise<Wallet> {
    const hit = this.wallets.get(uid)
    if (hit) return hit
    const doc = await this.read(`wallets/${uid}`)
    const w: Wallet = doc ? { ...doc } : { ownerUserId: uid, available: 0, pending: 0, lifetime: 0, releaseAt: 0, version: 0, updatedAt: this.now }
    if (!doc) this.walletNew.add(uid)
    // Wallets from before deposit locking: work out how much of the balance is still deposited money from the ledger.
    if (doc && w.locked === undefined) {
      w.locked = 0; w.spent = 0
      if (w.available > 0) {
        const rows = await this.list(`ledger/${uid}/items`, { limit: 1000 })
        let dep = 0, out = 0, back = 0
        for (const r of rows) {
          const k = String(r.kind), a = Number(r.amount) || 0
          if (k === "deposit" && a > 0) dep += a
          else if (a < 0 && k !== "withdraw_hold") out += -a
          else if (a > 0 && (k === "task_refund" || k === "survey_refund" || k === "comp_refund" || k === "gig_refund" || k === "duel_refund")) back += a
        }
        const net = Math.max(0, out - back)
        w.locked = Math.min(w.available, Math.max(0, dep - net))
        w.spent = Math.min(dep, net)
      }
    }
    if ((w.hold ?? 0) > 0 && (w.holdUntil ?? 0) <= this.now) { w.hold = 0; w.hspent = 0; w.holdUntil = 0 }
    this.wallets.set(uid, w)
    return w
  }
  // One immutable ledger line plus the matching wallet change. amount is signed.
  async move(uid: string, kind: string, amount: number, bucket: "available" | "pending", label: string, ref = "") {
    const w = await this.wallet(uid)
    if (bucket === "available") {
      if (w.available + amount < 0) fail("Not enough available balance.")
      w.available += amount
      // Deposited money can be spent inside SoEarn but never withdrawn. Only earnings can be cashed out.
      if (amount > 0 && kind === "deposit") w.locked = (w.locked ?? 0) + amount
      else if (amount < 0 && kind !== "withdraw_hold") {
        const take = Math.min(w.locked ?? 0, -amount)
        if (take > 0) { w.locked = (w.locked ?? 0) - take; if (kind !== "tip_sent" && kind !== "deposit_fix") w.spent = (w.spent ?? 0) + take }
        const rest = -amount - take
        if (rest > 0 && (w.hold ?? 0) > 0 && kind !== "tip_sent" && kind !== "deposit_fix") { const ht = Math.min(w.hold ?? 0, rest); w.hold = (w.hold ?? 0) - ht; w.hspent = (w.hspent ?? 0) + ht }
      } else if (amount > 0 && (kind === "task_refund" || kind === "survey_refund" || kind === "comp_refund" || kind === "gig_refund" || kind === "duel_refund")) {
        const back = Math.min(w.spent ?? 0, amount)
        if (back > 0) { w.locked = (w.locked ?? 0) + back; w.spent = (w.spent ?? 0) - back }
        const hb = (w.hold ?? 0) > 0 ? Math.min(w.hspent ?? 0, amount - back) : 0
        if (hb > 0) { w.hold = (w.hold ?? 0) + hb; w.hspent = (w.hspent ?? 0) - hb }
      }
    } else {
      if (w.pending + amount < 0) fail("Not enough pending balance.")
      w.pending += amount
      if (amount > 0 && !w.releaseAt) w.releaseAt = this.now + this.cfg.holdSecs
    }
    if (amount > 0 && kind !== "release" && kind !== "withdraw_refund" && kind !== "task_refund" && kind !== "survey_refund" && kind !== "comp_refund" && kind !== "gig_refund" && kind !== "duel_refund") w.lifetime += amount
    this.put(`ledger/${uid}/items/${this.id(kind)}`, { kind, amount, bucket, label, ref, at: this.now })
    if (amount > 0 && (kind === "creator" || kind === "task" || kind === "survey" || kind === "prize" || kind === "gig" || kind === "tip_received" || kind === "bonus")) {
      const b = await this.board(uid)
      b.earned += amount; b.wEarned += amount
    }
  }
  async board(uid: string): Promise<Record<string, any>> {
    const hit = this.boards.get(uid)
    if (hit) return hit
    const doc = await this.read(`board/${uid}`)
    const u = doc ? null : await this.read(`users/${uid}`)
    const b: Record<string, any> = doc ?? { username: u?.username ?? "user", avatar: u?.avatar ?? "#2FE6A6", earned: 0, tasks: 0, wEarned: 0, wk: weekOf(this.now) }
    if (b.wk !== weekOf(this.now)) { b.wk = weekOf(this.now); b.wEarned = 0 }
    this.boards.set(uid, b)
    return b
  }
  // Pending money moves to available once its hold has passed.
  async release(uid: string) {
    const w = await this.wallet(uid)
    if (w.pending > 0 && w.releaseAt > 0 && this.now >= w.releaseAt) {
      const amt = w.pending
      w.pending = 0; w.releaseAt = 0; w.available += amt
      this.put(`ledger/${uid}/items/${this.id("release")}`, { kind: "release", amount: amt, bucket: "available", label: "Pending earnings released", ref: "", at: this.now })
    }
  }
  flush() {
    for (const [uid, b] of this.boards) this.put(`board/${uid}`, { username: b.username, avatar: b.avatar, earned: b.earned, tasks: b.tasks, wEarned: b.wEarned, wk: b.wk })
    for (const [uid, w] of this.wallets) {
      this.put(`wallets/${uid}`, { ownerUserId: uid, available: w.available, pending: w.pending, lifetime: w.lifetime, releaseAt: w.releaseAt, version: w.version + 1, updatedAt: this.now, locked: w.locked ?? 0, spent: w.spent ?? 0, hold: w.hold ?? 0, holdUntil: w.holdUntil ?? 0, hspent: w.hspent ?? 0 })
    }
  }
  note(to: string, kind: string, text: string, link = "") {
    this.put(`notifications/${to}/items/${this.id("n")}`, { kind, text, at: this.now, read: false, link })
  }
  audit(action: string, detail: string) {
    this.put(`auditLog/${this.id("a")}`, { actorId: this.uid, action, detail: detail.slice(0, 300), at: this.now })
  }
}

export type Mission = { id: string; period: "d" | "w"; kind: string; target: number; xp: number; mult: number; title: string }
export const MISSIONS: Mission[] = [
  { id: "d_post", period: "d", kind: "post", target: 1, xp: 10, mult: 1, title: "Publish a post" },
  { id: "d_comment", period: "d", kind: "comment", target: 3, xp: 10, mult: 1, title: "Write 3 comments" },
  { id: "d_checkin", period: "d", kind: "checkin", target: 1, xp: 5, mult: 1, title: "Check in today" },
  { id: "d_task", period: "d", kind: "task", target: 1, xp: 20, mult: 2, title: "Complete a task" },
  { id: "d_swap", period: "d", kind: "swap", target: 1, xp: 50, mult: 1, title: "Make a swap" },
  { id: "d_mint", period: "d", kind: "mint", target: 1, xp: 1000, mult: 2, title: "Mint a gallery NFT" },
  { id: "d_launch", period: "d", kind: "launch", target: 1, xp: 2000, mult: 3, title: "Launch a token" },
  { id: "d_pack_standard", period: "d", kind: "pack_standard", target: 1, xp: 500, mult: 2, title: "Open a Standard EMOS IOU pack" },
  { id: "d_pack_premium", period: "d", kind: "pack_premium", target: 1, xp: 1500, mult: 3, title: "Open a Premium EMOS IOU pack" },
  { id: "d_pack_genesis", period: "d", kind: "pack_genesis", target: 1, xp: 4000, mult: 4, title: "Open a Genesis EMOS IOU pack" },
  { id: "d_mystery", period: "d", kind: "mystery", target: 1, xp: 50, mult: 2, title: "Mystery mission" },
  { id: "d_tip", period: "d", kind: "tip", target: 1, xp: 30, mult: 1, title: "Tip a creator" },
  { id: "d_create", period: "d", kind: "create", target: 1, xp: 150, mult: 2, title: "Create a task" },
  { id: "d_faucet", period: "d", kind: "faucet", target: 1, xp: 30, mult: 1, title: "Activate your SKR faucet" },
  { id: "d_follow", period: "d", kind: "follow", target: 1, xp: 20, mult: 1, title: "Follow a creator" },
  { id: "d_duelvote", period: "d", kind: "duelvote", target: 1, xp: 200, mult: 1, title: "Vote in a creator duel" },
  { id: "d_duelplay", period: "d", kind: "duelplay", target: 1, xp: 1000, mult: 2, title: "Create or accept a creator duel" },
  { id: "d_deposit", period: "d", kind: "deposit", target: 1, xp: 1000, mult: 2, title: "Deposit $1 or more to your wallet" },
  { id: "w_post", period: "w", kind: "post", target: 5, xp: 500, mult: 4, title: "Publish 5 posts this week" },
  { id: "w_task", period: "w", kind: "task", target: 5, xp: 1000, mult: 10, title: "Complete 5 tasks this week" },
  { id: "w_swap", period: "w", kind: "swap", target: 5, xp: 500, mult: 5, title: "Make 5 swaps this week" },
  { id: "w_mint", period: "w", kind: "mint", target: 5, xp: 5000, mult: 6, title: "Mint 5 gallery NFTs this week" },
  { id: "w_checkin", period: "w", kind: "checkin", target: 5, xp: 50, mult: 5, title: "Check in 5 days this week" },
  { id: "w_invite", period: "w", kind: "invite", target: 1, xp: 1000, mult: 10, title: "Invite a friend who joins" },
  { id: "w_duelvote", period: "w", kind: "duelvote", target: 6, xp: 1000, mult: 1, title: "Vote in 6 creator duels this week" },
  { id: "w_deposit", period: "w", kind: "deposit5", target: 1, xp: 5000, mult: 5, title: "Deposit $5 or more to your wallet this week" },
  { id: "w_tip", period: "w", kind: "tip", target: 1, xp: 100, mult: 4, title: "Tip a creator" },
  { id: "w_launch", period: "w", kind: "launch", target: 5, xp: 10000, mult: 10, title: "Launch 5 tokens this week" },
  { id: "w_pack_standard", period: "w", kind: "pack_standard", target: 3, xp: 1000, mult: 6, title: "Open 3 Standard EMOS IOU packs this week" },
  { id: "w_pack_premium", period: "w", kind: "pack_premium", target: 3, xp: 3000, mult: 8, title: "Open 3 Premium EMOS IOU packs this week" },
  { id: "w_pack_genesis", period: "w", kind: "pack_genesis", target: 3, xp: 8000, mult: 10, title: "Open 3 Genesis EMOS IOU packs this week" },
]
const periodKey = (p: "d" | "w", now: number) => (p === "d" ? `d${dayOf(now)}` : `w${weekOf(now)}`)

// EMOS IOU: a claim on the future EMOS token, earned by verified members and from packs, staked for SKR.
export const EMOS_CAP = Number.MAX_SAFE_INTEGER // no cap on SoEarn EMOS IOUs
export const EMOS_MONTHLY = 100
export const EMOS_SKR_PER_WEEK = 1000 // micro-SKR per staked EMOS per week: 100 EMOS earns 0.1 SKR in 7 days
export const EMOS_PACKS: Record<string, { name: string; price: number; min: number; max: number }> = {
  standard: { name: "Standard", price: 1 * USD, min: 200, max: 2000 },
  premium: { name: "Premium", price: 3 * USD, min: 600, max: 6000 },
  genesis: { name: "Genesis", price: 5 * USD, min: 1000, max: 10000 },
}
type Emos = { bal: number; staked: number; life: number; accAt: number; grantKey: string; version: number }
async function emosGet(s: Session, uid: string): Promise<Emos> {
  const e: any = await s.readFresh(`emos/${uid}`)
  return e ? { bal: e.bal ?? 0, staked: e.staked ?? 0, life: e.life ?? 0, accAt: e.accAt ?? 0, grantKey: e.grantKey ?? "", version: e.version ?? 0 } : { bal: 0, staked: 0, life: 0, accAt: 0, grantKey: "", version: 0 }
}
function emosSave(s: Session, uid: string, e: Emos, me: any) {
  s.put(`emos/${uid}`, { bal: e.bal, staked: e.staked, life: e.life, accAt: e.accAt, grantKey: e.grantKey, version: e.version + 1 })
  // Public ranking by EMOS IOU held (available plus staked).
  s.put(`emosBoard/${uid}`, { username: me.username, avatar: me.avatar ?? "", total: e.bal + e.staked, version: e.version + 1 })
}
/** Staking reward earned since the last settle, in micro-SKR. Moves the clock only by the time that was paid for. */
// A pending admin correction (emosAdj) is applied while the member is the signed-in user, since only they can write their own EMOS record.
async function emosApplyAdj(s: Session, uid: string, e: Emos): Promise<number> {
  const adj: any = await s.read(`emosAdj/${uid}`)
  if (!(adj && adj.amount > 0)) return 0
  const fromBal = Math.min(e.bal, adj.amount), fromStake = Math.min(e.staked, adj.amount - fromBal)
  const adjusted = fromBal + fromStake
  e.bal -= fromBal; e.staked -= fromStake; e.life = Math.max(0, e.life - adjusted)
  const st: any = await s.readFresh("emosStats/main")
  const staged = s.ops.some((o) => o.path === "emosStats/main")
  s.put("emosStats/main", { dist: Math.max(0, (st?.dist ?? 0) - adjusted), version: (st?.version ?? 0) + (staged ? 0 : 1) })
  s.put(`emosAdj/${uid}`, null)
  return adjusted
}
// Verified members get EMOS_MONTHLY when they buy the badge, then again every 35 days while it stays active. grantKey holds the last grant time (seconds).
async function emosGrant(s: Session, uid: string, e: Emos, me: any, now: number): Promise<number> {
  const last = Number(e.grantKey) || 0
  if (now - last < 35 * 86400) return 0
  const st: any = await s.read("emosStats/main")
  if ((st?.dist ?? 0) + EMOS_MONTHLY > EMOS_CAP) return 0
  await emosDist(s, EMOS_MONTHLY)
  e.bal += EMOS_MONTHLY; e.life += EMOS_MONTHLY; e.grantKey = String(now)
  emosLog(s, uid, { kind: "monthly", amount: EMOS_MONTHLY, label: "Verified reward" })
  return EMOS_MONTHLY
}
function emosSettle(e: Emos, nowSec: number): number {
  const nowMs = nowSec * 1000
  if (e.staked <= 0 || e.accAt <= 0) return 0
  const gross = Math.floor((e.staked * EMOS_SKR_PER_WEEK * (nowMs - e.accAt)) / 604_800_000)
  if (gross < 1) return 0
  e.accAt += Math.ceil((gross * 604_800_000) / (e.staked * EMOS_SKR_PER_WEEK))
  if (e.accAt > nowMs) e.accAt = nowMs
  return gross
}
async function emosCreditSkr(s: Session, uid: string, micro: number) {
  if (micro <= 0) return
  const f: any = await s.read(`skrFaucet/${uid}`)
  s.put(`skrFaucet/${uid}`, f ? { ...f, banked: (f.banked ?? 0) + micro, version: (f.version ?? 0) + 1 } : { banked: micro, start: 0, runs: 0, done: true, version: 1 })
}
async function emosDist(s: Session, add: number) {
  const st: any = await s.readFresh("emosStats/main")
  const dist = (st?.dist ?? 0) + add
  if (dist > EMOS_CAP) fail("All EMOS IOUs set aside for SoEarn have been given out.")
  const staged = s.ops.some((o) => o.path === "emosStats/main") // already bumped earlier in this batch
  s.put("emosStats/main", { dist, version: (st?.version ?? 0) + (staged ? 0 : 1) })
}
function emosLog(s: Session, uid: string, rec: Record<string, unknown>) { s.put(`emosLog/${uid}/items/${s.id("e")}`, { ...rec, at: s.now }) }

const USERNAME = /^[a-z0-9_]{3,16}$/
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/
const CHERRY_APP_ID = "40b24716-e423-47e0-8bc3-da1102998347"
const CHERRY_ISSUER = "https://chat.cherry.fun"
const CHERRY_JWKS_URL = "https://chat.cherry.fun/.well-known/jwks.json"
function b64urlBytes(x: string): Uint8Array {
  const b64 = x.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(x.length / 4) * 4, "=")
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const b64urlJson = (x: string): any => JSON.parse(new TextDecoder().decode(b64urlBytes(x)))
function findKeys(v: any, depth = 0): any[] | null {
  if (v == null || depth > 4) return null
  if (typeof v === "string") { try { return findKeys(JSON.parse(v), depth + 1) } catch { return null } }
  if (Array.isArray(v?.keys) && v.keys.length && v.keys[0]?.n) return v.keys
  if (typeof v === "object") for (const k of ["body", "data", "response", "result", "json", "text", "content"]) { const f = findKeys(v[k], depth + 1); if (f) return f }
  return null
}
async function cherryKey(ctx: Ctx, kid: string | undefined, now: number): Promise<any> {
  const cached = unwrap(await ctx.bounded.get("cherryKeys/jwks"))
  let keys: any[] = []
  try { keys = JSON.parse(String(cached?.value || "[]")) } catch { keys = [] }
  let key = keys.find((k) => !kid || k.kid === kid)
  if (!key || !cached || now - Number(cached.updatedAt || 0) > 6 * 3600) {
    let res: any
    try { res = await ctx.services.invoke("X402_FETCH", { url: CHERRY_JWKS_URL, method: "GET", maxUsd: 0.05 }, { idempotencyKey: `cherry-jwks-v2:${Math.floor(now / 600)}` }) }
    catch (e: any) { fail(`Could not load Cherry's signing keys (${String(e?.message ?? e).slice(0, 160)}).`) }
    keys = findKeys(res) ?? fail("Could not load Cherry's signing keys.")
    await ctx.bounded.set("cherryKeys/jwks", { value: JSON.stringify(keys), updatedAt: now })
    key = keys.find((k) => !kid || k.kid === kid)
  }
  return key ?? fail("Unknown Cherry signing key.")
}
/** Verifies a Cherry launch token: RS256 signature, issuer, audience, expiry. */
async function verifyCherry(ctx: Ctx, token: string, now: number): Promise<{ cid: string; wallet: string; name: string }> {
  const parts = token.split(".")
  if (parts.length !== 3) fail("That Cherry sign-in is not valid.")
  let header: any, claims: any
  try { header = b64urlJson(parts[0]); claims = b64urlJson(parts[1]) } catch { return fail("That Cherry sign-in is not valid.") }
  if (header.alg !== "RS256") fail("That Cherry sign-in is not valid.")
  const jwk = await cherryKey(ctx, header.kid, now)
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!ok) fail("That Cherry sign-in could not be verified.")
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== CHERRY_ISSUER || (!aud.includes(CHERRY_APP_ID) && claims.app_id !== CHERRY_APP_ID)) fail("That Cherry sign-in is for a different app.")
  if (!Number.isFinite(claims.exp) || claims.exp < now - 30) fail("That Cherry sign-in has expired. Reopen the app from Cherry.")
  const cid = String(claims.cherry_id ?? claims.sub ?? "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80)
  if (!cid || typeof claims.sub !== "string") fail("That Cherry sign-in is not valid.")
  return { cid, wallet: String(claims.sub), name: String(claims.user?.display_name ?? "") }
}
async function helius(s: Session, method: string, params: unknown[], salt: string): Promise<any> {
  const res = await s.c.services.invoke("HELIUS_RPC_CALL", { method, params }, { idempotencyKey: `soearn-${method}:${salt}:${Math.floor(s.now / 5)}` })
  const out = res?.result ?? res?.data?.result ?? res?.body?.result ?? (Array.isArray(res) ? res : res?.meta ? res : null)
  let o: any = out
  for (let i = 0; i < 3 && o && !Array.isArray(o) && typeof o === "object" && "jsonrpc" in o; i++) o = o.result
  if (o == null) fail(`Solana lookup returned: ${JSON.stringify(res).slice(0, 220)}`)
  return o
}

// ---------------------------------------------------------------- SKR payouts (server-signed)
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
function b58enc(b: Uint8Array): string {
  let n = 0n; for (const x of b) n = n * 256n + BigInt(x)
  let o = ""; while (n > 0n) { o = B58[Number(n % 58n)] + o; n /= 58n }
  for (const x of b) { if (x === 0) o = "1" + o; else break }
  return o
}
function b58dec(str: string): Uint8Array {
  let n = 0n
  for (const c of str) { const i = B58.indexOf(c); if (i < 0) fail("That address is not valid."); n = n * 58n + BigInt(i) }
  const out: number[] = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n }
  for (const c of str) { if (c === "1") out.unshift(0); else break }
  return new Uint8Array(out)
}
const P25519 = 2n ** 255n - 19n
const D25519 = 37095705934669439343138083508754565189542113879843219016388785533085940283555n
function modpow(b: bigint, e: bigint, m: bigint): bigint { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n } return r }
function onCurve(k: Uint8Array): boolean {
  const c = Uint8Array.from(k); c[31] &= 0x7f
  let y = 0n; for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(c[i])
  if (y >= P25519) return false
  const y2 = (y * y) % P25519, u = (y2 - 1n + P25519) % P25519, v = (D25519 * y2 + 1n) % P25519
  const x2 = (u * modpow(v, P25519 - 2n, P25519)) % P25519
  return x2 === 0n || modpow(x2, (P25519 - 1n) / 2n, P25519) === 1n
}
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }
async function pda(seeds: Uint8Array[], program: Uint8Array): Promise<Uint8Array> {
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", cat(...seeds, Uint8Array.of(bump), program, new TextEncoder().encode("ProgramDerivedAddress")) as BufferSource))
    if (!onCurve(h)) return h
  }
  fail("Could not derive the token account.")
  return new Uint8Array()
}
const TOKEN_PROG = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA_PROG = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", SYS_PROG = "11111111111111111111111111111111"
const SKR_MINT = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"
const cu16 = (n: number) => Uint8Array.of(n)
/** Write-capable Solana RPC through the app's own key (the managed one is read-only). */
async function rpcWrite(s: Session, method: string, params: unknown[]): Promise<any> {
  const url = await (s.c as any).secrets?.get("SOL_RPC_URL")
  if (!url) fail("SKR payouts are not set up yet.")
  const r = await fetch(String(url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })
  const j: any = await r.json().catch(() => null)
  if (!j) throw new Error(`rpc ${r.status}`)
  if (j.error) throw new Error(String(j.error.message ?? "refused"))
  return j.result
}
async function payoutKey(s: Session): Promise<{ key: CryptoKey; pub: Uint8Array }> {
  const seedB64 = await (s.c as any).secrets?.get("SKR_PAYOUT_SEED")
  if (!seedB64) fail("SKR payouts are not set up yet.")
  const seed = Uint8Array.from(atob(String(seedB64)), (ch) => ch.charCodeAt(0))
  const pk8 = cat(Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]), seed)
  const key = await crypto.subtle.importKey("pkcs8", pk8, { name: "Ed25519" }, true, ["sign"])
  const jwk: any = await crypto.subtle.exportKey("jwk", key)
  const x = String(jwk.x).replace(/-/g, "+").replace(/_/g, "/")
  const pub = Uint8Array.from(atob(x + "=".repeat((4 - (x.length % 4)) % 4)), (ch) => ch.charCodeAt(0))
  return { key, pub }
}
/** Sends `amount` micro-SKR from the payout wallet to `toAddr`'s existing SKR token account. Returns the signature. */
async function skrSend(s: Session, toAddr: string, amount: number, _idem: string): Promise<string> {
  const { key, pub } = await payoutKey(s)
  const owner = b58dec(toAddr)
  if (owner.length !== 32) fail("That wallet address is not valid.")
  const mint = b58dec(SKR_MINT), tokenProg = b58dec(TOKEN_PROG), ataProg = b58dec(ATA_PROG), sysProg = b58dec(SYS_PROG)
  const info = await helius(s, "getAccountInfo", [SKR_MINT, { encoding: "jsonParsed" }], "skrmint")
  const mintAcc = info?.value
  if (!mintAcc || mintAcc.owner !== TOKEN_PROG) fail("SKR payouts are not available right now.")
  const decimals = Number(mintAcc.data?.parsed?.info?.decimals ?? 6)
  const src = await pda([pub, tokenProg, mint], ataProg)
  const dst = await pda([owner, tokenProg, mint], ataProg)
  const bh = await rpcWrite(s, "getLatestBlockhash", [{ commitment: "confirmed" }]).catch((e) => { fail(`SKR payouts are paused for a moment. Your SKR is safe, try again soon. (${String((e as Error).message).slice(0, 60)})`) })
  const blockhash = b58dec(String(bh?.value?.blockhash ?? ""))
  if (blockhash.length !== 32) fail("Solana is busy. Try again in a moment.")
  const amt = new Uint8Array(8); new DataView(amt.buffer).setBigUint64(0, BigInt(amount), true)
  const have = await helius(s, "getAccountInfo", [b58enc(dst), { encoding: "base64" }], `skrdst:${toAddr}`).catch(() => null)
  if (!have || !have.value) fail("One-time setup: open Wallet, tap Swap, swap about 0.005 SOL into SKR, then come back and tap Withdraw.")
  const keys = [pub, src, dst, mint, tokenProg]
  const ix = (prog: number, accts: number[], data: Uint8Array) => cat(Uint8Array.of(prog), cu16(accts.length), Uint8Array.from(accts), cu16(data.length), data)
  const msg = cat(
    Uint8Array.from([1, 0, 2]), cu16(keys.length), ...keys, blockhash, cu16(1),
    ix(4, [1, 3, 2, 0], cat(Uint8Array.of(12), amt, Uint8Array.of(decimals))),
  )
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, msg))
  const tx = cat(cu16(1), sig, msg)
  let b64 = ""; for (let i = 0; i < tx.length; i += 3000) b64 += String.fromCharCode(...tx.subarray(i, i + 3000)); b64 = btoa(b64)
  try {
    const o = await rpcWrite(s, "sendTransaction", [b64, { encoding: "base64", preflightCommitment: "confirmed" }])
    if (typeof o !== "string" || o.length < 40) throw new Error("no signature")
    return o
  } catch (e) {
    if (e instanceof Refuse) throw e
    fail(`SKR payouts are paused for a moment. Your SKR is safe, try again soon. (${String((e as Error).message).slice(0, 80)})`)
    return ""
  }
}

type Meta = { pk: Uint8Array; signer: boolean; write: boolean }
type Ix = { program: Uint8Array; keys: Meta[]; data: Uint8Array }
/** Signs and broadcasts a legacy transaction paid by the payout wallet. */
/** Turns the fee wallet's wrapped SOL into normal SOL and keeps the fee account open for the next swap. */
async function sweepWsol(s: Session, min = 10_000_000) {
  const { pub } = await payoutKey(s)
  const wsol = "So11111111111111111111111111111111111111112"
  const acc = await ataOf(pub, wsol)
  const bal = await helius(s, "getTokenAccountBalance", [b58enc(acc)], `wsolbal:${Date.now()}`).catch(() => null)
  if (!(Number(bal?.value?.amount ?? 0) >= min)) return null
  return sendIxs(s, [{ program: b58dec(TOKEN_PROG), keys: [{ pk: acc, signer: false, write: true }, { pk: pub, signer: false, write: true }, { pk: pub, signer: true, write: false }], data: Uint8Array.of(9) }, createAta(pub, acc, pub, wsol)])
}
async function sendIxs(s: Session, ixs: Ix[]): Promise<string> {
  const { key, pub } = await payoutKey(s)
  const accts: Meta[] = [{ pk: pub, signer: true, write: true }]
  const idx = (pk: Uint8Array) => accts.findIndex((a) => b58enc(a.pk) === b58enc(pk))
  for (const x of ixs) {
    for (const k of x.keys) { const i = idx(k.pk); if (i < 0) accts.push({ ...k }); else { accts[i].signer ||= k.signer; accts[i].write ||= k.write } }
    if (idx(x.program) < 0) accts.push({ pk: x.program, signer: false, write: false })
  }
  const rank = (a: Meta) => (a.signer ? (a.write ? 0 : 1) : a.write ? 2 : 3)
  const first = accts[0]
  const rest = accts.slice(1).sort((a, b) => rank(a) - rank(b))
  const all = [first, ...rest]
  const nSig = all.filter((a) => a.signer).length, roSig = all.filter((a) => a.signer && !a.write).length, roUn = all.filter((a) => !a.signer && !a.write).length
  const at = (pk: Uint8Array) => all.findIndex((a) => b58enc(a.pk) === b58enc(pk))
  const bh = await rpcWrite(s, "getLatestBlockhash", [{ commitment: "confirmed" }])
  const blockhash = b58dec(String(bh?.value?.blockhash ?? ""))
  if (blockhash.length !== 32) fail("Solana is busy. Try again in a moment.")
  const body = ixs.map((x) => cat(Uint8Array.of(at(x.program)), cu16(x.keys.length), Uint8Array.from(x.keys.map((k) => at(k.pk))), cu16(x.data.length), x.data))
  const msg = cat(Uint8Array.from([nSig, roSig, roUn]), cu16(all.length), ...all.map((a) => a.pk), blockhash, cu16(ixs.length), ...body)
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, msg as BufferSource))
  const tx = cat(cu16(1), sig, msg)
  let b64 = ""; for (let i = 0; i < tx.length; i += 3000) b64 += String.fromCharCode(...tx.subarray(i, i + 3000)); b64 = btoa(b64)
  const o = await rpcWrite(s, "sendTransaction", [b64, { encoding: "base64", preflightCommitment: "confirmed" }]).catch((e) => fail(`Solana refused that: ${String((e as Error).message).slice(0, 120)}`))
  return String(o)
}
const WSOL_MINT = "So11111111111111111111111111111111111111112", USDC_M = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
const ataOf = async (owner: Uint8Array, mint: string) => pda([owner, b58dec(TOKEN_PROG), b58dec(mint)], b58dec(ATA_PROG))
const createAta = (payer: Uint8Array, ata: Uint8Array, owner: Uint8Array, mint: string): Ix => ({
  program: b58dec(ATA_PROG),
  keys: [{ pk: payer, signer: true, write: true }, { pk: ata, signer: false, write: true }, { pk: owner, signer: false, write: false }, { pk: b58dec(mint), signer: false, write: false }, { pk: b58dec(SYS_PROG), signer: false, write: false }, { pk: b58dec(TOKEN_PROG), signer: false, write: false }],
  data: Uint8Array.of(1),
})
async function sha40(x: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))
  return Array.from(h).map((n) => n.toString(16).padStart(2, "0")).join("").slice(0, 40)
}
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
const AVATAR = /^(#[0-9a-fA-F]{6}|data:image\/jpeg;base64,[A-Za-z0-9+\/=]{40,8000})$/
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max)
const num = (v: unknown, lo: number, hi: number, name: string) => {
  const n = Math.floor(Number(v))
  if (!Number.isFinite(n) || n < lo || n > hi) fail(`${name} must be between ${lo} and ${hi}.`)
  return n
}
const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export const GIG_CATS = ["Graphic design", "Video editing", "Writing", "Translation", "Social media management", "Website testing", "Digital marketing"]
export const CATEGORIES = ["Brand campaign", "Watch a video", "Website testing", "Product feedback", "Survey", "Community", "Social media", "Research", "App testing", "Content engagement", "Quiz"]

const TZC: Record<string, string> = {"Europe/Andorra":"AD","Asia/Dubai":"AE","Asia/Kabul":"AF","America/Antigua":"AG","America/Anguilla":"AI","Europe/Tirane":"AL","Asia/Yerevan":"AM","Africa/Luanda":"AO","Antarctica/McMurdo":"AQ","Antarctica/Casey":"AQ","Antarctica/Davis":"AQ","Antarctica/DumontDUrville":"AQ","Antarctica/Mawson":"AQ","Antarctica/Palmer":"AQ","Antarctica/Rothera":"AQ","Antarctica/Syowa":"AQ","Antarctica/Troll":"AQ","Antarctica/Vostok":"AQ","America/Argentina/Buenos_Aires":"AR","America/Argentina/Cordoba":"AR","America/Argentina/Salta":"AR","America/Argentina/Jujuy":"AR","America/Argentina/Tucuman":"AR","America/Argentina/Catamarca":"AR","America/Argentina/La_Rioja":"AR","America/Argentina/San_Juan":"AR","America/Argentina/Mendoza":"AR","America/Argentina/San_Luis":"AR","America/Argentina/Rio_Gallegos":"AR","America/Argentina/Ushuaia":"AR","Pacific/Pago_Pago":"AS","Europe/Vienna":"AT","Australia/Lord_Howe":"AU","Antarctica/Macquarie":"AU","Australia/Hobart":"AU","Australia/Melbourne":"AU","Australia/Sydney":"AU","Australia/Broken_Hill":"AU","Australia/Brisbane":"AU","Australia/Lindeman":"AU","Australia/Adelaide":"AU","Australia/Darwin":"AU","Australia/Perth":"AU","Australia/Eucla":"AU","America/Aruba":"AW","Europe/Mariehamn":"AX","Asia/Baku":"AZ","Europe/Sarajevo":"BA","America/Barbados":"BB","Asia/Dhaka":"BD","Europe/Brussels":"BE","Africa/Ouagadougou":"BF","Europe/Sofia":"BG","Asia/Bahrain":"BH","Africa/Bujumbura":"BI","Africa/Porto-Novo":"BJ","America/St_Barthelemy":"BL","Atlantic/Bermuda":"BM","Asia/Brunei":"BN","America/La_Paz":"BO","America/Kralendijk":"BQ","America/Noronha":"BR","America/Belem":"BR","America/Fortaleza":"BR","America/Recife":"BR","America/Araguaina":"BR","America/Maceio":"BR","America/Bahia":"BR","America/Sao_Paulo":"BR","America/Campo_Grande":"BR","America/Cuiaba":"BR","America/Santarem":"BR","America/Porto_Velho":"BR","America/Boa_Vista":"BR","America/Manaus":"BR","America/Eirunepe":"BR","America/Rio_Branco":"BR","America/Nassau":"BS","Asia/Thimphu":"BT","Africa/Gaborone":"BW","Europe/Minsk":"BY","America/Belize":"BZ","America/St_Johns":"CA","America/Halifax":"CA","America/Glace_Bay":"CA","America/Moncton":"CA","America/Goose_Bay":"CA","America/Blanc-Sablon":"CA","America/Toronto":"CA","America/Iqaluit":"CA","America/Atikokan":"CA","America/Winnipeg":"CA","America/Resolute":"CA","America/Rankin_Inlet":"CA","America/Regina":"CA","America/Swift_Current":"CA","America/Edmonton":"CA","America/Cambridge_Bay":"CA","America/Inuvik":"CA","America/Vancouver":"CA","America/Creston":"CA","America/Dawson_Creek":"CA","America/Fort_Nelson":"CA","America/Whitehorse":"CA","America/Dawson":"CA","Indian/Cocos":"CC","Africa/Kinshasa":"CD","Africa/Lubumbashi":"CD","Africa/Bangui":"CF","Africa/Brazzaville":"CG","Europe/Zurich":"CH","Africa/Abidjan":"CI","Pacific/Rarotonga":"CK","America/Santiago":"CL","America/Coyhaique":"CL","America/Punta_Arenas":"CL","Pacific/Easter":"CL","Africa/Douala":"CM","Asia/Shanghai":"CN","Asia/Urumqi":"CN","America/Bogota":"CO","America/Costa_Rica":"CR","America/Havana":"CU","Atlantic/Cape_Verde":"CV","America/Curacao":"CW","Indian/Christmas":"CX","Asia/Nicosia":"CY","Asia/Famagusta":"CY","Europe/Prague":"CZ","Europe/Berlin":"DE","Europe/Busingen":"DE","Africa/Djibouti":"DJ","Europe/Copenhagen":"DK","America/Dominica":"DM","America/Santo_Domingo":"DO","Africa/Algiers":"DZ","America/Guayaquil":"EC","Pacific/Galapagos":"EC","Europe/Tallinn":"EE","Africa/Cairo":"EG","Africa/El_Aaiun":"EH","Africa/Asmara":"ER","Europe/Madrid":"ES","Africa/Ceuta":"ES","Atlantic/Canary":"ES","Africa/Addis_Ababa":"ET","Europe/Helsinki":"FI","Pacific/Fiji":"FJ","Atlantic/Stanley":"FK","Pacific/Chuuk":"FM","Pacific/Pohnpei":"FM","Pacific/Kosrae":"FM","Atlantic/Faroe":"FO","Europe/Paris":"FR","Africa/Libreville":"GA","Europe/London":"GB","America/Grenada":"GD","Asia/Tbilisi":"GE","America/Cayenne":"GF","Europe/Guernsey":"GG","Africa/Accra":"GH","Europe/Gibraltar":"GI","America/Nuuk":"GL","America/Danmarkshavn":"GL","America/Scoresbysund":"GL","America/Thule":"GL","Africa/Banjul":"GM","Africa/Conakry":"GN","America/Guadeloupe":"GP","Africa/Malabo":"GQ","Europe/Athens":"GR","Atlantic/South_Georgia":"GS","America/Guatemala":"GT","Pacific/Guam":"GU","Africa/Bissau":"GW","America/Guyana":"GY","Asia/Hong_Kong":"HK","America/Tegucigalpa":"HN","Europe/Zagreb":"HR","America/Port-au-Prince":"HT","Europe/Budapest":"HU","Asia/Jakarta":"ID","Asia/Pontianak":"ID","Asia/Makassar":"ID","Asia/Jayapura":"ID","Europe/Dublin":"IE","Asia/Jerusalem":"IL","Europe/Isle_of_Man":"IM","Asia/Kolkata":"IN","Indian/Chagos":"IO","Asia/Baghdad":"IQ","Asia/Tehran":"IR","Atlantic/Reykjavik":"IS","Europe/Rome":"IT","Europe/Jersey":"JE","America/Jamaica":"JM","Asia/Amman":"JO","Asia/Tokyo":"JP","Africa/Nairobi":"KE","Asia/Bishkek":"KG","Asia/Phnom_Penh":"KH","Pacific/Tarawa":"KI","Pacific/Kanton":"KI","Pacific/Kiritimati":"KI","Indian/Comoro":"KM","America/St_Kitts":"KN","Asia/Pyongyang":"KP","Asia/Seoul":"KR","Asia/Kuwait":"KW","America/Cayman":"KY","Asia/Almaty":"KZ","Asia/Qyzylorda":"KZ","Asia/Qostanay":"KZ","Asia/Aqtobe":"KZ","Asia/Aqtau":"KZ","Asia/Atyrau":"KZ","Asia/Oral":"KZ","Asia/Vientiane":"LA","Asia/Beirut":"LB","America/St_Lucia":"LC","Europe/Vaduz":"LI","Asia/Colombo":"LK","Africa/Monrovia":"LR","Africa/Maseru":"LS","Europe/Vilnius":"LT","Europe/Luxembourg":"LU","Europe/Riga":"LV","Africa/Tripoli":"LY","Africa/Casablanca":"MA","Europe/Monaco":"MC","Europe/Chisinau":"MD","Europe/Podgorica":"ME","America/Marigot":"MF","Indian/Antananarivo":"MG","Pacific/Majuro":"MH","Pacific/Kwajalein":"MH","Europe/Skopje":"MK","Africa/Bamako":"ML","Asia/Yangon":"MM","Asia/Ulaanbaatar":"MN","Asia/Hovd":"MN","Asia/Macau":"MO","Pacific/Saipan":"MP","America/Martinique":"MQ","Africa/Nouakchott":"MR","America/Montserrat":"MS","Europe/Malta":"MT","Indian/Mauritius":"MU","Indian/Maldives":"MV","Africa/Blantyre":"MW","America/Mexico_City":"MX","America/Cancun":"MX","America/Merida":"MX","America/Monterrey":"MX","America/Matamoros":"MX","America/Chihuahua":"MX","America/Ciudad_Juarez":"MX","America/Ojinaga":"MX","America/Mazatlan":"MX","America/Bahia_Banderas":"MX","America/Hermosillo":"MX","America/Tijuana":"MX","Asia/Kuala_Lumpur":"MY","Asia/Kuching":"MY","Africa/Maputo":"MZ","Africa/Windhoek":"NA","Pacific/Noumea":"NC","Africa/Niamey":"NE","Pacific/Norfolk":"NF","Africa/Lagos":"NG","America/Managua":"NI","Europe/Amsterdam":"NL","Europe/Oslo":"NO","Asia/Kathmandu":"NP","Pacific/Nauru":"NR","Pacific/Niue":"NU","Pacific/Auckland":"NZ","Pacific/Chatham":"NZ","Asia/Muscat":"OM","America/Panama":"PA","America/Lima":"PE","Pacific/Tahiti":"PF","Pacific/Marquesas":"PF","Pacific/Gambier":"PF","Pacific/Port_Moresby":"PG","Pacific/Bougainville":"PG","Asia/Manila":"PH","Asia/Karachi":"PK","Europe/Warsaw":"PL","America/Miquelon":"PM","Pacific/Pitcairn":"PN","America/Puerto_Rico":"PR","Asia/Gaza":"PS","Asia/Hebron":"PS","Europe/Lisbon":"PT","Atlantic/Madeira":"PT","Atlantic/Azores":"PT","Pacific/Palau":"PW","America/Asuncion":"PY","Asia/Qatar":"QA","Indian/Reunion":"RE","Europe/Bucharest":"RO","Europe/Belgrade":"RS","Europe/Kaliningrad":"RU","Europe/Moscow":"RU","Europe/Simferopol":"UA","Europe/Kirov":"RU","Europe/Volgograd":"RU","Europe/Astrakhan":"RU","Europe/Saratov":"RU","Europe/Ulyanovsk":"RU","Europe/Samara":"RU","Asia/Yekaterinburg":"RU","Asia/Omsk":"RU","Asia/Novosibirsk":"RU","Asia/Barnaul":"RU","Asia/Tomsk":"RU","Asia/Novokuznetsk":"RU","Asia/Krasnoyarsk":"RU","Asia/Irkutsk":"RU","Asia/Chita":"RU","Asia/Yakutsk":"RU","Asia/Khandyga":"RU","Asia/Vladivostok":"RU","Asia/Ust-Nera":"RU","Asia/Magadan":"RU","Asia/Sakhalin":"RU","Asia/Srednekolymsk":"RU","Asia/Kamchatka":"RU","Asia/Anadyr":"RU","Africa/Kigali":"RW","Asia/Riyadh":"SA","Pacific/Guadalcanal":"SB","Indian/Mahe":"SC","Africa/Khartoum":"SD","Europe/Stockholm":"SE","Asia/Singapore":"SG","Atlantic/St_Helena":"SH","Europe/Ljubljana":"SI","Arctic/Longyearbyen":"SJ","Europe/Bratislava":"SK","Africa/Freetown":"SL","Europe/San_Marino":"SM","Africa/Dakar":"SN","Africa/Mogadishu":"SO","America/Paramaribo":"SR","Africa/Juba":"SS","Africa/Sao_Tome":"ST","America/El_Salvador":"SV","America/Lower_Princes":"SX","Asia/Damascus":"SY","Africa/Mbabane":"SZ","America/Grand_Turk":"TC","Africa/Ndjamena":"TD","Indian/Kerguelen":"TF","Africa/Lome":"TG","Asia/Bangkok":"TH","Asia/Dushanbe":"TJ","Pacific/Fakaofo":"TK","Asia/Dili":"TL","Asia/Ashgabat":"TM","Africa/Tunis":"TN","Pacific/Tongatapu":"TO","Europe/Istanbul":"TR","America/Port_of_Spain":"TT","Pacific/Funafuti":"TV","Asia/Taipei":"TW","Africa/Dar_es_Salaam":"TZ","Europe/Kyiv":"UA","Africa/Kampala":"UG","Pacific/Midway":"UM","Pacific/Wake":"UM","America/New_York":"US","America/Detroit":"US","America/Kentucky/Louisville":"US","America/Kentucky/Monticello":"US","America/Indiana/Indianapolis":"US","America/Indiana/Vincennes":"US","America/Indiana/Winamac":"US","America/Indiana/Marengo":"US","America/Indiana/Petersburg":"US","America/Indiana/Vevay":"US","America/Chicago":"US","America/Indiana/Tell_City":"US","America/Indiana/Knox":"US","America/Menominee":"US","America/North_Dakota/Center":"US","America/North_Dakota/New_Salem":"US","America/North_Dakota/Beulah":"US","America/Denver":"US","America/Boise":"US","America/Phoenix":"US","America/Los_Angeles":"US","America/Anchorage":"US","America/Juneau":"US","America/Sitka":"US","America/Metlakatla":"US","America/Yakutat":"US","America/Nome":"US","America/Adak":"US","Pacific/Honolulu":"US","America/Montevideo":"UY","Asia/Samarkand":"UZ","Asia/Tashkent":"UZ","Europe/Vatican":"VA","America/St_Vincent":"VC","America/Caracas":"VE","America/Tortola":"VG","America/St_Thomas":"VI","Asia/Ho_Chi_Minh":"VN","Pacific/Efate":"VU","Pacific/Wallis":"WF","Pacific/Apia":"WS","Asia/Aden":"YE","Indian/Mayotte":"YT","Africa/Johannesburg":"ZA","Africa/Lusaka":"ZM","Africa/Harare":"ZW","Asia/Calcutta":"IN","Asia/Saigon":"VN","Asia/Katmandu":"NP","Asia/Rangoon":"MM","Europe/Kiev":"UA","Africa/Asmera":"ER","Atlantic/Faeroe":"FO","America/Buenos_Aires":"AR"}
export default async function earn(args: any, ctx: Ctx) {
  const res = await handle(args, ctx)
  if (args?.strict && !res.ok) throw new Error(String(res.error))
  return res
}

async function handle(args: any, ctx: Ctx): Promise<any> {
  const now = Math.floor(Date.now() / 1000)
  const guest = ctx.user.id
  if (!guest) return { now, ok: false, error: "Sign in first." }
  let uid: string = guest
  const type = String(args?.action ?? "")
  const d = (args?.data ?? {}) as Record<string, any>
  const rid = String(args?.requestId ?? "")
  if (type === "ping") return { now, ok: true }
  if (!REQUEST_ID.test(rid)) return { now, ok: false, error: "Missing request id." }
  try {
    // The settings doc and (for Cherry guests) the guest link are independent: read them together.
    const guestLinkP = ctx.user.isAnonymous === true && type !== "cherryLink" ? Promise.resolve(ctx.bounded.get(`guestLinks/${guest}`)).then(unwrap).catch(() => null) : null
    const cfgDoc = await Promise.resolve(ctx.bounded.get("config/global")).then(unwrap).catch(() => null)
    const cfg: Cfg = { ...DEFAULTS, ...(cfgDoc ?? {}) }
    let cherryWalletOf = ""
    let cherryId: { cid: string; wallet: string; name: string; accountId: string } | null = null
    if (ctx.user.isAnonymous === true) {
      if (type === "cherryLink") {
        const v = await verifyCherry(ctx, String(d.token ?? ""), now).catch((e: any) => { throw new CherryDeny(String(e?.message ?? "That Cherry sign-in is not valid.")) })
        const accountId = await sha40(`${CHERRY_APP_ID}:${v.cid}`)
        const acct = unwrap(await ctx.bounded.get(`cherryAccounts/${accountId}`))
        const legacy = acct?.uid ? null : unwrap(await ctx.bounded.get(`cherryLinks/${v.cid}`))
        uid = String(acct?.uid || legacy?.userId || guest)
        cherryId = { ...v, accountId }
      } else {
        const link = await guestLinkP
        if (!link?.uid) return { now, ok: false, error: "Open SoEarn from Cherry again to sign in." }
        uid = String(link.uid)
        cherryWalletOf = String(link.wallet || "")
      }
    } else if (type === "cherryLink") return { now, ok: false, error: "Cherry sign-in needs a Cherry session." }
    const s = new Session(ctx, uid, now, rid, cfg)
    s.cherry = cherryId
    s.guest = guest
    s.cherryWallet = cherryWalletOf
    const isAdmin = uid === ADMIN
    // Repeating a request id never applies it twice.
    // Passive actions are safe to repeat, so they skip the request-id record (one read and one write less).
    const passive = type === "me" || type === "presence" || type === "view" || type === "viewBatch"
    const [seen, me, flag, ag] = await Promise.all([
      passive ? null : s.read(`requests/${uid}/ids/${rid}`),
      s.read(`users/${uid}`),
      s.read(`flags/${uid}`),
      s.read(`agents/${uid}`),
    ])
    if (seen) return { now, ok: true, duplicate: true, message: "Already done." }
    if (type !== "register" && type !== "cherryLink" && !me) return { now, ok: false, error: "Create your profile first." }
    // Agent accounts only run the task-poster actions. They cannot claim bonuses, faucets or earnings.
    if (me && type !== "register" && ag && !AGENT_OK.has(type)) return { now, ok: false, error: "Agent accounts can create and review tasks only." }
    const writes = type !== "me"
    if (writes && flag?.suspended && !isAdmin) return { now, ok: false, error: "This account is suspended." }

    const out = await run(type, d, s, me, isAdmin)
    if (!passive && type !== "ping") s.put(`requests/${uid}/ids/${rid}`, { at: now, action: type })
    if (s.ops.length) {
      s.flush()
      // Wallets and the pool must exist before they are updated, so new ones are created at version 1.
      try {
        await ctx.bounded.setMany(s.ops)
      } catch (e: any) {
        const msg = String(e?.message ?? e)
        if (/version|conflict|409|exists|already/i.test(msg)) return { now, ok: false, retry: true, error: args?.strict ? `Busy: ${msg.slice(0, 300)}` : "Busy, trying again." }
        console.error("write refused", type, s.ops.map((o) => o.path).join(","))
        return { now, ok: false, error: `That was refused: ${msg.slice(0, 160)}`, ...(isAdmin ? { ops: s.ops.map((o) => o.path) } : {}) }
      }
    }
    return { now, ok: true, ...out }
  } catch (e: any) {
    if (e instanceof CherryDeny) throw e
    if (e instanceof Refuse) return { now, ok: false, error: e.message }
    return { now, ok: false, error: `Something went wrong. Try again. [${String(e?.message ?? e).slice(0, 200)}]` }
  }
}

/** New accounts get a locked welcome bonus. It is paid out later, only once the user proves they are real. */
async function grantBonus(s: Session, uid: string, cfg: Cfg) {
  if (!(cfg.welcomeBonus > 0) || (await s.read(`bonus/${uid}`))) return
  const st = (await s.read("config/bonusStats")) ?? { granted: 0, released: 0, version: 0 }
  if (st.granted + cfg.welcomeBonus > cfg.welcomeBonusPool) return
  s.put(`bonus/${uid}`, { amount: cfg.welcomeBonus, status: "locked", days: cfg.welcomeBonusDays, tasks: cfg.welcomeBonusTasks, grantedAt: s.now, version: 1 })
  s.put("config/bonusStats", { granted: st.granted + cfg.welcomeBonus, released: st.released, version: st.version + 1 })
}

async function loadPool(s: Session): Promise<Pool> {
  const p = await s.read("config/pool")
  return p ? (p as Pool) : { balance: 0, revenue: 0, paidOut: 0, version: 0, updatedAt: s.now }
}
function savePool(s: Session, p: Pool) {
  s.put("config/pool", { balance: p.balance, revenue: p.revenue, paidOut: p.paidOut, version: p.version + 1, updatedAt: s.now })
}

// Weekly Hub points for the public leaderboard. One call per person per action.
const AGENT_OK = new Set(["me", "ping", "agentInfo", "deposit", "depositQuote", "syncDeposits", "taskCreate", "taskReview", "taskCancel", "taskSweep", "taskSweepMany", "withdraw", "rpc"])
const AGENT_WAIT = 48 * 3600

/** Approve one submission and pay the worker. Used by manual review and by the 48-hour auto-approval. */
async function approveSub(s: Session, t: any, tid: string, wid: string, sub: any) {
  await s.move(wid, "task", t.reward, "available", `Task: ${t.title}`, tid)
  s.put(`submissions/${tid}/list/${wid}`, { ...sub, status: "approved", decidedAt: s.now })
  s.put(`works/${wid}/list/${tid}`, { title: t.title, reward: t.reward, status: "approved", at: s.now })
  t.escrow -= t.reward; t.pending = Math.max(0, t.pending - 1); t.approved += 1
  if (t.approved >= t.slots) t.status = "completed"
  s.put(`tasks/${tid}`, { ...t, version: t.version + 1 })
  t.version += 1
  await bump(s, wid, "task")
  { const b = await s.board(wid); b.tasks += 1 }
  await giveXpTo(s, wid, 10)
  await qualifyReferral(s, wid)
  s.note(wid, "task", `Approved: "${t.title}". ${(t.reward / USD).toFixed(3)} USDC added.`, "wallet")
}

/** Agent tasks: any submission waiting more than 48 hours is approved, so workers are never left hanging. */
async function sweepAgentTask(s: Session, tid: string): Promise<number> {
  const t = await s.read(`tasks/${tid}`)
  if (!t || t.status === "cancelled" || !(await s.read(`agents/${t.creatorId}`))) return 0
  const subs = await s.list(`submissions/${tid}/list`, { filter: { status: "submitted" }, limit: 10 })
  let n = 0
  const tt = { ...t }
  for (const sub of subs) {
    if (s.now - (sub.at ?? s.now) < AGENT_WAIT || tt.escrow < tt.reward) continue
    await approveSub(s, tt, tid, sub._key, sub)
    n++
  }
  return n
}

async function addWin(s: Session, uid: string, name: string, avatar: string | undefined, kind: "usdc" | "skr" | "skr_on" | "mission", amount: number) {
  const path = `wins/${dayOf(s.now)}_${uid}_${kind}`
  if (await s.read(path)) return false
  s.put(path, { uid, name, avatar: avatar ?? "", kind, amount, at: s.now })
  return true
}
/** A real feed post made by the app on a user's behalf (mints, launches, faucet withdrawals). */
function autoPost(s: Session, uid: string, me: any, text: string) {
  const pid = s.id("p")
  s.put(`posts/${pid}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, createdAt: s.now, likes: 0, comments: 0, views: 0, eligibleViews: 0, version: 1 })
  s.put(`users/${uid}`, { ...me, posts: (me.posts ?? 0) + 1, lastPostAt: s.now, version: me.version + 1 })
  return pid
}
/** Pulls the transaction signature out of what was pasted: a bare signature or a Solscan link. */
const txSig = (v: unknown) => { const m = String(v ?? "").match(/[1-9A-HJ-NP-Za-km-z]{80,90}/); return m ? m[0] : "" }
/** A public feed post when a withdrawal is paid, written as the user it belongs to. */
async function wdPost(s: Session, w: any, sig0: string) {
  const sig = txSig(sig0)
  if (!sig) return false
  const wu = await s.read(`users/${w.userId}`)
  if (!wu || w.amount < 1 * USD) return false
  autoPost(s, w.userId, wu, `💸 @${w.username} just withdrew ${(w.amount / USD).toFixed(2)} $USDC from SoEarn.\n\nPaid on-chain: https://solscan.io/tx/${sig}`)
  return true
}
async function statAdd(s: Session, who: { username: string; avatar?: string }, uid: string, kind: "mints" | "scans") {
  const wk = Math.floor(dayOf(s.now) / 7)
  const b = await s.read(`hubStats/${uid}`)
  const cur = b && b.wk === wk ? b : { mints: 0, scans: 0 }
  s.put(`hubStats/${uid}`, { name: who.username, avatar: who.avatar ?? "", wk, mints: cur.mints + (kind === "mints" ? 1 : 0), scans: cur.scans + (kind === "scans" ? 1 : 0), version: (b?.version ?? 0) + 1 })
}

async function boardAdd(s: Session, who: { username: string; avatar?: string }, uid: string, pts: number) {
  const week = Math.floor(dayOf(s.now) / 7)
  const b = await s.read(`hubBoard/${uid}`)
  const cur = b?.week === week ? b.pts : 0
  // Daily cap so nobody can farm the board: at most 400 points a day.
  const today = dayOf(s.now)
  const used = b?.day === today ? (b.dPts ?? 0) : 0
  pts = Math.max(0, Math.min(pts, 400 - used))
  if (pts === 0) return
  // Keep last week's score so the weekly prize can still be claimed after the week rolls over.
  const roll = !!b && b.week !== week && b.pts > 0
  const pWeek = roll ? b.week : (b?.pWeek ?? 0)
  const pPts = roll ? b.pts : (b?.pPts ?? 0)
  s.put(`hubBoard/${uid}`, { name: who.username, avatar: who.avatar ?? "", week, pts: cur + pts, day: today, dPts: used + pts, pWeek, pPts, version: (b?.version ?? 0) + 1 })
}

const PYTH_SOL = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
/** SOL/USD from the Pyth oracle account on Solana, in micro-dollars. Read on-chain, so users cannot fake it. */
async function solPrice(s: Session): Promise<number> {
  const info = await helius(s, "getAccountInfo", [PYTH_SOL, { encoding: "base64" }], `pyth${Math.floor(s.now / 30)}`)
  const b64 = info?.value?.data?.[0]
  if (!b64) fail("Could not read the SOL price right now. Try again.")
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const dv = new DataView(bytes.buffer)
  const off = 41 + (bytes[40] === 0 ? 1 : 0)
  const price = Number(dv.getBigInt64(off + 32, true)), exp = dv.getInt32(off + 48, true), pt = Number(dv.getBigInt64(off + 52, true))
  if (s.now - pt > 600 || !(price > 0)) fail("The SOL price feed is stale. Try again soon.")
  return Math.round(price * Math.pow(10, exp) * 1e6)
}

const RANKS = [[1, "Newcomer"], [11, "Connector"], [26, "Contributor"], [51, "Creator"], [101, "Explorer"], [201, "Pathfinder"], [351, "Builder"], [501, "Guardian"], [751, "Catalyst"], [1001, "Pioneer"], [2001, "Ecosystem Leader"], [5001, "Architect"], [10001, "SoEarn Legend"]] as const
const rankAt = (lv: number) => { let i = 0; RANKS.forEach((r, k) => { if (lv >= r[0]) i = k }); return i }
function rankUp(s: Session, uid: string, from: number, to: number) {
  const a = rankAt(from), b = rankAt(to)
  if (b > a) s.note(uid, "reward", `Rank up! You are now ${RANKS[b][1]} (level ${to}).`, "profile")
}

function giveXp(s: Session, me: any, xp: number) {
  const next = (me.xp ?? 0) + xp
  Object.assign(me, lvSnap(me))
  rankUp(s, s.uid, me.level ?? levelFor(me.xp ?? 0, me), levelFor(next, me))
  s.put(`users/${s.uid}`, { ...me, xp: next, level: levelFor(next, me), version: (me.version ?? 0) + 1 })
  me.xp = next; me.level = levelFor(next, me); me.version = (me.version ?? 0) + 1
}

async function giveXpTo(s: Session, uid: string, xp: number) {
  if (uid === s.uid) return
  const u = await s.read(`users/${uid}`)
  if (!u) return
  const next = (u.xp ?? 0) + xp
  const base = { ...u, ...lvSnap(u) }
  rankUp(s, uid, u.level ?? levelFor(u.xp ?? 0, base), levelFor(next, base))
  s.put(`users/${uid}`, { ...base, xp: next, level: levelFor(next, base), version: (u.version ?? 0) + 1 })
}


// Weekly mission board: points from claimed missions and chests. Top 3 share a small weekly prize.
export const rushHour = (day: number) => 10 + ((day * 5) % 12)
const inRush = (t: number) => Math.floor((t % 86400) / 3600) === rushHour(dayOf(t))
const MISSION_PRIZES = [300_000, 200_000, 150_000, 100_000, 70_000, 60_000, 40_000, 30_000, 30_000, 20_000]
// Daily chests pay SKR (micro-SKR, 1 SKR = 1,000,000) into the SKR faucet balance. 15 daily missions exist.
const CHEST_TIERS = [{ id: "b", need: 5, skr: 500_000 }, { id: "s", need: 10, skr: 1_000_000 }, { id: "g", need: 15, skr: 5_000_000 }]
export const mysteryKind = (day: number) => ["post", "comment", "task", "checkin"][day % 4]
const STREAK_BONUS: Record<number, number> = { 3: 30, 7: 100, 14: 250, 30: 600 }
async function mwCfg(s: Session, week: number, cfg: Cfg) {
  const x = await s.read(`mcfg/${week}`)
  return { pool: (x?.pool ?? cfg.missionPool ?? USD) as number, min: (x?.min ?? cfg.missionMin ?? 1000) as number }
}
async function mAdd(s: Session, who: { username: string; avatar?: string }, uid: string, pts: number) {
  if (pts <= 0) return
  const week = weekOf(s.now)
  const b = await s.read(`mboard/${uid}`)
  const cur = b?.week === week ? b.pts : 0
  const roll = !!b && b.week !== week && b.pts > 0
  const pWeek = roll ? b.week : (b?.pWeek ?? 0)
  const pPts = roll ? b.pts : (b?.pPts ?? 0)
  s.put(`mboard/${uid}`, { name: who.username, avatar: who.avatar ?? "", week, pts: cur + pts, pWeek, pPts, version: (b?.version ?? 0) + 1 })
}
async function mStreak(s: Session, uid: string, me: any) {
  const today = dayOf(s.now)
  const cur = await s.read(`mstreak/${uid}`)
  if (cur?.last === today) return { count: cur.count, bonus: 0 }
  let freezes = cur?.freezes ?? 0
  const gap = today - (cur?.last ?? 0)
  const count = cur && gap === 1 ? cur.count + 1 : cur && gap === 2 && freezes > 0 ? (freezes--, cur.count + 1) : 1
  const got = String(cur?.got ?? "").split(",").filter(Boolean)
  let bonus = 0
  const b = STREAK_BONUS[count]
  if (b && !got.includes(String(count))) { bonus = b; got.push(String(count)) }
  s.put(`mstreak/${uid}`, { last: today, count, best: Math.max(cur?.best ?? 0, count), got: got.join(","), freezes, version: (cur?.version ?? 0) + 1 })
  return { count, bonus }
}

// Count progress toward the daily and weekly missions of one user.

const activeVer = (u: any, now: number) => !!(u && u.verified && u.badge && (!u.badgeUntil || u.badgeUntil > now))
const ocOriginal = (p: any) => !!p && ((String(p.text ?? "").length >= 30 || !!p.img0) && !postIssue(String(p.text ?? "")))
/** Original Content Rewards: counts a verified user's view, like or reply on someone's original post toward the author's week. */
async function ocCount(s: Session, actor: any, post: any, kind: "view" | "like" | "reply", ref: string) {
  if (!post || post.authorId === s.uid || !activeVer(actor, s.now) || !ocOriginal(post) || s.now - (post.createdAt ?? 0) > 14 * 86400) return
  // Engagement only counts for authors who are in the program and still hold an active badge.
  if (!(await s.read(`ocMembers/${post.authorId}`)) || !activeVer(await s.read(`users/${post.authorId}`), s.now)) return
  const wk = weekOf(s.now)
  const key = kind === "view" ? `view_${ref}_${s.uid}` : `${kind}_${s.uid}_${post.authorId}`
  const pk = `ocPair/${wk}/k/${key}`
  if (await s.read(pk)) return
  s.put(pk, { at: s.now })
  const wp = `ocWeek/${wk}/u/${post.authorId}`
  const cur = (await s.read(wp)) ?? { views: 0, likes: 0, replies: 0, score: 0, version: 0 }
  const add = kind === "view" ? 1 : kind === "like" ? 3 : 5
  s.put(wp, { views: cur.views + (kind === "view" ? 1 : 0), likes: cur.likes + (kind === "like" ? 1 : 0), replies: cur.replies + (kind === "reply" ? 1 : 0), score: cur.score + add, version: cur.version + 1 })
}
async function mentionNotify(s: Session, text: string, fromName: string, fromId: string, postId: string, what: string) {
  const seen = new Set<string>()
  for (const m of text.matchAll(/(?<![\w@])@([A-Za-z0-9_]{3,16})\b/g)) {
    const h = m[1].toLowerCase()
    if (seen.has(h) || h === fromName.toLowerCase()) continue
    seen.add(h)
    if (seen.size > 5) break
    const claim: any = await s.read(`usernames/${h}`)
    if (!claim || claim.ownerUserId === fromId || !(await s.read(`users/${claim.ownerUserId}`))) continue
    s.note(claim.ownerUserId, "mention", `${fromName} mentioned you in ${what}`, `p/${postId}`)
  }
}
async function ocSettleWeek(s: Session, wk: number, cfg: Cfg, now: number) {
  const rows = await s.list(`ocWeek/${wk}/u`, { limit: 300 })
  const q: { uid: string; score: number }[] = []
  for (const r of rows) {
    const u = String(r._key ?? "").split("/").pop() ?? ""
    if (!u || (r.score ?? 0) < cfg.ocMin) continue
    if (!(await s.read(`ocMembers/${u}`))) continue
    const ban: any = await s.read(`ocBanned/${u}`)
    if (ban && ban.on === 1) continue
    if (!activeVer(await s.read(`users/${u}`), now)) continue
    if ((await s.read(`flags/${u}`))?.suspended) continue
    q.push({ uid: u, score: r.score })
  }
  q.sort((a, b) => b.score - a.score)
  const top = q.slice(0, 80)
  const total = top.reduce((a, x) => a + x.score, 0)
  let paid = 0
  for (const x of top) {
    const share = Math.min(x.score / total, cfg.ocCapPct / 100)
    const amount = Math.floor((cfg.ocPool * share) / 10000) * 10000
    if (amount < 10000) continue
    paid += amount
    s.put(`ocPay/${x.uid}/w/${wk}`, { week: wk, amount, score: x.score, status: "held", releaseAt: now + 7 * 86400, version: 1 })
    s.note(x.uid, "reward", `Original Content Rewards: ${(amount / USD).toFixed(2)} USDC for last week. It unlocks in 7 days.`, "creators")
  }
  s.put(`ocDone/${wk}`, { at: now, n: top.length, total, paid })
  return { n: top.length, paid }
}
async function ocStats(s: Session, uid: string, me: any, cfg: Cfg) {
  const now = s.now
  const fl = await s.list(`followers/${uid}/list`, { limit: 150 })
  const fu = await Promise.all(fl.map((f) => s.read(`users/${String(f._key ?? "").split("/").pop()}`)))
  const followers = fu.filter((u) => activeVer(u, now)).length
  const wk = weekOf(now)
  const ws = await Promise.all(Array.from({ length: 13 }, (_, i) => s.read(`ocWeek/${wk - i}/u/${uid}`)))
  const views = ws.reduce((a, w) => a + (w?.views ?? 0), 0)
  const mine = await s.list("posts", { filter: { authorId: uid, createdAt: { $gte: now - 30 * 86400 } }, limit: 60 })
  const posts = mine.filter(ocOriginal).length
  const verified = activeVer(me, now)
  return { verified, followers, views, posts, week: ws[0]?.score ?? 0, weekViews: ws[0]?.views ?? 0, weekLikes: ws[0]?.likes ?? 0, weekReplies: ws[0]?.replies ?? 0,
    ok: verified && followers >= cfg.ocFollowers && views >= cfg.ocViews && posts >= cfg.ocPosts }
}

/** A confirmed deposit counts for the deposit missions. Missions pay XP only. */
async function depositMissions(s: Session, uid: string, amount: number) {
  if (amount >= 1 * USD) await bump(s, uid, "deposit")
  if (amount >= 5 * USD) await bump(s, uid, "deposit5")
}
async function bump(s: Session, uid: string, kind: string) {
  // On the mystery day the same action also counts for the mystery mission. Both land in one document, so they are written together.
  const kinds = kind === mysteryKind(dayOf(s.now)) ? [kind, "mystery"] : [kind]
  for (const p of ["d", "w"] as const) {
    let add = kinds.filter((k) => MISSIONS.some((m) => m.period === p && m.kind === k))
    // Weekly post and swap missions count one per day: only the day first adds.
    if (p === "w") {
      for (const k of ["post", "swap", "launch"]) {
        if (!add.includes(k)) continue
        const dd = await s.readFresh(`missions/${uid}/p/${periodKey("d", s.now)}`)
        if ((dd?.[k] ?? 0) > 1) add = add.filter((x) => x !== k)
      }
    }
    if (!add.length) continue
    const key = periodKey(p, s.now)
    const cur = (await s.readFresh(`missions/${uid}/p/${key}`)) ?? { post: 0, comment: 0, task: 0, checkin: 0, claimed: "" }
    const next: Record<string, unknown> = { ...cur }
    for (const k of add) next[k] = (cur[k] ?? 0) + 1
    s.put(`missions/${uid}/p/${key}`, next)
  }
  // The community challenge, when one is running for this kind of activity.
  const ch = await s.read("config/challenge")
  if (ch && ch.kind === kind && s.now < ch.endsAt && ch.cid) {
    const ck = `challengeContrib/${ch.cid}/by/${uid}`
    const cc = await s.readFresh(ck)
    const u = uid === s.uid ? null : await s.read(`users/${uid}`)
    s.put(ck, { name: cc?.name ?? u?.username ?? "member", count: (cc?.count ?? 0) + 1 })
  }
}

async function payOrder(s: Session, o: any, oid: string, rating = 0, review = "") {
  const fee = feeFor(o.price, s.cfg.taskFeeBps)
  await s.move(o.sellerId, "gig", o.price - fee, "available", `Gig: ${o.gigTitle}`, oid)
  if (fee > 0) { const pool = await loadPool(s); pool.revenue += fee; savePool(s, pool) }
  s.put(`orders/${oid}`, { ...o, status: "completed", rating, review, completedAt: s.now, version: o.version + 1 })
  const g = await s.read(`gigs/${o.gigId}`)
  if (g && rating > 0) s.put(`gigs/${o.gigId}`, { ...g, ratingSum: g.ratingSum + rating, ratingCount: g.ratingCount + 1, version: g.version + 1 })
  s.note(o.sellerId, "order", `Order completed: ${o.gigTitle}. ${((o.price - fee) / USD).toFixed(2)} USDC added.`, "gigs")
}

// How many of a token a person holds across their wallets (whole tokens).
const DEMO_MINT = "DemoTest1111111111111111111111111111111111"
async function holdOf(s: Session, me: any, mint: string): Promise<number> {
  if (mint === DEMO_MINT) return Number((await s.read(`demoHolds/${s.uid}`))?.amount ?? 0)
  const addrs = [...new Set([me?.address, (s.c as any)?.user?.address, s.cherry?.wallet, s.cherryWallet, s.uid].filter((a) => a && SOL_ADDR.test(String(a))).map(String))]
  let tot = 0
  for (let i = 0; i < addrs.length; i++) {
    const r = await helius(s, "getTokenAccountsByOwner", [addrs[i], { mint }, { encoding: "jsonParsed" }], `hold${i}${mint.slice(0, 6)}`).catch(() => null)
    tot += (r?.value ?? []).reduce((n: number, a: any) => n + Number(a.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0)
  }
  return tot
}

// A referral pays out once, when the referred user gets real work approved.
const JOIN_HOLD = 30 * 60
/** Gives back the spots of people who joined a task but did not submit within 30 minutes. The caller saves the task (once) with the returned filled count. */
async function releaseStale(s: Session, tid: string, t: any, skip = ""): Promise<{ t: any; n: number }> {
  if (!t || t.status !== "active" || t.filled <= (t.approved ?? 0) + (t.pending ?? 0)) return { t, n: 0 }
  const rows = await s.list(`submissions/${tid}/list`, { filter: { status: "joined" }, limit: 60 })
  const old = rows.filter((r) => r.workerId && r.workerId !== skip && s.now - (r.at ?? s.now) > JOIN_HOLD)
  for (const r of old) {
    s.put(`submissions/${tid}/list/${r.workerId}`, null)
    s.put(`works/${r.workerId}/list/${tid}`, null)
    s.note(r.workerId, "task", `Your spot on "${t.title}" was released after 30 minutes. You can join again if slots are left.`, "tasks")
  }
  return { t: { ...t, filled: Math.max(0, t.filled - old.length) }, n: old.length }
}
// ---- Monthly Creators board: engagement on original posts, new followers and qualified invites, scored once an hour.
const CB_SPLIT = [25, 18, 14, 11, 9, 7, 6, 4, 3, 3]
const monthOf = (t: number) => { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth() }
const monthStart = (m: number) => Date.UTC(Math.floor(m / 12), m % 12, 1) / 1000
// ---- Squads: 3-5 friends unlock a weekly USDC bonus when every member was active that week.
const SQ_MIN = 5, SQ_MAX = 5
const wkStart = (w: number) => (w * 7 - 3) * 86400
// Weekly checklist items a squad leader can pick from. need = how many times in the week.
const SQ_ITEMS: Record<string, { label: string; need: number; rw: string }> = {
  checkin: { label: "Daily check-in on 5 days", need: 5, rw: "sqRwCheckin" },
  task: { label: "Complete 1 task", need: 1, rw: "sqRwTask" },
  faucet: { label: "Activate the SKR faucet 3 times", need: 3, rw: "sqRwFaucet" },
  emos: { label: "Open 1 EMOS IOU pack", need: 1, rw: "sqRwEmos" },
  mission: { label: "Earn weekly mission points", need: 1, rw: "sqRwMission" },
}
const SQ_DEFAULT = ["checkin", "task", "mission"]
const sqGoals = (sq: any): string[] => { const a = String(sq?.goals ?? "").split(",").filter((x) => SQ_ITEMS[x]); return a.length >= 1 ? a : SQ_DEFAULT }
const sqRw = (cfg: Cfg, g: string) => ((cfg as any)[SQ_ITEMS[g].rw] ?? 0) as number
type SqMember = { u: string; n: string; at: number }
const sqMembers = (d: any): SqMember[] => { try { const a = JSON.parse(d?.members ?? "[]"); return Array.isArray(a) ? a : [] } catch { return [] } }
/** Count one weekly action for a member of a squad. Does nothing for people who are not in one. */
async function sqTick(s: Session, uid: string, kind: string) {
  if (!SQ_ITEMS[kind] || kind === "mission") return
  if (!(await s.read(`squadOf/${uid}`))) return
  const w = weekOf(s.now)
  const cur = (await s.read(`sqAct/${uid}/w/${w}`)) ?? { checkin: 0, task: 0, faucet: 0, emos: 0 }
  if ((cur[kind] ?? 0) >= SQ_ITEMS[kind].need) return
  s.put(`sqAct/${uid}/w/${w}`, { ...cur, [kind]: (cur[kind] ?? 0) + 1 })
}
async function sqView(s: Session, sq: any, uid: string, cfg: Cfg) {
  const cw = weekOf(s.now), lw = cw - 1, min = cfg.squadMinPts ?? 1
  const mem = sqMembers(sq)
  const goals = sqGoals(sq)
  const [boards, acts, lacts] = await Promise.all([
    Promise.all(mem.map((m) => s.read(`mboard/${m.u}`))),
    Promise.all(mem.map((m) => s.read(`sqAct/${m.u}/w/${cw}`))),
    Promise.all(mem.map((m) => s.read(`sqAct/${m.u}/w/${lw}`))),
  ])
  const wp = (b: any, w: number) => (b?.week === w ? b.pts : b?.pWeek === w ? b.pPts : 0) ?? 0
  const doneOf = (a: any, b: any, w: number) => { const o: Record<string, boolean> = {}; for (const g of goals) o[g] = g === "mission" ? wp(b, w) >= min : (a?.[g] ?? 0) >= SQ_ITEMS[g].need; return o }
  const members = mem.map((m, i) => { const items = doneOf(acts[i], boards[i], cw), li = doneOf(lacts[i], boards[i], lw); return { u: m.u, n: m.n, items, done: goals.filter((g) => items[g]).length, last: goals.every((g) => li[g]), ql: m.at < wkStart(lw + 1) } })
  const q = members.filter((m) => m.ql)
  const full = mem.length >= SQ_MAX
  const unlocked = full && q.length >= SQ_MIN && q.every((m) => m.last)
  const streak = sq.lastWeek === lw ? sq.streak : sq.lastWeek === lw - 1 ? sq.streak + 1 : 1
  const per = goals.reduce((a, g) => a + sqRw(cfg, g), 0) + Math.min(cfg.squadMax ?? 250000, (cfg.squadStep ?? 50000) * (streak - 1))
  const claimed = !!(await s.read(`squadClaim/${uid}/w/${lw}`))
  const mine = members.find((m) => m.u === uid)
  const allDone = members.filter((m) => m.done === goals.length).length
  return { id: String(sq._key ?? sq.id), name: sq.name, pic: sq.pic ?? "", owner: sq.owner, members, goals: goals.map((g) => ({ id: g, label: SQ_ITEMS[g].label, rw: sqRw(cfg, g) })), streak: sq.lastWeek === lw ? sq.streak : sq.lastWeek === cw - 0 ? sq.streak : (sq.lastWeek === lw - 1 ? sq.streak : 0), nextStreak: streak, per, unlocked, claimed, canClaim: unlocked && !claimed && !!mine?.ql, min: SQ_MIN, max: SQ_MAX, week: cw, full, allDone, daysLeft: Math.max(0, Math.ceil((wkStart(cw + 1) - s.now) / 86400)), items: Object.entries(SQ_ITEMS).map(([id, v]) => ({ id, label: v.label, rw: sqRw(cfg, id) })) }
}
/** A follower counts when they have posted something real: 10+ letters, not hidden or deleted, at least 48 hours old. */
async function cbRealFollower(s: Session, fid: string, monthFirst: Map<string, number>): Promise<boolean> {
  const cutoff = s.now - 48 * 3600
  const mf = monthFirst.get(fid)
  if (mf !== undefined && mf <= cutoff) return true
  const q = await s.read(`qualFollower/${fid}`)
  if (q?.ok) return true
  if (q && s.now - q.at < 6 * 3600) return false
  const mine = await s.list("posts", { filter: { authorId: fid }, limit: 20 })
  const ok = mine.some((p: any) => !p.deleted && !p.hidden && p.createdAt <= cutoff && String(p.text ?? "").replace(/[^\p{L}\p{N}]/gu, "").length >= 10)
  s.put(`qualFollower/${fid}`, { ok, at: s.now })
  return ok
}
async function cbCompute(s: Session, m: number, final: boolean, cfg: Cfg) {
  const from = monthStart(m), to = monthStart(m + 1)
  const PP = cfg.cbPostPts ?? 5, FP = cfg.cbFollowPts ?? 1, IP = cfg.cbInvitePts ?? 50, EPER = Math.max(1, cfg.cbEmosPer ?? 10), ECAP = cfg.cbEmosCap ?? 1e9, PDAY = Math.max(1, cfg.cbPostDay ?? 5)
  // EMOS points reset every month: only EMOS gained since the month began counts (baseline = holdings when the previous month closed).
  const baseDoc = await s.read(`emosBase/${m}`)
  let base: Record<string, number> = {}
  try { base = JSON.parse(baseDoc?.data ?? "{}") } catch { base = {} }
  const posts = await s.list("posts", { filter: { createdAt: { $gte: from } }, limit: 4000 })
  const by = new Map<string, { n: string; first: number; days: Map<number, number>; seen: Set<string> }>()
  for (const p of posts) {
    if (p.deleted || p.hidden || !p.authorId || p.authorId === ADMIN || p.createdAt >= to) continue
    const text = String(p.text ?? "").toLowerCase().replace(/\s+/g, " ").trim()
    if (text.replace(/[^\p{L}\p{N}]/gu, "").length < 10) continue
    const a = by.get(p.authorId) ?? { n: String(p.authorName ?? ""), first: p.createdAt, days: new Map<number, number>(), seen: new Set<string>() }
    a.first = Math.min(a.first, p.createdAt)
    if (a.seen.has(text)) continue
    a.seen.add(text)
    const d = Math.floor(p.createdAt / 86400)
    a.days.set(d, (a.days.get(d) ?? 0) + 1)
    by.set(p.authorId, a)
  }
  const firstPost = new Map<string, number>()
  for (const [u, v] of by.entries()) firstPost.set(u, v.first)
  const counted = (v: { days: Map<number, number> }) => [...v.days.values()].reduce((x, c) => x + Math.min(PDAY, c), 0)
  const cands = [...by.entries()].map(([u, v]) => ({ u, n: v.n, p: counted(v) })).sort((a, b) => b.p - a.p).slice(0, 60)
  const rows: { u: string; n: string; p: number; f: number; i: number; h: number; hg: number; pp: number; fp: number; ip: number; hp: number; v: number; s: number; a?: string }[] = []
  for (let k = 0; k < cands.length; k += 10) {
    const part = await Promise.all(cands.slice(k, k + 10).map(async (c) => {
      const [rf, eb, us] = await Promise.all([
        s.list(`referrals/${c.u}/list`, { filter: { at: { $gte: from } }, limit: 200 }),
        s.read(`emosBoard/${c.u}`),
        s.read(`users/${c.u}`),
      ])
      const f = 0
      // Qualified invites: joined in the month and completed a task, OR got verified, OR holds 1,000+ EMOS IOU.
      let i = 0, checks = 0
      for (const r of rf) {
        if (r.at >= to) continue
        let ok = !!r.qualified
        if (!ok && checks < 60) {
          checks++
          const [iu, ie] = await Promise.all([s.read(`users/${r._key}`), s.read(`emosBoard/${r._key}`)])
          const why = activeVer(iu, s.now) ? "got verified" : (ie?.total ?? 0) >= 1000 ? "holds EMOS IOU" : ""
          if (why) { await qualifyReferral(s, String(r._key), why); ok = true }
        }
        if (ok) i++
      }
      const h = Math.round(eb?.total ?? 0)
      const pp = c.p * PP, fp = 0, ip = i * IP, hg = Math.max(0, h - (base[c.u] ?? 0)), hp = Math.min(ECAP, Math.floor(hg / EPER))
      return { u: c.u, n: c.n, p: c.p, f, i, h, hg, pp, fp, ip, hp, v: activeVer(us, s.now) ? 1 : 0, s: pp + fp + ip + hp, a: String(us?.avatar ?? "") }
    }))
    rows.push(...part)
  }
  rows.sort((a, b) => b.s - a.s)
  const cur = await s.read(`cboard/${m}`)
  s.put(`cboard/${m}`, { m, at: s.now, final, pool: cfg.cbPool ?? 40 * USD, min: cfg.cbMin ?? 20, rows: JSON.stringify(rows.slice(0, 25).map((r, k) => (k < 20 ? r : { ...r, a: undefined }))), version: (cur?.version ?? 0) + 1 })
}
async function qualifyReferral(s: Session, workerId: string, why = "completed their first task") {
  const w = await s.read(`users/${workerId}`)
  if (!w?.refBy || w.refBy === workerId || s.cfg.refReward <= 0) return
  const key = `referrals/${w.refBy}/list/${workerId}`
  const r = await s.read(key)
  if (!r || r.qualified) return
  s.put(key, { ...r, qualified: true, reward: s.cfg.refReward })
  s.put(`accruals/${w.refBy}/list/referral_${workerId}`, { kind: "referral", amount: s.cfg.refReward, ref: workerId, at: s.now, claimed: false })
  await bump(s, w.refBy, "invite")
  s.note(w.refBy, "referral", `${w.username} ${why}. Referral reward earned.`, "earn")
}

function entryFrom(uid: string, d: any): { url: string; cap: string } | null {
  const path = typeof d.path === "string" ? d.path : "", url = typeof d.url === "string" ? d.url : ""
  if (!path && !url) return null
  if (!path.startsWith(`postImages/${uid}/files/`) || !/^https:\/\/[^\s]{8,580}$/.test(url)) fail("That image could not be used. Try another one.")
  return { url, cap: clean(d.caption, 120) }
}
async function doView(s: Session, me: any, uid: string, pid: string, pre?: { post?: any; prev?: any }): Promise<{ paid?: boolean } | null> {
  const now = s.now, cfg = s.cfg
  const post = pre?.post !== undefined ? pre.post : await s.read(`posts/${pid}`)
  if (!post) return null
  const own = post.authorId === uid
  if (!own) await ocCount(s, me, post, "view", pid)
  const key = `postViews/${pid}/by/${uid}`
  const prev = pre?.prev !== undefined ? pre.prev : await s.read(key)
  const recount = !prev || now - (prev.at ?? 0) >= 1800
  const canPay = !own && (!prev || prev.paid === false) && !postIssue(String(post.text ?? ""))
  let paid = prev ? prev.paid !== false : false
  if (canPay) {
    const pr = await s.read(`presence/${uid}`)
    const eligible = !!pr && pr.day === dayOf(now) && pr.secs >= VIEWER_SECS && String(pr.tabs).split(",").filter(Boolean).length >= VIEWER_TABS
    if (eligible && cfg.viewRate > 0) {
      const today = await s.list(`accruals/${post.authorId}/list`, { filter: { kind: "view", at: { $gte: dayOf(now) * 86400 } }, limit: Math.min(cfg.dailyViewCap, 1000) })
      const fromThis = today.filter((r) => String(r._key ?? "").endsWith(`_${uid}`)).length
      if (today.length < cfg.dailyViewCap && fromThis < MAX_VIEWS_PER_PAIR) {
        paid = true
        s.put(`accruals/${post.authorId}/list/view_${pid}_${uid}`, { kind: "view", amount: cfg.viewRate, ref: pid, at: now, claimed: false })
      }
    }
  }
  const newlyPaid = canPay && paid
  if (!recount && !newlyPaid) return { paid }
  s.put(key, { at: recount ? now : prev.at, paid })
  s.put(`posts/${pid}`, { ...post, views: post.views + (recount ? 1 : 0), eligibleViews: post.eligibleViews + (newlyPaid ? 1 : 0), version: post.version + 1 })
  return { paid }
}
async function run(type: string, d: Record<string, any>, s: Session, me: any, isAdmin: boolean): Promise<Record<string, unknown>> {
  const { uid, now, cfg } = s
  switch (type) {
    case "register": {
      if (me) return { message: `Welcome back, ${me.username}!`, restored: true }
      if (!cfg.signups) fail("Sign-ups are paused.")
      const username = clean(d.username, 16).toLowerCase()
      if (!USERNAME.test(username)) fail("Usernames are 3-16 characters: letters, numbers and underscores.")
      const claim0 = await s.read(`usernames/${username}`)
      if (claim0 && claim0.ownerUserId !== uid && (await s.read(`users/${claim0.ownerUserId}`))) fail("That username is taken.")
      const address = clean(d.address, 44)
      const ref = clean(d.ref, 80)
      let refBy = ""
      if (ref && ref !== uid) {
        const rp = await s.read(`users/${ref}`)
        if (rp) { refBy = ref; s.put(`referrals/${ref}/list/${uid}`, { name: username, at: now, qualified: false, reward: 0 }) }
      }
      const avatar0 = d.avatar === undefined || d.avatar === "" ? "#2FE6A6" : AVATAR.test(String(d.avatar)) ? String(d.avatar) : fail("That profile picture could not be used. Try another image.")
      s.put(`board/${uid}`, { username, avatar: avatar0, earned: 0, tasks: 0, wEarned: 0, wk: weekOf(now) })
      s.put(`usernames/${username}`, { ownerUserId: uid, createdAt: now })
      const tz0 = clean(d.tz, 40)
      const pick = String(d.country ?? "").toUpperCase()
      const country0 = /^[A-Z]{2}$/.test(pick) ? pick : (TZC[tz0] ?? "")
      if (/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(tz0)) s.put(`geo/${uid}`, { tz: tz0, at: now })
      s.put(`users/${uid}`, { username, avatar: avatar0, country: country0, bio: "", verified: false, xp: 0, level: 1, rep: 0, followers: 0, following: 0, posts: 0, joinedAt: now, lastPostAt: 0, address: SOL_ADDR.test(address) ? address : "", refBy, version: 1 })
      await grantBonus(s, uid, cfg)
      return { message: `Welcome, ${username}!` }
    }
    case "profileCheck": {
      if (me) return { exists: true, username: me.username }
      const mine = await s.list("usernames", { filter: { ownerUserId: uid }, limit: 1 })
      return { exists: false, claimed: mine[0]?._key ?? "" }
    }
    case "cherryLink": {
      const c = s.cherry!
      if (!me) {
        if (!cfg.signups) fail("Sign-ups are paused.")
        let base = c.name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12)
        if (base.length < 3) base = "cherry"
        let username = base
        for (let i = 0; i < 8 && (await s.read(`usernames/${username}`)); i++) username = `${base}${Math.random().toString(36).slice(2, 6)}`.slice(0, 16)
        if (await s.read(`usernames/${username}`)) fail("Could not pick a username. Try again.")
        s.put(`board/${uid}`, { username, avatar: "#2FE6A6", earned: 0, tasks: 0, wEarned: 0, wk: weekOf(now) })
        s.put(`usernames/${username}`, { ownerUserId: uid, createdAt: now })
        s.put(`users/${uid}`, { username, avatar: "#2FE6A6", bio: "", verified: false, xp: 0, level: 1, rep: 0, followers: 0, following: 0, posts: 0, joinedAt: now, lastPostAt: 0, address: SOL_ADDR.test(c.wallet) ? c.wallet : "", refBy: "", version: 1 })
      }
      if (!me) await grantBonus(s, uid, cfg)
      s.put(`cherryAccounts/${c.accountId}`, { uid, wallet: c.wallet, updatedAt: now })
      s.put(`guestLinks/${s.guest}`, { uid, wallet: c.wallet, accountId: c.accountId, linkedAt: now })
      return { uid, wallet: c.wallet, name: c.name, message: me ? "" : "Welcome to SoEarn!" }
    }
    case "me": {
      const w = await s.wallet(uid)
      const before = JSON.stringify(w)
      // An older wallet still needs its deposited/earned split saved once, so the app shows the right numbers.
      const storedW: any = await s.read(`wallets/${uid}`)
      const unsaved = !!storedW && storedW.locked === undefined
      await s.release(uid)
      if (JSON.stringify(w) === before && !unsaved) s.ops = []
      // Verified members get their EMOS IOU grant as soon as the app syncs after verification (no need to open the EMOS page); a pending correction applies here too.
      const adjPending: any = await s.read(`emosAdj/${uid}`)
      const vNow = activeVer(me, now) && !isAdmin
      if (adjPending || vNow) {
        const e = await emosGet(s, uid)
        const a = adjPending ? await emosApplyAdj(s, uid, e) : 0
        const g = vNow ? await emosGrant(s, uid, e, me, now) : 0
        if (a || g) emosSave(s, uid, e, me)
      }
      const checkin = await s.read(`checkins/${uid}`)
      const flag = await s.read(`flags/${uid}`)
      return { cfg, admin: isAdmin, wallet: { ...w }, checkin, suspended: !!flag?.suspended }
    }
    case "updateProfile": {
      const bio = clean(d.bio, 160)
      const avatar = AVATAR.test(String(d.avatar ?? "")) ? String(d.avatar) : me.avatar
      const address = clean(d.address, 44)
      if (address && !SOL_ADDR.test(address)) fail("That is not a valid Solana address.")
      let cover: string = me.cover ?? ""
      if (d.removeCover) cover = ""
      else if (d.cover) {
        const url = String(d.cover), path = String(d.coverPath ?? "")
        if (!path.startsWith(`postImages/${uid}/files/`) || !/^https:\/\/[^\s]{8,580}$/.test(url)) fail("That cover photo could not be used. Try another one.")
        cover = url
      }
      const country: string = me.country ?? "" // fixed at sign-up; not editable afterwards
      s.put(`users/${uid}`, { ...me, bio, avatar, address, cover, country, version: me.version + 1 })
      return { message: "Profile saved." }
    }
    case "seenTz": {
      const tz = clean(d.tz, 40)
      if (!/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(tz)) return { ok: true }
      const g = await s.read(`geo/${uid}`)
      if (g?.tz !== tz) s.put(`geo/${uid}`, { tz, at: now })
      const me2 = await s.read(`users/${uid}`)
      if (me2 && !me2.country && TZC[tz]) s.put(`users/${uid}`, { ...me2, country: TZC[tz], version: me2.version + 1 })
      return { ok: true }
    }
    case "adminSetCountry": {
      if (!isAdmin) fail("Admins only.")
      const t = clean(d.userId, 64), c = String(d.country ?? "").toUpperCase()
      if (!/^[A-Z]{2}$/.test(c) && c !== "") fail("Use a 2-letter country code.")
      const u0 = await s.read(`users/${t}`)
      if (!u0) fail("User not found.")
      s.put(`users/${t}`, { ...u0, country: c, version: u0.version + 1 })
      return { ok: true }
    }
    case "adminNames": {
      if (!isAdmin) fail("Admins only.")
      const ids = (Array.isArray(d.ids) ? d.ids : []).map((x: unknown) => clean(x, 64)).filter(Boolean).slice(0, 80)
      const names: Record<string, string> = {}
      for (const id of ids) { const u = await s.read(`users/${id}`); if (u?.username) names[id] = String(u.username) }
      return { names }
    }
    case "adminGeo": {
      if (!isAdmin) fail("Admins only.")
      const us = await s.listAll("users", 12)
      const gs = await s.listAll("geo", 12)
      const tzs: Record<string, string> = {}
      for (const g of gs) tzs[String(g._key)] = String(g.tz ?? "")
      return { ids: us.map((r) => String(r._key)), country: us.map((r) => String(r.country ?? "")), tz: us.map((r) => tzs[String(r._key)] ?? "") }
    }
    case "deposit": {
      if (!cfg.deposits || !cfg.treasury) fail("Deposits are not open yet.")
      const sig = clean(d.sig, 100)
      if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sig)) fail("That is not a valid transaction signature.")
      const key = sig.slice(0, 60)
      if (await s.read(`deposits/${key}`)) fail("That deposit was already credited.")
      let seenMark: any = null
      try { seenMark = await s.read(`depositSeen/${key}`) } catch { seenMark = null }
      if (seenMark) fail("That deposit was already handled.")
      let tx: any
      try {
        const res = await ctx.services.invoke("HELIUS_RPC_CALL", { method: "getTransaction", params: [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }, { idempotencyKey: `soearn-tx:${sig}:${Math.floor(now / 5)}` })
        tx = res?.result ?? res?.data?.result ?? res?.body?.result ?? (res?.meta ? res : null)
      } catch { fail("Could not reach Solana right now. Try again in a minute.") }
      if (!tx) fail("Solana has not confirmed that transaction yet. Wait a moment and try again.")
      if (tx.meta?.err) fail("That transaction failed on Solana, so nothing was credited.")
      if (!tx.blockTime || now - tx.blockTime > 86400 || tx.blockTime > now + 300) fail("That transaction is too old. Deposits must be checked within 24 hours.")
      const memo = `soearn:${uid}`
      const ixs: any[] = tx.transaction?.message?.instructions ?? []
      const hasMemo = ixs.some((i) => (i.program === "spl-memo" || i.programId === "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr") && i.parsed === memo)
      const usdcOf = (arr: any[], owner: string) => arr.filter((b) => b.owner === owner && b.mint === USDC_MINT).reduce((n, b) => n + Number(b.uiTokenAmount?.amount ?? 0), 0)
      const sentBy = (owner: string) => usdcOf(tx.meta?.preTokenBalances ?? [], owner) - usdcOf(tx.meta?.postTokenBalances ?? [], owner)
      const fromCherry = !!s.cherryWallet && sentBy(s.cherryWallet) > 0
      if (!hasMemo && !fromCherry) fail("That transaction was not made from your SoEarn account.")
      // Early deposits (December 11) went to the wallet that now pays USDC withdrawals: an admin can credit those with owner "payout".
      const rcv = d.owner === "payout" ? "8MdVyqVW3B71EGYMT3DCThLdBDRniirssKGtWJhNUZ4k" : cfg.treasury
      const bal = (arr: any[]) => arr.filter((b) => b.owner === rcv && b.mint === USDC_MINT).reduce((n, b) => n + Number(b.uiTokenAmount?.amount ?? 0), 0)
      const amount = bal(tx.meta?.postTokenBalances ?? []) - bal(tx.meta?.preTokenBalances ?? [])
      if (!(amount > 0)) fail("No USDC reached the SoEarn treasury in that transaction.")
      if (amount < cfg.minDeposit) fail(`The minimum deposit is ${cfg.minDeposit / USD} USDC.`)
      if (amount > 1000 * USD) fail("That deposit is above the per-transaction limit. Contact support.")
      // A wallet already registered to one account can only fund that account.
      for (const b of tx.meta?.preTokenBalances ?? []) {
        if (b?.mint !== USDC_MINT || !b?.owner || b.owner === cfg.treasury || sentBy(b.owner) <= 0) continue
        let reg: any = null
        try { reg = await s.read(`depositWallets/${b.owner}`) } catch { reg = null }
        if (reg?.userId && String(reg.userId) !== uid) fail("That wallet is linked to a different SoEarn account, so this deposit cannot be credited here.")
      }
      // This session may not be able to read a dismissed or reversed deposit record, so also check the account's own wallet history.
      if ((await s.list(`ledger/${uid}/items`, { filter: { ref: sig }, limit: 1 })).length > 0) fail("That deposit was already handled.")
      await s.move(uid, "deposit", amount, "available", "USDC deposit", sig)
      s.put(`deposits/${key}`, { userId: uid, sig, amount, at: now })
      s.put(`depositSeen/${key}`, { at: now })
      await depositMissions(s, uid, amount)
      return { message: `${(amount / USD).toFixed(2)} USDC added to your balance.` }
    }
    case "depositQuote": {
      if (!cfg.deposits || !cfg.treasury) fail("Deposits are not open yet.")
      let info = await s.read(`depositInfo/${uid}`)
      if (!info?.tag) {
        let tag = 100 + (parseInt((await sha40(uid)).slice(0, 6), 16) % 9800)
        for (let i = 0; i < 80 && (await s.read(`depositTags/${tag}`)); i++) tag = tag >= 9899 ? 100 : tag + 1
        if (await s.read(`depositTags/${tag}`)) fail("Could not reserve your deposit code. Try again.")
        info = { tag, wallets: "", at: now }
        s.put(`depositTags/${tag}`, { userId: uid, at: now })
        s.put(`depositInfo/${uid}`, info)
      }
      const whole = num(d.amount, Math.ceil(cfg.minDeposit / USD), 1000, "Amount")
      return { tag: info.tag, exact: whole * USD + info.tag, treasury: cfg.treasury, wallets: String(info.wallets || "").split(",").filter(Boolean) }
    }
    case "syncDeposits": {
      if (!cfg.deposits || !cfg.treasury) return { credited: 0 }
      const ata = String(d.ata ?? "")
      if (!SOL_ADDR.test(ata)) fail("Bad deposit account.")
      const sigs: any[] = (await helius(s, "getSignaturesForAddress", [ata, { limit: 300 }], ata)) ?? []
      if (!Array.isArray(sigs)) fail(`Signatures shape: ${JSON.stringify(sigs).slice(0, 250)}`)
      const soft = async (path: string) => { try { return await s.read(path) } catch { return null } }
      const infos = new Map<string, any>()
      let credited = 0, mine = 0, handled = 0
      for (const row of sigs) {
        if (row?.err || !row?.signature) continue
        if (row.blockTime && now - row.blockTime > 14 * 86400) continue
        const key = String(row.signature).slice(0, 60)
        if (await soft(`depositSeen/${key}`)) continue // handled before (credited, reversed or dismissed): every session can read this marker
        let seen: any
        try { seen = await s.read(`deposits/${key}`) } catch { seen = { userId: "other" } }
        if (seen && seen.userId !== "unmatched") continue
        if (handled++ >= 30) break
        const tx = await helius(s, "getTransaction", [row.signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }], row.signature)
        if (!tx || tx.meta?.err) continue
        const net = new Map<string, number>()
        for (const [arr, sign] of [[tx.meta?.postTokenBalances ?? [], 1], [tx.meta?.preTokenBalances ?? [], -1]] as [any[], number][])
          for (const b of arr) if (b?.mint === USDC_MINT && b?.owner) net.set(b.owner, (net.get(b.owner) ?? 0) + sign * Number(b.uiTokenAmount?.amount ?? 0))
        const amount = net.get(cfg.treasury) ?? 0
        const senders = [...net.entries()].filter(([o, v]) => o !== cfg.treasury && v < 0).map(([o]) => o)
        let target = ""
        if (amount >= cfg.minDeposit && amount <= 1000 * USD) {
          const memoIx = (tx.transaction?.message?.instructions ?? []).find((i: any) => (i.program === "spl-memo" || i.programId === "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr") && typeof i.parsed === "string" && i.parsed.startsWith("soearn:"))
          if (memoIx) { const mu = String(memoIx.parsed).slice(7); if (/^[A-Za-z0-9_-]{8,64}$/.test(mu) && (await s.read(`users/${mu}`))) target = mu }
          if (!target) for (const w of senders) { const reg = await soft(`depositWallets/${w}`); if (reg?.userId) { target = String(reg.userId); break } }
          // Wallet sign-in accounts use their wallet address as the user id, so a deposit from that wallet is theirs.
          if (!target) for (const w of senders) { if (/^[A-Za-z0-9_-]{8,64}$/.test(w) && (await s.read(`users/${w}`))) { target = w; break } }
          // A sender wallet linked to a Cherry sign-in belongs to that account.
          if (!target) for (const w of senders) { let gl: any[] = []; try { gl = await s.list("guestLinks", { filter: { wallet: w }, limit: 1 }) } catch { /* not readable here */ } const gu = gl[0]?.uid ? String(gl[0].uid) : ""; if (gu && (await s.read(`users/${gu}`))) { target = gu; break } }
          // The caller's own verified wallets (Cherry sign-in) claim their own deposits.
          if (!target) { const mineW = [s.cherryWallet, s.cherry?.wallet].filter(Boolean).map(String); if (senders.some((w) => mineW.includes(w))) target = uid }
          if (!target) { const tg = await soft(`depositTags/${amount % 10000}`); if (tg?.userId) target = String(tg.userId) }
        }
        // A sender wallet registered to an account always funds that account, whatever the memo or sign-in says.
        if (target) for (const w of senders) { const reg = await soft(`depositWallets/${w}`); if (reg?.userId && String(reg.userId) !== target) { target = String(reg.userId); break } }
        if (!target) { const u = amount >= cfg.minDeposit ? "unmatched" : "dust"; if (!seen || seen.userId !== u) s.put(`deposits/${key}`, { userId: u, sig: row.signature, amount: Math.max(0, amount), from: senders[0] ?? "", at: now }); continue }
        // A session that cannot read a deposit record sees it as new, so also check the account's own ledger: a transaction already credited (or reversed by an admin) is never credited again.
        let dup = false
        try { dup = (await s.list(`ledger/${target}/items`, { filter: { ref: row.signature }, limit: 1 })).length > 0 } catch { dup = !isAdmin }
        if (dup) continue
        try { await s.move(target, "deposit", amount, "available", "USDC deposit", row.signature) } catch { continue } // someone else's wallet that this session cannot open: their own sync (or an admin) credits it
        s.put(`deposits/${key}`, { userId: target, sig: row.signature, amount, at: now })
        s.put(`depositSeen/${key}`, { at: now })
        s.note(target, "deposit", `${(amount / USD).toFixed(2)} USDC was added to your balance.`)
        credited++
        if (target === uid) mine += amount
        try { await depositMissions(s, target, amount) } catch { /* the deposit is credited; the mission is best effort */ }
        if (senders.length === 1) {
          const w = senders[0]
          if (!(await soft(`depositWallets/${w}`))) {
            const info = infos.get(target) ?? (await soft(`depositInfo/${target}`))
            if (info) {
              const list = String(info.wallets || "").split(",").filter(Boolean)
              if (list.length < 5 && !list.includes(w)) { list.push(w); infos.set(target, { ...info, wallets: list.join(",") }); s.put(`depositWallets/${w}`, { userId: target, at: now }) }
            }
          }
        }
      }
      for (const [u, info] of infos) s.put(`depositInfo/${u}`, { tag: info.tag, wallets: info.wallets, at: info.at ?? now })
      return { credited, message: mine > 0 ? `${(mine / USD).toFixed(2)} USDC added to your balance.` : "" }
    }
    case "unlockPost": {
      const pid = clean(d.postId, 80), post = await s.read(`posts/${pid}`)
      if (!post?.gateMint) fail("That post is not locked.")
      const locked = await s.read(`postLocked/${pid}`)
      if (!locked) fail("That post could not be opened.")
      if (post.authorId !== uid) {
        // Once unlocked it stays unlocked for that user, even if they later sell the token.
        const had = await s.read(`unlocks/${uid}/list/${pid}`)
        if (!had) {
          const bal = await holdOf(s, me, post.gateMint)
          if (bal < (post.gateMin ?? 1)) fail(`Hold at least ${post.gateMin ?? 1} $${post.gateSymbol} to read this. You hold ${bal}.`)
          s.put(`unlocks/${uid}/list/${pid}`, { at: s.now })
        }
      }
      return { text: String(locked.text) }
    }
    case "holderStatus": {
      const mint = clean(d.mint, 44)
      if (!SOL_ADDR.test(mint)) fail("Bad token.")
      return { hold: await holdOf(s, me, mint) }
    }
    case "tokenHolders": {
      const mint = clean(d.mint, 44)
      if (!SOL_ADDR.test(mint)) fail("Bad token.")
      const big = await helius(s, "getTokenLargestAccounts", [mint], `big${mint.slice(0, 8)}`).catch(() => null)
      const accts: any[] = (big?.value ?? []).slice(0, 20)
      if (!accts.length) return { holders: [] }
      const info = await helius(s, "getMultipleAccounts", [accts.map((a) => a.address), { encoding: "jsonParsed" }], `ma${mint.slice(0, 8)}`).catch(() => null)
      const out: { name: string; amount: number }[] = []
      for (let i = 0; i < accts.length && out.length < 10; i++) {
        const owner = info?.value?.[i]?.data?.parsed?.info?.owner
        if (!owner || !SOL_ADDR.test(String(owner))) continue
        const us = await s.list("users", { filter: { address: owner }, limit: 1 })
        if (us[0]?.username) out.push({ name: String(us[0].username), amount: Number(accts[i].uiAmount ?? 0) })
      }
      return { holders: out }
    }
    case "adminDemoToken": {
      if (!isAdmin) fail("Admins only.")
      s.put(`launches/${DEMO_MINT}`, { mint: DEMO_MINT, pool: DEMO_MINT, uid, creator: uid, postId: "demo", name: "TEST token (ignore)", symbol: "TEST", image: "https://soearn.emostically.com/icon-512.png", at: now })
      return { message: "Demo token TEST created. It is offchain." }
    }
    case "adminDemoHold": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 64)
      if (!(await s.read(`users/${to}`))) fail("No such user.")
      const cur = await s.read(`demoHolds/${to}`)
      s.put(`demoHolds/${to}`, { amount: Math.max(0, Math.floor(Number(d.amount) || 0)), version: (cur?.version ?? 0) + 1 })
      return { message: "Demo balance set." }
    }
    case "adminDemoRemove": {
      if (!isAdmin) fail("Admins only.")
      s.put(`launches/${DEMO_MINT}`, null)
      for (const r of await s.list("demoHolds", { limit: 200 })) s.put(`demoHolds/${r._key}`, null)
      for (const p of await s.list("posts", { filter: { gateMint: DEMO_MINT }, limit: 50 })) { s.put(`posts/${p._key}`, null); s.put(`postLocked/${p._key}`, null) }
      for (const r of await s.list("rooms", { filter: { gateMint: DEMO_MINT }, limit: 50 })) { const { _key, ...rest } = r; s.put(`rooms/${_key}`, { ...rest, status: "ended", version: (rest.version ?? 0) + 1 }) }
      return { message: "Demo token and its test data removed." }
    }
    case "adminReverseDeposit": {
      if (!isAdmin) fail("Admins only.")
      const key = clean(d.key, 60), dep = await s.read(`deposits/${key}`)
      if (!dep?.userId || dep.userId === "unmatched" || dep.userId === "dust") fail("That is not a credited deposit.")
      const amt = Math.floor(Number(dep.amount) || 0)
      await s.move(String(dep.userId), "deposit_fix", -amt, "available", "Deposit reversed by admin", String(dep.sig ?? ""))
      s.put(`deposits/${key}`, { userId: "dust", sig: String(dep.sig ?? key), amount: amt, from: String(dep.from ?? ""), at: Number(dep.at) || now })
      s.put(`depositSeen/${key}`, { at: now })
      s.audit("reverseDeposit", `${dep.userId} ${amt} ${key}`)
      return { message: `Reversed ${(amt / USD).toFixed(2)} USDC.` }
    }
    case "statsRefresh": {
      // Public community counters. Totals only, no names; recomputed at most every 10 minutes.
      const st = await s.read("stats/global")
      if (st && now - Number(st.at ?? 0) < 600) return { message: "Fresh." }
      const rows = await s.list("users", { limit: 5000 })
      const day = 86400
      const days: number[] = Array(14).fill(0)
      let members = 0, verified = 0
      for (const r of rows) {
        if (r._key === ADMIN) continue
        members++
        if (r.verified) verified++
        const j = Number(r.joinedAt) || 0
        const age = Math.floor((now - j) / day)
        if (j > 0 && age >= 0 && age < 14) days[age]++
      }
      s.put("stats/global", { users: members, verified, d1: days[0], d7: days.slice(0, 7).reduce((n, x) => n + x, 0), days: days.join(","), at: now })
      return { message: "Updated." }
    }
    case "duelCreate": {
      const stake = num(d.stake, USD, 25 * USD, "Stake (1 to 25 USDC)")
      const topic = clean(d.topic, 120)
      const oppName = clean(d.opponent, 16).toLowerCase()
      let targetId = "", targetName = ""
      if (oppName) {
        const claim = await s.read(`usernames/${oppName}`)
        const tu = claim?.ownerUserId ? await s.read(`users/${claim.ownerUserId}`) : null
        if (!tu) fail("No creator with that username.")
        if (String(claim.ownerUserId) === uid) fail("You cannot challenge yourself.")
        targetId = String(claim.ownerUserId); targetName = String(tu.username)
      }
      await s.release(uid)
      const w = await s.wallet(uid)
      if (stake > w.available) fail(`Not enough balance. You have ${(w.available / USD).toFixed(2)} USDC.`)
      const id = s.id("d")
      await s.move(uid, "duel_stake", -stake, "available", "Duel stake", id)
      const en = entryFrom(uid, d)
      s.put(`duels/${id}`, { creatorId: uid, creatorName: me.username, topic, stake, targetId, targetName, challengerId: "", challengerName: "", status: "open", openUntil: now + 86400, endsAt: 0, createdAt: now, winnerId: "", a: 0, b: 0, votes: 0, fee: 0, ...(en ? { imgA: en.url, capA: en.cap } : {}) })
      if (targetId) s.note(targetId, "duel", `${me.username} challenged you to a duel for ${(stake / USD).toFixed(2)} USDC each.`, "duels")
      await bump(s, uid, "duelplay")
      return { duelId: id, message: "Challenge posted. Your stake is held until the duel ends." }
    }
    case "duelAccept": {
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du || du.status !== "open") fail("This challenge is no longer open.")
      if (now > du.openUntil) fail("This challenge has expired.")
      if (du.creatorId === uid) fail("You cannot accept your own challenge.")
      if (du.targetId && du.targetId !== uid) fail("This challenge is for another creator.")
      await s.release(uid)
      const w = await s.wallet(uid)
      if (du.stake > w.available) fail(`Not enough balance. You need ${(du.stake / USD).toFixed(2)} USDC to match the stake.`)
      await s.move(uid, "duel_stake", -du.stake, "available", "Duel stake", id)
      const en = entryFrom(uid, d)
      s.put(`duels/${id}`, { ...du, challengerId: uid, challengerName: me.username, status: "live", endsAt: now + 2 * 86400, ...(en ? { imgB: en.url, capB: en.cap } : {}) })
      s.note(du.creatorId, "duel", `${me.username} accepted your duel. Voting is open for 48 hours.`, "duels")
      await bump(s, uid, "duelplay")
      return { message: "Duel accepted. Voting is open for 48 hours." }
    }
    case "adminDuelExtend": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du || du.status !== "live") fail("Only a live duel can be extended.")
      s.put(`duels/${id}`, { ...du, endsAt: Number(d.endsAt) || du.endsAt })
      return { message: "Extended." }
    }
    case "duelEntry": {
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du || (du.status !== "open" && du.status !== "live")) fail("This duel is not open.")
      const side = uid === du.creatorId ? "A" : uid === du.challengerId ? "B" : fail("Only the two creators can upload an entry.")
      if (du[`img${side}`]) fail("You already uploaded your entry. It cannot be changed.")
      const en = entryFrom(uid, d)
      if (!en) fail("Pick a picture first.")
      s.put(`duels/${id}`, { ...du, [`img${side}`]: en!.url, [`cap${side}`]: en!.cap })
      return { message: "Entry saved." }
    }
    case "duelCancel": {
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du || du.status !== "open") fail("Only an open challenge can be cancelled.")
      if (du.creatorId !== uid && !isAdmin) fail("Only the creator can cancel.")
      if ((await s.read(`duelSettled/${id}`))) fail("Already settled.")
      s.put(`duelSettled/${id}`, { at: now })
      await s.move(du.creatorId, "duel_refund", du.stake, "available", "Duel cancelled: refunded", id)
      s.put(`duels/${id}`, { ...du, status: "cancelled" })
      return { message: "Cancelled. Your stake is back in your balance." }
    }
    case "adminDuelDelete": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du) fail("Duel not found.")
      if (du.status !== "cancelled") fail("Only a cancelled duel can be deleted.")
      s.put(`duels/${id}`, null)
      return { message: "Deleted." }
    }
    case "adminDuelVoid": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du || (du.status !== "open" && du.status !== "live")) fail("Only an open or live duel can be removed.")
      if ((await s.read(`duelSettled/${id}`))) fail("Already settled.")
      s.put(`duelSettled/${id}`, { at: now })
      await s.move(du.creatorId, "duel_refund", du.stake, "available", "Duel removed: refunded", id)
      if (du.status === "live" && du.challengerId) await s.move(du.challengerId, "duel_refund", du.stake, "available", "Duel removed: refunded", id)
      s.put(`duels/${id}`, { ...du, status: "cancelled" })
      return { message: "Duel removed and stakes refunded." }
    }
    case "duelVote": {
      if (isAdmin) fail("Admins cannot vote in duels.")
      const id = clean(d.id, 80)
      const side = d.side === "a" ? "a" : d.side === "b" ? "b" : fail("Pick a side.")
      const du = await s.read(`duels/${id}`)
      if (!du || du.status !== "live" || now >= du.endsAt) fail("Voting is not open for this duel.")
      if (uid === du.creatorId || uid === du.challengerId) fail("Creators cannot vote in their own duel.")
      if (await s.read(`duelVotes/${id}/by/${uid}`)) fail("You already voted in this duel.")
      const eb: any = await s.read(`emos/${uid}`)
      const held = (Number(eb?.bal) || 0) + (Number(eb?.staked) || 0)
      const mult = [[1000000, 10], [500000, 8], [250000, 6], [100000, 5], [50000, 4], [10000, 3], [1000, 2], [100, 1.5]].find(([n]) => held >= n)?.[1] ?? 1
      const w = Math.floor(Math.max(1, Math.sqrt(Math.max(0, Number(me.xp) || 0))) * 100 * mult)
      s.put(`duelVotes/${id}/by/${uid}`, { side, w, at: now })
      await bump(s, uid, "duelvote")
      const prev = await s.list(`duelVotes/${id}/by`, { limit: 5000 })
      let ta = side === "a" ? w : 0, tb = side === "b" ? w : 0, tn = 1
      for (const v of prev) { if (v._key === uid) continue; tn++; if (v.side === "a") ta += Number(v.w) || 0; else if (v.side === "b") tb += Number(v.w) || 0 }
      s.put(`duels/${id}`, { ...du, a: ta, b: tb, votes: tn })
      return { message: "Vote counted." }
    }
    case "duelSettle": {
      const id = clean(d.id, 80), du = await s.read(`duels/${id}`)
      if (!du) fail("Duel not found.")
      if (du.status !== "open" && du.status !== "live") return { message: "Already settled." }
      if (du.status === "open" ? now <= du.openUntil : now < du.endsAt) return { message: "Not finished yet." }
      if (await s.read(`duelSettled/${id}`)) return { message: "Already settled." }
      s.put(`duelSettled/${id}`, { at: now }) // created once; a second settle in the same moment is refused
      if (du.status === "open") {
        await s.move(du.creatorId, "duel_refund", du.stake, "available", "Duel not accepted: refunded", id)
        s.put(`duels/${id}`, { ...du, status: "expired" })
        s.note(du.creatorId, "duel", "Nobody accepted your challenge. Your stake was refunded.", "duels")
        return { message: "Expired and refunded." }
      }
      const votes = await s.list(`duelVotes/${id}/by`, { limit: 5000 })
      let a = 0, b = 0
      for (const v of votes) { if (v.side === "a") a += Number(v.w) || 0; else if (v.side === "b") b += Number(v.w) || 0 }
      const pot = du.stake * 2
      if (a === b) {
        await s.move(du.creatorId, "duel_refund", du.stake, "available", "Duel tied: refunded", id)
        await s.move(du.challengerId, "duel_refund", du.stake, "available", "Duel tied: refunded", id)
        s.put(`duels/${id}`, { ...du, status: "tie", a, b, votes: votes.length })
        s.note(du.creatorId, "duel", "Your duel ended in a tie. Both stakes were refunded.", "duels")
        s.note(du.challengerId, "duel", "Your duel ended in a tie. Both stakes were refunded.", "duels")
        return { message: "Tie. Both stakes refunded." }
      }
      const fee = feeFor(pot, 1000)
      const winnerId = a > b ? du.creatorId : du.challengerId
      const loserId = a > b ? du.challengerId : du.creatorId
      await s.move(winnerId, "duel_win", pot - fee, "available", "Duel won", id)
      const pool = await loadPool(s)
      pool.revenue += fee
      savePool(s, pool)
      s.put(`duels/${id}`, { ...du, status: "done", winnerId, a, b, votes: votes.length, fee })
      s.note(winnerId, "duel", `You won the duel and ${((pot - fee) / USD).toFixed(2)} USDC was added to your balance.`, "duels")
      s.note(loserId, "duel", "You lost the duel. Better luck next time.", "duels")
      return { message: "Duel settled." }
    }
    case "adminSeenBackfill": {
      if (!isAdmin) fail("Admins only.")
      const rows = await s.list("deposits", { limit: 1000 })
      let n = 0
      for (const r of rows) { if (r.userId && r.userId !== "unmatched") { s.put(`depositSeen/${r._key}`, { at: now }); n++ } }
      return { message: `Marked ${n} deposits as handled.` }
    }
    case "adminClearUnmatched": {
      if (!isAdmin) fail("Admins only.")
      const rows = await s.list("deposits", { filter: { userId: "unmatched" }, limit: 100 })
      for (const r of rows) s.put(`depositSeen/${r._key}`, { at: now })
      for (const r of rows) s.put(`deposits/${r._key}`, { userId: "dust", sig: String(r.sig ?? r._key), amount: Math.floor(Number(r.amount) || 0), from: String(r.from ?? ""), at: Number(r.at) || now })
      s.audit("clearUnmatched", String(rows.length))
      return { cleared: rows.length, message: `Cleared ${rows.length} unmatched deposits.` }
    }
    case "adminGrantXp": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 64), xp = Math.floor(Number(d.xp))
      if (!(xp > 0) || xp > 10000) fail("XP must be between 1 and 10000.")
      if (!(await s.read(`users/${to}`))) fail("No such user.")
      await giveXpTo(s, to, xp)
      s.note(to, "mission", `+${xp} XP was added to your account for a mission that did not count.`, "missions")
      s.audit("grantXp", `${to} ${xp} ${clean(d.note, 80)}`)
      return { message: `Gave ${xp} XP.` }
    }
    case "adminCreditDeposit": {
      if (!isAdmin) fail("Admins only.")
      const sig = clean(d.sig, 100), to = clean(d.userId, 64)
      if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sig)) fail("That is not a valid transaction signature.")
      if (!(await s.read(`users/${to}`))) fail("No such user.")
      const key = sig.slice(0, 60)
      const seen = await s.read(`deposits/${key}`)
      if (seen && seen.userId !== "unmatched" && seen.userId !== "dust") fail("That deposit was already credited.")
      const tx = await helius(s, "getTransaction", [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }], sig)
      if (!tx || tx.meta?.err) fail("That transaction failed or is not confirmed.")
      // Early deposits (December 11) went to the wallet that now pays USDC withdrawals: an admin can credit those with owner "payout".
      const rcv = d.owner === "payout" ? "8MdVyqVW3B71EGYMT3DCThLdBDRniirssKGtWJhNUZ4k" : cfg.treasury
      const bal = (arr: any[]) => arr.filter((b) => b.owner === rcv && b.mint === USDC_MINT).reduce((n, b) => n + Number(b.uiTokenAmount?.amount ?? 0), 0)
      const amount = bal(tx.meta?.postTokenBalances ?? []) - bal(tx.meta?.preTokenBalances ?? [])
      if (!(amount > 0) || amount > 1000 * USD) fail("No valid USDC reached the treasury in that transaction.")
      if ((await s.list(`ledger/${to}/items`, { filter: { ref: sig }, limit: 1 })).length > 0) fail("That user was already credited for this transaction.")
      await s.move(to, "deposit", amount, "available", "USDC deposit", sig)
      s.put(`depositSeen/${key}`, { at: now })
      s.put(`deposits/${key}`, { userId: to, sig, amount, at: now })
      s.note(to, "deposit", `${(amount / USD).toFixed(2)} USDC was added to your balance.`)
      try { await depositMissions(s, to, amount) } catch { /* best effort */ }
      s.audit("creditDeposit", `${to} ${amount} ${key}`)
      return { message: `Credited ${(amount / USD).toFixed(2)} USDC.` }
    }
    case "walletOwner": {
      const addr = clean(d.address, 64)
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) fail("Not a wallet address.")
      let u: any = (await s.list("users", { filter: { address: addr }, limit: 1 }))[0]
      if (!u) { const w: any = (await s.list("withdrawals", { filter: { address: addr }, limit: 1 }))[0]; if (w?.userId) u = await s.read(`users/${w.userId}`) }
      if (!u) { const dw: any = await s.read(`depositWallets/${addr}`); if (dw?.userId) u = await s.read(`users/${dw.userId}`) }
      return { username: String(u?.username ?? ""), avatar: String(u?.avatar ?? "") }
    }
    case "soearnWallets": {
      let payout = ""
      try { payout = b58enc((await payoutKey(s)).pub) } catch { /* payouts not set up */ }
      return { treasury: String(cfg.treasury ?? ""), payout, usdcPayout: "8MdVyqVW3B71EGYMT3DCThLdBDRniirssKGtWJhNUZ4k" }
    }
    case "rpc": {
      const ALLOW = ["getEpochInfo", "getSlot", "getBlockTime", "getBlockHeight", "getFeeForMessage", "getMultipleAccounts", "getMinimumBalanceForRentExemption", "getLatestBlockhash", "getTokenAccountBalance", "getBalance", "getTokenAccountsByOwner", "getAccountInfo", "getSignatureStatuses", "sendTransaction", "getSignaturesForAddress", "getTransaction"]
      const m = String(d.method ?? "")
      if (!ALLOW.includes(m)) fail("That lookup is not allowed.")
      const params = Array.isArray(d.params) ? d.params : []
      if (JSON.stringify(params).length > 8000) fail("That lookup is too large.")
      if (["getEpochInfo", "getSlot", "getBlockTime", "getBlockHeight", "getFeeForMessage", "getMultipleAccounts", "getMinimumBalanceForRentExemption", "getLatestBlockhash", "getSignatureStatuses"].includes(m)) {
        try { return { result: (await rpcWrite(s, m, params)) ?? null } } catch (e) { return { error: String((e as Error).message ?? "Solana refused that lookup.").slice(0, 200), result: null } }
      }
      const res = await s.c.services.invoke("HELIUS_RPC_CALL", { method: m, params }, { idempotencyKey: `soearn-rpc:${s.uid}:${s.rid}` })
      let o: any = res?.result ?? res?.data?.result ?? res?.body?.result ?? res
      for (let i = 0; i < 3 && o && typeof o === "object" && !Array.isArray(o) && "jsonrpc" in o; i++) {
        if (o.error) return { error: String(o.error.message ?? "Solana refused that lookup.").slice(0, 200), result: null }
        o = o.result
      }
      return { result: o ?? null }
    }
    case "walletSnapshot": {
      // SOL balance and both token programs in ONE call (was three separate calls every refresh).
      const addr = clean(d.address, 44)
      if (!SOL_ADDR.test(addr)) fail("That is not a Solana wallet address.")
      const [bal, a1, a2] = await Promise.all([
        helius(s, "getBalance", [addr], `ws${addr}`),
        helius(s, "getTokenAccountsByOwner", [addr, { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }], `ws1${addr}`),
        helius(s, "getTokenAccountsByOwner", [addr, { programId: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" }, { encoding: "jsonParsed" }], `ws2${addr}`),
      ])
      return { sol: Number(bal?.value ?? 0), t1: a1?.value ?? [], t2: a2?.value ?? [] }
    }
    case "faucet": {
      if (!cfg.faucet) fail("Test credits are switched off.")
      if (await s.read(`ledger/${uid}/items/faucet`)) fail("You already claimed your test credits.")
      const w = await s.wallet(uid)
      w.available += cfg.faucetAmount
      s.put(`ledger/${uid}/items/faucet`, { kind: "faucet", amount: cfg.faucetAmount, bucket: "available", label: "Test credits", ref: "", at: now })
      return { message: `${cfg.faucetAmount / USD} test USDC added.` }
    }
    case "editPost": {
      if (!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))) fail("Editing posts is for verified accounts.")
      const pid = String(d.postId ?? "")
      const pst = await s.read(`posts/${pid}`)
      if (!pst || pst.authorId !== uid) fail("You can only edit your own posts.")
      if (pst.gateMint) fail("Holders-only posts cannot be edited.")
      const lim = me.badge === "gold" ? 4000 : 2500
      const nt = clean(d.text, lim)
      if (nt.length < 1) fail("Write something first.")
      const iss = postIssue(nt)
      if (iss.startsWith("Links")) fail(iss)
      await s.put(`posts/${pid}`, { ...pst, text: nt, editedAt: now, version: (pst.version ?? 0) + 1 })
      return { ok: true }
    }
    case "pinPost": {
      if (!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))) fail("Pinning is for verified accounts.")
      const pid = String(d.postId ?? "")
      if (pid) {
        const pst = await s.read(`posts/${pid}`)
        if (!pst || pst.authorId !== uid) fail("You can only pin your own posts.")
      }
      await s.put(`users/${uid}`, { ...me, pinnedPost: pid, version: (me.version ?? 0) + 1 })
      return { ok: true }
    }
    case "post": {
      const vOk = !!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))
      const text = clean(d.text, vOk ? (me.badge === "gold" ? 4000 : 2500) : 1000)
      const imgs: Record<string, string> = {}
      if (d.files !== undefined && d.files !== null) {
        // Photos live in file storage; the post keeps only their public URLs.
        const files: unknown = d.files
        if (!Array.isArray(files) || !files.length || files.length > 4) fail("That image could not be used. Try another one.")
        ;(files as { path?: unknown; url?: unknown }[]).forEach((f, i) => {
          const path = typeof f?.path === "string" ? f.path : ""
          const url = typeof f?.url === "string" ? f.url : ""
          const mine = path.startsWith(`postImages/${uid}/files/`)
          if (!mine || !/^https:\/\/[^\s]{8,580}$/.test(url)) fail("That image could not be used. Try another one.")
          imgs[`img${i}`] = url
        })
      } else if (d.image !== undefined && d.image !== null) {
        const parts: unknown = d.image
        if (!Array.isArray(parts) || !parts.length || parts.length > 4 || parts.some((x) => typeof x !== "string" || x.length > 7600)) fail("That image could not be used. Try another one.")
        if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{200,}$/.test((parts as string[]).join(""))) fail("That image could not be used. Try another one.")
        ;(parts as string[]).forEach((x, i) => { imgs[`img${i}`] = x })
      }
      if (text.length < 1 && !Object.keys(imgs).length) fail("Write something or add a photo first.")
      if (now - (me.lastPostAt ?? 0) < 20) fail("Slow down a little: one post every 20 seconds.")
      const pIssue = text ? postIssue(text) : ""
      if (!isAdmin && pIssue.startsWith("Links")) fail(pIssue)
      // Spam guard: an identical post is refused, and the number of posts per day is capped.
      if (text) {
        let norm = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 160)
        if (!norm) norm = text.slice(0, 160)
        let ph = 5381
        for (let i = 0; i < norm.length; i++) ph = ((ph << 5) + ph + norm.charCodeAt(i)) >>> 0
        const seenP = await s.read(`commentHashes/${uid}/h/p${ph}`)
        if (seenP && !isAdmin) fail("You already posted this. Share something new.")
        if (!seenP) s.put(`commentHashes/${uid}/h/p${ph}`, { at: now })
      }
      if (!isAdmin) {
        const todays = await s.list("posts", { filter: { authorId: uid, createdAt: { $gte: dayOf(now) * 86400 } }, limit: MAX_POSTS_DAY })
        if (todays.length >= MAX_POSTS_DAY) fail(`You have reached the daily limit of ${MAX_POSTS_DAY} posts. Come back tomorrow.`)
      }
      const postId = s.id("p")
      let poll: { pollOpts: string; pollC: string; pollEnd: number } | null = null
      if (d.poll) {
        const raw: unknown = d.pollOpts
        const opts = Array.isArray(raw) ? (raw as unknown[]).map((x) => clean(x, 40)).filter(Boolean) : []
        if (opts.length < 2 || opts.length > 4) fail("A poll needs 2 to 4 choices.")
        if (new Set(opts.map((x) => x.toLowerCase())).size !== opts.length) fail("Each choice must be different.")
        if (text.length < 3) fail("Ask a question first.")
        if (d.gate) fail("Polls cannot be holders-only.")
        const days = Math.max(1, Math.min(7, Math.floor(Number(d.pollDays) || 1)))
        poll = { pollOpts: opts.join("\n"), pollC: opts.map(() => 0).join(","), pollEnd: now + days * 86400 }
      }
      let gate: { mint: string; sym: string; min: number } | null = null
      if (d.gate) {
        const ls = await s.list("launches", { filter: d.gateMint ? { uid, mint: clean(d.gateMint, 44) } : { uid }, limit: 1 })
        if (!ls.length) fail("Launch a token first to post for holders only.")
        if (Object.keys(imgs).length) fail("Holders-only posts cannot have photos.")
        if (text.length < 5) fail("Write the post first.")
        gate = { mint: String(ls[0].mint), sym: String(ls[0].symbol), min: Math.max(1, Math.min(1e9, Math.floor(Number(d.gateMin) || 1))) }
        s.put(`postLocked/${postId}`, { authorId: uid, text, version: 1 })
      }
      s.put(`posts/${postId}`, { ...(poll ?? {}), authorId: uid, authorName: me.username, avatar: me.avatar, text: gate ? `🔒 Holders-only post. Hold ${gate.min} $${gate.sym} to read it.` : text, ...(gate ? { gateMint: gate.mint, gateSymbol: gate.sym, gateMin: gate.min } : {}), createdAt: now, likes: 0, comments: 0, views: 0, eligibleViews: 0, ...imgs, version: 1 })
      if (text) await mentionNotify(s, text, me.username, uid, postId, "a post")
      s.put(`users/${uid}`, { ...me, posts: (me.posts ?? 0) + 1, lastPostAt: now, ...lvSnap(me), xp: (me.xp ?? 0) + 5, level: levelFor((me.xp ?? 0) + 5, { ...me, ...lvSnap(me) }), version: me.version + 1 })
      await bump(s, uid, "post")
      return { postId }
    }
    case "repost": {
      // Repost (no text) or quote (with text). The original is always the root post, so reposting a repost reposts the original.
      let tid = clean(d.postId, 80)
      if (!tid) fail("That post is gone.")
      let orig = await s.read(`posts/${tid}`)
      if (orig?.quoteOf && !orig.text) { tid = String(orig.quoteOf); orig = await s.read(`posts/${tid}`) }
      if (!orig) fail("That post is gone.")
      if (orig.gateMint) fail("Holders-only posts cannot be reposted.")
      const vOk = !!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))
      const text = clean(d.text, vOk ? (me.badge === "gold" ? 4000 : 2500) : 1000)
      if (now - (me.lastPostAt ?? 0) < 20) fail("Slow down a little: one post every 20 seconds.")
      const rk = `reposted/${tid}/by/${uid}`
      if (!text && (await s.read(rk))) fail("You already reposted this.")
      if (text) {
        if (!isAdmin && LINK.test(text)) fail("Links are not allowed in posts.")
        let norm = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 160)
        if (!norm) norm = text.slice(0, 160)
        norm = `${tid}:${norm}`
        let ph = 5381
        for (let i = 0; i < norm.length; i++) ph = ((ph << 5) + ph + norm.charCodeAt(i)) >>> 0
        if (await s.read(`commentHashes/${uid}/h/p${ph}`)) fail("You already posted this. Share something new.")
        s.put(`commentHashes/${uid}/h/p${ph}`, { at: now })
      }
      if (!isAdmin) {
        const todays = await s.list("posts", { filter: { authorId: uid, createdAt: { $gte: dayOf(now) * 86400 } }, limit: MAX_POSTS_DAY })
        if (todays.length >= MAX_POSTS_DAY) fail(`You have reached the daily limit of ${MAX_POSTS_DAY} posts. Come back tomorrow.`)
      }
      const postId = s.id("p")
      s.put(`posts/${postId}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, quoteOf: tid, createdAt: now, likes: 0, comments: 0, views: 0, eligibleViews: 0, version: 1 })
      if (!text) s.put(rk, { at: now, rp: postId })
      s.put(`posts/${tid}`, { ...orig, reposts: (orig.reposts ?? 0) + 1, version: orig.version + 1 })
      s.put(`users/${uid}`, { ...me, lastPostAt: now, version: me.version + 1 })
      if (text) await bump(s, uid, "post")
      if (orig.authorId !== uid) s.note(orig.authorId, "repost", `${me.username} ${text ? "quoted" : "reposted"} your post`, `p/${text ? postId : tid}`)
      return { postId, message: text ? "Quote posted." : "Reposted." }
    }
    case "emosBackfill": {
      if (!isAdmin) fail("Admins only.")
      const raw: any = await s.b.get("users", { filter: { verified: true }, limit: 40 })
      const us = (Array.isArray(raw) ? raw : (raw?.data ?? [])).map((r: any) => ({ ...unwrap(r), _key: String(r._id ?? r.pathId ?? "").split("/").pop() }))
      let n = 0, left = 0
      for (const u of us as any[]) {
        const id = u._key
        if (!id || id === uid || !activeVer(u, now)) continue
        if (d.userId && id !== d.userId) continue
        if (await s.read(`emosBoard/${id}`)) continue // already holds EMOS (admin cannot read other users' emos docs, the public board is the check)
        const e = await emosGet(s, id)
        if (n >= Math.max(1, Number(d.max) || 15)) { left++; continue }
        if (await emosGrant(s, id, e, u, now)) { emosSave(s, id, e, u); n++ }
      }
      return { granted: n, remaining: left, seen: (us as any[]).length }
    }
    case "emosAdjust": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80), amount = Math.floor(Number(d.amount))
      if (!to || !(amount > 0) || amount > 100000) fail("Bad adjustment.")
      s.put(`emosAdj/${to}`, { amount, at: now, version: 1 })
      return { message: "Will be removed the next time that user opens the EMOS page." }
    }
    case "emosReset": {
      if (!isAdmin) fail("Admins only.")
      const e = await emosGet(s, uid)
      const removed = e.bal + e.staked
      const logs = await s.list(`emosLog/${uid}/items`, { limit: 200 })
      for (const l of logs as any[]) { const id = l._key; if (id) s.put(`emosLog/${uid}/items/${id}`, null) }
      const st: any = await s.readFresh("emosStats/main")
      s.put("emosStats/main", { dist: Math.max(0, (st?.dist ?? 0) - removed), version: (st?.version ?? 0) + 1 })
      s.put(`emos/${uid}`, { bal: 0, staked: 0, life: 0, accAt: 0, grantKey: "", version: e.version + 1 })
      s.put(`emosBoard/${uid}`, { username: me.username, avatar: me.avatar ?? "", total: 0, version: e.version + 1 })
      return { removed, logs: (logs as any[]).length }
    }
    case "emosState": {
      // Moves staking rewards into the SKR balance when asked (collect) and pays the monthly verified grant once per paid month.
      const e = await emosGet(s, uid)
      const earned = d.collect ? emosSettle(e, now) : 0 // staking rewards are moved to the SKR balance only when the user taps the button
      let granted = 0
      const adjusted = await emosApplyAdj(s, uid, e)
      const vOk = !!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))
      if (vOk && !isAdmin) granted = await emosGrant(s, uid, e, me, now)
      if (earned > 0 || granted > 0 || adjusted > 0) {
        if (e.staked > 0 && e.accAt <= 0) e.accAt = now * 1000
        emosSave(s, uid, e, me)
        await emosCreditSkr(s, uid, earned)
      }
      const st2: any = await s.read("emosStats/main")
      return { granted, earnedSkr: earned, verified: vOk, dist: st2?.dist ?? 0, cap: EMOS_CAP }
    }
    case "emosPack": {
      const tier = clean(d.tier, 12)
      const pk = EMOS_PACKS[tier]
      if (!pk) fail("Pick a pack.")
      const e = await emosGet(s, uid)
      const earned = emosSettle(e, now)
      const rnd = crypto.getRandomValues(new Uint32Array(2))
      const roll = rnd[0] / 4294967296, inBand = rnd[1] / 4294967296
      // Rarity odds: Common 80%, Rare 12%, Epic 6%, Legendary 2%. Bands are 1x-2.5x, 2.5x-5x, 5x-7.5x, 7.5x-10x of the pack's minimum.
      const bands: [string, number, number][] = [["Common", 1, 2.5], ["Rare", 2.5, 5], ["Epic", 5, 7.5], ["Legendary", 7.5, 10]]
      const bi = roll < 0.8 ? 0 : roll < 0.92 ? 1 : roll < 0.98 ? 2 : 3
      const [rarity, lo, hi] = bands[bi]
      const prize = Math.floor(pk.min * lo + pk.min * (hi - lo) * inBand)
      await emosDist(s, prize)
      await s.move(uid, "pack", -pk.price, "available", `${pk.name} EMOS pack`, tier)
      const pool = await loadPool(s); pool.revenue += pk.price; savePool(s, pool)
      e.bal += prize; e.life += prize
      emosSave(s, uid, e, me)
      await emosCreditSkr(s, uid, earned)
      // Announce every pull in the feed with a button for everyone else.
      {
        autoPost(s, uid, me, `📦 @${me.username} just opened a ${pk.name} EMOS IOU pack and pulled a ${rarity} card: ${prize.toLocaleString("en-US")} EMOS IOU ${rarity === "Legendary" ? "🔥" : "✨"}\n\nWhat will yours be?\n\nOpen yours now: https://soearn.emostically.com/emos`)
      }
      await bump(s, uid, `pack_${tier}`) // the XP comes from the daily mission for this pack, claimed on the Missions page
      emosLog(s, uid, { kind: "pack", tier, rarity, amount: prize, label: `${pk.name} pack` })
      await sqTick(s, uid, "emos")
      return { prize, rarity, tier }
    }
    case "emosStake":
    case "emosUnstake": {
      const amt = Math.floor(Number(d.amount) || 0)
      if (!(amt >= 1)) fail("Enter an amount.")
      const e = await emosGet(s, uid)
      const earned = emosSettle(e, now)
      if (type === "emosStake") {
        if (amt > e.bal) fail("You do not have that much EMOS IOU.")
        if (e.staked === 0) e.accAt = now * 1000
        e.bal -= amt; e.staked += amt
      } else {
        if (amt > e.staked) fail("You have not staked that much.")
        e.staked -= amt; e.bal += amt
        if (e.staked === 0) e.accAt = 0
      }
      emosSave(s, uid, e, me)
      await emosCreditSkr(s, uid, earned)
      emosLog(s, uid, { kind: type === "emosStake" ? "stake" : "unstake", amount: amt, label: type === "emosStake" ? "Staked" : "Unstaked" })
      return { message: type === "emosStake" ? "Staked." : "Unstaked.", earnedSkr: earned }
    }
    case "pollVote": {
      const pid = clean(d.postId, 80)
      const post = await s.read(`posts/${pid}`)
      if (!post || !post.pollOpts) fail("That poll is gone.")
      if (now >= (post.pollEnd ?? 0)) fail("This poll has ended.")
      const n = String(post.pollOpts).split("\n").length
      const idx = Math.floor(Number(d.option))
      if (!(idx >= 0 && idx < n)) fail("Pick one of the choices.")
      const vk = `pollVotes/${pid}/by/${uid}`
      if (await s.read(vk)) fail("You already voted in this poll.")
      const counts = String(post.pollC ?? "").split(",").map((x) => Number(x) || 0)
      while (counts.length < n) counts.push(0)
      counts[idx] += 1
      s.put(vk, { opt: idx, at: now })
      s.put(`posts/${pid}`, { ...post, pollC: counts.join(","), version: (post.version ?? 0) + 1 })
      return { ok: true, option: idx }
    }
    case "adminPostImages": {
      // Admin move of an old base64 image to storage: replace img0..img3 with the uploaded URL.
      if (!isAdmin) fail("Admins only.")
      const pid = clean(d.postId, 80)
      const url = typeof d.url === "string" ? d.url : ""
      if (!/^https:\/\/[^\s]{8,580}$/.test(url)) fail("Bad image URL.")
      const post = await s.read(`posts/${pid}`)
      if (!post) fail("That post is gone.")
      s.put(`posts/${pid}`, { ...post, img0: url, img1: null, img2: null, img3: null, version: post.version + 1 })
      return { message: "Moved." }
    }
    case "deletePost": {
      const post = await s.read(`posts/${clean(d.postId, 80)}`)
      if (!post) fail("That post is gone.")
      if (post.authorId !== uid && !isAdmin) fail("Only the author can delete a post.")
      s.put(`posts/${clean(d.postId, 80)}`, null)
      if (post.quoteOf) {
        const root = await s.read(`posts/${post.quoteOf}`)
        if (root) s.put(`posts/${post.quoteOf}`, { ...root, reposts: Math.max(0, (root.reposts ?? 0) - 1), version: root.version + 1 })
        if (!post.text) s.put(`reposted/${post.quoteOf}/by/${post.authorId}`, null)
      }
      if (isAdmin && post.authorId !== uid) s.audit("removePost", `${d.postId} by ${post.authorName}`)
      return { message: "Post removed." }
    }
    case "deleteComment": {
      const pid = clean(d.postId, 80)
      const cid = clean(d.commentId, 80)
      const c = await s.read(`comments/${pid}/list/${cid}`)
      if (!c) fail("That reply is gone.")
      if (c.authorId !== uid && !isAdmin) fail("Only the author can delete a reply.")
      const rows: any[] = await s.list(`comments/${pid}/list`, { limit: 300 })
      const gone = new Set<string>([cid])
      for (let grew = true; grew;) { grew = false; for (const r of rows) { const id = r._id ?? r.id; if (r.replyTo && gone.has(r.replyTo) && !gone.has(id)) { gone.add(id); grew = true } } }
      for (const id of gone) s.put(`comments/${pid}/list/${id}`, null)
      const post = await s.read(`posts/${pid}`)
      if (post) s.put(`posts/${pid}`, { ...post, comments: Math.max(0, (post.comments ?? 0) - gone.size), version: post.version + 1 })
      if (isAdmin && c.authorId !== uid) s.audit("removeComment", `${pid}/${cid} by ${c.authorName}`)
      return { message: "Reply deleted." }
    }
    case "like": {
      const pid = clean(d.postId, 80)
      const post = await s.read(`posts/${pid}`)
      if (!post) fail("That post is gone.")
      const key = `postLikes/${pid}/by/${uid}`
      const had = await s.read(key)
      s.put(key, had ? null : { at: now })
      s.put(`posts/${pid}`, { ...post, likes: Math.max(0, post.likes + (had ? -1 : 1)), version: post.version + 1 })
      if (!had && post.authorId !== uid) s.note(post.authorId, "like", `${me.username} liked your post`, `p/${pid}`)
      if (!had) await ocCount(s, me, post, "like", pid)
      return { liked: !had }
    }
    case "commentLike": {
      const pid = clean(d.postId, 80), cid = clean(d.commentId, 80)
      const c = await s.read(`comments/${pid}/list/${cid}`)
      if (!c) fail("That comment is gone.")
      const key = `commentLikes/${pid}/list/${cid}_${uid}`
      const had = await s.read(key)
      s.put(key, had ? null : { cid, uid, at: now })
      if (!had && c.authorId !== uid) s.note(c.authorId, "like", `${me.username} liked your reply`, `p/${pid}`)
      return { liked: !had }
    }
    case "bookmark": {
      const pid = clean(d.postId, 80)
      const key = `bookmarks/${uid}/list/${pid}`
      const had = await s.read(key)
      s.put(key, had ? null : { at: now })
      return { bookmarked: !had }
    }
    case "follow": {
      const other = clean(d.userId, 80)
      if (other === uid) fail("You cannot follow yourself.")
      const them = await s.read(`users/${other}`)
      if (!them) fail("User not found.")
      const key = `follows/${uid}/list/${other}`
      const had = await s.read(key)
      s.put(key, had ? null : { name: them.username, at: now })
      // Remember the very first follow: unfollowing and following again later never counts as a new follower.
      const ever = had ? null : await s.read(`followEver/${other}/list/${uid}`)
      if (!had && !ever) s.put(`followEver/${other}/list/${uid}`, { at: now })
      s.put(`followers/${other}/list/${uid}`, had ? null : { name: me.username, at: now, first: ever?.at ?? now })
      s.put(`users/${other}`, { ...them, followers: Math.max(0, them.followers + (had ? -1 : 1)), version: them.version + 1 })
      s.put(`users/${uid}`, { ...me, following: Math.max(0, me.following + (had ? -1 : 1)), version: me.version + 1 })
      if (!had) { s.note(other, "follow", `${me.username} followed you`, "profile"); await bump(s, uid, "follow") }
      return { following: !had }
    }
    case "comment": {
      const pid = clean(d.postId, 80)
      const text = clean(d.text, 280)
      if (text.length < 1) fail("Write a comment first.")
      const post = await s.read(`posts/${pid}`)
      if (!post) fail("That post is gone.")
      await ocCount(s, me, post, "reply", pid)
      const parentId = d.replyTo ? clean(d.replyTo, 80) : ""
      const parent = parentId ? await s.read(`comments/${pid}/list/${parentId}`) : null
      if (parentId && !parent) fail("The comment you are replying to is gone.")
      // A reply may start by tagging the person it answers. That tag is not promotion, so it is left out of the checks.
      const checked = parent ? text.replace(new RegExp(`^@${String(parent.authorName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b\\s*`, "i"), "") : text
      const issue = commentIssue(checked)
      // Promotion, links and shilling are refused outright; short or low-effort replies are allowed but unpaid.
      if (issue.startsWith("Links")) fail(issue)
      const hash = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 120)
      let h = 5381
      for (let i = 0; i < hash.length; i++) h = ((h << 5) + h + hash.charCodeAt(i)) >>> 0
      const seenBefore = !issue && !!(await s.read(`commentHashes/${uid}/h/${h}`))
      const cid = s.id("c")
      s.put(`comments/${pid}/list/${cid}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, at: now, ...(parent ? { replyTo: parentId, replyToName: parent.authorName } : {}) })
      if (!postIssue(text)) await mentionNotify(s, text, me.username, uid, pid, "a comment")
      s.put(`posts/${pid}`, { ...post, comments: post.comments + 1, version: post.version + 1 })
      // A meaningful comment on someone else's post earns a small reward: long enough, once per post, capped per day.
      let paid = 0
      let why = issue || (seenBefore ? "You already posted this comment. Write something new to earn." : "")
      if (!why && post.authorId !== uid) s.put(`commentHashes/${uid}/h/${h}`, { at: now })
      // A top-level comment pays the comment rate; a reply pays a smaller fixed amount, once per comment thread.
      const rate = parent ? REPLY_RATE : cfg.commentRate
      const mayEarn = parent ? parent.authorId !== uid : post.authorId !== uid
      if (mayEarn && !why && rate > 0) {
        const mine = await s.list(`accruals/${uid}/list`, { filter: { kind: "comment", at: { $gte: dayOf(now) * 86400 } }, limit: cfg.dailyCommentCap + 1 })
        const accKey = parent ? `reply_${pid}_${parentId}` : `comment_${pid}`
        const dup = await s.read(`accruals/${uid}/list/${accKey}`)
        if (mine.length < cfg.dailyCommentCap && !dup) {
          paid = rate
          s.put(`accruals/${uid}/list/${accKey}`, { kind: "comment", amount: paid, ref: pid, at: now, claimed: false })
        }
      }
      if (post.authorId !== uid && post.likes >= 3) await bump(s, uid, "reply")
      // Spam and low-effort comments never notify anyone, so farmers cannot ping people with them.
      if (!issue && parent && parent.authorId !== uid) s.note(parent.authorId, "comment", `${me.username} replied to your comment`, `p/${pid}`)
      if (!issue && post.authorId !== uid && post.authorId !== parent?.authorId) s.note(post.authorId, "comment", parent ? `${me.username} replied in a thread on your post` : `${me.username} commented on your post`, `p/${pid}`)
      giveXp(s, me, 2)
      await bump(s, uid, "comment")
      return { paid, why: paid || !mayEarn ? "" : why }
    }
    case "presence": {
      // Heartbeat from an active, visible app. Adds up real time and the tabs a person explores, capped per beat.
      const tab = clean(d.tab, 20).replace(/[^a-z0-9_-]/gi, "") || "feed"
      const day = dayOf(now)
      const pr = await s.read(`presence/${uid}`)
      let secs = pr && pr.day === day ? pr.secs : 0
      let tabs: string[] = pr && pr.day === day ? String(pr.tabs).split(",").filter(Boolean) : []
      if (pr && pr.day === day && now - pr.last <= 780) secs += Math.min(now - pr.last, 660)
      if (!tabs.includes(tab) && tabs.length < 12) tabs.push(tab)
      const visited: Record<string, number> = {}
      if (d.visited && typeof d.visited === "object") for (const [k, n] of Object.entries(d.visited as Record<string, unknown>).slice(0, 12)) { const key = k.replace(/[^a-z0-9_-]/gi, "").slice(0, 20); if (key) { visited[key] = Math.min(Number(n) || 1, 50); if (!tabs.includes(key) && tabs.length < 12) tabs.push(key) } }
      s.put(`presence/${uid}`, { day, secs, tabs: tabs.join(","), last: now })
      // Daily usage record for the admin dashboard: pages opened and actions used.
      const parse = (v: unknown) => { const m: Record<string, number> = {}; for (const x of String(v ?? "").split(",")) { const [k, n] = x.split(":"); if (k) m[k] = Number(n) || 0 } return m }
      const act = await s.read(`activity/${day}/by/${uid}`)
      const pages = parse(act?.pages), acts = parse(act?.acts)
      if (d.nav) pages[tab] = (pages[tab] ?? 0) + 1
      for (const [k, n] of Object.entries(visited)) pages[k] = (pages[k] ?? 0) + n
      if (d.clicks && typeof d.clicks === "object") for (const [k, n] of Object.entries(d.clicks as Record<string, unknown>).slice(0, 15)) { const key = k.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 24); if (key) acts[key] = (acts[key] ?? 0) + Math.min(Math.max(Number(n) || 0, 0), 50) }
      const enc = (m: Record<string, number>) => Object.entries(m).slice(0, 40).map(([k, n]) => `${k}:${n}`).join(",")
      s.put(`activity/${day}/by/${uid}`, { first: act?.first ?? now, last: now, secs, pages: enc(pages), acts: enc(acts) })
      return { qualified: secs >= VIEWER_SECS && tabs.length >= VIEWER_TABS, secs, tabs: tabs.length }
    }
    case "view": {
      const r = await doView(s, me, uid, clean(d.postId, 80))
      return r ?? {}
    }
    case "viewBatch": {
      // Posts a person scrolled past, sent together instead of one call per post.
      const ids = [...new Set((Array.isArray(d.postIds) ? d.postIds : []).map((x: unknown) => clean(x, 80)).filter(Boolean))].slice(0, 12)
      const posts = await Promise.all(ids.map((i) => s.read(`posts/${i}`)))
      const prevs = await Promise.all(ids.map((i) => s.read(`postViews/${i}/by/${uid}`)))
      const unpaid: string[] = []
      for (let i = 0; i < ids.length; i++) {
        const r = await doView(s, me, uid, ids[i], { post: posts[i] ?? null, prev: prevs[i] ?? null })
        if (r && r.paid === false) unpaid.push(ids[i])
      }
      return { unpaid }
    }
    case "dmSend": {
      const to = clean(d.to, 80)
      const text = clean(d.text, 500)
      if (!to || to === uid) fail("Pick someone else to message.")
      if (text.length < 1) fail("Write a message first.")
      if (LINK.test(text) || /(^|\s)(www\.|t\.me|[a-z0-9-]+\.(com|io|xyz|fun|app|org|net|co|me|gg|sol|link|ly))(\/|\s|$)/i.test(text)) fail("Links are not allowed in messages.")
      if (/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(text)) fail("Wallet addresses cannot be sent in messages.")
      const [them, blockedByThem, iBlocked, iFollow, theyFollow, stat] = await Promise.all([
        s.read(`users/${to}`), s.read(`dmBlocks/${to}/list/${uid}`), s.read(`dmBlocks/${uid}/list/${to}`),
        s.read(`follows/${uid}/list/${to}`), s.read(`follows/${to}/list/${uid}`), s.read(`dmStat/${uid}`),
      ])
      if (!them) fail("User not found.")
      if (iBlocked) fail("You blocked this person. Unblock them to send a message.")
      if (blockedByThem) fail("You cannot message this person.")
      const verifiedMe = me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now)
      if (!isAdmin && !verifiedMe && !(iFollow && theyFollow)) fail("You can message people who follow you back, or once you are verified.")
      const day = dayOf(now)
      const used = stat && stat.day === day ? stat.n : 0
      if (!isAdmin && used >= 30) fail("You have reached today's message limit (30). Try again tomorrow.")
      s.put(`dmStat/${uid}`, { day, n: used + 1 })
      const mid = s.id("m")
      const msg = { from: uid, text, at: now }
      s.put(`dmMsgs/${uid}/with/${to}/list/${mid}`, msg)
      s.put(`dmMsgs/${to}/with/${uid}/list/${mid}`, msg)
      const theirInbox = await s.read(`dmInbox/${to}/list/${uid}`)
      s.put(`dmInbox/${uid}/list/${to}`, { name: them.username, last: text.slice(0, 80), at: now, unread: 0, mine: true })
      s.put(`dmInbox/${to}/list/${uid}`, { name: me.username, last: text.slice(0, 80), at: now, unread: (theirInbox?.unread ?? 0) + 1, mine: false })
      if (!theirInbox || !theirInbox.unread) s.note(to, "dm", `${me.username} sent you a message`, `messages/${uid}`)
      return { sent: true }
    }
    case "dmRead": {
      const other = clean(d.userId, 80)
      const row = await s.read(`dmInbox/${uid}/list/${other}`)
      if (row && row.unread) s.put(`dmInbox/${uid}/list/${other}`, { ...row, unread: 0 })
      return {}
    }
    case "dmBlock": {
      const other = clean(d.userId, 80)
      if (!other || other === uid) fail("Pick someone else.")
      const had = await s.read(`dmBlocks/${uid}/list/${other}`)
      s.put(`dmBlocks/${uid}/list/${other}`, had ? null : { at: now })
      return { blocked: !had, message: had ? "Unblocked." : "Blocked. They can no longer message you." }
    }
    case "dmReport": {
      const other = clean(d.userId, 80)
      const last = await s.list(`dmMsgs/${uid}/with/${other}/list`, { sort: { at: -1 }, limit: 3 })
      const quote = last.filter((m) => m.from === other).map((m) => String(m.text).slice(0, 60)).join(" | ")
      s.put(`reports/${s.id("r")}`, { reporterId: uid, reporterName: me.username, target: `dm:${other}`, reason: `Message report. ${quote}`.slice(0, 200), at: now, status: "open" })
      return { message: "Thanks. A moderator will review it." }
    }
    case "report": {
      const target = clean(d.target, 120)
      const reason = clean(d.reason, 200)
      if (!target || !reason) fail("Say what you are reporting and why.")
      s.put(`reports/${s.id("r")}`, { reporterId: uid, reporterName: me.username, target, reason, at: now, status: "open" })
      return { message: "Thanks. A moderator will review it." }
    }
    case "collect": {
      // Turn confirmed accruals (views, comments, check-ins) into pending balance, paid from the reward pool.
      const rows = (await s.list(`accruals/${uid}/list`, { filter: { claimed: false }, limit: 40 })).filter((r) => !r.claimed)
      if (!rows.length) return { collected: 0, message: "Nothing to collect yet." }
      const pool = await loadPool(s)
      let total = 0
      const take: any[] = []
      for (const r of rows) {
        if (total + r.amount > pool.balance) break
        total += r.amount
        take.push(r)
      }
      if (!take.length) fail("The reward pool is empty right now. Your earnings are safe and will be collectable once it is refilled.")
      pool.balance -= total; pool.paidOut += total
      savePool(s, pool)
      await s.move(uid, "creator", total, "pending", `Collected ${take.length} earnings`, "collect")
      for (const r of take) s.put(`accruals/${uid}/list/${r._key}`, { kind: r.kind, amount: r.amount, ref: r.ref, at: r.at, claimed: true })
      s.note(uid, "earn", `You collected ${(total / USD).toFixed(3)} USDC`, "wallet")
      return { collected: total, message: `Collected ${(total / USD).toFixed(3)} USDC. It becomes available after the review window.` }
    }
    case "claimMission": {
      const m = MISSIONS.find((x) => x.id === d.id)
      if (!m) fail("Unknown mission.")
      const key = periodKey(m!.period, now)
      const cur = await s.read(`missions/${uid}/p/${key}`)
      if (!cur || (cur[m!.kind] ?? 0) < m!.target) fail("Not finished yet.")
      const claimed = String(cur.claimed ?? "").split(",").filter(Boolean)
      if (claimed.includes(m!.id)) fail("Already claimed.")
      s.put(`missions/${uid}/p/${key}`, { ...cur, claimed: [...claimed, m!.id].join(",") })
      const reward = cfg.missionReward * m!.mult
      if (reward > 0) s.put(`accruals/${uid}/list/mission_${key}_${m!.id}`, { kind: "mission", amount: reward, ref: m!.id, at: now, claimed: false })
      const gain = m!.xp * (inRush(now) ? 2 : 1)
      const st = m!.period === "d" ? await mStreak(s, uid, me) : null
      giveXp(s, me, gain + (st?.bonus ?? 0))
      await mAdd(s, me, uid, gain + (st?.bonus ?? 0))
      return { streak: st?.count ?? 0, message: `+${gain} XP${inRush(now) ? " (Mission Rush x2!)" : ""}${reward ? ` and ${(reward / USD).toFixed(3)} USDC to collect` : ""}${st?.bonus ? `. 🔥 ${st.count}-day streak bonus +${st.bonus} XP` : ""}` }
    }
    case "missionShare": {
      const key = `missionShare/${uid}/d/${dayOf(now)}`
      if (await s.read(key)) return { message: "Already counted today." }
      s.put(key, { at: now })
      await bump(s, uid, "share")
      return { message: "Share counted. Claim your mission." }
    }
    case "freezeBuy": {
      fail("Streak Freezes are not available right now.")
      const price = 100_000
      const cur = await s.read(`mstreak/${uid}`)
      if (!cur) fail("Start a mission streak first.")
      if ((cur!.freezes ?? 0) >= 3) fail("You can hold up to 3 Streak Freezes.")
      await s.release(uid)
      await s.move(uid, "fee", -price, "available", "Streak Freeze", `freeze_${now}`)
      const pool = await loadPool(s)
      pool.revenue += price
      savePool(s, pool)
      s.put(`mstreak/${uid}`, { ...cur, freezes: (cur!.freezes ?? 0) + 1, version: cur!.version + 1 })
      return { message: "Streak Freeze bought. It protects you if you miss a day." }
    }
    case "chestClaim": {
      const t = CHEST_TIERS.find((x) => x.id === d.tier)
      if (!t) fail("Unknown chest.")
      const key = periodKey("d", now)
      const cur = await s.read(`missions/${uid}/p/${key}`)
      const doneIds = String(cur?.claimed ?? "").split(",").filter((x) => x.startsWith("d_"))
      if (doneIds.length < t!.need) fail(`Claim ${t!.need} missions to open this chest.`)
      const opened = String(cur?.chests ?? "").split(",").filter(Boolean)
      if (opened.includes(t!.id)) fail("Chest already opened.")
      s.put(`missions/${uid}/p/${key}`, { ...cur, chests: [...opened, t!.id].join(",") })
      await emosCreditSkr(s, uid, t!.skr)
      return { skr: t!.skr / 1e6, message: `Chest opened: +${t!.skr / 1e6} SKR added to your SKR balance.` }
    }
    case "missionPrizeClaim": {
      const last = weekOf(now) - 1
      const [a, b] = await Promise.all([
        s.list("mboard", { filter: { week: last }, sort: { pts: -1 }, limit: 11 }),
        s.list("mboard", { filter: { pWeek: last }, sort: { pPts: -1 }, limit: 11 }),
      ])
      const score = new Map<string, number>()
      for (const r of a) score.set(r._key, r.pts)
      for (const r of b) if (!score.has(r._key)) score.set(r._key, r.pPts)
      const mw0 = await mwCfg(s, last, cfg)
      const top = [...score.entries()].filter(([k, v]) => v >= (last >= 2972 ? mw0.min : 100) && k !== ADMIN).sort((x, y) => y[1] - x[1]).slice(0, 10)
      const rank = top.findIndex(([k]) => k === uid)
      if (rank < 0) fail("You were not in last week's top 10 (" + (last >= 2972 ? mw0.min.toLocaleString() : "100") + " points minimum).")
      const key = `mPrize/${uid}/w/${last}`
      if (await s.read(key)) fail("You already claimed last week's prize.")
      const amount = Math.floor((MISSION_PRIZES[rank] * mw0.pool) / USD)
      const pool = await s.read("config/pool")
      if (!pool || pool.balance < amount + 5_000_000) fail("The prize pool is being topped up. Try again later.")
      s.put(key, { amount, at: now })
      s.put(`accruals/${uid}/list/mprize_${last}`, { kind: "mission", amount, ref: `mprize${last}`, at: now, claimed: false })
      s.note(uid, "reward", `You placed #${rank + 1} on last week's mission board: ${(amount / 1e6).toFixed(2)} USDC added to Earn`, "earn")
      await addWin(s, uid, me.username, me.avatar, "mission", amount)
      const mw = await s.read(`mwins/${uid}`)
      s.put(`mwins/${uid}`, { gold: (mw?.gold ?? 0) + (rank === 0 ? 1 : 0), silver: (mw?.silver ?? 0) + (rank === 1 ? 1 : 0), bronze: (mw?.bronze ?? 0) + (rank === 2 ? 1 : 0), version: (mw?.version ?? 0) + 1 })
      autoPost(s, uid, me, `🏆 @${me.username} placed #${rank + 1} on the weekly SoEarn mission board and won ${(amount / 1e6).toFixed(2)} $USDC.\n\nFinish daily missions, open chests, climb the board. New week, new prizes.`)
      return { rank: rank + 1, amount, message: `Prize added: ${(amount / 1e6).toFixed(2)} USDC. Collect it in Earn.` }
    }
    case "squadStatus": {
      const own = await s.read(`squadOf/${uid}`)
      const jid = String(d?.join ?? "")
      const id = own?.sid || jid
      if (!id) return { squad: null }
      const sq = await s.read(`squads/${id}`)
      if (!sq) return { squad: null }
      sq._key = id
      const v = await sqView(s, sq, uid, cfg)
      return { squad: v, member: !!own?.sid, full: sqMembers(sq).length >= SQ_MAX }
    }
    case "squadCreate": {
      if (cfg.squadsOn === false) fail("Squads are switched off for now.")
      if (await s.read(`squadOf/${uid}`)) fail("You are already in a squad. Leave it first.")
      const name = String(d?.name ?? "").replace(/\s+/g, " ").trim()
      if (name.length < 2 || name.length > 24) fail("Give your squad a name of 2 to 24 characters.")
      const id = `sq${s.rid.slice(-10)}`
      const pic = String(d?.pic ?? "")
      if (pic && (!pic.startsWith("data:image/jpeg;base64,") || pic.length > 8000)) fail("That picture is too large.")
      const goals = String(d?.goals ?? "").split(",").filter((x, i, a) => SQ_ITEMS[x] && a.indexOf(x) === i)
      
      s.put(`squads/${id}`, { name, pic, goals: (goals.length ? goals : SQ_DEFAULT).join(","), owner: uid, members: JSON.stringify([{ u: uid, n: me.username, at: now }]), streak: 0, lastWeek: 0, at: now })
      s.put(`squadOf/${uid}`, { sid: id })
      return { id }
    }
    case "squadJoin": {
      if (cfg.squadsOn === false) fail("Squads are switched off for now.")
      const id = String(d?.id ?? "")
      if (await s.read(`squadOf/${uid}`)) fail("You are already in a squad. Leave it first.")
      const sq = await s.read(`squads/${id}`)
      if (!sq) fail("That squad no longer exists.")
      const mem = sqMembers(sq)
      if (mem.length >= SQ_MAX) fail("This squad is full.")
      mem.push({ u: uid, n: me.username, at: now })
      s.put(`squads/${id}`, { ...sq, members: JSON.stringify(mem) })
      s.put(`squadOf/${uid}`, { sid: id })
      return { id }
    }
    case "squadSetup": {
      const own = await s.read(`squadOf/${uid}`)
      if (!own?.sid) fail("You are not in a squad.")
      const sq = await s.read(`squads/${own.sid}`)
      if (!sq) fail("That squad no longer exists.")
      if (sq.owner !== uid) fail("Only the squad leader can change this.")
      const mem = sqMembers(sq)
      const next: any = { ...sq }
      if (d?.goals !== undefined) {
        if (mem.length >= SQ_MAX) fail("Goals are locked once the squad is full.")
        const goals = String(d.goals).split(",").filter((x, i, a) => SQ_ITEMS[x] && a.indexOf(x) === i)
        if (goals.length < 1) fail("Pick at least 1 goal.")
        next.goals = goals.join(",")
      }
      if (d?.pic !== undefined) {
        const pic = String(d.pic)
        if (pic && (!pic.startsWith("data:image/jpeg;base64,") || pic.length > 8000)) fail("That picture is too large.")
        next.pic = pic
      }
      s.put(`squads/${own.sid}`, next)
      return {}
    }
    case "squadLeave": {
      const own = await s.read(`squadOf/${uid}`)
      if (!own?.sid) fail("You are not in a squad.")
      const sq = await s.read(`squads/${own.sid}`)
      s.put(`squadOf/${uid}`, null)
      if (sq) {
        const mem = sqMembers(sq).filter((m) => m.u !== uid)
        if (!mem.length) s.put(`squads/${own.sid}`, null)
        else s.put(`squads/${own.sid}`, { ...sq, owner: sq.owner === uid ? mem[0].u : sq.owner, members: JSON.stringify(mem) })
      }
      return {}
    }
    case "squadClaim": {
      const own = await s.read(`squadOf/${uid}`)
      if (!own?.sid) fail("You are not in a squad.")
      const sq = await s.read(`squads/${own.sid}`)
      if (!sq) fail("That squad no longer exists.")
      sq._key = own.sid
      const v = await sqView(s, sq, uid, cfg)
      const lw = v.week - 1
      if (!v.unlocked) fail("Your squad did not finish last week's goals. All 5 members must complete every item.")
      if (v.claimed) fail("You already claimed last week's squad bonus.")
      if (!v.canClaim) fail("You joined this squad after last week ended. You can claim from next week.")
      const wk = await s.read(`squadWeek/${lw}`)
      const spent = wk?.spent ?? 0
      if (spent + v.per > (cfg.squadBudget ?? 50 * USD)) fail("This week's squad bonus budget has run out.")
      const pool = await s.read("config/pool")
      if (!pool || pool.balance < v.per + 5_000_000) fail("The prize pool is being topped up. Try again later.")
      s.put(`squadClaim/${uid}/w/${lw}`, { amount: v.per, at: now })
      s.put(`squadWeek/${lw}`, { spent: spent + v.per })
      if (sq.lastWeek !== lw) s.put(`squads/${own.sid}`, { ...sq, streak: v.nextStreak, lastWeek: lw })
      s.put(`accruals/${uid}/list/squad_${lw}`, { kind: "squad", amount: v.per, ref: `squad${lw}`, at: now, claimed: false })
      s.note(uid, "reward", `Your squad finished its weekly goals: ${(v.per / 1e6).toFixed(2)} USDC added to Earn`, "earn")
      return { amount: v.per, message: `Squad bonus added: ${(v.per / 1e6).toFixed(2)} USDC. Collect it in Earn.` }
    }
    case "creatorBoardRefresh": {
      const m = monthOf(now)
      const [cur, prev] = await Promise.all([s.read(`cboard/${m}`), s.read(`cboard/${m - 1}`)])
      if (!prev?.final) {
        await cbCompute(s, m - 1, true, cfg)
        // New month: remember what everyone holds now, so this month's EMOS points start from zero.
        if (!(await s.read(`emosBase/${m}`))) {
          const all = await s.list("emosBoard", { limit: 5000 })
          const snap: Record<string, number> = {}
          for (const r of all) if ((r.total ?? 0) > 0) snap[String(r._key)] = Math.round(r.total)
          s.put(`emosBase/${m}`, { m, at: now, data: JSON.stringify(snap) })
        }
      }
      let old = false
      try { const r0 = JSON.parse(cur?.rows ?? "[]")[0]; old = !!r0 && (r0.pp === undefined || r0.a === undefined) } catch { old = true }
      if (!cur || old || now - cur.at > 3600) await cbCompute(s, m, false, cfg)
      return {}
    }
    case "creatorPrizeClaim": {
      const m = monthOf(now) - 1
      const doc = await s.read(`cboard/${m}`)
      if (!doc?.final) fail("Last month's board is not ready yet. Open the Creators tab and try again in a moment.")
      let rows: any[] = []
      try { rows = JSON.parse(doc.rows) } catch { rows = [] }
      const top = rows.filter((r) => r.u !== ADMIN && r.s >= doc.min && r.s > 0).slice(0, 10)
      const rank = top.findIndex((r) => r.u === uid)
      if (rank < 0) fail("You were not in last month's top 10 on the Creators board.")
      const days = cfg.cbWindow ?? 14
      const until = monthStart(m + 1) + days * 86400
      if (now > until) fail(`The ${days}-day claim window for last month's prize has closed.`)
      if (!activeVer(me, now)) fail("Verify your account to claim your Creators prize.")
      const key = `cPrize/${uid}/m/${m}`
      if (await s.read(key)) fail("You already claimed last month's prize.")
      const amount = Math.floor((CB_SPLIT[rank] * doc.pool) / 100)
      const pool = await s.read("config/pool")
      if (!pool || pool.balance < amount + 5_000_000) fail("The prize pool is being topped up. Try again later.")
      s.put(key, { amount, at: now })
      s.put(`accruals/${uid}/list/cprize_${m}`, { kind: "creator", amount, ref: `cprize${m}`, at: now, claimed: false })
      s.note(uid, "reward", `You placed #${rank + 1} on last month's Creators board: ${(amount / 1e6).toFixed(2)} USDC added to Earn`, "earn")
      return { rank: rank + 1, amount, message: `Prize added: ${(amount / 1e6).toFixed(2)} USDC. Collect it in Earn.` }
    }
    case "creatorJoin": {
      if (!cfg.creatorOn) fail("The Creators program is closed right now.")
      if (!d.accept) fail("Accept the Creators terms first.")
      if (await s.read(`creators/${uid}`)) return { message: "You are already a SoEarn Creator." }
      if (!me.verified && now - (me.joinedAt ?? now) < 3 * 86400) fail("Creators need a verified account or an account at least 3 days old.")
      s.put(`creators/${uid}`, { username: me.username, joinedAt: now, terms: "2026-12-11", posts: 0, earned: 0, version: 1 })
      return { message: "Welcome, Creator. Post with your tag and submit the link." }
    }
    case "creatorSubmit": {
      if (!cfg.creatorOn) fail("The Creators program is closed right now.")
      const cr = await s.read(`creators/${uid}`)
      if (!cr) fail("Join the Creators program first.")
      const hosts: Record<string, string[]> = { x: ["x.com", "twitter.com"], youtube: ["youtube.com", "youtu.be"], tiktok: ["tiktok.com"], instagram: ["instagram.com"], facebook: ["facebook.com", "fb.watch"], threads: ["threads.net", "threads.com"], reddit: ["reddit.com"], telegram: ["t.me"] }
      const platform = clean(d.platform, 20)
      if (!hosts[platform]) fail("Pick a platform.")
      let url = clean(d.url, 300)
      let host = ""
      try { const u = new URL(url); if (u.protocol !== "https:") fail("Use an https link."); host = u.hostname.replace(/^www\./, "").toLowerCase(); url = u.origin + u.pathname + u.search } catch (e) { if ((e as Error).message.includes("https")) throw e; fail("That is not a valid link.") }
      if (!hosts[platform].some((h) => host === h || host.endsWith("." + h))) fail(`That link is not from ${platform}.`)
      if (url.length < 25) fail("Paste the link to the post itself, not a profile.")
      let hsh = 5381
      for (let i = 0; i < url.length; i++) hsh = ((hsh * 33) ^ url.charCodeAt(i)) >>> 0
      const hk = `${hsh.toString(16)}${url.length}`
      if (await s.read(`creatorUrls/${hk}`)) fail("That post was already submitted.")
      const day = dayOf(now)
      if (await s.read(`creatorSub/${uid}/d/${day}`)) fail("One submission a day. Come back tomorrow.")
      const open = await s.list("creatorPosts", { filter: { userId: uid, status: "pending" }, limit: 4 })
      if (open.length >= 3) fail("You have 3 posts waiting for review. Wait for those first.")
      const dd = await s.read(`creatorDay/${day}`)
      if ((dd?.n ?? 0) >= cfg.creatorDaily) fail("Today's Creator slots are full. Try again tomorrow.")
      const id = s.id("c")
      s.put(`creatorUrls/${hk}`, { uid, at: now })
      s.put(`creatorSub/${uid}/d/${day}`, { at: now })
      s.put(`creatorDay/${day}`, { n: (dd?.n ?? 0) + 1, version: (dd?.version ?? 0) + 1 })
      s.put(`creatorPosts/${id}`, { userId: uid, username: me.username, platform, url, status: "pending", score: 0, reward: 0, paid: 0, bonus: 0, views: 0, note: "", at: now, reviewedAt: 0, releaseAt: 0, version: 1 })
      s.put(`creators/${uid}`, { ...cr, posts: (cr!.posts ?? 0) + 1, version: cr!.version + 1 })
      return { id, message: "Submitted. We review posts within a day or two." }
    }
    case "creatorReview": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80)
      const p = await s.read(`creatorPosts/${id}`)
      if (!p || p.status !== "pending") fail("This post is not waiting for review.")
      const note = clean(d.note ?? "", 200)
      if (d.decision === "reject") {
        s.put(`creatorPosts/${id}`, { ...p, status: "rejected", note, reviewedAt: now, version: p.version + 1 })
        s.note(p.userId, "reward", `Your Creator post was not approved${note ? `: ${note}` : "."}`, "creators")
        return { message: "Rejected." }
      }
      const score = num(d.score, 0, 100, "Score")
      const tier = CREATOR_TIERS.find(([min]) => score >= min)
      if (!tier) fail("Under 20 earns nothing. Reject it, or raise the score.")
      const reward = tier![1]
      const wk = weekOf(now)
      const wsp = await s.read(`creatorWeek/${wk}`)
      if (!d.force && (wsp?.spent ?? 0) + reward > cfg.creatorBudget) fail("This week's Creator budget would be exceeded. Tap Force to approve anyway.")
      s.put(`creatorWeek/${wk}`, { spent: (wsp?.spent ?? 0) + reward, version: (wsp?.version ?? 0) + 1 })
      s.put(`creatorPosts/${id}`, { ...p, status: "approved", score, reward, note, reviewedAt: now, releaseAt: now + 7 * 86400, wk, version: p.version + 1 })
      s.note(p.userId, "reward", `Your Creator post was approved: ${(reward / USD).toFixed(2)} USDC unlocks in 7 days. Keep the post public.`, "creators")
      return { message: `Approved at ${(reward / USD).toFixed(2)} USDC, unlocks in 7 days.` }
    }
    case "ocCheck": {
      const st = await ocStats(s, uid, me, cfg)
      const member = await s.read(`ocMembers/${uid}`)
      const bnd: any = await s.read(`ocBanned/${uid}`)
      const pnd: any = await s.read(`ocPending/${uid}`)
      const wk = weekOf(now)
      const pay = await s.list(`ocPay/${uid}/w`, { limit: 12 })
      return { on: cfg.ocOn, pending: !!(pnd && pnd.on === 1) && !member, joined: !!member && activeVer(me, now) && !(bnd && bnd.on === 1), ...st, score: st.week, need: { followers: cfg.ocFollowers, views: cfg.ocViews, posts: cfg.ocPosts, min: cfg.ocMin }, pool: cfg.ocPool, week: wk, weekEnds: (wk * 7 - 3 + 7) * 86400, pay: pay.map((x) => ({ week: x.week, amount: x.amount, score: x.score, status: x.status, releaseAt: x.releaseAt })) }
    }
    case "ocJoin": {
      if (!cfg.ocOn) fail("Original Content Rewards are closed right now.")
      if (!d.accept || !d.adult) fail("Confirm that you are 18 or older and accept the rules.")
      { const bn: any = await s.read(`ocBanned/${uid}`); if (bn && bn.on === 1) fail("You cannot join this program.") }
      if (await s.read(`ocMembers/${uid}`)) return { message: "You are already in." }
      const st = await ocStats(s, uid, me, cfg)
      if (!st.ok) fail("You do not meet all the requirements yet.")
      if (isAdmin) { s.put(`ocMembers/${uid}`, { at: now, version: 1 }); return { message: "You are in." } }
      const pj: any = await s.read(`ocPending/${uid}`)
      if (pj && pj.on === 1) return { message: "Your request is waiting for approval." }
      s.put(`ocPending/${uid}`, { at: now, on: 1, version: (pj?.version ?? 0) + 1 })
      return { message: "Request sent. You will be in once it is approved." }
    }
    case "ocSettle": {
      if (!isAdmin) fail("Admins only.")
      const wk = Math.floor(num(d.week ?? weekOf(now) - 1, 0, 100000, "week"))
      if (wk >= weekOf(now) && !d.force) fail("Wait until that week has ended.")
      if (await s.read(`ocDone/${wk}`)) fail("That week was already settled.")
      const r = await ocSettleWeek(s, wk, cfg, now)
      return { message: `Settled week ${wk}: ${r.n} creators, ${(r.paid / USD).toFixed(2)} USDC.` }
    }
    case "ocAuto": {
      // Settles last week by itself the first time anyone opens the program after the week ends.
      if (!cfg.ocAuto || !cfg.ocOn) return {}
      const wk = weekOf(now) - 1
      if (wk < 1 || (await s.read(`ocDone/${wk}`))) return {}
      const r = await ocSettleWeek(s, wk, cfg, now)
      return { settled: wk, n: r.n }
    }
    case "adminOcList": {
      if (!isAdmin) fail("Admins only.")
      const wk = weekOf(now)
      const rows = await s.list("ocMembers", { limit: 150 })
      const members = await Promise.all(rows.map(async (r) => {
        const u = String(r._key ?? "").split("/").pop() ?? ""
        const [usr, w, ban, pay] = await Promise.all([s.read(`users/${u}`), s.read(`ocWeek/${wk}/u/${u}`), s.read(`ocBanned/${u}`), s.list(`ocPay/${u}/w`, { limit: 6 })])
        return { uid: u, username: usr?.username ?? "", verified: activeVer(usr, now), joinedAt: r.at ?? 0, score: w?.score ?? 0, views: w?.views ?? 0, likes: w?.likes ?? 0, replies: w?.replies ?? 0, removed: !!(ban && ban.on === 1), pay: pay.map((x) => ({ week: x.week, amount: x.amount, status: x.status, releaseAt: x.releaseAt })) }
      }))
      members.sort((x, y) => y.score - x.score)
      const prow = (await s.list("ocPending", { limit: 100 })).filter((r: any) => r.on === 1)
      const pending = await Promise.all(prow.map(async (r: any) => { const u = String(r._key ?? "").split("/").pop() ?? ""; const usr = await s.read(`users/${u}`); return { uid: u, username: usr?.username ?? "", verified: activeVer(usr, now), at: r.at ?? 0 } }))
      return { members, pending, week: wk, settled: !!(await s.read(`ocDone/${wk - 1}`)) }
    }
    case "adminHoldEarnings": {
      if (!isAdmin) fail("Admins only.")
      const until = d.until ? Math.floor(num(d.until, now + 60, now + 3650 * 86400, "Release date")) : now + Math.floor(num(d.days ?? 60, 1, 365, "Days")) * 86400
      const min = Math.floor(num(d.min ?? 1, 0, 1e12, "Minimum"))
      const cap = Math.min(40, Number(d.max) || 40)
      const rows = await s.listAll("wallets")
      let n = 0, total = 0
      for (const r of rows) {
        if (n >= cap) break
        const u = String(r._key ?? "").split("/").pop() ?? ""
        if (!u || u === ADMIN) continue
        const w = await s.wallet(u)
        const earned = w.available - (w.locked ?? 0)
        const cur = w.hold ?? 0
        if ((cur > 0 && !(d.topup && earned > cur)) || earned < min || earned <= 0) { s.wallets.delete(u); continue }
        if (cur > 0) { total += earned - cur; w.hold = earned; w.holdUntil = Math.max(w.holdUntil ?? 0, until); n++; continue }
        w.hold = earned; w.hspent = 0; w.holdUntil = until
        n++; total += earned
        if (d.notify) s.note(u, "reward", `Your earnings of ${(earned / USD).toFixed(2)} USDC are under review. You can use them in the app. They can be withdrawn after ${new Date(until * 1000).toDateString()}.`, "wallet")
      }
      s.audit("adminHoldEarnings", `${n} users, ${(total / USD).toFixed(2)} USDC`)
      return { message: `Held ${(total / USD).toFixed(2)} USDC across ${n} users.`, users: n, more: n >= cap }
    }
    case "adminHoldDate": {
      if (!isAdmin) fail("Admins only.")
      const until = Math.floor(num(d.until, now + 60, now + 3650 * 86400, "Release date"))
      const rows = await s.listAll("wallets")
      let n = 0
      for (const r of rows) {
        if (n >= 90) break
        const u = String(r._key ?? "").split("/").pop() ?? ""
        if (!u) continue
        const w = await s.wallet(u)
        if ((w.hold ?? 0) > 0 && w.holdUntil !== until) { w.holdUntil = until; n++ } else s.wallets.delete(u)
      }
      return { message: `Release date set for ${n} users.`, users: n, more: n >= 90 }
    }
    case "adminUserSearch": {
      if (!isAdmin) fail("Admins only.")
      const q = clean(d.q, 40).replace(/^@/, "").toLowerCase()
      if (q.length < 2) return { users: [] }
      const out: { id: string; username: string }[] = []
      let cursor: string | undefined
      for (let page = 0; page < 8 && out.length < 8; page++) {
        const res: any = await s.b.get("users", cursor ? { limit: 1000, cursor } : { limit: 1000 })
        const rows: any[] = Array.isArray(res) ? res : (res?.data ?? [])
        for (const r of rows) {
          const u: any = unwrap(r)
          const name = String(u.username ?? "")
          if (name.toLowerCase().includes(q)) { out.push({ id: String(r.id ?? String(r._id ?? "").split("/").pop() ?? ""), username: name }); if (out.length >= 8) break }
        }
        cursor = Array.isArray(res) ? undefined : (res?.nextCursor ?? undefined)
        if (!cursor) break
      }
      return { users: out }
    }
    case "adminWalletInfo": {
      if (!isAdmin) fail("Admins only.")
      const claim: any = await s.read(`usernames/${clean(d.username, 40).replace(/^@/, "").toLowerCase()}`)
      const u = String(claim?.ownerUserId ?? "")
      if (!u) fail("User not found.")
      const w = await s.wallet(u)
      return { available: w.available, locked: w.locked ?? 0, hold: w.hold ?? 0, spent: w.spent ?? 0, lifetime: w.lifetime, pending: w.pending }
    }
    case "adminJoined": {
      if (!isAdmin) fail("Admins only.")
      const rows = await s.listAll("users", 12)
      return { ids: rows.map((r) => String(r._key)), joined: rows.map((r) => Number(r.joinedAt ?? 0)) }
    }
    case "userSearch": {
      const q = clean(d.q, 40).replace(/^@/, "").toLowerCase()
      if (q.length < 2) return { users: [] }
      const rows = await s.listAll("users", 12)
      const hit = rows.filter((r) => String(r.username ?? "").toLowerCase().includes(q))
      hit.sort((a, b) => {
        const an = String(a.username).toLowerCase(), bn = String(b.username).toLowerCase()
        return (Number(bn.startsWith(q)) - Number(an.startsWith(q))) || (Number(b.xp ?? 0) - Number(a.xp ?? 0))
      })
      return { users: hit.slice(0, 15).map((r) => ({ id: String(r._key), username: String(r.username), avatar: r.avatar ?? "", verified: !!r.verified, badge: r.badge ?? "" })) }
    }
    case "adminHoldSet": {
      if (!isAdmin) fail("Admins only.")
      let u = clean(d.userId, 80)
      if (!u && d.username) {
        const nm = clean(d.username, 40).replace(/^@/, "").toLowerCase()
        const claim: any = await s.read(`usernames/${nm}`)
        u = String(claim?.ownerUserId ?? "")
        if (!u) fail("User not found.")
      }
      if (!u) fail("Pick a user.")
      const w = await s.wallet(u)
      const earned = Math.max(0, w.available - (w.locked ?? 0))
      if (d.until) w.holdUntil = Math.floor(num(d.until, now + 60, now + 3650 * 86400, "Release date"))
      else if (!(w.hold ?? 0)) fail("Choose a release date.")
      if (d.amount !== undefined && d.amount !== "" && d.amount !== null) w.hold = Math.min(earned, Math.floor(num(d.amount, 0, 1e12, "Amount")))
      else if (!(w.hold ?? 0)) w.hold = earned
      if (!(w.hold ?? 0)) { w.holdUntil = 0; w.hspent = 0 }
      return { message: w.hold ? `Holding ${(w.hold / USD).toFixed(2)} USDC.` : "Nothing to hold." }
    }
    case "adminChainBalances": {
      if (!isAdmin) fail("Admins only.")
      const off = Math.max(0, Math.floor(Number(d.offset) || 0)), lim = 100
      const all = (await s.list("users", { limit: 1000 })).filter((u) => u.address && SOL_ADDR.test(String(u.address)))
      const rows = all.slice(off, off + lim).map((u) => ({ uid: String(u._key), username: String(u.username ?? ""), address: String(u.address), sol: 0, usdc: 0 }))
      if (rows.length) {
        const atas = await Promise.all(rows.map(async (r) => b58enc(await ataOf(b58dec(r.address), USDC_MINT))))
        const a = await helius(s, "getMultipleAccounts", [rows.map((r) => r.address), { encoding: "jsonParsed" }], `cbs${off}`).catch(() => null)
        const b = await helius(s, "getMultipleAccounts", [atas, { encoding: "jsonParsed" }], `cbu${off}`).catch(() => null)
        rows.forEach((r, i) => {
          r.sol = Number(a?.value?.[i]?.lamports ?? 0) / 1e9
          r.usdc = Number(b?.value?.[i]?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0)
        })
      }
      const price = await solPrice(s)
      return { rows, price: price / 1e6, total: all.length, next: off + lim < all.length ? off + lim : null }
    }
    case "adminHoldList": {
      if (!isAdmin) fail("Admins only.")
      const rows = await s.listAll("wallets")
      const held: any[] = []
      let free = 0
      for (const r of rows) {
        const u = String(r._key ?? "").split("/").pop() ?? ""
        const hold = Number(r.hold ?? 0), until = Number(r.holdUntil ?? 0)
        if (hold > 0 && until > now) held.push({ uid: u, hold, until, available: Number(r.available ?? 0), locked: Number(r.locked ?? 0) })
        else if (u !== ADMIN && Number(r.available ?? 0) - Number(r.locked ?? 0) > 0) free++
      }
      const out = await Promise.all(held.map(async (h) => ({ ...h, username: (await s.read(`users/${h.uid}`))?.username ?? h.uid.slice(0, 6) })))
      out.sort((a, b) => b.hold - a.hold)
      return { held: out, total: out.reduce((a, h) => a + h.hold, 0), notHeld: free }
    }
    case "adminHoldRelease": {
      if (!isAdmin) fail("Admins only.")
      const u = clean(d.userId, 80)
      const w = await s.wallet(u)
      w.hold = 0; w.hspent = 0; w.holdUntil = 0
      return { message: "Released." }
    }
    case "adminOcDecide": {
      if (!isAdmin) fail("Admins only.")
      const u = clean(d.userId, 80)
      const pj: any = await s.read(`ocPending/${u}`)
      if (!u || !pj || pj.on !== 1) fail("No request from that user.")
      s.put(`ocPending/${u}`, { at: now, on: 0, version: pj.version + 1 })
      if (d.approve) {
        if (!(await s.read(`ocMembers/${u}`))) s.put(`ocMembers/${u}`, { at: now, version: 1 })
        s.note(u, "reward", "You are in Original Content Rewards. Post original content and earn from verified engagement.", "hub?tab=original")
        return { message: "Approved." }
      }
      s.note(u, "reward", "Your request to join Original Content Rewards was not approved this time.", "hub?tab=original")
      return { message: "Declined." }
    }
    case "adminOcRemove": {
      if (!isAdmin) fail("Admins only.")
      const u = clean(d.userId, 80)
      if (!u || !(await s.read(`ocMembers/${u}`))) fail("That user is not in the program.")
      const prev = await s.read(`ocBanned/${u}`)
      const on = d.restore ? 0 : 1
      s.put(`ocBanned/${u}`, { at: now, on, version: (prev?.version ?? 0) + 1 })
      if (on) s.note(u, "reward", "You were removed from Original Content Rewards.", "creators")
      return { message: on ? "Removed from the program." : "Restored to the program." }
    }
    case "ocCollect": {
      const wk = Math.floor(num(d.week, 0, 100000, "week"))
      const p = await s.read(`ocPay/${uid}/w/${wk}`)
      if (!p) fail("Nothing to collect.")
      if (p.status !== "held") fail("This reward is not waiting to unlock.")
      if (now < p.releaseAt) fail("Still in the 7 day hold.")
      const pool = await loadPool(s)
      if (pool.balance < p.amount) fail("The reward pool is empty right now. Your reward is safe. Try again later.")
      pool.balance -= p.amount; pool.paidOut += p.amount
      savePool(s, pool)
      s.put(`ocPay/${uid}/w/${wk}`, { ...p, status: "paid", version: p.version + 1 })
      await s.move(uid, "creator", p.amount, "available", `Original Content Rewards, week ${wk}`, `oc${wk}`)
      s.note(uid, "reward", `Original Content reward unlocked: ${(p.amount / USD).toFixed(2)} USDC added to your balance.`, "wallet")
      return { message: `${(p.amount / USD).toFixed(2)} USDC added to your balance.` }
    }
    case "ocCancel": {
      if (!isAdmin) fail("Admins only.")
      const u = clean(d.userId, 80)
      const wk = Math.floor(num(d.week, 0, 100000, "week"))
      const p = await s.read(`ocPay/${u}/w/${wk}`)
      if (!p || p.status !== "held") fail("Only a reward still in the hold can be cancelled.")
      s.put(`ocPay/${u}/w/${wk}`, { ...p, status: "cancelled", version: p.version + 1 })
      s.note(u, "reward", "Your Original Content reward was cancelled: it broke the rules.", "creators")
      return { message: "Cancelled." }
    }
    case "creatorCollect": {
      const id = clean(d.id, 80)
      const p = await s.read(`creatorPosts/${id}`)
      if (!p || p.userId !== uid) fail("Post not found.")
      if (p.status !== "approved") fail("This reward is not waiting to unlock.")
      if (now < p.releaseAt) fail("Still in the 7 day hold.")
      const pool = await loadPool(s)
      if (pool.balance < p.reward) fail("The reward pool is empty right now. Your reward is safe. Try again later.")
      pool.balance -= p.reward; pool.paidOut += p.reward
      savePool(s, pool)
      s.put(`creatorPosts/${id}`, { ...p, status: "paid", paid: p.reward, version: p.version + 1 })
      await s.move(uid, "creator", p.reward, "available", "SoEarn Creators reward", `creator_${id}`)
      const cr = await s.read(`creators/${uid}`)
      if (cr) s.put(`creators/${uid}`, { ...cr, earned: (cr.earned ?? 0) + p.reward, version: cr.version + 1 })
      s.note(uid, "reward", `Creator reward unlocked: ${(p.reward / USD).toFixed(2)} USDC added to your balance.`, "wallet")
      return { message: `${(p.reward / USD).toFixed(2)} USDC added to your balance.` }
    }
    case "creatorCancel": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80)
      const p = await s.read(`creatorPosts/${id}`)
      if (!p || p.status !== "approved") fail("Only a post still in the hold can be cancelled.")
      const wsp = p.wk ? await s.read(`creatorWeek/${p.wk}`) : null
      if (wsp) s.put(`creatorWeek/${p.wk}`, { spent: Math.max(0, wsp.spent - p.reward), version: wsp.version + 1 })
      const note = clean(d.note ?? "Post removed or against the rules.", 200)
      s.put(`creatorPosts/${id}`, { ...p, status: "cancelled", note, version: p.version + 1 })
      s.note(p.userId, "reward", `Your Creator reward was cancelled: ${note}`, "creators")
      return { message: "Cancelled." }
    }
    case "creatorBonus": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80)
      const p = await s.read(`creatorPosts/${id}`)
      if (!p || p.status !== "paid") fail("View bonuses are for posts already paid.")
      const views = num(d.views, 0, 1e9, "Views")
      const t = CREATOR_VIEW_TIERS.find(([v]) => views >= v)
      if (!t) fail("Under 5,000 views earns no bonus.")
      const add = t![1] - p.reward - (p.bonus ?? 0)
      if (add <= 0) fail("This post already has that bonus.")
      s.put(`creatorPosts/${id}`, { ...p, bonus: (p.bonus ?? 0) + add, views, version: p.version + 1 })
      s.put(`accruals/${p.userId}/list/creatorb_${id}_${t![0]}`, { kind: "creator", amount: add, ref: id, at: now, claimed: false })
      const cr = await s.read(`creators/${p.userId}`)
      if (cr) s.put(`creators/${p.userId}`, { ...cr, earned: (cr.earned ?? 0) + add, version: cr.version + 1 })
      s.note(p.userId, "reward", `View bonus: your Creator post hit ${views.toLocaleString()} views. ${(add / USD).toFixed(2)} USDC added to Earn.`, "earn")
      return { message: `Bonus ${(add / USD).toFixed(2)} USDC added.` }
    }
    case "skrActivate": {
      const cur = await s.read(`skrFaucet/${uid}`)
      if (cur && now < cur.start + 86400) fail("Your faucet is already running.")
      // A finished window has fully paid out 1 SKR (6 decimals); bank it once and start the next one.
      const banked = (cur?.banked ?? 0) + (cur && !cur.done ? 1_000_000 : 0)
      s.put(`skrFaucet/${uid}`, { banked, start: now, runs: (cur?.runs ?? 0) + 1, done: false, version: (cur?.version ?? 0) + 1 })
      await addWin(s, uid, me.username, me.avatar, "skr_on", 1_000_000)
      await bump(s, uid, "faucet")
      await sqTick(s, uid, "faucet")
      return { message: "Faucet activated. 1 SKR will flow over the next 24 hours." }
    }
    case "skrClaim": {
      const address = clean(d.address, 44)
      if (!SOL_ADDR.test(address)) fail("Add a Solana wallet first. Open Wallet to create or connect one.")
      const cur = await s.read(`skrFaucet/${uid}`)
      if (!cur) fail("Activate the faucet first.")
      let banked = cur.banked ?? 0
      let done = !!cur.done
      // Staking rewards that have not been settled yet count toward this claim.
      const em = await emosGet(s, uid)
      const stk = emosSettle(em, now)
      if (stk > 0) { emosSave(s, uid, em, me); banked += stk }
      if (now >= cur.start + 86400 && !done) { banked += 1_000_000; done = true }
      if (banked < 1_000_000) fail("You can claim once you have at least 1 SKR.")
      // The same idempotency key for the same faucet state, so a double tap or retry can never send twice.
      // Strict guard: a create-only lock for this exact faucet state is written BEFORE anything is sent, so a second
      // claim (another tap, device or retry) cannot send too. It is released only if nothing was broadcast.
      const lockPath = `skrLocks/${uid}_${cur.version ?? 0}`
      const old = await s.read(lockPath)
      if (old && now - (old.at ?? 0) < 180) fail("Your claim is already on its way. Give it a moment.")
      if (old) await s.b.setMany([{ path: lockPath, document: null }])
      try { await s.b.setMany([{ path: lockPath, document: { uid, at: now } }]) } catch { fail("Your claim is already on its way. Give it a moment.") }
      let sig = ""
      try { sig = await skrSend(s, address, banked, `skr:${uid}:${cur.version ?? 0}`) }
      catch (e) { await s.b.setMany([{ path: lockPath, document: null }]).catch(() => {}); throw e }
      s.put(`skrFaucet/${uid}`, { ...cur, banked: 0, done, version: (cur.version ?? 0) + 1 })
      s.put(`skrPayouts/${s.id("k")}`, { userId: uid, username: me.username, amount: banked, address, status: "paid", sig, at: now, version: 1 })
      s.note(uid, "withdraw", `${(banked / 1e6).toFixed(2)} SKR was sent to your wallet`, "faucet")
      if (await addWin(s, uid, me.username, me.avatar, "skr", banked)) {
        // A real post in the feed (first claim of the day), with a link back to the faucet.
        const pid = s.id("p")
        const text = `Just withdrew ${(banked / 1e6).toFixed(2)} $SKR from the SoEarn faucet 🚰\n\nFree $SKR every 24 hours. Activate yours: https://soearn.emostically.com/faucet`
        s.put(`posts/${pid}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, createdAt: now, likes: 0, comments: 0, views: 0, eligibleViews: 0, version: 1 })
        s.put(`users/${uid}`, { ...me, posts: (me.posts ?? 0) + 1, lastPostAt: now, version: me.version + 1 })
      }
      return { message: `${(banked / 1e6).toFixed(2)} SKR sent to your wallet.` }
    }
    case "launchInfo": {
      const cfgDoc: any = await s.read("launchCfg/v2")
      let feeClaimer = ""
      try { const { pub } = await payoutKey(s); feeClaimer = b58enc(pub) } catch { feeClaimer = "" }
      const last: any = await s.read(`launchLimit/${uid}`)
      return { config: cfgDoc?.address ?? "", feeClaimer, verified: !!me.verified, nextAt: last?.at ? last.at + 86400 : 0, admin: isAdmin }
    }
    case "adminSetLaunchConfig": {
      if (!isAdmin) fail("Admins only.")
      const address = clean(d.address, 60)
      if (!SOL_ADDR.test(address)) fail("That is not a valid address.")
      const cur: any = await s.read("launchCfg/v2")
      s.put("launchCfg/v2", { address, at: now, version: (cur?.version ?? 0) + 1 })
      return { message: "Launch config saved." }
    }
    case "adminRemoveLaunch": {
      if (!isAdmin) fail("Admins only.")
      const mint = clean(d.mint, 60)
      const l: any = await s.read(`launches/${mint}`)
      if (!l) fail("Launch not found.")
      s.put(`launches/${mint}`, null)
      s.put(`launchByPost/${l.postId}`, null)
      return { message: "Removed from SoEarn. The token itself stays on-chain." }
    }
    case "adminSignFees": {
      // Signs a fee-claim transaction built in the admin's app. Only the Meteora launch program and token housekeeping are allowed.
      if (!isAdmin) fail("Admins only.")
      let msg: Uint8Array
      try { msg = Uint8Array.from(atob(String(d.message ?? "")), (ch) => ch.charCodeAt(0)) } catch { fail("That claim could not be read."); msg = new Uint8Array() }
      if (msg.length < 100 || msg.length > 1232 || (msg[0] & 0x80)) fail("That claim could not be read.")
      const { key, pub } = await payoutKey(s)
      let o = 0
      const sv = () => { let v = 0, sh = 0; for (;;) { const b = msg[o++]; v |= (b & 0x7f) << sh; if (!(b & 0x80)) return v; sh += 7 } }
      if (msg[o++] !== 1) fail("That claim needs the fee wallet to sign alone.")
      o += 2
      const nk = sv(), keys: string[] = []
      for (let i = 0; i < nk; i++) { keys.push(b58enc(msg.subarray(o, o + 32))); o += 32 }
      if (keys[0] !== b58enc(pub)) fail("That claim is not for the fee wallet.")
      o += 32
      const ni = sv()
      if (ni < 1 || ni > 12) fail("That claim has an unexpected shape.")
      const pubB = b58enc(pub)
      const ixs: { prog: string; accts: number[]; data: Uint8Array }[] = []
      for (let i = 0; i < ni; i++) {
        const prog = keys[msg[o++]]
        const na = sv(); const accts = Array.from(msg.subarray(o, o + na)); o += na
        const dl = sv(); const data = msg.subarray(o, o + dl); o += dl
        ixs.push({ prog, accts, data })
      }
      const OK = new Set(["dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", TOKEN_PROG, ATA_PROG, SYS_PROG, "ComputeBudget111111111111111111111111111111"])
      // Temporary wrapped-SOL accounts must be closed back to the fee wallet in the same transaction.
      const closed = new Set(ixs.filter((x) => x.prog === TOKEN_PROG && x.data[0] === 9 && keys[x.accts[1]] === pubB).map((x) => keys[x.accts[0]]))
      for (const x of ixs) {
        if (!OK.has(x.prog)) fail("That claim touches something it should not.")
        if (x.prog !== SYS_PROG) continue
        const kind = x.data[0]
        const bad = () => fail("That claim moves SOL, which is not allowed.")
        if (kind === 2) {
          const lamports = new DataView(x.data.buffer, x.data.byteOffset, x.data.byteLength).getBigUint64(4, true)
          if (x.data.length !== 12 || lamports > 20_000_000n || keys[x.accts[0]] !== pubB || !closed.has(keys[x.accts[1]])) bad()
        } else if ([1, 8, 9, 10].includes(kind)) {
          if (keys[x.accts[0]] === pubB) bad()
        } else bad()
      }
      const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, msg))
      const tx = cat(cu16(1), sig, msg)
      let b64 = ""; for (let i = 0; i < tx.length; i += 3000) b64 += String.fromCharCode(...tx.subarray(i, i + 3000)); b64 = btoa(b64)
      const sent = await rpcWrite(s, "sendTransaction", [b64, { encoding: "base64", preflightCommitment: "confirmed" }]).catch((e) => fail(`Solana refused that: ${String((e as Error).message).slice(0, 120)}`))
      return { sig: sent }
    }
    case "launchDraft": {
      const cfgDoc: any = await s.read("launchCfg/v2")
      if (!cfgDoc?.address) fail("Token launches are not open yet.")
      const postId = clean(d.postId, 80)
      const post: any = await s.read(`posts/${postId}`)
      if (!post || post.authorId !== uid) fail("Launch from one of your own posts.")
      if (await s.read(`launchByPost/${postId}`)) fail("This post already launched a token.")
      const name = clean(d.name, 32), symbol = clean(d.symbol, 10).replace(/^\$/, "").toUpperCase()
      if (name.length < 2) fail("Enter a token name.")
      if (!/^[A-Z0-9]{2,10}$/.test(symbol)) fail("The ticker must be 2 to 10 letters or numbers.")
      const image = clean(d.image, 300)
      if (!/^https:\/\//.test(image)) fail("Add a logo first.")
      const id = s.id("m")
      s.put(`launchMeta/${id}`, { uid, postId, name, symbol, description: clean(d.description, 600), image, x: clean(d.x, 120), tg: clean(d.tg, 120), at: now })
      return { id, config: cfgDoc.address }
    }
    case "launchRecord": {
      const id = clean(d.id, 80)
      const meta: any = await s.read(`launchMeta/${id}`)
      if (!meta || meta.uid !== uid) fail("Launch not found.")
      const mint = clean(d.mint, 60), pool = clean(d.pool, 60), creator = clean(d.creator, 60)
      if (!SOL_ADDR.test(mint) || !SOL_ADDR.test(pool) || !SOL_ADDR.test(creator)) fail("Invalid launch details.")
      const info = await helius(s, "getAccountInfo", [pool, { encoding: "base64" }], `launch:${pool}`).catch(() => null)
      if (!info?.value || info.value.owner !== "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN") fail("The pool is not confirmed on-chain yet. Wait a few seconds and try again.")
      const already = await s.read(`launches/${mint}`)
      if (!already) await bump(s, uid, "launch")
      if (!already) autoPost(s, uid, me, `🚀 @${me.username} just launched $${meta.symbol} (${meta.name}) from a SoEarn post.\n\nTrade it: https://soearn.emostically.com/p/${meta.postId}`)
      s.put(`launches/${mint}`, { mint, pool, uid, creator, postId: meta.postId, name: meta.name, symbol: meta.symbol, image: meta.image, at: now })
      s.put(`launchByPost/${meta.postId}`, { mint, at: now })
      s.put(`launchLimit/${uid}`, { at: now, version: ((await s.read(`launchLimit/${uid}`) as any)?.version ?? 0) + 1 })
      s.note(uid, "launch", `${meta.name} ($${meta.symbol}) is live.`, "feed")
      return { message: "Token launched." }
    }
    case "swapDone": {
      // A swap made in SoEarn counts for the swap missions once: it must be confirmed, signed by the user's own wallet, and go through Jupiter or a Meteora pool.
      const sig = clean(d.sig, 100)
      if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sig)) fail("That is not a valid transaction signature.")
      const key = sig.slice(0, 60)
      if (await s.read(`swapSigs/${key}`)) return { message: "Already counted.", counted: false }
      const tx = await helius(s, "getTransaction", [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }], `swap${key.slice(0, 20)}`).catch(() => null)
      if (!tx) fail("Not confirmed yet.")
      if (tx.meta?.err) fail("That swap failed.")
      const keys: string[] = (tx.transaction?.message?.accountKeys ?? []).map((k: any) => (typeof k === "string" ? k : k.pubkey))
      // The signer must be a wallet that belongs to this account: the profile wallet, the wallet it signed in with, or its Cherry wallet.
      const mine = [me.address, (s.c as any)?.user?.address, s.cherry?.wallet, s.cherryWallet].filter((x) => typeof x === "string" && x)
      if (!mine.includes(keys[0])) fail("That swap was not made by your wallet.")
      const PROGS = ["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG"]
      if (!keys.some((k) => PROGS.includes(k))) fail("That is not a swap.")
      if (tx.blockTime && now - tx.blockTime > 3600) fail("That swap is too old.")
      // Swap size in micro-dollars from the USDC leg, or from the SOL leg priced by the on-chain oracle.
      const addr = keys[0]
      const idx = 0
      const usdcOf = (arr: any[]) => arr.filter((b) => b.owner === addr && b.mint === USDC_M).reduce((n, b) => n + Number(b.uiTokenAmount?.amount ?? 0), 0)
      let vol = Math.abs(usdcOf(tx.meta?.postTokenBalances ?? []) - usdcOf(tx.meta?.preTokenBalances ?? []))
      if (!vol && idx >= 0) {
        const lam = Math.abs(Number(tx.meta?.postBalances?.[idx] ?? 0) - Number(tx.meta?.preBalances?.[idx] ?? 0))
        if (lam > 20_000_000) vol = Math.round((lam / 1e9) * (await solPrice(s).catch(() => 0)))
      }
      s.put(`swapSigs/${key}`, { uid, at: now })
      await bump(s, uid, "swap")
      // A mystery box: 1 SKR to 100 SKR by swap size, a few a day, with a daily budget.
      const tiers: [number, number, number][] = [[50, 1, 5], [200, 5, 20], [500, 20, 50], [Infinity, 50, 100]]
      let box: { id: string; min: number; max: number } | null = null
      let why = vol < 5 * USD ? "small" : ""
      if (cfg.swapBoxOn && vol >= 5 * USD) {
        const [, lo, hi] = tiers.find((x) => vol <= x[0] * USD)!
        const dk = `swapBoxDay/${uid}/d/${dayOf(now)}`
        const dd = await s.read(dk)
        const tot = await s.read(`swapBoxTotal/${dayOf(now)}`)
        if ((tot?.paid ?? 0) + hi * 1e6 <= cfg.swapBoxCap) {
          const id = s.id("sb")
          s.put(`swapBoxes/${uid}/b/${id}`, { sig: key, vol, min: lo * 1e6, max: hi * 1e6, status: "ready", reward: 0, at: now, version: 1 })
          s.put(dk, { n: (dd?.n ?? 0) + 1, version: (dd?.version ?? 0) + 1 })
          box = { id, min: lo, max: hi }
        } else why = "budget"
      }
      await sweepWsol(s).catch(() => null)
      return { message: "Swap counted.", counted: true, vol, box, why }
    }
    case "swapBoxOpen": {
      const id = clean(d.id, 80)
      const b = await s.read(`swapBoxes/${uid}/b/${id}`)
      if (!b) fail("That box is gone.")
      if (b.status !== "ready") fail("That box was already opened.")
      const u = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296
      const skr = Math.round(((b.min + (b.max - b.min) * u * u) / 1e6) * 100) / 100
      const reward = Math.round(skr * 100) * 10_000
      const tk = `swapBoxTotal/${dayOf(now)}`
      const tot = await s.read(tk)
      s.put(tk, { paid: (tot?.paid ?? 0) + reward, version: (tot?.version ?? 0) + 1 })
      s.put(`swapBoxes/${uid}/b/${id}`, { ...b, status: "opened", reward, openedAt: now, version: b.version + 1 })
      const f = await s.read(`skrFaucet/${uid}`)
      s.put(`skrFaucet/${uid}`, f ? { ...f, banked: (f.banked ?? 0) + reward, version: (f.version ?? 0) + 1 } : { banked: reward, start: 0, runs: 0, done: true, version: 1 })
      s.note(uid, "reward", `Swap box: +${skr} SKR added to your SKR balance. Withdraw it from the faucet.`, "faucet")
      autoPost(s, uid, me, `🎁 @${me.username} just made a swap on SoEarn and won ${skr} $SKR from the swap box.\n\nSwap now: https://soearn.emostically.com/wallet?swap=1`)
      return { reward, skr }
    }
    case "swapFeeFor": {
      // A fee account for any token that is swapped, opened once in the fee wallet so the swap fee can be paid in that token.
      const mint = clean(d.mint, 60)
      if (!SOL_ADDR.test(mint)) fail("Invalid token.")
      const { pub } = await payoutKey(s)
      const ata = b58enc(await ataOf(pub, mint))
      const have = await helius(s, "getAccountInfo", [ata, { encoding: "base64" }], `fa:${ata}`).catch(() => null)
      if (have?.value) return { account: ata }
      const mi = await helius(s, "getAccountInfo", [mint, { encoding: "base64" }], `fm:${mint}`).catch(() => null)
      if (!mi?.value || mi.value.owner !== TOKEN_PROG) return { account: "" }
      const dk = `swapBoxTotal/fa${dayOf(now)}`
      const dd = await s.read(dk)
      if ((dd?.paid ?? 0) >= 40) return { account: "" }
      const st = await helius(s, "getBalance", [b58enc(pub)], `fb:${now}`).catch(() => null)
      if (Number(st?.value ?? 0) < 15_000_000) return { account: "" }
      await sendIxs(s, [createAta(pub, b58dec(ata), pub, mint)])
      s.put(dk, { paid: (dd?.paid ?? 0) + 1, version: (dd?.version ?? 0) + 1 })
      return { account: ata }
    }
    case "adminWalletExport": {
      // Admin only: the private key of the payout and fee wallet, for importing it into a wallet app.
      if (!isAdmin) fail("Admins only.")
      if (d.confirm !== "EXPORT") fail("Type EXPORT to confirm.")
      const seedB64 = await (s.c as any).secrets?.get("SKR_PAYOUT_SEED")
      if (!seedB64) fail("The wallet is not set up yet.")
      const seed = Uint8Array.from(atob(String(seedB64)), (ch) => ch.charCodeAt(0))
      const { pub } = await payoutKey(s)
      s.audit("walletExport", b58enc(pub).slice(0, 12))
      return { address: b58enc(pub), secret: b58enc(cat(seed, pub)) }
    }
    case "swapFeeInfo": {
      const bps = cfg.swapFeeBps
      if (!(bps > 0)) return { bps: 0, accounts: {} }
      const seed = await (s.c as any).secrets?.get("SKR_PAYOUT_SEED")
      if (!seed) return { bps: 0, accounts: {} }
      const { pub } = await payoutKey(s)
      const accounts: Record<string, string> = {}
      for (const m of [WSOL_MINT, USDC_M, "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"]) {
        const a = b58enc(await ataOf(pub, m))
        const info = await helius(s, "getAccountInfo", [a, { encoding: "base64" }], `fee:${a}`).catch(() => null)
        if (info?.value) accounts[m] = a
      }
      return { bps, accounts }
    }
    case "adminFeeLog": {
      if (!isAdmin) fail("Admins only.")
      const { pub } = await payoutKey(s)
      const out: Record<string, unknown> = {}
      for (const m of [WSOL_MINT, USDC_M]) {
        const a = b58enc(await ataOf(pub, m))
        const sigs = await helius(s, "getSignaturesForAddress", [a, { limit: 8 }], `feelog:${a}`).catch(() => [])
        const bal = await helius(s, "getTokenAccountBalance", [a], `feebal:${a}`).catch(() => null)
        out[m === WSOL_MINT ? "wsol" : "usdc"] = { account: a, raw: bal?.value?.amount ?? null, sigs: (sigs ?? []).map((x: any) => `${x.blockTime}:${String(x.signature).slice(0, 12)}:${x.err ? "err" : "ok"}`) }
      }
      return out
    }
    case "adminFeeSetup": {
      if (!isAdmin) fail("Admins only.")
      const { pub } = await payoutKey(s)
      const sig = await sendIxs(s, await Promise.all([WSOL_MINT, USDC_M].map(async (m) => createAta(pub, await ataOf(pub, m), pub, m))))
      s.audit("feeSetup", sig.slice(0, 20))
      return { message: "Fee accounts are ready.", sig }
    }
    case "adminSweep": {
      if (!isAdmin) fail("Admins only.")
      const mintStr = clean(d.mint, 44), to = clean(d.address, 44)
      if (!SOL_ADDR.test(to) || !SOL_ADDR.test(mintStr)) fail("Check the address and token.")
      const { pub } = await payoutKey(s)
      const owner = b58dec(to), mint = b58dec(mintStr)
      const src = await ataOf(pub, mintStr), dst = await ataOf(owner, mintStr)
      const bal = await helius(s, "getTokenAccountBalance", [b58enc(src)], `sweep:${mintStr}`)
      const have = Number(bal?.value?.amount ?? 0), dec = Number(bal?.value?.decimals ?? 0)
      const want = Number(d.amount ?? 0) > 0 ? Math.min(have, Number(d.amount)) : have
      if (!(want > 0)) fail("Nothing to send.")
      const amt = new Uint8Array(8); new DataView(amt.buffer).setBigUint64(0, BigInt(want), true)
      const sig = await sendIxs(s, [
        createAta(pub, dst, owner, mintStr),
        { program: b58dec(TOKEN_PROG), keys: [{ pk: src, signer: false, write: true }, { pk: mint, signer: false, write: false }, { pk: dst, signer: false, write: true }, { pk: pub, signer: true, write: false }], data: cat(Uint8Array.of(12), amt, Uint8Array.of(dec)) },
      ])
      s.audit("sweep", `${mintStr} ${want} ${to}`)
      return { message: "Sent.", sig }
    }
    case "adminSendSol": {
      // Sends normal SOL from the fee wallet. A small reserve always stays for network fees.
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.address, 44)
      if (!SOL_ADDR.test(to)) fail("Check the address.")
      const { pub } = await payoutKey(s)
      const bal = Number((await helius(s, "getBalance", [b58enc(pub)], "sendsol"))?.value ?? 0)
      const reserve = 10_000_000
      const max = bal - reserve
      const want = Number(d.amount ?? 0) > 0 ? Math.min(max, Math.floor(Number(d.amount))) : max
      if (!(want >= 1_000_000)) fail("Not enough SOL to send. The wallet keeps 0.01 SOL for fees.")
      const data = new Uint8Array(12); new DataView(data.buffer).setUint32(0, 2, true); new DataView(data.buffer).setBigUint64(4, BigInt(want), true)
      const sig = await sendIxs(s, [{ program: b58dec(SYS_PROG), keys: [{ pk: pub, signer: true, write: true }, { pk: b58dec(to), signer: false, write: true }], data }])
      s.audit("sendSol", `${want} ${to}`)
      return { message: `Sent ${(want / 1e9).toFixed(4)} SOL.`, sig }
    }
    case "adminUnwrap": {
      // Turns the fee wallet's wrapped SOL into normal SOL in the same wallet (closes the wrapped-SOL account).
      if (!isAdmin) fail("Admins only.")
      const { pub } = await payoutKey(s)
      const wsol = "So11111111111111111111111111111111111111112"
      const acc = await ataOf(pub, wsol)
      const sig = await sendIxs(s, [{ program: b58dec(TOKEN_PROG), keys: [{ pk: acc, signer: false, write: true }, { pk: pub, signer: false, write: true }, { pk: pub, signer: true, write: false }], data: Uint8Array.of(9) }, createAta(pub, acc, pub, wsol)])
      s.audit("unwrap", wsol)
      return { message: "Unwrapped to normal SOL.", sig }
    }
    case "adminSkrStatus": {
      if (!isAdmin) fail("Admins only.")
      const { pub } = await payoutKey(s)
      const addr = b58enc(pub)
      const sol = await helius(s, "getBalance", [addr], "skrsol")
      const toks = await helius(s, "getTokenAccountsByOwner", [addr, { mint: SKR_MINT }, { encoding: "jsonParsed" }], "skrbal")
      const skr = (toks?.value ?? []).reduce((n: number, a: any) => n + Number(a.account?.data?.parsed?.info?.tokenAmount?.amount ?? 0), 0)
      const all = await helius(s, "getTokenAccountsByOwner", [addr, { programId: TOKEN_PROG }, { encoding: "jsonParsed" }], "allbal").catch(() => null)
      const tokens = (all?.value ?? []).map((a: any) => ({ mint: a.account?.data?.parsed?.info?.mint, amount: Number(a.account?.data?.parsed?.info?.tokenAmount?.amount ?? 0), decimals: Number(a.account?.data?.parsed?.info?.tokenAmount?.decimals ?? 0) })).filter((t: any) => t.mint && t.amount > 0)
      let rpc = "ok"
      try { await rpcWrite(s, "getLatestBlockhash", [{ commitment: "confirmed" }]) } catch (e) { rpc = String((e as Error).message).slice(0, 80) }
      return { address: addr, sol: Number(sol?.value ?? sol ?? 0), skr, rpc, tokens }
    }
    case "adminSkrTest": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.address, 44), amount = num(d.amount, 1, 1e9, "Amount")
      const sig = await skrSend(s, to, amount, `skrtest:${s.rid}`)
      return { message: `Test sent: ${sig.slice(0, 16)}…`, sig }
    }
    case "adminSkrPay": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80), sig = clean(d.sig, 120)
      const k = await s.read(`skrPayouts/${id}`)
      if (!k || k.status !== "pending") fail("Not pending.")
      s.put(`skrPayouts/${id}`, { ...k, status: "paid", sig, version: k.version + 1 })
      s.note(k.userId, "withdraw", `${(k.amount / 1e6).toFixed(2)} SKR was sent to your wallet`, "faucet")
      s.audit("skrPaid", `${id} ${k.amount}`)
      return { message: "Marked as paid." }
    }
    case "adminSkrReject": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80)
      const k = await s.read(`skrPayouts/${id}`)
      if (!k || k.status !== "pending") fail("Not pending.")
      const f = await s.read(`skrFaucet/${k.userId}`)
      if (f) s.put(`skrFaucet/${k.userId}`, { ...f, banked: (f.banked ?? 0) + k.amount, version: (f.version ?? 0) + 1 })
      s.put(`skrPayouts/${id}`, { ...k, status: "rejected", version: k.version + 1 })
      s.note(k.userId, "withdraw", `Your SKR claim could not be sent. ${(k.amount / 1e6).toFixed(2)} SKR is back in your faucet`, "faucet")
      return { message: "Rejected and returned to the faucet." }
    }
    case "streakTouch": {
      const today = dayOf(now)
      const cur = await s.read(`checkins/${uid}`)
      if (cur?.last === today) return { streak: cur.streak, claimed: (cur.paid ?? cur.last) === today }
      const streak = streakNext(cur?.last ?? 0, today, cur?.streak ?? 0)
      s.put(`checkins/${uid}`, { last: today, streak, best: Math.max(cur?.best ?? 0, streak), total: cur?.total ?? 0, paid: cur?.paid ?? cur?.last ?? 0, version: (cur?.version ?? 0) + 1 })
      return { streak, claimed: false }
    }
    case "checkin": {
      const today = dayOf(now)
      const cur = await s.read(`checkins/${uid}`)
      if ((cur?.paid ?? cur?.last) === today) fail("You already checked in today.")
      const streak = streakNext(cur?.last ?? 0, today, cur?.streak ?? 0)
      const reward = cfg.checkinBase * Math.min(streak, 7)
      s.put(`checkins/${uid}`, { last: today, streak, best: Math.max(cur?.best ?? 0, streak), total: (cur?.total ?? 0) + 1, paid: today, version: (cur?.version ?? 0) + 1 })
      if (reward > 0) s.put(`accruals/${uid}/list/checkin_${today}`, { kind: "checkin", amount: reward, ref: String(today), at: now, claimed: false })
      giveXp(s, me, 10 + Math.min(streak, 7))
      await bump(s, uid, "checkin")
      await sqTick(s, uid, "checkin")
      return { streak, reward, message: `Day ${streak} checked in. +${10 + Math.min(streak, 7)} XP` }
    }
    case "taskCreate": {
      const title = clean(d.title, 80), instructions = clean(d.instructions, 800)
      if (title.length < 4) fail("Give the task a clear title.")
      if (instructions.length < 10) fail("Explain what people must do.")
      const category = d.campaign ? "Brand campaign" : CATEGORIES.includes(d.category) ? d.category : fail("Pick a category.")
      const campaign = !!d.campaign
      const imageProof = !!d.imageProof
      let icon = d.icon ? (/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{40,7800}$/.test(String(d.icon)) ? String(d.icon) : fail("That task image could not be used. Try another one.")) : ""
      if (d.iconFile) {
        const f = d.iconFile as { path?: unknown; url?: unknown }
        if (typeof f.path !== "string" || !f.path.startsWith(`postImages/${uid}/files/`) || typeof f.url !== "string" || !/^https:\/\/[^\s]{8,580}$/.test(f.url)) fail("That task image could not be used. Try another one.")
        icon = f.url
      }
      const verify = d.verify === "auto" && !campaign && !imageProof ? "auto" : "manual"
      const proof = d.proof === "link" || campaign ? "link" : "text"
      const minFollowers = 0
      const reward = num(d.reward, isAdmin ? 10000 : Math.max(cfg.minReward, 100000), 1000 * USD, isAdmin ? "Reward (minimum 0.01 USDC)" : "Reward (minimum 0.10 USDC)")
      const slots = num(d.slots, 1, cfg.maxSlots, "Slots")
      const days = num(d.days ?? 7, 1, 60, "Days open")
      const link = clean(d.link, 200)
      if (link && !/^https:\/\//.test(link)) fail("The reference link must start with https://")
      const total = reward * slots
      const ag = await s.read(`agents/${uid}`)
      if (ag) {
        const used = ag.day === dayOf(now) ? ag : { tasksToday: 0, spentToday: 0 }
        if (used.tasksToday + 1 > ag.maxTasks) fail(`This agent can create ${ag.maxTasks} tasks a day.`)
        if (used.spentToday + total > ag.maxSpend) fail(`This agent can fund ${(ag.maxSpend / USD).toFixed(0)} USDC of tasks a day.`)
        s.put(`agents/${uid}`, { ...ag, day: dayOf(now), tasksToday: used.tasksToday + 1, spentToday: used.spentToday + total, version: ag.version + 1 })
      }
      const fee = feeFor(total, cfg.taskFeeBps)
      const tid = s.id("t")
      await s.release(uid)
      await s.move(uid, "task_fund", -total, "available", `Escrow for "${title}"`, tid)
      if (fee > 0) await s.move(uid, "fee", -fee, "available", `Platform fee for "${title}"`, tid)
      const pool = await loadPool(s)
      pool.revenue += fee
      savePool(s, pool)
      s.put(`tasks/${tid}`, { creatorId: uid, creatorName: me.username, title, instructions, category, reward, slots, filled: 0, approved: 0, pending: 0, rejected: 0, escrow: total, budget: total, fee, verify, proof, link, campaign, minFollowers, icon, imageProof, deadline: now + days * 86400, status: "active", createdAt: now, version: 1 })
      giveXp(s, me, 3)
      await bump(s, uid, "create")
      return { taskId: tid, message: "Task is live. The budget is held in escrow." }
    }
    case "taskJoin": {
      const tid = clean(d.taskId, 80)
      let t = await s.read(`tasks/${tid}`)
      if (!t || t.status !== "active") fail("This task is not open.")
      if (t.creatorId === uid) fail("You cannot do your own task.")
      if (now > t.deadline) fail("This task has ended.")
      const mine = await s.read(`submissions/${tid}/list/${uid}`)
      const stale = !!mine && mine.status === "joined" && now - (mine.at ?? now) > JOIN_HOLD
      if (mine && !stale) fail("You already joined this task.")
      t = (await releaseStale(s, tid, t, uid)).t
      if (t.filled >= t.slots && !stale) fail("All slots are taken.")
      s.put(`submissions/${tid}/list/${uid}`, { workerId: uid, workerName: me.username, status: "joined", proof: "", at: now, reward: t.reward })
      s.put(`works/${uid}/list/${tid}`, { title: t.title, reward: t.reward, status: "joined", at: now })
      s.put(`tasks/${tid}`, { ...t, filled: stale ? t.filled : t.filled + 1, version: t.version + 1 })
      return { message: "Joined. Finish within 30 minutes and submit your proof, or your spot is released." }
    }
    case "taskRelease": {
      const tid = clean(d.taskId, 80)
      const t0 = await s.read(`tasks/${tid}`)
      const r = await releaseStale(s, tid, t0)
      if (r.n > 0) s.put(`tasks/${tid}`, { ...r.t, version: t0.version + 1 })
      return { released: r.n }
    }
    case "taskLeave": {
      const tid = clean(d.taskId, 80)
      const sub = await s.read(`submissions/${tid}/list/${uid}`)
      if (!sub || sub.status !== "joined") fail("You can only leave before submitting.")
      const t = await s.read(`tasks/${tid}`)
      s.put(`submissions/${tid}/list/${uid}`, null)
      s.put(`works/${uid}/list/${tid}`, null)
      if (t) s.put(`tasks/${tid}`, { ...t, filled: Math.max(0, t.filled - 1), version: t.version + 1 })
      return { message: "You left the task." }
    }
    case "taskSubmit": {
      const tid = clean(d.taskId, 80)
      const t = await s.read(`tasks/${tid}`)
      const sub = await s.read(`submissions/${tid}/list/${uid}`)
      if (!t) fail("Task not found.")
      if (!sub) fail("Your 30 minutes ran out and the spot was released. Join the task again.")
      if (sub.status !== "joined") fail("You already submitted this task.")
      if (now > t.deadline + 3600) fail("This task has ended.")
      let proof = clean(d.proof, 500)
      const imgs: Record<string, string> = {}
      if (t.imageProof) {
        const parts: unknown = d.image
        if (!Array.isArray(parts) || !parts.length || parts.length > 4 || parts.some((x) => typeof x !== "string" || x.length > 7600)) fail("Add an image as proof.")
        const whole = (parts as string[]).join("")
        if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{200,}$/.test(whole)) fail("That image could not be used. Try another one.")
        ;(parts as string[]).forEach((x, i) => { imgs[`img${i}`] = x })
        if (!proof) proof = "Image proof"
      } else {
        if (proof.length < 5) fail("Add your proof.")
        if (t.proof === "link" && !/^https:\/\/\S+$/.test(proof)) fail("Proof must be a link starting with https://")
      }
      if (t.verify === "auto") {
        // Automatic verification: a well-formed, unique proof is accepted. The reward is held as pending.
        const pool = proof.toLowerCase()
        const dup = await s.list(`proofs/${tid}/list`, { filter: { key: pool }, limit: 1 })
        if (dup.length) fail("That exact proof was already used on this task.")
        s.put(`proofs/${tid}/list/${uid}`, { key: pool, at: now })
        await s.move(uid, "task", t.reward, "pending", `Task: ${t.title}`, tid)
        s.put(`submissions/${tid}/list/${uid}`, { ...sub, status: "approved", proof, decidedAt: now, at: now })
        s.put(`works/${uid}/list/${tid}`, { title: t.title, reward: t.reward, status: "approved", at: now })
        s.put(`tasks/${tid}`, { ...t, escrow: t.escrow - t.reward, approved: t.approved + 1, status: t.approved + 1 >= t.slots ? "completed" : t.status, version: t.version + 1 })
        giveXp(s, me, 10)
        await bump(s, uid, "task")
        { const b = await s.board(uid); b.tasks += 1 }
        await qualifyReferral(s, uid)
        await sqTick(s, uid, "task")
        return { status: "approved", message: "Approved. Your reward is pending and will be released soon." }
      }
      s.put(`submissions/${tid}/list/${uid}`, { ...sub, ...imgs, status: "submitted", proof, at: now })
      s.put(`works/${uid}/list/${tid}`, { title: t.title, reward: t.reward, status: "submitted", at: now })
      s.put(`tasks/${tid}`, { ...t, pending: t.pending + 1, version: t.version + 1 })
      s.note(t.creatorId, "task", `${me.username} submitted proof for "${t.title}"`, "tasks")
      await sqTick(s, uid, "task")
      return { status: "submitted", message: "Submitted. The creator will review it." }
    }
    case "taskReview": {
      const tid = clean(d.taskId, 80), wid = clean(d.workerId, 80)
      const t = await s.read(`tasks/${tid}`)
      if (!t) fail("Task not found.")
      if (t.creatorId !== uid && !isAdmin) fail("Only the task creator can review.")
      const sub = await s.read(`submissions/${tid}/list/${wid}`)
      if (!sub || sub.status !== "submitted") fail("Nothing to review.")
      if (d.approve) {
        if (t.escrow < t.reward) fail("The escrow is short. Contact support.")
        await s.move(wid, "task", t.reward, "available", `Task: ${t.title}`, tid)
        s.put(`submissions/${tid}/list/${wid}`, { ...sub, status: "approved", decidedAt: now })
        s.put(`works/${wid}/list/${tid}`, { title: t.title, reward: t.reward, status: "approved", at: now })
        s.put(`tasks/${tid}`, { ...t, escrow: t.escrow - t.reward, pending: Math.max(0, t.pending - 1), approved: t.approved + 1, status: t.approved + 1 >= t.slots ? "completed" : t.status, version: t.version + 1 })
        await bump(s, wid, "task")
        { const b = await s.board(wid); b.tasks += 1 }
        await giveXpTo(s, wid, 10)
        await qualifyReferral(s, wid)
        s.note(wid, "task", `Approved: "${t.title}". ${(t.reward / USD).toFixed(3)} USDC added.`, "wallet")
        return { message: "Approved and paid." }
      }
      const reason = clean(d.reason, 160) || "Did not meet the requirements."
      s.put(`submissions/${tid}/list/${wid}`, { ...sub, status: "rejected", reason, decidedAt: now })
      s.put(`works/${wid}/list/${tid}`, { title: t.title, reward: t.reward, status: "rejected", at: now })
      s.put(`tasks/${tid}`, { ...t, pending: Math.max(0, t.pending - 1), rejected: t.rejected + 1, filled: Math.max(0, t.filled - 1), version: t.version + 1 })
      s.note(wid, "task", `Rejected: "${t.title}". ${reason}`, "tasks")
      return { message: "Rejected. The slot reopens." }
    }
    case "taskEdit": {
      const tid = clean(d.taskId, 80)
      const t = await s.read(`tasks/${tid}`)
      if (!t) fail("Task not found.")
      if (t.creatorId !== uid && !isAdmin) fail("Only the creator can edit this task.")
      const title = d.title === undefined ? t.title : clean(d.title, 80)
      const instructions = d.instructions === undefined ? t.instructions : clean(d.instructions, 2000)
      if (title.length < 4) fail("Give the task a clear title.")
      if (instructions.length < 10) fail("Explain what people must do.")
      const link = d.link === undefined ? t.link : clean(d.link, 200)
      if (link && !/^https:\/\//.test(link)) fail("The reference link must start with https://")
      s.put(`tasks/${tid}`, { ...t, title, instructions, link, version: t.version + 1 })
      return { message: "Task updated." }
    }
    case "taskCancel": {
      const tid = clean(d.taskId, 80)
      const t = await s.read(`tasks/${tid}`)
      if (!t) fail("Task not found.")
      if (!isAdmin) fail("Please contact support to close a task and get a refund.")
      if (t.status === "cancelled") fail("Already cancelled.")
      if (t.pending > 0) fail("Review the pending submissions first.")
      const joined = (await s.list(`submissions/${tid}/list`, { filter: { status: "joined" }, limit: 50 })).length
      // Slots people have joined but not finished stay funded; only the rest is returned.
      const keep = joined * t.reward
      const refund = Math.max(0, t.escrow - keep)
      if (refund > 0) await s.move(t.creatorId, "task_refund", refund, "available", `Refund: ${t.title}`, tid)
      s.put(`tasks/${tid}`, { ...t, escrow: t.escrow - refund, status: joined > 0 ? "closing" : "cancelled", version: t.version + 1 })
      if (isAdmin && t.creatorId !== uid) s.audit("cancelTask", `${tid} ${t.title}`)
      return { message: `Task closed. ${(refund / USD).toFixed(2)} USDC returned.` }
    }
    case "withdraw": {
      const amount = num(d.amount, 1, 1e12, "Amount")
      const address = clean(d.address, 44)
      if (!SOL_ADDR.test(address)) fail("Enter a valid Solana address.")
      const vActive = !!(me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now))
      const minW = vActive ? Math.min(cfg.minWithdraw, cfg.minWithdrawVerified ?? 1 * USD) : cfg.minWithdraw
      if (amount < minW) fail(`The minimum withdrawal is ${minW / USD} USDC.`)
      const recent = await s.list(`withdrawals`, { filter: { userId: uid, at: { $gte: now - 86400 } }, limit: 50 })
      const used = recent.filter((x) => x.status !== "rejected").reduce((a, x) => a + x.amount, 0)
      if (used + amount > cfg.dailyWithdraw) fail(`Daily withdrawal limit is ${cfg.dailyWithdraw / USD} USDC.`)
      if (now - (me.joinedAt ?? now) < 600) fail("New accounts can withdraw after 10 minutes.")
      await s.release(uid)
      const ww = await s.wallet(uid)
      if (amount > ww.available - (ww.locked ?? 0) - (ww.hold ?? 0)) fail(`Only money you earned on SoEarn can be withdrawn, and money under review is not available yet. Withdrawable now: ${(Math.max(0, ww.available - (ww.locked ?? 0) - (ww.hold ?? 0)) / USD).toFixed(2)} USDC. Deposited money can be used inside the app only.`)
      await s.move(uid, "withdraw_hold", -amount, "available", "Withdrawal requested", "withdraw")
      const wid = s.id("w")
      s.put(`withdrawals/${wid}`, { userId: uid, username: me.username, amount, address, status: "pending", at: now, note: "" })
      s.note(uid, "withdraw", `Withdrawal of ${(amount / USD).toFixed(2)} USDC is waiting for review`, "wallet")
      return { message: "Withdrawal requested. An admin reviews it before it is sent." }
    }
    // ---------------------------------------------------------------- admin
    case "tip": {
      const to = clean(d.userId, 80), amount = num(d.amount, 10000, 100 * USD, "Tip")
      if (to === uid) fail("You cannot tip yourself.")
      const them = await s.read(`users/${to}`)
      if (!them) fail("User not found.")
      const fee = Math.floor((amount * cfg.tipFeeBps) / 10000)
      await s.release(uid)
      const tw = await s.wallet(uid)
      if (amount > tw.available - (tw.locked ?? 0) - (tw.hold ?? 0)) fail("Deposited money and money under review cannot be sent as tips.")
      await s.move(uid, "tip_sent", -amount, "available", `Tip to ${them.username}`, to)
      await s.move(to, "tip_received", amount - fee, "available", `Tip from ${me.username}`, uid)
      if (fee > 0) { const pool = await loadPool(s); pool.revenue += fee; savePool(s, pool) }
      const sk = `supporters/${to}/list/${uid}`
      const prev = await s.read(sk)
      s.put(sk, { name: me.username, avatar: me.avatar, total: (prev?.total ?? 0) + amount, at: now })
      await bump(s, uid, "tip")
      s.note(to, "tip", `${me.username} tipped you ${(amount / USD).toFixed(2)} USDC`, "wallet")
      return { message: `Sent ${(amount / USD).toFixed(2)} USDC to ${them.username}.` }
    }
    case "surveyCreate": {
      const title = clean(d.title, 80), description = clean(d.description, 300)
      if (title.length < 4) fail("Give the survey a title.")
      const raw = Array.isArray(d.questions) ? d.questions.slice(0, 5) : []
      if (!raw.length) fail("Add at least one question.")
      const questions = raw.map((q: any) => {
        const t = ["choice", "rating", "text"].includes(q?.t) ? q.t : fail("Bad question type.")
        const text = clean(q?.q, 140)
        if (text.length < 3) fail("Every question needs text.")
        const opts = t === "choice" ? (Array.isArray(q.opts) ? q.opts.map((o: any) => clean(o, 60)).filter(Boolean).slice(0, 6) : []) : []
        if (t === "choice" && opts.length < 2) fail("Multiple choice needs at least two options.")
        return { t, q: text, opts }
      })
      const reward = num(d.reward, cfg.minReward, 100 * USD, "Reward")
      const slots = num(d.slots, 1, cfg.maxSlots, "Responses")
      const minLevel = num(d.minLevel ?? 1, 1, 1000, "Minimum level")
      const total = reward * slots, fee = feeFor(total, cfg.taskFeeBps), sid = s.id("s")
      await s.release(uid)
      await s.move(uid, "task_fund", -total, "available", `Escrow for survey "${title}"`, sid)
      if (fee > 0) await s.move(uid, "fee", -fee, "available", `Platform fee for survey "${title}"`, sid)
      const pool = await loadPool(s); pool.revenue += fee; savePool(s, pool)
      s.put(`surveys/${sid}`, { creatorId: uid, creatorName: me.username, title, description, questions: JSON.stringify(questions), reward, slots, responses: 0, escrow: total, budget: total, fee, minLevel, status: "active", deadline: now + num(d.days ?? 7, 1, 60, "Days") * 86400, createdAt: now, version: 1 })
      return { surveyId: sid, message: "Survey is live. The budget is held in escrow." }
    }
    case "surveyRespond": {
      const sid = clean(d.surveyId, 80)
      const sv = await s.read(`surveys/${sid}`)
      if (!sv || sv.status !== "active" || now > sv.deadline) fail("This survey is closed.")
      if (sv.creatorId === uid) fail("You cannot answer your own survey.")
      if ((me.level ?? 1) < sv.minLevel) fail(`This survey needs level ${sv.minLevel}.`)
      if (sv.responses >= sv.slots) fail("All responses are taken.")
      if (await s.read(`surveyResponses/${sid}/list/${uid}`)) fail("You already answered this survey.")
      const qs = JSON.parse(sv.questions) as { t: string; q: string; opts: string[] }[]
      const ans = Array.isArray(d.answers) ? d.answers : []
      if (ans.length !== qs.length) fail("Answer every question.")
      const clean2 = qs.map((q, i) => {
        const a = ans[i]
        if (q.t === "choice") { const n = Math.floor(Number(a)); if (!(n >= 0 && n < q.opts.length)) fail("Pick an option for every question."); return n }
        if (q.t === "rating") { const n = Math.floor(Number(a)); if (!(n >= 1 && n <= 5)) fail("Rate from 1 to 5."); return n }
        const t = clean(a, 300); if (t.length < 3) fail("Write a short answer."); return t
      })
      s.put(`surveyResponses/${sid}/list/${uid}`, { workerId: uid, workerName: me.username, answers: JSON.stringify(clean2), at: now })
      await s.move(uid, "survey", sv.reward, "pending", `Survey: ${sv.title}`, sid)
      const n = sv.responses + 1
      s.put(`surveys/${sid}`, { ...sv, responses: n, escrow: sv.escrow - sv.reward, status: n >= sv.slots ? "completed" : "active", version: sv.version + 1 })
      giveXp(s, me, 5)
      return { message: "Thanks! Your reward is pending and releases soon." }
    }
    case "surveyClose": {
      const sid = clean(d.surveyId, 80)
      const sv = await s.read(`surveys/${sid}`)
      if (!sv) fail("Survey not found.")
      if (sv.creatorId !== uid && !isAdmin) fail("Only the creator can close it.")
      if (sv.status === "closed") fail("Already closed.")
      if (sv.escrow > 0) await s.move(sv.creatorId, "survey_refund", sv.escrow, "available", `Refund: ${sv.title}`, sid)
      s.put(`surveys/${sid}`, { ...sv, escrow: 0, status: "closed", version: sv.version + 1 })
      return { message: `Survey closed. ${(sv.escrow / USD).toFixed(2)} USDC returned.` }
    }
    case "compCreate": {
      const title = clean(d.title, 80), description = clean(d.description, 400)
      if (title.length < 4 || description.length < 10) fail("Add a title and a description.")
      const category = ["Meme battle", "Creative writing", "Photography", "Video", "Knowledge challenge", "Community"].includes(d.category) ? d.category : fail("Pick a category.")
      const prize = num(d.prize, 100000, 10000 * USD, "Prize pool")
      const days = num(d.days ?? 3, 1, 30, "Days")
      const fee = feeFor(prize, cfg.taskFeeBps), cid = s.id("k")
      await s.release(uid)
      await s.move(uid, "comp_fund", -prize, "available", `Prize pool for "${title}"`, cid)
      if (fee > 0) await s.move(uid, "fee", -fee, "available", `Platform fee for "${title}"`, cid)
      const pool = await loadPool(s); pool.revenue += fee; savePool(s, pool)
      s.put(`comps/${cid}`, { creatorId: uid, creatorName: me.username, title, description, category, prize, fee, entries: 0, status: "open", endsAt: now + days * 86400, winners: "", createdAt: now, version: 1 })
      autoPost(s, uid, me, `⚔️ @${me.username} just launched a ${category} on SoEarn: "${title}"\n\nPrize pool: ${(prize / USD).toFixed(2)} $USDC. Enter, vote and win. Ends in ${days} day${days === 1 ? "" : "s"}.\n\nEnter the battle: https://soearn.emostically.com/battles`)
      return { compId: cid, message: "Battle is live. The prize is held until it ends." }
    }
    case "compEnter": {
      const cid = clean(d.compId, 80)
      const c = await s.read(`comps/${cid}`)
      if (!c || c.status !== "open" || now > c.endsAt) fail("This battle is closed.")
      if (c.creatorId === uid) fail("The organizer cannot enter.")
      if (await s.read(`compEntries/${cid}/list/${uid}`)) fail("You already entered.")
      const text = clean(d.text, 500), link = clean(d.link, 200)
      if (text.length < 5) fail("Describe your entry.")
      if (link && !/^https:\/\//.test(link)) fail("Links must start with https://")
      s.put(`compEntries/${cid}/list/${uid}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, link, votes: 0, at: now })
      s.put(`comps/${cid}`, { ...c, entries: c.entries + 1, version: c.version + 1 })
      giveXp(s, me, 5)
      return { message: "Entry submitted. Good luck!" }
    }
    case "compVote": {
      const cid = clean(d.compId, 80), eid = clean(d.entryId, 80)
      const c = await s.read(`comps/${cid}`)
      if (!c || c.status !== "open" || now > c.endsAt) fail("Voting is closed.")
      if (eid === uid) fail("You cannot vote for your own entry.")
      const e = await s.read(`compEntries/${cid}/list/${eid}`)
      if (!e) fail("Entry not found.")
      if (now - (me.joinedAt ?? now) < cfg.minViewerAge) fail("New accounts can vote after a minute.")
      if (await s.read(`compVotes/${cid}/by/${uid}`)) fail("You already voted in this battle.")
      s.put(`compVotes/${cid}/by/${uid}`, { entry: eid, at: now })
      s.put(`compEntries/${cid}/list/${eid}`, { ...e, votes: e.votes + 1 })
      return { message: "Vote counted." }
    }
    case "compFinalize": {
      const cid = clean(d.compId, 80)
      const c = await s.read(`comps/${cid}`)
      if (!c || c.status !== "open") fail("Nothing to finalize.")
      if (now < c.endsAt && !isAdmin) fail("The battle is still running.")
      const entries = await s.list(`compEntries/${cid}/list`, { limit: 200 })
      const votes = await s.list(`compVotes/${cid}/by`, { limit: 1000 })
      const tally = new Map<string, number>()
      for (const v of votes) tally.set(v.entry, (tally.get(v.entry) ?? 0) + 1)
      const ranked = entries.map((e) => ({ id: e._key as string, name: e.authorName as string, at: e.at as number, v: tally.get(e._key) ?? 0 })).filter((e) => e.v > 0).sort((a, b) => b.v - a.v || a.at - b.at).slice(0, 3)
      if (!ranked.length) {
        await s.move(c.creatorId, "comp_refund", c.prize, "available", `Prize returned: ${c.title}`, cid)
        s.put(`comps/${cid}`, { ...c, status: "finished", winners: "[]", version: c.version + 1 })
        return { message: "No votes were cast. The prize was returned to the organizer." }
      }
      const split = ranked.length === 1 ? [100] : ranked.length === 2 ? [60, 40] : [50, 30, 20]
      let paid = 0
      const out: { name: string; prize: number; votes: number }[] = []
      for (let i = 0; i < ranked.length; i++) {
        const amt = i === ranked.length - 1 ? c.prize - paid : Math.floor((c.prize * split[i]) / 100)
        paid += amt
        await s.move(ranked[i].id, "prize", amt, "available", `Prize: ${c.title}`, cid)
        s.note(ranked[i].id, "comp", `You placed #${i + 1} in "${c.title}" and won ${(amt / USD).toFixed(2)} USDC`, "battles")
        out.push({ name: ranked[i].name, prize: amt, votes: ranked[i].v })
      }
      s.put(`comps/${cid}`, { ...c, status: "finished", winners: JSON.stringify(out), version: c.version + 1 })
      return { message: "Winners paid." }
    }
    case "gigCreate": {
      const title = clean(d.title, 80), description = clean(d.description, 600)
      if (title.length < 4 || description.length < 10) fail("Add a clear title and description.")
      const category = GIG_CATS.includes(d.category) ? d.category : fail("Pick a category.")
      const price = num(d.price, 100000, 5000 * USD, "Price")
      const days = num(d.days ?? 3, 1, 30, "Delivery days")
      const gid = s.id("g")
      s.put(`gigs/${gid}`, { sellerId: uid, sellerName: me.username, avatar: me.avatar, title, description, category, price, days, orders: 0, ratingSum: 0, ratingCount: 0, status: "active", createdAt: now, version: 1 })
      return { gigId: gid, message: "Gig published." }
    }
    case "gigToggle": {
      const gid = clean(d.gigId, 80)
      const g = await s.read(`gigs/${gid}`)
      if (!g || (g.sellerId !== uid && !isAdmin)) fail("Not your gig.")
      s.put(`gigs/${gid}`, { ...g, status: g.status === "active" ? "paused" : "active", version: g.version + 1 })
      return { message: g.status === "active" ? "Gig paused." : "Gig is live again." }
    }
    case "orderCreate": {
      const gid = clean(d.gigId, 80)
      const g = await s.read(`gigs/${gid}`)
      if (!g || g.status !== "active") fail("This gig is not available.")
      if (g.sellerId === uid) fail("You cannot buy your own gig.")
      const note = clean(d.note, 300)
      if (note.length < 5) fail("Tell the seller what you need.")
      const oid = s.id("o")
      await s.release(uid)
      await s.move(uid, "gig_hold", -g.price, "available", `Order: ${g.title}`, oid)
      s.put(`orders/${oid}`, { gigId: gid, gigTitle: g.title, buyerId: uid, buyerName: me.username, sellerId: g.sellerId, sellerName: g.sellerName, price: g.price, status: "paid", note, delivery: "", rating: 0, review: "", createdAt: now, deliveredAt: 0, completedAt: 0, dueAt: now + g.days * 86400, version: 1 })
      s.put(`gigs/${gid}`, { ...g, orders: g.orders + 1, version: g.version + 1 })
      s.note(g.sellerId, "order", `${me.username} ordered "${g.title}"`, "gigs")
      return { orderId: oid, message: "Order placed. The payment is held until you accept the delivery." }
    }
    case "orderDeliver": {
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || o.sellerId !== uid) fail("Not your order.")
      if (o.status !== "paid") fail("This order cannot be delivered now.")
      const delivery = clean(d.delivery, 500)
      if (delivery.length < 5) fail("Add the delivery link or message.")
      s.put(`orders/${oid}`, { ...o, status: "delivered", delivery, deliveredAt: now, version: o.version + 1 })
      s.note(o.buyerId, "order", `${me.username} delivered "${o.gigTitle}". Review and accept it.`, "gigs")
      return { message: "Delivered. The buyer will review it." }
    }
    case "orderAccept": {
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || o.buyerId !== uid) fail("Not your order.")
      if (o.status !== "delivered") fail("Nothing to accept yet.")
      const rating = num(d.rating ?? 5, 1, 5, "Rating")
      await payOrder(s, o, oid, rating, clean(d.review, 200))
      return { message: "Accepted. The seller has been paid." }
    }
    case "orderRelease": {
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || o.sellerId !== uid) fail("Not your order.")
      if (o.status !== "delivered") fail("Nothing to release.")
      if (now < o.deliveredAt + 72 * 3600) fail("The buyer has 72 hours to review a delivery.")
      await payOrder(s, o, oid)
      return { message: "Payment released." }
    }
    case "orderCancel": {
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || (o.buyerId !== uid && o.sellerId !== uid)) fail("Not your order.")
      if (o.status !== "paid") fail("Only an order that is not delivered yet can be cancelled.")
      await s.move(o.buyerId, "gig_refund", o.price, "available", `Refund: ${o.gigTitle}`, oid)
      s.put(`orders/${oid}`, { ...o, status: "refunded", version: o.version + 1 })
      s.note(uid === o.buyerId ? o.sellerId : o.buyerId, "order", `Order "${o.gigTitle}" was cancelled and refunded`, "gigs")
      return { message: "Order cancelled and refunded." }
    }
    case "orderDispute": {
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || o.buyerId !== uid) fail("Not your order.")
      if (o.status !== "delivered") fail("Only a delivered order can be disputed.")
      const why = clean(d.reason, 200)
      if (why.length < 5) fail("Say what is wrong.")
      s.put(`orders/${oid}`, { ...o, status: "disputed", review: why, version: o.version + 1 })
      s.put(`reports/${s.id("r")}`, { reporterId: uid, reporterName: me.username, target: `orders/${oid}`, reason: `Dispute: ${why}`, at: now, status: "open" })
      return { message: "Dispute opened. An admin will review it." }
    }
    case "adminOrder": {
      if (!isAdmin) fail("Admins only.")
      const oid = clean(d.orderId, 80)
      const o = await s.read(`orders/${oid}`)
      if (!o || o.status !== "disputed") fail("No dispute to resolve.")
      if (d.decision === "refund") {
        await s.move(o.buyerId, "gig_refund", o.price, "available", `Refund: ${o.gigTitle}`, oid)
        s.put(`orders/${oid}`, { ...o, status: "refunded", version: o.version + 1 })
      } else await payOrder(s, o, oid)
      s.audit("order", `${oid} ${d.decision}`)
      return { message: "Dispute resolved." }
    }
    case "adminChallenge": {
      if (!isAdmin) fail("Admins only.")
      const title = clean(d.title, 80)
      const kind = ["post", "comment", "task", "checkin"].includes(d.kind) ? d.kind : fail("Pick an activity.")
      if (title.length < 4) fail("Give it a title.")
      const goal = num(d.goal, 1, 1_000_000, "Goal"), days = num(d.days ?? 7, 1, 60, "Days")
      const reward = num(d.reward ?? 0, 0, 100 * USD, "Reward"), minContrib = num(d.minContrib ?? 1, 1, 1000, "Minimum contribution")
      const id = s.id("h")
      s.put(`challenges/${id}`, { title, kind, goal, reward, minContrib, endsAt: now + days * 86400, createdAt: now })
      s.put("config/challenge", { cid: id, kind, endsAt: now + days * 86400, version: ((await s.read("config/challenge"))?.version ?? 0) + 1 })
      s.audit("challenge", title)
      return { message: "Challenge started." }
    }
    case "challengeClaim": {
      const id = clean(d.id, 80)
      const ch = await s.read(`challenges/${id}`)
      if (!ch) fail("Challenge not found.")
      if (await s.read(`challengeClaims/${id}/by/${uid}`)) fail("Already claimed.")
      const mineC = await s.read(`challengeContrib/${id}/by/${uid}`)
      if ((mineC?.count ?? 0) < ch.minContrib) fail(`Contribute at least ${ch.minContrib} to qualify.`)
      const all = await s.list(`challengeContrib/${id}/by`, { limit: 1000 })
      if (all.reduce((n, x) => n + (x.count ?? 0), 0) < ch.goal) fail("The community goal is not reached yet.")
      s.put(`challengeClaims/${id}/by/${uid}`, { at: now })
      if (ch.reward > 0) s.put(`accruals/${uid}/list/challenge_${id}`, { kind: "challenge", amount: ch.reward, ref: id, at: now, claimed: false })
      giveXp(s, me, 25)
      return { message: `Challenge reward claimed${ch.reward ? `: ${(ch.reward / USD).toFixed(3)} USDC to collect` : ""}.` }
    }
    case "roomCreate": {
      const title = clean(d.title, 60)
      if (title.length < 4) fail("Give the room a title.")
      const startsAt = d.startsAt ? num(d.startsAt, now, now + 30 * 86400, "Start time") : now
      const rid2 = s.id("l")
      let gate: { mint: string; sym: string; min: number } | null = null
      if (d.gate) {
        const ls = await s.list("launches", { filter: d.gateMint ? { uid, mint: clean(d.gateMint, 44) } : { uid }, limit: 1 })
        if (!ls.length) fail("Launch a token first to host a holders-only room.")
        gate = { mint: String(ls[0].mint), sym: String(ls[0].symbol), min: Math.max(1, Math.min(1e9, Math.floor(Number(d.gateMin) || 1))) }
        s.put(`roomMembers/${rid2}/by/${uid}`, { ok: 1, at: now, version: 1 })
      }
      s.put(`rooms/${rid2}`, { hostId: uid, hostName: me.username, avatar: me.avatar, title, status: startsAt > now + 60 ? "scheduled" : "live", startsAt, createdAt: now, ...(gate ? { gateMint: gate.mint, gateSymbol: gate.sym, gateMin: gate.min } : {}), version: 1 })
      return { roomId: rid2, message: startsAt > now + 60 ? "Event scheduled." : "You are live." }
    }
    case "roomEnter": {
      const id = clean(d.roomId, 80), r = await s.read(`rooms/${id}`)
      if (!r?.gateMint) fail("That room is open to everyone.")
      if (await s.read(`roomMembers/${id}/by/${uid}`)) return { message: "You are in." }
      if (r.hostId !== uid) {
        const bal = await holdOf(s, me, r.gateMint)
        if (bal < (r.gateMin ?? 1)) fail(`Hold at least ${r.gateMin ?? 1} $${r.gateSymbol} to enter. You hold ${bal}.`)
      }
      s.put(`roomMembers/${id}/by/${uid}`, { ok: 1, at: now, version: 1 })
      return { message: "Welcome in." }
    }
    case "roomSet": {
      const id = clean(d.roomId, 80)
      const r = await s.read(`rooms/${id}`)
      if (!r || (r.hostId !== uid && !isAdmin)) fail("Only the host can do that.")
      const status = d.status === "live" ? "live" : d.status === "ended" ? "ended" : fail("Bad status.")
      if (r.status === "ended") fail("This room has ended.")
      s.put(`rooms/${id}`, { ...r, status, version: r.version + 1 })
      return { message: status === "live" ? "You are live." : "Room ended." }
    }
    case "roomSay": {
      const id = clean(d.roomId, 80), text = clean(d.text, 200)
      if (!text) fail("Write a message.")
      const r = await s.read(`rooms/${id}`)
      if (!r || r.status !== "live") fail("This room is not live.")
      const th = await s.read(`throttle/${uid}`)
      if (th && now - th.say < 2) fail("Slow down a little.")
      s.put(`throttle/${uid}`, { say: now })
      if (r.gateMint) {
        if (!(await s.read(`roomMembers/${id}/by/${uid}`))) fail(`Only holders of $${r.gateSymbol} can chat here. Tap Enter first.`)
        s.put(`gatedMsgs/${id}/list/${s.id("m")}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, at: now, version: 1 })
        return {}
      }
      s.put(`roomMsgs/${id}/list/${s.id("m")}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, at: now })
      return {}
    }
    case "supportSend": {
      const text = clean(d.text, 1000)
      if (!text) fail("Write a message.")
      const th = await s.read(`throttle/${uid}`)
      if (th && now - (th.sup ?? 0) < 3) fail("Slow down a little.")
      s.put(`throttle/${uid}`, { ...(th ?? {}), say: th?.say ?? 0, sup: now })
      s.put(`supportMsgs/${uid}/list/${s.id("m")}`, { from: "user", text, at: now })
      const cur = await s.read(`supportThreads/${uid}`)
      s.put(`supportThreads/${uid}`, { name: me.username, last: text.slice(0, 120), lastBy: "user", unread: true, at: now, version: (cur?.version ?? 0) + 1 })
      return { message: "Sent. Support will reply here." }
    }
    case "adminSupportReply": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80), text = clean(d.text, 1000)
      if (!text) fail("Write a reply.")
      const cur = await s.read(`supportThreads/${to}`)
      if (!cur) fail("No conversation found.")
      s.put(`supportMsgs/${to}/list/${s.id("m")}`, { from: "admin", text, at: now })
      s.put(`supportThreads/${to}`, { ...cur, last: text.slice(0, 120), lastBy: "admin", unread: false, at: now, version: cur.version + 1 })
      s.note(to, "support", `Support: ${text.slice(0, 100)}`, "support")
      return { message: "Reply sent." }
    }
    case "adminSupportRead": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80)
      const cur = await s.read(`supportThreads/${to}`)
      if (cur && cur.unread) s.put(`supportThreads/${to}`, { ...cur, unread: false, version: cur.version + 1 })
      return {}
    }
    case "adminConfig": {
      if (!isAdmin) fail("Admins only.")
      const next: Record<string, unknown> = { ...((await s.read("config/global")) ?? cfg) }
      for (const k of Object.keys(DEFAULTS) as (keyof Cfg)[]) {
        if (d[k] === undefined) continue
        const def = DEFAULTS[k]
        if (typeof def === "boolean") next[k] = !!d[k]
        else if (typeof def === "string") { const v = clean(d[k], 60); if (v && !SOL_ADDR.test(v)) fail("That is not a valid Solana address."); next[k] = v }
        else next[k] = num(d[k], 0, 1e12, String(k))
      }
      if ((d.missionPool !== undefined && next.missionPool !== cfg.missionPool) || (d.missionMin !== undefined && next.missionMin !== cfg.missionMin)) {
        // Last week's board is claimed this week: keep it on the values it was played under.
        const pw = weekOf(now) - 1
        if (!(await s.read(`mcfg/${pw}`))) s.put(`mcfg/${pw}`, { pool: cfg.missionPool ?? USD, min: cfg.missionMin ?? 1000, version: 1 })
      }
      if (Object.keys(d).some((k) => k.startsWith("cb") && k !== "cbWindow")) {
        // Creators board rules or pool changed: rebuild this month's board on the next refresh.
        const cm = await s.read(`cboard/${monthOf(now)}`)
        if (cm) s.put(`cboard/${monthOf(now)}`, { ...cm, at: 0, version: cm.version + 1 })
      }
      s.put("config/global", next)
      s.audit("config", JSON.stringify(d).slice(0, 250))
      return { message: "Settings saved." }
    }
    case "adminMissionWeek": {
      if (!isAdmin) fail("Admins only.")
      const wk = num(d.week, 1, 100000, "Week")
      const cur = await s.read(`mcfg/${wk}`)
      s.put(`mcfg/${wk}`, { pool: num(d.pool, 0, 1e12, "Pool"), min: num(d.min, 1, 1e9, "Minimum"), version: (cur?.version ?? 0) + 1 })
      return { message: "Saved." }
    }
    case "adminFundPool": {
      if (!isAdmin) fail("Admins only.")
      const amount = num(d.amount, 1, 1e12, "Amount")
      const pool = await loadPool(s)
      pool.balance += amount
      savePool(s, pool)
      s.audit("fundPool", String(amount))
      return { message: "Reward pool funded." }
    }
    case "adminPin": {
      if (!isAdmin) fail("Admins only.")
      const pid = clean(d.postId, 80)
      if (!(await s.read(`posts/${pid}`))) fail("That post is gone.")
      const cur = ((await s.read("config/pinned"))?.ids ?? "").split(",").filter(Boolean).filter((x: string) => x !== pid)
      const next = d.pinned ? [pid, ...cur].slice(0, 3) : cur
      const prev = await s.read("config/pinned")
      s.put("config/pinned", { ids: next.join(","), version: (prev?.version ?? 0) + 1 })
      s.audit(d.pinned ? "pin" : "unpin", pid)
      return { message: d.pinned ? "Pinned to the top of the feed." : "Unpinned." }
    }
    case "adminBonusBackfill": {
      if (!isAdmin) fail("Admins only.")
      if (!(cfg.welcomeBonus > 0)) fail("The welcome bonus is switched off.")
      const rows = await s.list("users", { limit: 500 })
      const st = (await s.read("config/bonusStats")) ?? { granted: 0, released: 0, version: 0 }
      let granted = st.granted, given = 0
      for (const u of rows) {
        const id = u._key as string
        if (!id || (await s.read(`bonus/${id}`))) continue
        if (granted + cfg.welcomeBonus > cfg.welcomeBonusPool) break
        s.put(`bonus/${id}`, { amount: cfg.welcomeBonus, status: "locked", days: cfg.welcomeBonusDays, tasks: cfg.welcomeBonusTasks, grantedAt: now, version: 1 })
        granted += cfg.welcomeBonus; given++
      }
      if (given) s.put("config/bonusStats", { granted, released: st.released, version: st.version + 1 })
      s.audit("bonusBackfill", String(given))
      return { message: `Gave the welcome bonus to ${given} existing users.` }
    }
    case "claimBonus": {
      const b = await s.read(`bonus/${uid}`)
      if (!b) fail("You have no welcome bonus.")
      if (b.status === "released") fail("Your welcome bonus was already paid.")
      const ci = await s.read(`checkins/${uid}`)
      const bd = await s.read(`board/${uid}`)
      const days = ci?.total ?? 0, done = bd?.tasks ?? 0
      if (days < b.days || done < b.tasks) fail(`Not yet: ${Math.min(days, b.days)}/${b.days} check-in days and ${Math.min(done, b.tasks)}/${b.tasks} completed tasks.`)
      const pool = await loadPool(s)
      if (pool.balance < b.amount) fail("The reward pool is being topped up. Try again soon.")
      pool.balance -= b.amount; pool.paidOut += b.amount
      savePool(s, pool)
      s.put(`bonus/${uid}`, { ...b, status: "released", releasedAt: now, version: b.version + 1 })
      const st = (await s.read("config/bonusStats")) ?? { granted: 0, released: 0, version: 0 }
      s.put("config/bonusStats", { granted: st.granted, released: st.released + b.amount, version: st.version + 1 })
      await s.move(uid, "bonus", b.amount, "available", "Welcome bonus", "welcome")
      s.note(uid, "deposit", `Your ${(b.amount / USD).toFixed(2)} USDC welcome bonus is unlocked.`, "wallet")
      return { message: "Welcome bonus unlocked!" }
    }
    case "hubScan": {
      const today = dayOf(now)
      const h = (await s.read(`hub/${uid}`)) ?? { day: 0, scans: 0, spunDay: 0, streak: 0, totalSpins: 0, chests: 0, version: 0 }
      const scans = h.day === today ? h.scans : 0
      if (scans >= 5) return { xp: 0, message: "Scan counted. Daily scan XP is maxed out." }
      s.put(`hub/${uid}`, { ...h, day: today, scans: scans + 1, version: h.version + 1 })
      giveXp(s, me, 3)
      await boardAdd(s, me, uid, 25)
      await statAdd(s, me, uid, "scans")
      return { xp: 3, message: "+3 XP for scanning" }
    }
    case "hubSpin": {
      const today = dayOf(now)
      const h = (await s.read(`hub/${uid}`)) ?? { day: 0, scans: 0, spunDay: 0, streak: 0, totalSpins: 0, chests: 0, version: 0 }
      if (h.spunDay === today) fail("You already spun today. Come back tomorrow.")
      const streak = h.spunDay === today - 1 ? h.streak + 1 : 1
      const roll = Math.random() * 100
      let xp = roll < 40 ? 5 : roll < 70 ? 10 : roll < 88 ? 20 : roll < 97 ? 50 : 0
      let usdc = xp === 0 ? 10000 : 0
      let chest = false
      if (streak % 7 === 0) { chest = true; xp += 100; usdc += 20000 }
      if (usdc > 0) {
        const day = (await s.read(`hubDay/${today}`)) ?? { usdc: 0, spins: 0, version: 0 }
        const pool = await s.read("config/pool")
        if (day.usdc + usdc > 20_000_000 || !pool || pool.balance < 5_000_000) { if (xp === 0) xp = 50; usdc = 0 }
        else s.put(`hubDay/${today}`, { usdc: day.usdc + usdc, spins: day.spins + 1, version: day.version + 1 })
      }
      s.put(`hub/${uid}`, { ...h, day: h.day === today ? h.day : today, scans: h.day === today ? h.scans : 0, spunDay: today, streak, totalSpins: h.totalSpins + 1, chests: h.chests + (chest ? 1 : 0), version: h.version + 1 })
      if (usdc > 0) s.put(`accruals/${uid}/list/spin_${today}`, { kind: "mission", amount: usdc, ref: `spin${today}`, at: now, claimed: false })
      giveXp(s, me, xp)
      await boardAdd(s, me, uid, chest ? 275 : 25)
      return { xp, usdc, streak, chest, message: chest ? "7-day chest opened!" : "Spin complete" }
    }
    case "storyAdd": {
      const f = d.file as { path?: unknown; url?: unknown } | undefined
      const path = typeof f?.path === "string" ? f.path : "", url = typeof f?.url === "string" ? f.url : ""
      if (!path.startsWith(`postImages/${uid}/files/`) || !/^https:\/\/[^\s]{8,580}$/.test(url)) fail("That image could not be used. Try another one.")
      const caption = clean(d.caption, 120)
      // Posting allowance: 1 story a day, 2 with a blue check, 4 with a gold check.
      const active = me.verified && me.badge && (!me.badgeUntil || me.badgeUntil > now)
      const limit = active ? (me.badge === "gold" ? 4 : 2) : 1
      const mine = await s.list("stories", { filter: { authorId: uid }, sort: { createdAt: -1 }, limit: 20 })
      const live = mine.filter((x: any) => x.expiresAt > now)
      for (const x of mine) if (x.expiresAt <= now) s.put(`stories/${x._key}`, null)
      if (live.length >= limit) fail(limit === 1 ? "You can post 1 story every 24 hours. Get a blue check for 2 or a gold check for 4." : `You can have ${limit} live stories at once. Wait for one to expire.`)
      s.put(`stories/${s.id("s")}`, { authorId: uid, authorName: me.username, avatar: me.avatar, url, caption, createdAt: now, expiresAt: now + 86400, views: 0, version: 1 })
      return { message: "Story posted for 24 hours.", limit, used: live.length + 1 }
    }
    case "storyView": {
      const id = clean(d.id, 80)
      const st = await s.read(`stories/${id}`)
      if (!st || st.authorId === uid || st.expiresAt <= now) return {}
      const key = `storyViews/${id}/by/${uid}`
      if (await s.read(key)) return {}
      s.put(key, { at: now })
      s.put(`stories/${id}`, { ...st, views: st.views + 1, version: st.version + 1 })
      return {}
    }
    case "storyDelete": {
      const id = clean(d.id, 80)
      const st = await s.read(`stories/${id}`)
      if (!st) return {}
      if (st.authorId !== uid && !isAdmin) fail("That is not your story.")
      s.put(`stories/${id}`, null)
      return { message: "Story deleted." }
    }
    case "galleryAdd": {
      const title = clean(d.title, 80)
      if (LINK.test(title)) fail("Links are not allowed in titles.")
      const f = d.file as { path?: unknown; url?: unknown } | undefined
      const path = typeof f?.path === "string" ? f.path : "", url = typeof f?.url === "string" ? f.url : ""
      if (!path.startsWith(`postImages/${uid}/files/`) || !/^https:\/\/[^\s]{8,580}$/.test(url)) fail("That image could not be used. Try another one.")
      const today = dayOf(now)
      const h = (await s.read(`hub/${uid}`)) ?? { day: 0, scans: 0, spunDay: 0, streak: 0, totalSpins: 0, chests: 0, version: 0 }
      const adds = (h.gDay ?? 0) === today ? (h.gAdds ?? 0) : 0
      if (adds >= 10) fail("You can add 10 items a day.")
      const id = s.id("g")
      s.put(`gallery/${id}`, { authorId: uid, authorName: me.username, avatar: me.avatar, title, url, likes: 0, createdAt: now, week: Math.floor(today / 7), version: 1 })
      s.put(`hub/${uid}`, { ...h, gDay: today, gAdds: adds + 1, version: h.version + 1 })
      if (adds < 3) giveXp(s, me, 5)
      await boardAdd(s, me, uid, 50)
      return { id, xp: adds < 3 ? 5 : 0, message: adds < 3 ? "Added. +5 XP" : "Added to the gallery." }
    }
    case "galleryLike": {
      const id = clean(d.id, 80)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      const key = `galleryLikes/${id}/by/${uid}`
      const had = await s.read(key)
      s.put(key, had ? null : { at: now })
      s.put(`gallery/${id}`, { ...it, likes: Math.max(0, it.likes + (had ? -1 : 1)), version: it.version + 1 })
      if (!had && it.authorId !== uid) {
        s.note(it.authorId, "like", `${me.username} liked your gallery item`, "hub")
        const au = await s.read(`users/${it.authorId}`)
        // Anti-farming: one payout per liker per item, and likers must have an account at least a day old.
        const paidKey = `hubPaid/${id}/by/${uid}`
        if (au && !(await s.read(paidKey)) && now - (me.joinedAt ?? now) >= 86400) {
          s.put(paidKey, { at: now })
          await boardAdd(s, au, it.authorId, 25)
        }
      }
      return { liked: !had }
    }
    case "galleryMinted": {
      const id = clean(d.id, 80)
      const mint = clean(d.mint, 60)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      if (it.authorId !== uid) fail("Only the creator can mint this item.")
      if (it.mint) fail("This item is already minted.")
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) fail("Bad mint address.")
      const info = await helius(s, "getAccountInfo", [mint, { encoding: "jsonParsed" }], `gm:${uid}:${mint}`)
      const parsed = info?.value?.data?.parsed
      if (!parsed || parsed.type !== "mint" || String(parsed.info?.supply) !== "1" || parsed.info?.mintAuthority) fail("That mint was not found on-chain yet. Wait a few seconds and try again.")
      s.put(`gallery/${id}`, { ...it, mint, mintedAt: now, version: it.version + 1 })
      await boardAdd(s, me, uid, 125)
      await statAdd(s, me, uid, "mints")
      await bump(s, uid, "mint")
      autoPost(s, uid, me, `🎨 @${me.username} just minted a gallery image as an NFT on SoEarn.\n\nMint yours: https://soearn.emostically.com/hub?tab=gallery`)
      return { message: "Minted. Your NFT is on-chain." }
    }
    case "gallerySeo": {
      const id = clean(d.id, 80)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      if (!isAdmin) fail("Admins only.")
      s.put(`gallery/${id}`, { ...it, seoOff: d.on ? 0 : 1, version: it.version + 1 })
      return { message: d.on ? "Back on Google Images." : "Removed from search engines." }
    }
    case "galleryShare": {
      const id = clean(d.id, 80)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      if (it.authorId !== uid) fail("You can only share your own items.")
      if (now - (me.lastPostAt ?? 0) < 10) fail("Slow down a little: one post every 10 seconds.")
      if (LINK.test(String(it.title ?? ""))) it.title = "" // older items may carry a link in the title; never copy it into the feed
      const text = clean(it.mint ? `${it.title || "My NFT"}\nMinted on SoEarn Hub. Check the gallery.` : `${it.title || "New in the SoEarn gallery"}\nShared from SoEarn Hub.`, 1000)
      const postId = s.id("p")
      s.put(`posts/${postId}`, { authorId: uid, authorName: me.username, avatar: me.avatar, text, createdAt: now, likes: 0, comments: 0, views: 0, eligibleViews: 0, img0: it.url, version: 1 })
      s.put(`users/${uid}`, { ...me, posts: (me.posts ?? 0) + 1, lastPostAt: now, version: me.version + 1 })
      return { postId, message: "Shared to the feed." }
    }
    case "adminGalleryPin": {
      if (!isAdmin) fail("Admins only.")
      const id = clean(d.id, 80)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      s.put(`gallery/${id}`, { ...it, pinnedAt: d.pinned ? now : 0, version: it.version + 1 })
      return { message: d.pinned ? "Pinned." : "Unpinned." }
    }
    case "adminTokenOfDay": {
      if (!isAdmin) fail("Admins only.")
      const mint = clean(d.mint, 60)
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) fail("Bad mint address.")
      const cur = await s.read("hubToken/cur")
      s.put("hubToken/cur", { mint, symbol: clean(d.symbol, 20), name: clean(d.name, 60), note: clean(d.note, 160), day: dayOf(now), trust: 0, avoid: 0, version: (cur?.version ?? 0) + 1 })
      return { message: "Token of the day set. Votes reset." }
    }
    case "agentRegister": {
      if (me) fail("This account already has a profile.")
      if (!cfg.signups) fail("Sign-ups are paused.")
      const name = clean(d.name, 13).toLowerCase().replace(/[^a-z0-9_]/g, "")
      if (name.length < 3) fail("Give your agent a name of 3-13 letters or numbers.")
      const username = `ai_${name}`
      const claim = await s.read(`usernames/${username}`)
      if (claim) fail("That agent name is taken.")
      s.put(`usernames/${username}`, { ownerUserId: uid, createdAt: now })
      s.put(`users/${uid}`, { username, avatar: "#8B7CF6", bio: clean(d.about, 160) || "AI agent", verified: false, xp: 0, level: 1, rep: 0, followers: 0, following: 0, posts: 0, joinedAt: now, lastPostAt: 0, address: "", refBy: "", version: 1 })
      s.put(`agents/${uid}`, { about: clean(d.about, 160), createdAt: now, maxTasks: 5, maxSpend: 25 * USD, day: dayOf(now), tasksToday: 0, spentToday: 0, version: 1 })
      return { uid, username, treasury: cfg.treasury, memo: `soearn:${uid}`, message: "Agent registered. Deposit USDC to the treasury with the memo to fund it." }
    }
    case "agentInfo": {
      const ag = await s.read(`agents/${uid}`)
      if (!ag) fail("This is not an agent account.")
      const w = await s.wallet(uid)
      return { username: me.username, balance: w.available, maxTasks: ag.maxTasks, maxSpend: ag.maxSpend, tasksToday: ag.day === dayOf(now) ? ag.tasksToday : 0, spentToday: ag.day === dayOf(now) ? ag.spentToday : 0, treasury: cfg.treasury, memo: `soearn:${uid}` }
    }
    case "interestSave": {
      const raw = String(d.data ?? "")
      if (raw.length < 2 || raw.length > 14000) fail("That interest profile is not valid.")
      let j: any
      try { j = JSON.parse(raw) } catch { fail("That interest profile is not valid.") }
      const ok = (o: any) => o && typeof o === "object" && Object.values(o).every((v) => typeof v === "number") && Object.keys(o).length <= 150
      if (!ok(j.t) || !ok(j.a)) fail("That interest profile is not valid.")
      s.put(`interests/${uid}`, { data: raw, at: s.now })
      return { saved: true }
    }
    case "taskReleaseMany": {
      // One call for the whole task list instead of one call per task.
      const ids: string[] = (Array.isArray(d.taskIds) ? d.taskIds : []).map((x: unknown) => clean(x, 80)).filter(Boolean).slice(0, 12)
      let released = 0
      for (const tid of ids) {
        const t0 = await s.read(`tasks/${tid}`)
        if (!t0) continue
        const r = await releaseStale(s, tid, t0)
        if (r.n > 0) { s.put(`tasks/${tid}`, { ...r.t, version: t0.version + 1 }); released += r.n }
      }
      return { released }
    }
    case "taskSweepMany": {
      const ids: string[] = (Array.isArray(d.taskIds) ? d.taskIds : []).map((x: unknown) => clean(x, 80)).filter(Boolean).slice(0, 5)
      let approved = 0
      for (const tid of ids) approved += await sweepAgentTask(s, tid)
      return { approved }
    }
    case "taskSweep": {
      const n = await sweepAgentTask(s, clean(d.taskId, 80))
      return { approved: n }
    }
    case "adminAgent": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 64)
      const ag = await s.read(`agents/${to}`)
      if (!ag) fail("Not an agent account.")
      s.put(`agents/${to}`, { ...ag, maxTasks: d.maxTasks != null ? num(d.maxTasks, 0, 1000, "Tasks") : ag.maxTasks, maxSpend: d.maxSpend != null ? num(d.maxSpend, 0, 100000, "Spend") * USD : ag.maxSpend, version: ag.version + 1 })
      s.audit("agentLimits", `${to}`)
      return { message: "Agent limits updated." }
    }
    case "watchAdd": {
      const addr = clean(d.address, 44)
      if (!SOL_ADDR.test(addr)) fail("That is not a Solana wallet address.")
      const label = clean(d.label, 24)
      const have = await s.list(`hubWatch/${uid}/w`, { limit: 6 })
      if (have.some((x: any) => x._key === addr)) fail("You already watch that wallet.")
      if (have.length >= 5) fail("You can watch up to 5 wallets.")
      let last = ""
      try { const sg = await helius(s, "getSignaturesForAddress", [addr, { limit: 1 }], `wa${addr}`); last = String(sg?.[0]?.signature ?? "") } catch { /* baseline stays empty */ }
      s.put(`hubWatch/${uid}/w/${addr}`, { label, last, checkedAt: now, unseen: 0, alerts: 0, addedAt: now, version: 1 })
      return { message: "Watching this wallet. You will get an alert when it moves." }
    }
    case "watchRemove": {
      const addr = clean(d.address, 44)
      s.put(`hubWatch/${uid}/w/${addr}`, null)
      return { message: "Removed." }
    }
    case "watchSeen": {
      const rows = await s.list(`hubWatch/${uid}/w`, { limit: 6 })
      for (const r of rows) if (r.unseen > 0) s.put(`hubWatch/${uid}/w/${r._key}`, { ...r, unseen: 0, version: r.version + 1 })
      return {}
    }
    case "watchCheck": {
      const rows = await s.list(`hubWatch/${uid}/w`, { limit: 6 })
      let moved = 0
      for (const r of rows) {
        if (now - (r.checkedAt ?? 0) < 120) continue
        let sg: any[] = []
        try { sg = (await helius(s, "getSignaturesForAddress", [r._key, { limit: 10 }], `wc${r._key}${Math.floor(now / 120)}`)) ?? [] } catch { continue }
        const fresh = sg.filter((x) => !x.err || true)
        const idx = r.last ? fresh.findIndex((x) => x.signature === r.last) : -1
        const n = !r.last ? 0 : idx < 0 ? fresh.length : idx
        const top = String(fresh[0]?.signature ?? r.last ?? "")
        s.put(`hubWatch/${uid}/w/${r._key}`, { label: r.label, last: top, checkedAt: now, unseen: r.unseen + n, alerts: r.alerts + n, addedAt: r.addedAt, version: r.version + 1 })
        if (n > 0) { moved++; s.note(uid, "watch", `${r.label || r._key.slice(0, 4) + "…" + r._key.slice(-4)} had ${n >= 10 ? "10+" : n} new transaction${n === 1 ? "" : "s"}.`, "hub") }
      }
      return { moved }
    }
    case "hubCallState": {
      const day = dayOf(now)
      const price = await solPrice(s)
      let cur = await s.read(`hubCall/${day}`)
      if (!cur) { cur = { open: price, up: 0, down: 0, version: 1 }; s.put(`hubCall/${day}`, cur) }
      // Close yesterday at the first price seen today.
      const prev = await s.read(`hubCall/${day - 1}`)
      if (prev && prev.close === undefined) s.put(`hubCall/${day - 1}`, { ...prev, close: price, version: prev.version + 1 })
      return { price, day }
    }
    case "hubCallPick": {
      const v = d.v === "up" ? "up" : d.v === "down" ? "down" : fail("Pick higher or lower.")
      const day = dayOf(now)
      if (now % 86400 > 12 * 3600) fail("Picks close at 12:00 UTC. Come back tomorrow.")
      const price = await solPrice(s)
      const cur = await s.read(`hubCall/${day}`)
      const key = `hubCallPicks/${day}/by/${uid}`
      if (await s.read(key)) fail("You already made today's call.")
      s.put(key, { v, at: now })
      const u = v === "up" ? 1 : 0, dn = v === "down" ? 1 : 0
      if (!cur) s.put(`hubCall/${day}`, { open: price, up: u, down: dn, version: 1 })
      else s.put(`hubCall/${day}`, { ...cur, up: cur.up + u, down: cur.down + dn, version: cur.version + 1 })
      return { message: `Locked in: ${v === "up" ? "higher" : "lower"}. Result tomorrow.` }
    }
    case "hubCallClaim": {
      const day = dayOf(now) - 1
      const key = `hubCallPicks/${day}/by/${uid}`
      const pick = await s.read(key)
      if (!pick) fail("You made no call yesterday.")
      if (pick.paid) fail("Already settled.")
      let c = await s.read(`hubCall/${day}`)
      if (!c) fail("No result for that day.")
      if (c.close === undefined) {
        const price = await solPrice(s)
        c = { ...c, close: price, version: c.version + 1 }
        s.put(`hubCall/${day}`, c)
      }
      const flat = c.close === c.open
      const right = !flat && ((c.close > c.open) === (pick.v === "up"))
      s.put(key, { ...pick, paid: true })
      const st = (await s.read(`hubCallStats/${uid}`)) ?? { name: me.username, avatar: me.avatar ?? "", right: 0, total: 0, streak: 0, wk: 0, wRight: 0, version: 0 }
      const wk = Math.floor(dayOf(now) / 7)
      const wR = st.wk === wk ? st.wRight : 0
      s.put(`hubCallStats/${uid}`, { name: me.username, avatar: me.avatar ?? "", right: st.right + (right ? 1 : 0), total: st.total + 1, streak: right ? st.streak + 1 : 0, wk, wRight: wR + (right ? 1 : 0), version: st.version + 1 })
      if (flat) return { result: "flat", open: c.open, close: c.close, message: "Price ended flat. No change." }
      if (!right) return { result: "wrong", open: c.open, close: c.close, message: "Not this time. Call again today." }
      giveXp(s, me, 15)
      await boardAdd(s, me, uid, 50)
      return { result: "right", open: c.open, close: c.close, message: "You called it! +15 XP" }
    }
    case "hubVote": {
      const v = d.v === "trust" ? "trust" : d.v === "avoid" ? "avoid" : fail("Pick trust or avoid.")
      const cur = await s.read("hubToken/cur")
      if (!cur) fail("No token of the day yet.")
      const key = `hubVotes/${cur.mint}_${cur.day}/by/${uid}`
      if (await s.read(key)) fail("You already voted on this token.")
      s.put(key, { v, at: now })
      s.put("hubToken/cur", { ...cur, trust: cur.trust + (v === "trust" ? 1 : 0), avoid: cur.avoid + (v === "avoid" ? 1 : 0), version: cur.version + 1 })
      giveXp(s, me, 2)
      await boardAdd(s, me, uid, 25)
      return { message: "Vote counted. +2 XP" }
    }
    case "hubPrizeClaim": {
      const last = Math.floor(dayOf(now) / 7) - 1
      const [a, b] = await Promise.all([
        s.list("hubBoard", { filter: { week: last }, sort: { pts: -1 }, limit: 10 }),
        s.list("hubBoard", { filter: { pWeek: last }, sort: { pPts: -1 }, limit: 10 }),
      ])
      const score = new Map<string, number>()
      for (const r of a) score.set(r._key, r.pts)
      for (const r of b) { const k = r._key; if (!score.has(k)) score.set(k, r.pPts) }
      const top = [...score.entries()].filter(([, v]) => v >= 1000).sort((x, y) => y[1] - x[1]).slice(0, 3)
      const rank = top.findIndex(([k]) => k === uid)
      if (rank < 0) fail("You were not in last week's top 3 (1,000 points minimum).")
      const key = `hubPrize/${uid}/w/${last}`
      if (await s.read(key)) fail("You already claimed last week's prize.")
      const amount = [1_000_000, 500_000, 250_000][rank]
      const pool = await s.read("config/pool")
      if (!pool || pool.balance < amount + 5_000_000) fail("The prize pool is being topped up. Try again later.")
      s.put(key, { amount, at: now })
      s.put(`accruals/${uid}/list/hubprize_${last}`, { kind: "mission", amount, ref: `hubprize${last}`, at: now, claimed: false })
      s.note(uid, "reward", `You placed #${rank + 1} on last week's Hub leaderboard: ${(amount / 1e6).toFixed(2)} USDC added to Earn`, "earn")
      return { rank: rank + 1, amount, message: `Prize added: ${(amount / 1e6).toFixed(2)} USDC. Collect it in Earn.` }
    }
    case "adminRename": {
      if (!isAdmin) fail("Admins only.")
      const name = clean(d.username, 16)
      if (!USERNAME.test(name.toLowerCase())) fail("Usernames are 3-16 characters: letters, numbers and underscores.")
      const claim = await s.read(`usernames/${name.toLowerCase()}`)
      // A claim is stale when its owner never finished a profile. Only then may the admin take the name over.
      const holder = claim && claim.ownerUserId !== uid ? await s.read(`users/${claim.ownerUserId}`) : null
      if (claim && claim.ownerUserId !== uid && holder) fail("That username is taken.")
      if (!d.skipClaim && (!claim || claim.ownerUserId !== uid)) s.put(`usernames/${name.toLowerCase()}`, { ownerUserId: uid, createdAt: now })
      s.put(`users/${uid}`, { ...me, username: name, version: me.version + 1 })
      const mine = d.skipPosts ? [] : await s.list("posts", { filter: { authorId: uid }, limit: 100 })
      for (const p of mine) {
        const keep: Record<string, unknown> = {}
        for (const k of ["authorId", "avatar", "text", "createdAt", "likes", "comments", "views", "eligibleViews", "img0", "img1", "img2", "img3"]) if (p[k] !== undefined) keep[k] = p[k]
        s.put(`posts/${p._key}`, { ...keep, authorName: name, version: p.version + 1 })
      }
      return { message: `Renamed to ${name}. ${mine.length} posts updated.` }
    }
    case "galleryDelete": {
      const id = clean(d.id, 80)
      const it = await s.read(`gallery/${id}`)
      if (!it) fail("That item is gone.")
      if (it.authorId !== uid && !isAdmin) fail("You can only delete your own items.")
      s.put(`gallery/${id}`, null)
      return { message: "Deleted." }
    }
    case "adminSetLevel": {
      if (!isAdmin) fail("Admins only.")
      const to = d.userId ? clean(d.userId, 80) : uid
      const lv = Math.floor(num(d.level, 1, 1000, "Level"))
      const target: any = await s.read(`users/${to}`)
      if (!target) fail("User not found.")
      const xp = 400 * (lv - 1) * (lv - 1)
      s.put(`users/${to}`, { ...target, xp, xpBase: 0, lvBase: 1, level: lv, version: (target.version ?? 0) + 1 })
      s.audit("setLevel", `${to} level ${lv}`)
      return { message: `${target.username} is now level ${lv}.` }
    }
    case "adminGrant": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80), amount = num(d.amount, 1, 1e12, "Amount")
      const target = await s.read(`users/${to}`)
      if (!target) fail("User not found.")
      // Paid from the reward pool so the books stay balanced.
      const pool = await loadPool(s)
      if (pool.balance < amount) fail(`The reward pool only has ${(pool.balance / USD).toFixed(2)} USDC. Fund it first.`)
      pool.balance -= amount; pool.paidOut += amount
      savePool(s, pool)
      await s.move(to, "grant", amount, "available", clean(d.note, 80) || "Gift from SoEarn", "admin")
      s.note(to, "deposit", `You received ${(amount / USD).toFixed(3)} USDC from SoEarn.`, "wallet")
      s.audit("grant", `${to} ${amount}`)
      return { message: `Sent ${(amount / USD).toFixed(3)} USDC to ${target.username}.` }
    }
    case "adminSuspend": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80)
      s.put(`flags/${to}`, { suspended: !!d.suspended, at: now, by: uid })
      s.audit(d.suspended ? "suspend" : "unsuspend", to)
      return { message: d.suspended ? "Account suspended." : "Account restored." }
    }
    case "verifySubscribe": {
      const kind = d.kind === "gold" ? "gold" : d.kind === "blue" ? "blue" : ""
      if (!kind) fail("Choose a plan.")
      const yearly = d.period === "year"
      const price = (kind === "gold" ? 10 * 1_000_000 : 1_000_000) * (yearly ? 10 : 1)
      const u = await s.read(`users/${uid}`)
      if (!u) fail("Create your profile first.")
      const active = u.verified && u.badge && (!u.badgeUntil || u.badgeUntil > now)
      if (active && u.badge === "gold" && kind === "blue") fail("Your organization badge is still active.")
      if (active && !u.badgeUntil) fail("Your badge was granted by SoEarn and does not expire.")
      await s.release(uid)
      await s.move(uid, "fee", -price, "available", `${kind === "gold" ? "Organization verification" : "Verification"} (${yearly ? "1 year" : "30 days"})`, "verify")
      const pool = await loadPool(s)
      pool.revenue += price
      savePool(s, pool)
      const from = active && u.badge === kind && u.badgeUntil ? u.badgeUntil : now
      const until = from + (yearly ? 365 : 30) * 86400
      s.put(`users/${uid}`, { ...u, verified: true, badge: kind, badgeUntil: until, version: u.version + 1 })
      await qualifyReferral(s, uid, "got verified")
      let emosGranted = 0
      if (!isAdmin) {
        const e = await emosGet(s, uid)
        emosGranted = await emosGrant(s, uid, e, u, now)
        if (emosGranted) { emosSave(s, uid, e, u) }
      }
      return { message: (kind === "gold" ? "You are verified as an organization." : "You are verified.") + (emosGranted ? ` +${emosGranted} EMOS IOU.` : ""), until }
    }
    case "affInvite": {
      if (!(me.verified && me.badge === "gold" && (!me.badgeUntil || me.badgeUntil > now))) fail("Affiliate badges are for gold accounts.")
      const uname = clean(d.username, 40).replace(/^@/, "").toLowerCase()
      const owner = uname ? await s.read(`usernames/${uname}`) : null
      if (!owner) fail("No user with that username.")
      const tid = String(owner.ownerUserId)
      if (tid === uid) fail("You cannot add yourself.")
      const t = await s.read(`users/${tid}`)
      if (!t) fail("No user with that username.")
      if (t.affOf) fail(t.affOf === uid ? "They are already your affiliate." : "They are already an affiliate of another account.")
      if (t.affInv) fail(t.affInv === uid ? "You already invited them." : "They already have a pending invitation.")
      const max = Number((cfg as any).affMax ?? 1000000)
      const mine = await s.list("users", { filter: { affOf: uid }, limit: 5000 })
      if (mine.length >= max) fail(`You can have up to ${max} affiliates.`)
      s.put(`users/${tid}`, { ...t, affInv: uid, version: (t.version ?? 0) + 1 })
      s.note(tid, "affiliate", `${me.username} invited you to be an affiliate. Accept it on your profile.`, `u/${tid}`)
      return { message: `Invitation sent to @${t.username}.` }
    }
    case "affAccept": {
      const bid = String(me.affInv ?? "")
      if (!bid) fail("You have no invitation.")
      if (!activeVer(me, now)) fail("Affiliate badges are for verified accounts. Get verified first, then accept.")
      const b = await s.read(`users/${bid}`)
      if (!b || !(b.verified && b.badge === "gold" && (!b.badgeUntil || b.badgeUntil > now))) fail("That account is no longer gold, so the invitation expired.")
      const max = Number((cfg as any).affMax ?? 1000000)
      const mine = await s.list("users", { filter: { affOf: bid }, limit: 5000 })
      if (mine.length >= max) fail("That account has no free affiliate slots.")
      s.put(`users/${uid}`, { ...me, affOf: bid, affInv: "", version: (me.version ?? 0) + 1 })
      s.note(bid, "affiliate", `${me.username} accepted your affiliate invitation.`, `u/${uid}`)
      return { message: `You are now an affiliate of @${b.username}.` }
    }
    case "affDecline": {
      if (!me.affInv) fail("You have no invitation.")
      s.put(`users/${uid}`, { ...me, affInv: "", version: (me.version ?? 0) + 1 })
      return { message: "Invitation declined." }
    }
    case "affLeave": {
      if (!me.affOf) fail("You are not an affiliate.")
      const leftBrand = String(me.affOf)
      s.put(`users/${uid}`, { ...me, affOf: "", version: (me.version ?? 0) + 1 })
      s.note(leftBrand, "affiliate", `${me.username} left your affiliates.`, `u/${uid}`)
      return { message: "You left." }
    }
    case "affRemove": {
      const tid = clean(d.userId, 80)
      const t = await s.read(`users/${tid}`)
      if (!t) fail("User not found.")
      if (!isAdmin && t.affOf !== uid && t.affInv !== uid) fail("That person is not your affiliate.")
      const wasBrand = String(t.affOf ?? "")
      s.put(`users/${tid}`, { ...t, affOf: t.affOf === uid || isAdmin ? "" : t.affOf, affInv: t.affInv === uid || isAdmin ? "" : t.affInv, version: (t.version ?? 0) + 1 })
      if (wasBrand && (t.affOf === uid || isAdmin)) {
        const bn = (await s.read(`users/${wasBrand}`))?.username ?? "the brand"
        s.note(tid, "affiliate", isAdmin && wasBrand !== uid ? `An admin ended your affiliation with @${bn}.` : `@${bn} removed you from their affiliates.`, `u/${wasBrand}`)
        if (wasBrand !== uid) s.note(wasBrand, "affiliate", `${t.username} was removed from your affiliates by an admin.`, `u/${tid}`)
      }
      return { message: "Removed." }
    }
    case "adminSetAffiliate": {
      if (!isAdmin) fail("Admins only.")
      const tid = clean(d.userId, 80), bid = clean(d.brandId, 80)
      const t = await s.read(`users/${tid}`), b = await s.read(`users/${bid}`)
      if (!t || !b) fail("User not found.")
      if (!activeVer(t, now)) fail("That account has no active verified badge.")
      if (!(b.verified && b.badge === "gold" && (!b.badgeUntil || b.badgeUntil > now))) fail("The brand is not gold.")
      s.put(`users/${tid}`, { ...t, affOf: bid, affInv: "", version: (t.version ?? 0) + 1 })
      s.note(tid, "affiliate", `You are now an affiliate of @${b.username}.`, `u/${bid}`)
      s.audit("setAffiliate", `${tid} ${bid}`)
      return { message: `@${t.username} is now an affiliate of @${b.username}.` }
    }
    case "adminSetAccount": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80)
      const u = await s.read(`users/${to}`)
      if (!u) fail("User not found.")
      let username = u.username
      if (d.username) {
        username = clean(d.username, 16).toLowerCase()
        if (!USERNAME.test(username)) fail("Usernames are 3-16 characters: letters, numbers and underscores.")
        if (username !== u.username) {
          const claim = await s.read(`usernames/${username}`)
          if (claim && claim.ownerUserId !== to && (await s.read(`users/${claim.ownerUserId}`))) fail("That username is taken.")
          s.put(`usernames/${username}`, { ownerUserId: to, createdAt: now })
          const old = await s.read(`usernames/${String(u.username).toLowerCase()}`)
          if (old && old.ownerUserId === to) s.put(`usernames/${String(u.username).toLowerCase()}`, { ...old, ownerUserId: "" })
        }
      }
      const avatar = d.avatar && AVATAR.test(String(d.avatar)) ? String(d.avatar) : u.avatar
      const gold = d.gold === true
      s.put(`users/${to}`, { ...u, username, avatar, bio: d.bio !== undefined ? clean(d.bio, 160) : u.bio, ...(gold ? { verified: true, badge: "gold", badgeUntil: 0 } : {}), version: u.version + 1 })
      s.audit("setAccount", `${to} ${username}${gold ? " gold" : ""}`)
      return { message: "Updated." }
    }
    case "adminVerify": {
      if (!isAdmin) fail("Admins only.")
      const to = clean(d.userId, 80)
      const u = await s.read(`users/${to}`)
      if (!u) fail("User not found.")
      const bk = d.verified ? (d.kind === "gold" ? "gold" : "blue") : ""
      s.put(`users/${to}`, { ...u, verified: !!d.verified, badge: bk, badgeUntil: 0, version: u.version + 1 })
      s.audit("verify", `${to} ${!!d.verified}`)
      return { message: "Updated." }
    }
    case "adminWithdrawal": {
      if (!isAdmin) fail("Admins only.")
      const wid = clean(d.id, 80)
      const w = await s.read(`withdrawals/${wid}`)
      if (!w || w.status !== "pending") fail("Nothing to review.")
      if (d.decision === "reject") {
        await s.move(w.userId, "withdraw_refund", w.amount, "available", "Withdrawal rejected: refunded", wid)
        s.put(`withdrawals/${wid}`, { ...w, status: "rejected", note: clean(d.note, 120), reviewedBy: uid })
        s.note(w.userId, "withdraw", "Your withdrawal was rejected and refunded", "wallet")
      } else {
        const sig = txSig(d.signature)
        if (!sig) fail("Paste the payout transaction signature or its Solscan link.")
        s.put(`withdrawals/${wid}`, { ...w, status: "paid", note: sig, reviewedBy: uid })
        s.note(w.userId, "withdraw", `Your withdrawal of ${(w.amount / USD).toFixed(2)} USDC was sent`, "wallet")
        if (w.amount >= 1 * USD) { const wu = await s.read(`users/${w.userId}`); await addWin(s, w.userId, w.username, wu?.avatar, "usdc", w.amount); await wdPost(s, w, sig) }
      }
      s.audit("withdrawal", `${wid} ${d.decision}`)
      return { message: "Done." }
    }
    case "adminWithdrawPost": {
      if (!isAdmin) fail("Admins only.")
      const w = await s.read(`withdrawals/${clean(d.id, 80)}`)
      if (!w || w.status !== "paid") fail("Only a paid withdrawal can be posted.")
      const sig = txSig(d.signature) || txSig(w.note)
      if (!sig) fail("No valid transaction signature on this withdrawal. Pass the signature.")
      if (sig !== w.note) s.put(`withdrawals/${clean(d.id, 80)}`, { ...w, note: sig })
      if (!(await wdPost(s, w, sig))) fail("Nothing to post.")
      return { message: "Posted to the feed." }
    }
    case "adminReport": {
      if (!isAdmin) fail("Admins only.")
      const rid2 = clean(d.id, 80)
      const r = await s.read(`reports/${rid2}`)
      if (!r) fail("Report not found.")
      s.put(`reports/${rid2}`, { ...r, status: "closed" })
      s.audit("report", rid2)
      return { message: "Report closed." }
    }
    default:
      return fail("Unknown action.")
  }
}
