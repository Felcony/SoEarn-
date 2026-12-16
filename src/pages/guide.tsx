import { useNavigate } from "react-router"
import { ArrowLeft } from "lucide-react"
import { useApp } from "@/lib/app"

export function Guide() {
  const nav = useNavigate()
  const { cfg } = useApp()
  const hold = Math.round((cfg.holdSecs ?? 600) / 60)
  const S = ({ t, children }: { t: string; children: React.ReactNode }) => <section className="flex flex-col gap-1.5"><h2 className="font-heading text-lg font-semibold">{t}</h2><div className="flex flex-col gap-2 text-sm text-muted-foreground">{children}</div></section>
  return (
    <div className="mx-auto w-full max-w-2xl pb-10">
      <div className="flex items-center gap-4 px-4 pb-3 pt-4"><button aria-label="Back" onClick={() => nav(-1)}><ArrowLeft className="size-6" /></button><h1 className="font-heading text-xl font-bold">How SoEarn works</h1></div>
      <div className="flex flex-col gap-6 px-4">
        <S t="Ways to earn">
          <p><b className="text-foreground">Tasks.</b> Other users fund small jobs. Join one, do it, send your proof, and get paid when the creator approves.</p>
          <p><b className="text-foreground">Posts and comments.</b> Post original content. You earn when real, active people view it. Comments earn when they are genuine replies of a full sentence. Links, promotion and repeated text never earn.</p>
          <p><b className="text-foreground">Surveys, battles and gigs.</b> Answer paid surveys, enter creator battles, or sell a small digital service.</p>
          <p><b className="text-foreground">Tips.</b> Anyone can tip you directly from your posts.</p>
        </S>
        <S t="How money moves">
          <p>1. New earnings are collected on the Mission tab and held as <b className="text-foreground">pending</b> for about {hold} minutes.</p>
          <p>2. They then move to your <b className="text-foreground">available</b> balance.</p>
          <p>3. Use it to fund your own tasks, or withdraw to your Solana address from the Wallet tab.</p>
          <p>Every movement appears in your wallet history.</p>
        </S>
        <S t="Adding funds">
          <p>Open Wallet and tap Add funds to deposit USDC. Deposits are credited to your account once confirmed on Solana.</p>
        </S>
        <S t="Creating tasks">
          <p>Go to Tasks and choose Create. Set a reward and the number of slots. The full budget plus a small platform fee is held in escrow. Unused slots are refunded if you close the task.</p>
        </S>
        <S t="XP and levels">
          <p>Posting, commenting, checking in and finishing tasks give XP. XP raises your level, which shows next to your name. It is not money.</p>
        </S>
        <S t="Level badges (Lv 1, Lv 2...)">
          <p>The "Lv" badge next to a name is that person's level. You gain XP by posting, commenting, checking in and finishing tasks, and each level takes more XP than the last. Levels have no top. Your rank name (Rookie, Bronze, Silver and so on) changes every few levels and shows on your Earn page. Levels are not money, but some surveys and tasks ask for a minimum level.</p>
        </S>
        <S t="Tips">
          <p>Tip is a way to say thanks to a creator. Tap Tip on a post, choose an amount and confirm. The USDC moves from your balance to theirs straight away, and SoEarn takes no fee on tips. You need available balance to tip.</p>
        </S>
        <S t="Topics on the feed">
          <p>Add a hashtag like #solana to your post and it becomes a topic. The most used topics show as chips above the feed. Tap one to see only those posts.</p>
        </S>
        <S t="Verified badges">
          <p>A blue tick is for individuals and a gold tick is for organizations. Get one from your profile settings. Badges last 30 days and can be renewed.</p>
        </S>
        <S t="Keep it fair">
          <p>Rewards are for genuine activity. Fake accounts, spam, copied content and view exchanges are removed and can lose earnings.</p>
        </S>
      </div>
    </div>
  )
}
