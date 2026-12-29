// Run after `npx openapps site build`: writes static, crawlable pages for top posts into dist/ and a fresh sitemap.
import { execFileSync } from "node:child_process"
import { landing } from "./gen_landing.mjs"
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs"
const APP = "084d74b5c8b1bb9679f54b6b", SITE = "https://soearn.emostically.com"
const MIN_CHARS = +(process.env.MIN_CHARS ?? 200), MIN_LIKES = +(process.env.MIN_LIKES ?? 1)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
const out = execFileSync("npx", ["--prefer-online", "openapps@0.0.185", "data", "get", "--path", "posts", "--limit", "5000", "--json", "--app-id", APP], { maxBuffer: 1 << 29 }).toString()
const posts = JSON.parse(out).data ?? []
const PROMO = /(t\.me\/|discord\.gg|airdrop|giveaway|follow me|dm me|referral|promo code|whatsapp|guaranteed|100x)/i
const PROBLEM = /(bug|error|not recogni|never came|didn.?t (reflect|work|come)|can.?t (withdraw|deposit|login)|refus|scam|rug|not working|fix (this|it)|please help|suggest|open letter|nsfw|sex|porn|nude|casino|betting|forex|loan)/i
const good = posts.filter((p) => !p.deleted && !p.hidden && !PROBLEM.test(p.text ?? "") && typeof p.text === "string" && p.text.trim().length >= MIN_CHARS && (p.likes ?? 0) >= MIN_LIKES && !PROMO.test(p.text))
  .sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0)).slice(0, 2000)
