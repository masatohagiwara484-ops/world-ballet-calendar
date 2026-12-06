import { NextResponse } from 'next/server'
import { buildSearchIndex } from '@/lib/search-index-server'

/** The typeahead's index — rebuilt at most hourly, cached at the edge. */
export const revalidate = 3600

export async function GET() {
  const index = await buildSearchIndex()
  // ISR (revalidate above) sets the cache headers — rebuilt at most hourly.
  return NextResponse.json(index)
}
