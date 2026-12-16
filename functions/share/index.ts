// Public link-preview page for a post. X, Telegram and WhatsApp read the tags below; people are sent on to the app.
const APP = "https://soearn.emostically.com"
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string)
const unwrap = (r: any) => (r && typeof r === "object" && "data" in r ? r.data : r)

export default async function share(req: Request, ctx: any): Promise<Response> {
  const url = new URL(req.url)
  const raw = url.searchParams.get("id") || url.pathname.split("/").filter(Boolean).pop() || ""
  const id = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80)
  let post: any = null
  try { if (id && id !== "share") post = unwrap(await ctx.bounded.get(`posts/${id}`)) } catch { post = null }
  const link = `${APP}/p/${id}`
  const author = String(post?.authorName ?? "Someone")
  const text = String(post?.text ?? "").replace(/\s+/g, " ").trim()
  const title = post ? `${author} on SoEarn` : "SoEarn"
  const desc = (post ? text : "Earn, trade and share on Solana.").slice(0, 200) || "A post on SoEarn"
  const imgs = [post?.img0, post?.img1, post?.img2, post?.img3].filter((x) => typeof x === "string" && /^https:\/\//.test(x)) as string[]
  const image = imgs[0] ?? `${APP}/icon-512.png`
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta property="og:type" content="article"><meta property="og:site_name" content="SoEarn">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:url" content="${esc(link)}">
<meta name="twitter:card" content="${imgs.length ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<link rel="canonical" href="${esc(link)}">
<style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#0d1014;color:#f2f4f3;font:16px system-ui,sans-serif;text-align:center}a{color:#2fe6a6}</style>
</head><body><div><p>Opening SoEarn…</p><p><a href="${esc(link)}">Tap here if nothing happens</a></p></div>
<script>location.replace(${JSON.stringify(link)})</script></body></html>`
  return new Response(html, { status: post || !id ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" } })
}
