// Public token metadata (Metaplex-style JSON) for a launch. The website is the post link.
const APP = "https://soearn.emostically.com"
const unwrap = (r: any) => (r && typeof r === "object" && "data" in r ? r.data : r)
export default async function tokenmeta(req: Request, ctx: any): Promise<Response> {
  const url = new URL(req.url)
  const id = (url.searchParams.get("id") || url.pathname.split("/").filter(Boolean).pop() || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80)
  let m: any = null
  try { m = unwrap(await ctx.bounded.get(`launchMeta/${id}`)) } catch { m = null }
  if (!m) return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "content-type": "application/json" } })
  const img = `https://soearn-api.bounded.page/tokenimg?id=${id}.png`
  const site = `${APP}/p/${m.postId}`
  const body = { name: m.name, symbol: m.symbol, description: m.description || `${m.name} launched on SoEarn`, image: img, external_url: site, website: site, twitter: m.x || undefined, telegram: m.tg || undefined, extensions: { website: site, twitter: m.x || undefined, telegram: m.tg || undefined }, properties: { category: "image", files: [{ uri: img, type: "image/png" }] } }
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "public, max-age=86400, s-maxage=86400" } })
}
