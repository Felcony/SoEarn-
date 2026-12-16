import { useCherryMiniApp } from "@cherrydotfun/miniapp-sdk/react"

/** Shown inside Cherry while the Cherry account is turned into a SoEarn session. No login prompt. */
export function CherrySignIn({ error }: { error: string }) {
  const { isReady, user } = useCherryMiniApp() as { isReady: boolean; user?: { displayName?: string; publicKey?: string } }
  const w = user?.publicKey
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col gap-4 bg-[#070908] p-5 text-white" style={{ colorScheme: "dark" }}>
      <div role="status" className="rounded-xl border border-white/10 bg-emerald-500/10 p-4 text-center text-sm">
        {!isReady ? <span className="inline-block h-4 w-52 animate-pulse rounded bg-white/10 align-middle" /> : <>Signed in with Cherry as <b>{user?.displayName ?? "Cherry user"}</b>{w ? <span className="text-zinc-300"> · {w.slice(0, 4)}…{w.slice(-4)}</span> : null}</>}
      </div>
      {error ? (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm">
          {error}
          <button className="mt-3 block rounded-lg bg-white/10 px-4 py-2" onClick={() => location.reload()}>Try again</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3" aria-hidden>
          <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
          <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
          <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
        </div>
      )}
    </div>
  )
}
