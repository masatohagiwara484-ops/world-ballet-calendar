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

/**
 * IANA timezone of a house, from its city (multi-zone countries) or country.
 * Night dates/times are venue-local; this labels them ("19:30 London time")
 * and decides when a night is past at the venue. Undefined = unknown, and the
 * caller falls back to the date alone. validate:data asserts every house resolves.
 */
const CITY_TZ: Record<string, string> = {
  'new-york': 'America/New_York',
  boston: 'America/New_York',
  washington: 'America/New_York',
  chicago: 'America/Chicago',
  houston: 'America/Chicago',
  'san-francisco': 'America/Los_Angeles',
  seattle: 'America/Los_Angeles',
  'los-angeles': 'America/Los_Angeles',
  toronto: 'America/Toronto',
  montreal: 'America/Toronto',
  vancouver: 'America/Vancouver',
  sydney: 'Australia/Sydney',
  melbourne: 'Australia/Melbourne',
  brisbane: 'Australia/Brisbane',
  perth: 'Australia/Perth',
  moscow: 'Europe/Moscow',
  'saint-petersburg': 'Europe/Moscow',
}
const COUNTRY_TZ: Record<string, string> = {
  gb: 'Europe/London', ie: 'Europe/Dublin', fr: 'Europe/Paris', it: 'Europe/Rome',
  de: 'Europe/Berlin', at: 'Europe/Vienna', ch: 'Europe/Zurich', nl: 'Europe/Amsterdam',
  be: 'Europe/Brussels', dk: 'Europe/Copenhagen', se: 'Europe/Stockholm', no: 'Europe/Oslo',
  fi: 'Europe/Helsinki', es: 'Europe/Madrid', pt: 'Europe/Lisbon', pl: 'Europe/Warsaw',
  cz: 'Europe/Prague', hu: 'Europe/Budapest', gr: 'Europe/Athens', ru: 'Europe/Moscow',
  jp: 'Asia/Tokyo', hk: 'Asia/Hong_Kong', cn: 'Asia/Shanghai', kr: 'Asia/Seoul',
  sg: 'Asia/Singapore', tw: 'Asia/Taipei', nz: 'Pacific/Auckland', ar: 'America/Argentina/Buenos_Aires',
  cu: 'America/Havana', mx: 'America/Mexico_City',
}

export function timezoneOf(city: string, countryCode: string): string | undefined {
  return CITY_TZ[citySlug(city)] ?? COUNTRY_TZ[countryCode.toLowerCase()]
}
