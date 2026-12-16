import { useEffect, useRef, useState, type ReactNode } from "react"
import { Languages } from "lucide-react"
import { cachedTranslation, getLang, looksEnglish, translateText } from "@/lib/i18n"

/**
 * Shows a post or comment. When the app is not in English the text is translated by itself as it scrolls into view,
 * and a small link flips between the translation and the original. In English it shows a Translate link instead.
 */
export function Tr({ text, children }: { text: string; children: (t: string) => ReactNode }) {
  const auto = getLang() !== "en"
  const first = auto ? cachedTranslation(text) : null
  const [out, setOut] = useState<string | null>(first)
  const [show, setShow] = useState(!!first)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)
  const mark = useRef<HTMLSpanElement>(null)
  const started = useRef(false)
  async function go(manual: boolean) {
    if (out) { setShow(!show); return }
    started.current = true
    setBusy(true); setErr(false)
    const t = await translateText(text)
    setBusy(false)
    if (t) { setOut(t); setShow(true) } else if (manual) setErr(true)
  }
  useEffect(() => {
    if (!auto || out || started.current || text.trim().length < 6 || !mark.current) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); void go(false) } }, { rootMargin: "300px" })
    io.observe(mark.current)
    return () => io.disconnect()
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <span ref={mark} className="block h-0" />
      {children(show && out ? out : text)}
      {text.trim().length >= 6 && (auto || !looksEnglish(text)) && (
        <button type="button" onClick={(e) => { e.stopPropagation(); void go(true) }} className="mt-1 flex items-center gap-1 text-xs font-medium text-primary">
          <Languages className="size-3.5" />{busy ? "Translating…" : err ? "Could not translate. Tap to retry" : show ? "Show original" : "Translate"}
        </button>
      )}
    </>
  )
}
