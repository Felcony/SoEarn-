export type Mission = { id: string; period: "d" | "w"; kind: "post" | "comment" | "task" | "checkin" | "share" | "launch" | "swap" | "mint" | "reply" | "tip" | "invite" | "mystery" | "deposit" | "duelvote" | "duelplay" | "deposit5" | "create" | "faucet" | "follow" | "pack" | "pack_standard" | "pack_premium" | "pack_genesis"; target: number; xp: number; title: string }
export const MISSIONS: Mission[] = [
  { id: "d_post", period: "d", kind: "post", target: 1, xp: 10, title: "Publish a post" },
  { id: "d_comment", period: "d", kind: "comment", target: 3, xp: 10, title: "Write 3 comments" },
  { id: "d_checkin", period: "d", kind: "checkin", target: 1, xp: 5, title: "Check in today" },
  { id: "d_task", period: "d", kind: "task", target: 1, xp: 20, title: "Complete a task" },
  { id: "d_swap", period: "d", kind: "swap", target: 1, xp: 50, title: "Make a swap" },
  { id: "d_mint", period: "d", kind: "mint", target: 1, xp: 1000, title: "Mint a gallery NFT" },
  { id: "d_launch", period: "d", kind: "launch", target: 1, xp: 2000, title: "Launch a token" },
  { id: "d_pack_standard", period: "d", kind: "pack_standard", target: 1, xp: 500, title: "Open a Standard EMOS IOU pack" },
  { id: "d_pack_premium", period: "d", kind: "pack_premium", target: 1, xp: 1500, title: "Open a Premium EMOS IOU pack" },
  { id: "d_pack_genesis", period: "d", kind: "pack_genesis", target: 1, xp: 4000, title: "Open a Genesis EMOS IOU pack" },
  { id: "d_mystery", period: "d", kind: "mystery", target: 1, xp: 50, title: "Mystery mission" },
  { id: "d_tip", period: "d", kind: "tip", target: 1, xp: 30, title: "Tip a creator" },
  { id: "d_create", period: "d", kind: "create", target: 1, xp: 150, title: "Create a task" },
  { id: "d_faucet", period: "d", kind: "faucet", target: 1, xp: 30, title: "Activate your SKR faucet" },
  { id: "d_follow", period: "d", kind: "follow", target: 1, xp: 20, title: "Follow a creator" },
  { id: "d_duelvote", period: "d", kind: "duelvote", target: 1, xp: 200, title: "Vote in a creator duel" },
  { id: "d_duelplay", period: "d", kind: "duelplay", target: 1, xp: 1000, title: "Create or accept a creator duel" },
  { id: "d_deposit", period: "d", kind: "deposit", target: 1, xp: 1000, title: "Deposit $1 or more to your wallet" },
  { id: "w_post", period: "w", kind: "post", target: 5, xp: 500, title: "Publish 5 posts this week" },
  { id: "w_task", period: "w", kind: "task", target: 5, xp: 1000, title: "Complete 5 tasks this week" },
  { id: "w_swap", period: "w", kind: "swap", target: 5, xp: 500, title: "Make 5 swaps this week" },
  { id: "w_mint", period: "w", kind: "mint", target: 5, xp: 5000, title: "Mint 5 gallery NFTs this week" },
  { id: "w_checkin", period: "w", kind: "checkin", target: 5, xp: 50, title: "Check in 5 days this week" },
  { id: "w_invite", period: "w", kind: "invite", target: 1, xp: 1000, title: "Invite a friend who joins" },
  { id: "w_duelvote", period: "w", kind: "duelvote", target: 6, xp: 1000, title: "Vote in 6 creator duels this week" },
  { id: "w_deposit", period: "w", kind: "deposit5", target: 1, xp: 5000, title: "Deposit $5 or more to your wallet this week" },
  { id: "w_tip", period: "w", kind: "tip", target: 1, xp: 100, title: "Tip a creator" },
  { id: "w_launch", period: "w", kind: "launch", target: 5, xp: 10000, title: "Launch 5 tokens this week" },
  { id: "w_pack_standard", period: "w", kind: "pack_standard", target: 3, xp: 1000, title: "Open 3 Standard EMOS IOU packs this week" },
  { id: "w_pack_premium", period: "w", kind: "pack_premium", target: 3, xp: 3000, title: "Open 3 Premium EMOS IOU packs this week" },
  { id: "w_pack_genesis", period: "w", kind: "pack_genesis", target: 3, xp: 8000, title: "Open 3 Genesis EMOS IOU packs this week" },
]
export const CHESTS = [{ id: "b", need: 5, skr: 0.5, icon: "🥉", name: "Bronze" }, { id: "s", need: 10, skr: 1, icon: "🥈", name: "Silver" }, { id: "g", need: 15, skr: 5, icon: "🏆", name: "Gold" }]
export const PRIZES = [0.3, 0.2, 0.15, 0.1, 0.07, 0.06, 0.04, 0.03, 0.03, 0.02]
export const dayNow = () => Math.floor(Date.now() / 86400000)
export const weekNow = () => Math.floor((dayNow() + 3) / 7)
export const rushHour = (day: number) => 10 + ((day * 5) % 12)
export const mysteryKind = (day: number) => ["post", "comment", "task", "checkin"][day % 4]
export const MYSTERY_TEXT: Record<string, string> = { post: "Publish a post", comment: "Write a comment", task: "Complete a task", checkin: "Check in today" }
