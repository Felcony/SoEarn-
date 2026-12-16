import { useState } from "react"
import { Coins } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { toMicro, useApp, usd } from "@/lib/app"

export function TipButton({ userId, name, compact }: { userId: string; name: string; compact?: boolean }) {
  const { uid, run, wallet, refresh } = useApp()
  const [open, setOpen] = useState(false)
  const [amt, setAmt] = useState("0.5")
  const [busy, setBusy] = useState(false)
  if (!uid || uid === userId) return null
  async function send() {
    setBusy(true)
    const r = await run("tip", { userId, amount: toMicro(amt) })
    setBusy(false)
    if (r.ok) { setOpen(false); refresh() }
  }
  return (
    <>
      {compact
        ? <button className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:bg-secondary" onClick={() => setOpen(true)} aria-label={`Tip ${name}`}><Coins className="size-4" />Tip</button>
        : <Button variant="outline" className="w-full" onClick={() => setOpen(true)}><Coins />Tip {name}</Button>}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-2xl rounded-t-2xl">
          <SheetHeader><SheetTitle>Tip {name}</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <div className="flex gap-2">{["0.1", "0.5", "1", "5"].map((a) => <button key={a} onClick={() => setAmt(a)} className={`flex-1 rounded-full py-2 text-sm font-medium ${amt === a ? "bg-foreground text-background" : "bg-secondary"}`}>{a}</button>)}</div>
            <Input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" aria-label="Tip amount in USDC" />
            <div className="text-xs text-muted-foreground">Comes from your available balance ({usd(wallet?.available)} USDC). Min 0.01, max 100.</div>
            <Button size="lg" disabled={busy || !(Number(amt) >= 0.01)} onClick={send}>Send tip</Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