const tpl = readFileSync("dist/index.html", "utf8")
const urls = [`${SITE}/`, `${SITE}/what-is-soearn.html`, `${SITE}/terms.html`, `${SITE}/privacy.html`, `${SITE}/agents`, ...landing()]
for (const p of good) {
  const id = String(p._id).replace(/^posts\//, "")
  if (!/^[A-Za-z0-9_-]+$/.test(id)) continue
  const text = p.text.replace(/\s+/g, " ").trim()
  const title = `${p.authorName} on SoEarn: ${text.slice(0, 60)}${text.length > 60 ? "…" : ""}`
  const desc = text.slice(0, 200)
  const url = `${SITE}/p/${id}.html`
  const img = [p.img0, p.img1, p.img2, p.img3].find((x) => typeof x === "string" && /^https:\/\//.test(x)) ?? `${SITE}/icon-512.png`
  const ld = { "@context": "https://schema.org", "@type": "SocialMediaPosting", headline: text.slice(0, 110), articleBody: p.text, datePublished: new Date(p.createdAt).toISOString(), author: { "@type": "Person", name: p.authorName }, image: img, url, interactionStatistic: [{ "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: p.likes ?? 0 }, { "@type": "InteractionCounter", interactionType: "https://schema.org/CommentAction", userInteractionCount: p.comments ?? 0 }] }
  let h = tpl
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(desc)}" /><meta property="og:type" content="article" /><meta property="og:url" content="${url}" /><meta name="twitter:card" content="summary_large_image" />`)
    .replace(/<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(img)}" />`)
    .replace("</head>", `<meta name="soearn-seo" content="1" /><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script></head>`)
    .replace(/<div id="root">[\s\S]*?<\/svg><\/div><\/div><\/div>/, `<div id="root"><main style="max-width:42rem;margin:0 auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#f2f4f3"><h1 style="font-size:1.1rem">${esc(p.authorName)} on SoEarn</h1><article><p style="white-space:pre-wrap">${esc(p.text)}</p></article><p><a href="${SITE}/" style="color:#2fe6a6">SoEarn: social earning on Solana</a></p></main></div>`)
  if (!h.includes(`"@type":"SocialMediaPosting"`) || !h.includes("<article>")) { console.error("template mismatch, skipped", id); continue }
  mkdirSync("dist/p", { recursive: true })
  writeFileSync(`dist/p/${id}.html`, h)
  urls.push(url)
}

// The homepage is a single-page app, so its HTML has no text. Add a crawlable summary behind the loading screen; the app replaces it on load.
{
  let ix = readFileSync("dist/index.html", "utf8")
  if (!ix.includes('id="seo-home"')) {
    const main = `<main id="seo-home" style="max-width:42rem;margin:0 auto;padding:1.5rem;font-family:system-ui,sans-serif;color:#f2f4f3"><h1>SoEarn: earn USDC on Solana with paid tasks, posts and missions</h1><p>SoEarn is a social-earning app on Solana. Complete small paid tasks, post original content, play daily missions and claim a free SKR faucet. Task creators lock USDC in escrow first, and approved work is paid to your balance. Withdraw earned USDC to your own Solana wallet.</p><h2>What you can do on SoEarn</h2><ul><li><a href="${SITE}/solana-task-to-earn.html">Complete Solana tasks to earn USDC</a></li><li><a href="${SITE}/create-tasks-on-solana.html">Create tasks and pay people in USDC</a></li><li><a href="${SITE}/skr-faucet.html">Claim free SKR from the faucet</a></li><li><a href="${SITE}/launch-solana-token-from-post.html">Launch a Solana token from a post</a></li><li><a href="${SITE}/mint-image-nft-solana.html">Mint your image as an NFT</a></li></ul><h2>Common questions</h2><p><a href="${SITE}/is-soearn-legit.html">Is SoEarn legit?</a> <a href="${SITE}/what-is-soearn.html">What is SoEarn?</a> <a href="${SITE}/soearn-vs-zealy.html">SoEarn vs Zealy</a> <a href="${SITE}/best-solana-earn-apps.html">Ways to earn on Solana</a></p></main>`
    ix = ix.replace('<div id="root">', '<div id="root">' + main)
    writeFileSync("dist/index.html", ix)
  }
}
// Every minted gallery image appears as their own crawlable pages with an image sitemap entry.
const gOut = execFileSync("npx", ["--prefer-online", "openapps@0.0.185", "data", "get", "--path", "gallery", "--limit", "5000", "--json", "--app-id", APP], { maxBuffer: 1 << 29 }).toString()
const gal = (JSON.parse(gOut).data ?? []).filter((g) => g.mint && !g.seoOff && (g.title ?? "").trim().length >= 4 && !PROBLEM.test(g.title ?? "") && /^https:\/\//.test(g.url ?? ""))
const imgEntries = []
mkdirSync("dist/g", { recursive: true })
for (const g of gal) {
  const id = String(g._id).replace(/^gallery\//, "")
  if (!/^[A-Za-z0-9_-]+$/.test(id)) continue
  const title = (g.title || "SoEarn gallery NFT").trim().slice(0, 80), url = `${SITE}/g/${id}.html`
  const ld = { "@context": "https://schema.org", "@type": "ImageObject", name: title, contentUrl: g.url, creator: { "@type": "Person", name: g.authorName }, datePublished: new Date(g.createdAt * 1000).toISOString(), description: `${title}, an image by ${g.authorName} minted as an NFT on Solana through SoEarn.` }
  const page = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} by ${esc(g.authorName)} | SoEarn Gallery NFT</title><meta name="description" content="${esc(ld.description)}"><link rel="canonical" href="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:image" content="${esc(g.url)}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script><style>body{margin:0;background:#0d1014;color:#f2f4f3;font:16px/1.6 system-ui,sans-serif}main{max-width:36rem;margin:0 auto;padding:1.2rem}img{width:100%;border-radius:16px}a{color:#2fe6a6}.b{display:inline-block;margin:.8rem 0;padding:.7rem 1.3rem;border-radius:999px;background:#2fe6a6;color:#0d1014;font-weight:700;text-decoration:none}</style></head><body><main><h1>${esc(title)}</h1><img src="${esc(g.url)}" alt="${esc(title)} by ${esc(g.authorName)}"><p>By ${esc(g.authorName)}. Minted as an NFT on Solana through SoEarn.</p><a class="b" href="${SITE}/hub?tab=gallery">Mint your own image</a><p><a href="https://solscan.io/token/${esc(g.mint)}">View the NFT on Solscan</a></p><p style="font-size:.85rem;color:#9aa4b2">Report or request removal: info@emostically.com</p></main></body></html>`
  writeFileSync(`dist/g/${id}.html`, page)
  imgEntries.push(`<url><loc>${url}</loc><image:image><image:loc>${esc(g.url)}</image:loc><image:title>${esc(title)}</image:title></image:image></url>`)
}
writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}${imgEntries.join("")}</urlset>\n`)
console.log(`gallery pages: ${imgEntries.length}`)
console.log(`posts read: ${posts.length}, indexable: ${urls.length - 13}`)

// The Solana dApp Store Android app (xyz.openapps.soearn.web) needs this file at /.well-known/assetlinks.json on every deploy.
// Source of truth: public/.well-known/assetlinks.json. Never remove it. The deploy stops here if it is wrong or missing.
const AL = "public/.well-known/assetlinks.json"
const al = JSON.parse(readFileSync(AL, "utf8"))
const okAl = al?.[0]?.target?.package_name === "xyz.openapps.soearn.web" && al[0].target.sha256_cert_fingerprints?.[0] === "17:03:02:02:CF:58:36:02:FF:E3:9C:CD:CD:8B:65:90:5C:5C:C1:81:21:BE:EE:10:68:6E:95:AE:89:10:B7:D3"
if (!okAl) { console.error("assetlinks.json is wrong: do not deploy"); process.exit(1) }
mkdirSync("dist/.well-known", { recursive: true })
if (!existsSync("dist/.well-known/assetlinks.json")) copyFileSync(AL, "dist/.well-known/assetlinks.json")
console.log("assetlinks.json ok")
