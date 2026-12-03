/**
 * Venue facts kept with the curated company dataset (src/data/companies.ts)
 * rather than in Supabase: the street address of each company's main house.
 * Read from the static file so it is available whichever source served the
 * company row — no database migration needed for a stable public fact.
 */
import { companies } from '@/data/companies'

const bySlug = new Map(companies.map((c) => [c.slug, c]))

/** Address of the company's main venue, or null when we have none. */
export function venueAddress(companySlug: string): string | null {
  return bySlug.get(companySlug)?.address ?? null
}

/** Google Maps directions to a place — works for any venue, address or not. */
export function directionsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
