// Counts a view from someone who is not signed in. It adds to the post's public-view counter and never earns anyone money.
const unwrap = (r: any) => (r && typeof r === "object" && "data" in r ? r.data : r)
const BOT = /bot|crawl|spider|preview|facebookexternalhit|slurp|whatsapp|telegram|discord|curl|wget|headless|lighthouse/i
export default async function pubview(req: Request, ctx: any): Promise<Response> {
  const url = new URL(req.url)
  const id = (url.searchParams.get("id") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80)
  const ok = new Response(null, { status: 204, headers: { "access-control-allow-origin": "*" } })
  if (!id || BOT.test(req.headers.get("user-agent") || "")) return ok
  try {
    const post = unwrap(await ctx.bounded.get(`posts/${id}`))
    if (!post) return ok
    for (let i = 0; i < 3; i++) {
      const cur = unwrap(await ctx.bounded.get(`pubViews/${id}`).catch(() => null))
      try { await ctx.bounded.set(`pubViews/${id}`, { n: (cur?.n ?? 0) + 1, version: (cur?.version ?? 0) + 1 }); break } catch { /* version clash: read again */ }
    }
  } catch { /* a missed view is fine */ }
  return ok
}
