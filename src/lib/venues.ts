/**
 * Venue facts kept with the curated dataset rather than in Supabase: street
 * addresses for each company's main house (src/data/companies.ts `address`),
 * the rooms inside those houses that crawls record by their own name ("Main
 * Stage", "Linbury Theatre"), and the other buildings companies regularly
 * perform in. Stable public facts — read statically, no migration needed.
 */
import { companies } from '@/data/companies'

const bySlug = new Map(companies.map((c) => [c.slug, c]))

/**
 * Rooms and stage names that sit inside a company's main house. A run recorded
 * at one of these plays at the house's street address.
 */
const IN_HOUSE: Record<string, RegExp> = {
  'royal-ballet': /^(main stage|linbury theatre|clore studio|royal opera house)$/i,
  'royal-opera': /^(main stage|linbury theatre|clore studio|royal opera house)$/i,
  'dutch-national-ballet': /^dutch national opera & ballet\b/i,
  'hamburg-ballett': /gro(ß|ss)es haus/i,
  'metropolitan-opera': /^(metro opera|metropolitan opera house|the metropolitan opera)$/i,
  'wiener-staatsballett': /^(main stage|wiener staatsoper)$/i,
  'wiener-staatsoper': /^(main stage|wiener staatsoper)$/i,
  'stuttgart-ballet': /^(opernhaus|stuttgart state theatre)$/i,
}

/** Room names too generic to stand alone. */
const GENERIC_ROOM = /^(main stage|linbury theatre|clore studio)$/i

/** Other buildings that appear in the data, by name. */
const NAMED: [RegExp, string][] = [
  [/^palais garnier$/i, "Place de l'Opéra, 75009 Paris"],
  [/^op[ée]ra bastille$/i, 'Place de la Bastille, 75012 Paris'],
  [/^sadler'?s wells/i, 'Rosebery Avenue, London EC1R 4TN'],
  [/^royal albert hall/i, 'Kensington Gore, London SW7 2AP'],
  [/^london coliseum$/i, "St Martin's Lane, London WC2N 4ES"],
  [/^staatsoper unter den linden$/i, 'Unter den Linden 7, 10117 Berlin'],
  [/^deutsche oper berlin$/i, 'Bismarckstraße 35, 10627 Berlin'],
  [/^sydney opera house$/i, 'Bennelong Point, Sydney NSW 2000'],
  [/^arts centre melbourne$/i, '100 St Kilda Road, Melbourne VIC 3004'],
  [/^regent theatre melbourne$/i, '191 Collins Street, Melbourne VIC 3000'],
  [/^war memorial opera house$/i, '301 Van Ness Avenue, San Francisco, CA 94102'],
  [/^edinburgh playhouse$/i, '18–22 Greenside Place, Edinburgh EH1 3AA'],
  [/^national arts centre$/i, '1 Elgin Street, Ottawa, ON K1P 5W1'],
  [/^segerstrom center for the arts$/i, '600 Town Center Drive, Costa Mesa, CA 92626'],
  [/new national theatre,? tokyo/i, '1-1-1 Honmachi, Shibuya, Tokyo 151-0071'],
]

/** Address of the company's main venue, or null when we have none. */
export function venueAddress(companySlug: string): string | null {
  return bySlug.get(companySlug)?.address ?? null
}

export interface ResolvedVenue {
  /** What to call the place, e.g. "Linbury Theatre, Royal Opera House". */
  name: string | null
  /** Street address when we know it for this exact building, else null. */
  address: string | null
}

/**
 * Where a run actually plays. No venue recorded → the company's main house.
 * A room inside the main house → that house's address, with the room named.
 * Another known building → its own address. Anything else → name only; we
 * never put the main house's address on a run that plays somewhere else.
 */
export function resolveVenue(
  companySlug: string,
  companyVenue: string | null | undefined,
  runVenue: string | null | undefined
): ResolvedVenue {
  const main = venueAddress(companySlug)
  const v = runVenue?.trim()
  if (!v) return { name: companyVenue ?? null, address: main }
  if (companyVenue && v.toLowerCase() === companyVenue.toLowerCase()) return { name: v, address: main }
  const named = NAMED.find(([re]) => re.test(v))
  if (named) return { name: v, address: named[1] }
  if (IN_HOUSE[companySlug]?.test(v)) {
    // A bare room name reads better with its house ("Linbury Theatre, Royal
    // Opera House"); a crawl artefact like "Metro Opera" is replaced by the
    // house's own name; anything else that already names the house stays.
    const name = /^metro opera$/i.test(v)
      ? companyVenue ?? v
      : GENERIC_ROOM.test(v) && companyVenue
        ? `${v}, ${companyVenue}`
        : v
    return { name, address: main }
  }
  return { name: v, address: null }
}

/** Google Maps directions to a place — works for any venue, address or not. */
export function directionsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
