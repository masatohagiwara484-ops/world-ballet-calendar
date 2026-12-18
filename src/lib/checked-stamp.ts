/**
 * Server-only: stamp `last_checked` (migration 014) on published runs we just
 * confirmed against the house's official listing.
 *
 * Shared by every path that confirms a run — the crawl (unchanged rows and
 * cache hits), the terminal review and the Telegram approval — so they never
 * diverge on what "checked" means. It touches ONLY `last_checked`, and only on
 * rows that are already published: it can never publish, unpublish or edit a
 * run. Best-effort — before migration 014 it warns once and does nothing, so a
 * publish never fails for want of the column.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

let warned = false

export async function stampChecked(
  client: SupabaseClient,
  ids: string[],
  at: string = new Date().toISOString()
): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  let stamped = 0
  // Chunk: a long `in (...)` list overflows the request URL.
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200)
    const { error, count } = await client
      .from('performances')
      .update({ last_checked: at }, { count: 'exact' })
      .in('id', chunk)
      .eq('review_status', 'published')
    if (error) {
      const text = `${error.message ?? ''} ${(error as { details?: string }).details ?? ''}`
      if (/last_checked/.test(text)) {
        if (!warned) console.warn('  ! last_checked column missing — apply migration 014 to record checks')
        warned = true
        return stamped
      }
      console.warn(`  ! stampChecked failed: ${error.message}`)
      return stamped
    }
    stamped += count ?? 0
  }
  return stamped
}

/**
 * Approval paths (terminal and Telegram — the same call in both): stamp each
 * approved run with the time the CRAWL last read it on the official page
 * (`last_seen_at`, migration 006), not the moment of approval — a batch approved
 * three weeks after the crawl must not claim a check three weeks newer than it
 * is. Pass ONLY the ids the publish update actually moved (`.select('id')`), so
 * re-tapping an old digest stamps nothing. Rows without a sighting fall back to
 * `fallbackAt` (the batch / listing time).
 */
export async function stampCheckedAtCrawl(client: SupabaseClient, ids: string[], fallbackAt: string): Promise<number> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return 0
  const byAt = new Map<string, string[]>()
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await client
      .from('performances')
      .select('id, last_seen_at')
      .in('id', unique.slice(i, i + 200))
    const rows = error ? unique.slice(i, i + 200).map((id) => ({ id, last_seen_at: null })) : ((data ?? []) as { id: string; last_seen_at: string | null }[])
    for (const r of rows) {
      const at = r.last_seen_at ?? fallbackAt
      const list = byAt.get(at)
      if (list) list.push(r.id)
      else byAt.set(at, [r.id])
    }
  }
  let n = 0
  for (const [at, group] of byAt) n += await stampChecked(client, group, at)
  return n
}
