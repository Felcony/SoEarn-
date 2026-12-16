import { LANGS, getLang, setLang } from "@/lib/i18n"

/** Native language picker. Changing it reloads the app in the chosen language. */
export function LangSelect({ className = "" }: { className?: string }) {
  return (
    <select translate="no" aria-label="Language" value={getLang()} onChange={(e) => setLang(e.target.value)} className={`h-10 rounded-lg border bg-background px-3 text-sm ${className}`}>
      {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
    </select>
  )
}
