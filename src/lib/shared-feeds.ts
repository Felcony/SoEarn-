import { createContext, useContext, useEffect } from "react"

/** Big lists that every badge needs (verified users, EMOS holders). One subscription for the whole app instead of one per post or comment. */
export const SharedFeeds = createContext<{ verified?: any[]; emos?: any[]; want?: () => () => void }>({})
/** Using this hook starts the shared subscription (while something that shows a badge or the feed is on screen) and stops it when none is. */
export function useSharedFeeds() {
  const v = useContext(SharedFeeds)
  const want = v.want
  useEffect(() => want?.(), [want])
  return v
}
