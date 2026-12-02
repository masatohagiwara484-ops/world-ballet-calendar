/**
 * City derivation — the programmatic-SEO layer for "what's on in {city}".
 *
 * Cities are not a stored entity; they are derived from the companies dataset
 * (every company has a city + country). This gives us a stable set of indexable
 * landing pages — "Ballet & opera in Paris", "…in Tokyo" — that match exactly
 * the query a culture traveller types, with zero extra data to maintain. The
 * page itself pulls live performances via searchAsync(city), so each city page
 * compounds organic search traffic as the calendar fills.
 */
import { getCompanies, getPerformances } from './data'
import { todayISO } from './dates'
import type { Company } from './types'

export interface City {
  slug: string
  name: string
  country: string
  country_code: string
  companies: Company[]
}

/** kebab-case a city name into a URL slug ("Saint Petersburg" → "saint-petersburg"). */
export function citySlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** All cities that have at least one company, sorted by company count then name. */
export async function getCities(): Promise<City[]> {
  const companies = await getCompanies()
  const byCity = new Map<string, City>()
  for (const c of companies) {
    if (!c.city) continue
    const slug = citySlug(c.city)
    const existing = byCity.get(slug)
    if (existing) {
      existing.companies.push(c)
    } else {
      byCity.set(slug, {
        slug,
        name: c.city,
        country: c.country,
        country_code: c.country_code,
        companies: [c],
      })
    }
  }
  return [...byCity.values()].sort(
    (a, b) => b.companies.length - a.companies.length || a.name.localeCompare(b.name)
  )
}

/** One city by slug, or null. */
export async function getCityBySlug(slug: string): Promise<City | null> {
  const cities = await getCities()
  return cities.find((c) => c.slug === slug) ?? null
}

/* ==========================================================================
 * City index rows + travel windows (2026-12: Cities and Trips merged)
 * ========================================================================== */

export type CityRegion = 'Europe' | 'Americas' | 'Asia-Pacific'
export const CITY_REGIONS: CityRegion[] = ['Europe', 'Americas', 'Asia-Pacific']

const AMERICAS = new Set(['us', 'ca', 'ar', 'br', 'mx', 'cu', 'cl', 'co'])
const ASIA_PACIFIC = new Set(['jp', 'au', 'hk', 'cn', 'kr', 'sg', 'nz', 'tw'])

export function regionOf(countryCode: string): CityRegion {
  const cc = countryCode.toLowerCase()
  if (AMERICAS.has(cc)) return 'Americas'
  if (ASIA_PACIFIC.has(cc)) return 'Asia-Pacific'
  return 'Europe'
}

export interface CityRow {
  city: City
  region: CityRegion
  /** Runs still playing on or after today. */
  upcoming: number
  /** The soonest run that opens on or after today. */
  nextOpening: { title: string; company: string; date: string } | null
}

/** One cheap pass over the dataset — the /cities table. Busiest cities first;
 *  cities with nothing ahead go last rather than vanishing (they still have
 *  houses worth knowing). */
export async function getCityRows(): Promise<CityRow[]> {
  const [cities, performances] = await Promise.all([getCities(), getPerformances()])
  const today = todayISO()

  return cities
    .map((city) => {
      const names = new Map(city.companies.map((c) => [c.slug, c.name]))
      const ahead = performances.filter((p) => names.has(p.company_slug) && p.end_date >= today)
      const next = ahead
        .filter((p) => p.start_date >= today)
        .sort((a, b) => a.start_date.localeCompare(b.start_date))[0]
      return {
        city,
        region: regionOf(city.country_code),
        upcoming: ahead.length,
        nextOpening: next
          ? { title: next.title, company: names.get(next.company_slug) ?? '', date: next.start_date }
          : null,
      }
    })
    .sort((a, b) => b.upcoming - a.upcoming || a.city.name.localeCompare(b.city.name))
}

export type TravelWindowKey = 'all' | 'week' | 'weekend' | 'month'

export interface TravelWindow {
  key: TravelWindowKey
  label: string
  /** First day of the window (inclusive). */
  from: string
  /** Last day of the window (inclusive); null = open-ended. */
  to: string | null
}

/** The date windows a traveller picks on a city page. "This weekend" is the
 *  coming Friday–Sunday (the current one when it is already the weekend). */
export function travelWindows(today: string): TravelWindow[] {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay() // 0 Sun … 6 Sat
  const add = (n: number) => {
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + n)
    return d.toISOString().slice(0, 10)
  }
  const toFri = dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow
  const fri = add(toFri)
  const friDate = new Date(`${fri}T00:00:00Z`)
  friDate.setUTCDate(friDate.getUTCDate() + 2)
  const sun = friDate.toISOString().slice(0, 10)
  return [
    { key: 'all', label: 'All dates', from: today, to: null },
    { key: 'weekend', label: 'This weekend', from: fri < today ? today : fri, to: sun },
    { key: 'week', label: 'Next 7 days', from: today, to: add(6) },
    { key: 'month', label: 'Next 30 days', from: today, to: add(29) },
  ]
}
