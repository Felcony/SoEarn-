// Public logo for a launch: a clean image URL (with a real content type) for wallets and terminals.
const unwrap = (r: any) => (r && typeof r === "object" && "data" in r ? r.data : r)
export default async function tokenimg(req: Request, ctx: any): Promise<Response> {
  const url = new URL(req.url)
  const id = (url.searchParams.get("id") || "").replace(/\.(png|jpg|webp)$/i, "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80)
  let m: any = null
  try { m = unwrap(await ctx.bounded.get(`launchMeta/${id}`)) } catch { m = null }
  if (!m?.image) return new Response("not found", { status: 404 })
  const r = await fetch(m.image)
  if (!r.ok) return new Response("image unavailable", { status: 502 })
  const buf = await r.arrayBuffer()
  const type = r.headers.get("content-type")?.startsWith("image/") ? r.headers.get("content-type")! : "image/png"
  return new Response(buf, { headers: { "content-type": type, "access-control-allow-origin": "*", "cache-control": "public, max-age=86400" } })
}
