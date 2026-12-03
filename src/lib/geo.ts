/**
 * Pure city/region helpers — no data-layer imports, safe in client components.
 */

/** kebab-case a city name into a URL slug ("Saint Petersburg" → "saint-petersburg"). */
export function citySlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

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
