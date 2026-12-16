import type { CherryMiniApp } from "@cherrydotfun/miniapp-sdk"
let app: CherryMiniApp | null = null
export const setCherryApp = (a: CherryMiniApp | null) => { app = a }
export const getCherryApp = () => app
export const CHERRY_APP_ID = "40b24716-e423-47e0-8bc3-da1102998347"
/** Signs and sends a transaction from the person's Cherry wallet. Returns the signature. */
export async function cherrySend(tx: unknown, label: string): Promise<string> {
  if (!app) throw new Error("Cherry is not ready yet. Try again in a moment.")
  try {
    return await (app as any).wallet.signAndSendTransaction(tx, { label })
  } catch (e: any) {
    const code = e?.code
    if (code === "USER_REJECTED") throw new Error("You cancelled it. Nothing was sent.")
    if (code === "POLICY_DENIED") throw new Error(e?.policyCode === "DAILY_LIMIT" ? "You have reached Cherry's daily limit for this app." : e?.policyCode === "TX_LIMIT" ? "That is above Cherry's per-payment limit for this app." : "Cherry blocked this transaction.")
    throw e
  }
}
/** The wallet Cherry pays from: its payment wallet when set, else the connected wallet. */
export function cherryPayer(app: any): string | null {
  return app?.paymentWallet || app?.wallet?.publicKey || null
}
