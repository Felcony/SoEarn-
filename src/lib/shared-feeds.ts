import { createContext, useContext } from "react"

/** Big lists that every badge needs (verified users, EMOS holders). One subscription for the whole app instead of one per post or comment. */
export const SharedFeeds = createContext<{ verified?: any[]; emos?: any[] }>({})
export const useSharedFeeds = () => useContext(SharedFeeds)
