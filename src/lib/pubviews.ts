import { useLive } from "@/hooks/use-live"

/** Views from visitors without an account (they count toward the total but never earn). */
export function usePubViews(id?: string | null) {
  const { data } = useLive<{ n: number } | null>(id ? `pubViews/${id}` : null)
  return data?.n ?? 0
}
