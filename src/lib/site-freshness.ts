/**
 * Server-only: the date the catalogue was last checked against the houses —
 * the newest check across every live published run. One tiny query (a single
 * row), cached for an hour, so the masthead/footer can carry it on every page
 * (even the force-dynamic performance page) without loading the catalogue.
 */
import { unstable_cache } from 'next/cache'
import { getSupabaseClient } from './supabase'

async function query(): Promise<string | null> {
  const client = getSupabaseClient()
  if (!client) return null
  const today = new Date().toISOString().slice(0, 10)
  for (const column of ['last_checked', 'last_verified'] as const) {
    const { data, error } = await client
      .from('performances')
      .select(column)
      .eq('review_status', 'published')
      .gte('end_date', today)
      .not(column, 'is', null)
      .order(column, { ascending: false })
      .limit(1)
    // Before migration 014 the column is missing: fall back to the approvals.
    if (error) continue
    const row = (data ?? [])[0] as Record<string, string | null> | undefined
    if (row?.[column]) return row[column]
  }
  return null
}

export const getSiteLastChecked = unstable_cache(
  async () => {
    try {
      return await query()
    } catch {
      return null
    }
  },
  ['site-last-checked'],
  { revalidate: 3600 }
)
