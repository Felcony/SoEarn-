import { tapLink } from "@/components/tx-receipt"
import { Fragment, type ReactNode } from "react"

// A small, safe Markdown renderer (no HTML injection): headings, bold, italic, code, links, bullet and numbered lists.
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*|(https?:\/\/[^\s<>"']+))/g
  let last = 0, m: RegExpExecArray | null, i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${key}${i++}`
    if (m[2]) { const href = m[3]; out.push(<a key={k} href={href} target="_blank" rel="noreferrer noopener" className="text-primary underline" onClick={(e) => { tapLink(e, href) }}>{m[2]}</a>) }
    else if (m[4]) out.push(<strong key={k}>{m[4]}</strong>)
    else if (m[5]) out.push(<code key={k} className="rounded bg-secondary px-1 py-0.5 text-[0.85em]">{m[5]}</code>)
    else if (m[6]) out.push(<em key={k}>{m[6]}</em>)
    else if (m[7]) { const t = m[7].match(/^(.*?)([.,;:!?)\]]*)$/); const u = t ? t[1] : m[7]; out.push(<Fragment key={k}><a href={u} target="_blank" rel="noreferrer noopener" className="break-all text-primary underline" onClick={(e) => { tapLink(e, u) }}>{u}</a>{t ? t[2] : ""}</Fragment>) }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, "").split("\n")
  const blocks: ReactNode[] = []
  let i = 0, n = 0
  while (i < lines.length) {
    const ln = lines[i]
    if (!ln.trim()) { i++; continue }
    const h = ln.match(/^(#{1,3})\s+(.*)$/)
    if (h) { blocks.push(<div key={n++} className="mt-2 font-bold">{inline(h[2], `h${n}`)}</div>); i++; continue }
    if (/^\s*[-*•]\s+/.test(ln)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ""))
      blocks.push(<ul key={n++} className="ml-5 list-disc space-y-1">{items.map((t, j) => <li key={j}>{inline(t, `u${n}${j}`)}</li>)}</ul>)
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(ln)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""))
      blocks.push(<ol key={n++} className="ml-5 list-decimal space-y-1">{items.map((t, j) => <li key={j}>{inline(t, `o${n}${j}`)}</li>)}</ol>)
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])) para.push(lines[i++])
    blocks.push(<p key={n++}>{para.map((t, j) => <Fragment key={j}>{j > 0 && <br />}{inline(t, `p${n}${j}`)}</Fragment>)}</p>)
  }
  return <div className={`space-y-2 break-words ${className ?? ""}`}>{blocks}</div>
}
