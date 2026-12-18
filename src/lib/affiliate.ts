/**
 * Affiliate / travel deep-links — the revenue layer ("make a night of it").
 *
 * Each builder returns a link that WORKS TODAY (a normal page on the partner
 * site) and silently upgrades to a commission-bearing link the moment an
 * affiliate id is present in the environment. No id → the link still sends the
 * visitor somewhere useful; we simply earn nothing until we join that program.
 *
 * Two ways a link can earn, checked in this order:
 *  1. A DIRECT program id (the partner's own programme):
 *       NEXT_PUBLIC_BOOKING_AID          — Booking.com affiliate id (hotels)
 *       NEXT_PUBLIC_GYG_PARTNER_ID       — GetYourGuide partner id (tours/experiences)
 *       NEXT_PUBLIC_TIQETS_PARTNER       — Tiqets partner id (museums/attractions)
 *       NEXT_PUBLIC_TRAINLINE_PID        — Trainline partner id (rail between cities)
 *       NEXT_PUBLIC_WELCOME_PICKUPS_REF  — Welcome Pickups referral code (airport transfer)
 *       NEXT_PUBLIC_AIRALO_REF           — Airalo referral code (travel eSIM)
 *  2. The Travelpayouts network (one account, many brands). The partner URL is
 *     wrapped as https://tp.media/r?marker=…&trs=…&p=…&u=<partner url>&sub_id=…
 *       NEXT_PUBLIC_TP_MARKER            — your Travelpayouts partner id ("marker")
 *       NEXT_PUBLIC_TP_TRS               — the project id ("trs") of premierestages.com
 *       NEXT_PUBLIC_TP_P_<BRAND>         — the brand's program id ("p"), one per brand
 *       NEXT_PUBLIC_TP_CAMPAIGN_<BRAND>  — optional "campaign_id", if the generated link has one
 *     <BRAND> = BOOKING · TIQETS · TRAINLINE · WELCOME_PICKUPS · AIRALO. (GetYourGuide
 *     stays on its direct partner id, which is built in.)
 *     Copy the values from one link made with the Travelpayouts link generator
 *     for that brand — never guess them.
 *
 * All are NEXT_PUBLIC_* because the links render in the page; they are inlined
 * at BUILD time, so a change needs a redeploy. Never commit them.
 *
 * Placement: a context may carry `placement` (e.g. "perf-desk"). It becomes
 * the partner's own sub-id (Booking `label`, GetYourGuide `cmp`, Travelpayouts
 * `sub_id`), so each partner's report shows which page and which link earned.
 */
import { addDaysISO } from './dates'
import { citySlug } from './geo'
import { nightState, venueNow } from './nights'
import type { PerformanceNight } from './types'

export interface TripContext {
  city: string
  country: string
  /** Venue coordinates when known — city-derived contexts may lack them. */
  lat?: number
  lng?: number
  /** Performance dates → sensible hotel check-in/out defaults. */
  startDate?: string
  endDate?: string
  /** Where the traveller comes from (a leg between two cities). */
  fromCity?: string
  fromCountry?: string
  /** Which surface rendered the link — becomes the partner sub-id. */
  placement?: string
}

/**
 * Travelpayouts "Drive" — the network's site script, required to verify
 * premierestages.com as a Travelpayouts project. Loaded once per page from the
 * root layout (afterInteractive). Its own link auto-conversion should stay OFF
 * in the Travelpayouts dashboard: the builders below already wrap the links,
 * and two layers would double-track. Set NEXT_PUBLIC_TP_DRIVE=off to remove it.
 */
export const TP_DRIVE_SRC: string | null =
  process.env.NEXT_PUBLIC_TP_DRIVE === 'off' ? null : 'https://emrldco.com/NjExNDU4.js?t=611458'

const env = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined)

const BOOKING_AID = env(process.env.NEXT_PUBLIC_BOOKING_AID)
// GetYourGuide partner ID — NEXT_PUBLIC so it's client-visible (not a secret).
// The fallback is the owner's real production partner ID, so GYG links earn
// even when the env var is absent.
const GYG_PID = env(process.env.NEXT_PUBLIC_GYG_PARTNER_ID) ?? 'UCDLK80'
const TIQETS_PID = env(process.env.NEXT_PUBLIC_TIQETS_PARTNER)
const TRAINLINE_PID = env(process.env.NEXT_PUBLIC_TRAINLINE_PID)
const WELCOME_PICKUPS_REF = env(process.env.NEXT_PUBLIC_WELCOME_PICKUPS_REF)
const AIRALO_REF = env(process.env.NEXT_PUBLIC_AIRALO_REF)
// A second hotel partner, configured without code: the deep-link TEMPLATE the
// partner's dashboard gives you, with placeholders {city} {country} {checkin}
// {checkout} {lat} {lng} {subid} (each URL-encoded when filled), plus its name.
// e.g. NEXT_PUBLIC_HOTELS_ALT_URL="https://partner.example/search?aid=123&q={city}&in={checkin}&out={checkout}"
// The template MUST carry your affiliate id (it is treated as commission-bearing
// and lists before an unpaid Booking link). Empty = not offered.
const HOTELS_ALT_URL = env(process.env.NEXT_PUBLIC_HOTELS_ALT_URL)
const HOTELS_ALT_NAME = env(process.env.NEXT_PUBLIC_HOTELS_ALT_NAME)

// Travelpayouts. Literal process.env reads — Next inlines only these.
// Like GYG above, the fallbacks are the owner's real production values (they
// appear in every public link, so they are not secrets): the account marker,
// the premierestages.com project (trs), and each brand's program id (p) /
// campaign_id taken from a link the owner generated in the dashboard. An env
// var still overrides each one.
const TP_MARKER = env(process.env.NEXT_PUBLIC_TP_MARKER) ?? '816769'
const TP_TRS = env(process.env.NEXT_PUBLIC_TP_TRS) ?? '611458'
type TpBrand = 'booking' | 'tiqets' | 'trainline' | 'welcomepickups' | 'airalo' | 'gettransfer' | 'yesim' | 'klook'
// Program ids from links the owner generated in the dashboard (2026-12-04).
const TP_PROGRAM: Record<TpBrand, { p?: string; campaign?: string }> = {
  booking: { p: env(process.env.NEXT_PUBLIC_TP_P_BOOKING), campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_BOOKING) },
  tiqets: {
    p: env(process.env.NEXT_PUBLIC_TP_P_TIQETS) ?? '2074',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_TIQETS) ?? '89',
  },
  trainline: { p: env(process.env.NEXT_PUBLIC_TP_P_TRAINLINE), campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_TRAINLINE) },
  welcomepickups: {
    p: env(process.env.NEXT_PUBLIC_TP_P_WELCOME_PICKUPS) ?? '8919',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_WELCOME_PICKUPS) ?? '627',
  },
  airalo: {
    p: env(process.env.NEXT_PUBLIC_TP_P_AIRALO) ?? '8310',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_AIRALO) ?? '541',
  },
  gettransfer: {
    p: env(process.env.NEXT_PUBLIC_TP_P_GETTRANSFER) ?? '4439',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_GETTRANSFER) ?? '147',
  },
  yesim: {
    p: env(process.env.NEXT_PUBLIC_TP_P_YESIM) ?? '5998',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_YESIM) ?? '224',
  },
  klook: {
    p: env(process.env.NEXT_PUBLIC_TP_P_KLOOK) ?? '4110',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_KLOOK) ?? '137',
  },
}

/**
 * Kiwi.com (flights) — only a Travelpayouts SHORT link exists so far (the
 * dashboard could not make the long form). It earns, but always opens Kiwi's
 * own start page: no city, no dates. Swap for a dated deep link once the long
 * form (its `p`) is known.
 */
const KIWI_SHORT_LINK = env(process.env.NEXT_PUBLIC_KIWI_LINK) ?? 'https://kiwi.tpo.lv/WeFdCrzp'

/** True when this brand earns through Travelpayouts. */
function viaTp(brand: TpBrand): boolean {
  return Boolean(TP_MARKER && TP_PROGRAM[brand].p)
}

/** Sub-ids: letters, digits, `-` and `_` only, short — every network accepts that. */
function subId(placement: string | undefined): string | undefined {
  if (!placement) return undefined
  const s = placement.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40)
  return s || undefined
}

/**
 * Wrap a partner URL in the Travelpayouts redirect when that brand is
 * configured there AND no direct id is set (a direct id always wins, so the
 * same click is never attributed twice). Otherwise the URL is returned as is.
 */
function earn(brand: TpBrand, url: string, hasDirectId: boolean, placement?: string): string {
  if (hasDirectId || !viaTp(brand)) return url
  const prog = TP_PROGRAM[brand]
  const params = new URLSearchParams({ marker: TP_MARKER! })
  if (TP_TRS) params.set('trs', TP_TRS)
  params.set('p', prog.p!)
  if (prog.campaign) params.set('campaign_id', prog.campaign)
  const sid = subId(placement)
  if (sid) params.set('sub_id', sid)
  params.set('u', url)
  return `https://tp.media/r?${params.toString()}`
}

/** Hotels near the venue, dated to the stay (Booking.com). */
export function hotelsUrl(ctx: TripContext): string {
  const params = new URLSearchParams({
    ss: `${ctx.city}, ${ctx.country}`,
    group_adults: '2',
    no_rooms: '1',
  })
  if (ctx.lat != null && ctx.lng != null) {
    params.set('latitude', String(ctx.lat))
    params.set('longitude', String(ctx.lng))
  }
  if (ctx.startDate) {
    params.set('checkin', ctx.startDate)
    params.set(
      'checkout',
      ctx.endDate && ctx.endDate > ctx.startDate ? ctx.endDate : addDaysISO(ctx.startDate, 1)
    )
  }
  if (BOOKING_AID) {
    params.set('aid', BOOKING_AID)
    const sid = subId(ctx.placement)
    if (sid) params.set('label', sid)
  }
  return earn('booking', `https://www.booking.com/searchresults.html?${params.toString()}`, Boolean(BOOKING_AID), ctx.placement)
}

/** The configured second hotel partner (HOTELS_ALT_URL), filled for this stay. */
export function hotelsAltUrl(ctx: TripContext, template: string | null | undefined = HOTELS_ALT_URL): string {
  if (!template) return ''
  const checkin = ctx.startDate ?? ''
  const checkout = ctx.startDate
    ? ctx.endDate && ctx.endDate > ctx.startDate ? ctx.endDate : addDaysISO(ctx.startDate, 1)
    : ''
  const values: Record<string, string> = {
    city: ctx.city,
    country: ctx.country,
    checkin,
    checkout,
    lat: ctx.lat != null ? String(ctx.lat) : '',
    lng: ctx.lng != null ? String(ctx.lng) : '',
    subid: subId(ctx.placement) ?? '',
  }
  return template.replace(/\{(city|country|checkin|checkout|lat|lng|subid)\}/g, (_, k: string) => encodeURIComponent(values[k]))
}

/** Tours & experiences in the city (GetYourGuide). */
export function experiencesUrl(ctx: TripContext): string {
  const params = new URLSearchParams({ q: ctx.city })
  if (GYG_PID) {
    params.set('partner_id', GYG_PID)
    const sid = subId(ctx.placement)
    if (sid) params.set('cmp', sid)
  }
  return `https://www.getyourguide.com/s/?${params.toString()}`
}

/** Museums & attractions in the city (Tiqets). */
export function attractionsUrl(ctx: TripContext): string {
  const params = new URLSearchParams({ q: ctx.city })
  if (TIQETS_PID) params.set('partner', TIQETS_PID)
  return earn('tiqets', `https://www.tiqets.com/en/search?${params.toString()}`, Boolean(TIQETS_PID), ctx.placement)
}

/**
 * Flights to the city, dated to the stay (Google Flights deep link). A leg
 * between two cities names its origin; a one-way leg passes no endDate.
 * No affiliate program yet — a useful link today that can be swapped for a
 * commission-bearing flights partner behind an env id later.
 */
export function flightsUrl(ctx: TripContext): string {
  let q = ctx.fromCity ? `flights from ${ctx.fromCity} to ${ctx.city}` : `flights to ${ctx.city}`
  if (ctx.startDate) {
    q += ` on ${ctx.startDate}`
    if (ctx.endDate && ctx.endDate > ctx.startDate) q += ` through ${ctx.endDate}`
  }
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`
}

/**
 * City pairs with a Trainline route page ("/en/train-times/<a>-to-<b>"),
 * either direction: the main rail routes between our European houses. Any
 * other hop opens the Trainline home page — never a guessed, possibly dead
 * route page. Add a pair only after opening its page.
 */
const TRAINLINE_ROUTES = new Set(
  [
    'london|paris', 'london|amsterdam', 'london|birmingham', 'paris|amsterdam', 'paris|zurich',
    'paris|stuttgart', 'paris|munich', 'paris|milan', 'milan|zurich', 'milan|munich', 'milan|vienna',
    'vienna|munich', 'vienna|budapest', 'vienna|zurich', 'vienna|berlin', 'munich|stuttgart',
    'munich|berlin', 'munich|zurich', 'munich|hamburg', 'stuttgart|zurich', 'berlin|hamburg',
    'hamburg|copenhagen', 'hamburg|amsterdam', 'copenhagen|stockholm', 'berlin|copenhagen',
    'amsterdam|berlin', 'amsterdam|the-hague',
  ].flatMap((pair) => [pair, pair.split('|').reverse().join('|')])
)

/**
 * Trains (Trainline). With an origin on a known route it opens that route page
 * ("/en/train-times/vienna-to-budapest"); without one, the home page.
 */
export function trainsUrl(ctx: TripContext): string {
  const routable = Boolean(ctx.fromCity) && TRAINLINE_ROUTES.has(`${citySlug(ctx.fromCity!)}|${citySlug(ctx.city)}`)
  const base = routable
    ? `https://www.thetrainline.com/en/train-times/${citySlug(ctx.fromCity!)}-to-${citySlug(ctx.city)}`
    : 'https://www.thetrainline.com/'
  const params = new URLSearchParams()
  if (TRAINLINE_PID) params.set('partnerId', TRAINLINE_PID)
  const qs = params.toString()
  return earn('trainline', qs ? `${base}?${qs}` : base, Boolean(TRAINLINE_PID), ctx.placement)
}

/** Welcome Pickups city pages seen live ("/vienna/"); any other city opens the
 *  home page, never a guessed path. */
const WELCOME_PICKUPS_CITIES = new Set(['paris', 'london', 'vienna', 'new-york'])

/** Airport transfer (Welcome Pickups) — arrival without friction. */
export function transfersUrl(ctx: TripContext): string {
  const slug = citySlug(ctx.city)
  const base = WELCOME_PICKUPS_CITIES.has(slug)
    ? `https://www.welcomepickups.com/${slug}/`
    : 'https://www.welcomepickups.com/'
  const params = new URLSearchParams()
  if (WELCOME_PICKUPS_REF) params.set('ref', WELCOME_PICKUPS_REF)
  const qs = params.toString()
  const url = qs ? `${base}?${qs}` : base
  return earn('welcomepickups', url, Boolean(WELCOME_PICKUPS_REF), ctx.placement)
}

/** Airalo country pages ("/france-esim") for the countries we cover. A country
 *  missing here (or one Airalo does not serve) opens the home page instead. */
const AIRALO_COUNTRY = new Set([
  'Argentina', 'Australia', 'Austria', 'Belgium', 'Canada', 'Czech Republic', 'Denmark', 'Finland',
  'France', 'Germany', 'Hong Kong', 'Hungary', 'Italy', 'Japan', 'Netherlands', 'Spain',
  'Sweden', 'Switzerland', 'United Kingdom', 'United States',
])

/** Travel eSIM for the destination (Airalo), on the country's own page. */
export function esimUrl(ctx: TripContext): string {
  const base = AIRALO_COUNTRY.has(ctx.country)
    ? `https://www.airalo.com/${citySlug(ctx.country)}-esim`
    : 'https://www.airalo.com/'
  const params = new URLSearchParams()
  if (AIRALO_REF) params.set('rc', AIRALO_REF)
  const qs = params.toString()
  return earn('airalo', qs ? `${base}?${qs}` : base, Boolean(AIRALO_REF), ctx.placement)
}

/** Airport transfer offers from local drivers (GetTransfer) — start page. */
export function getTransferUrl(ctx: TripContext): string {
  return earn('gettransfer', 'https://gettransfer.com/', false, ctx.placement)
}

/** Tours, passes and tickets (Klook) — the city's search. Strongest in Asia. */
export function klookUrl(ctx: TripContext): string {
  const params = new URLSearchParams({ query: ctx.city })
  return earn('klook', `https://www.klook.com/en-US/search/result/?${params.toString()}`, false, ctx.placement)
}

/** Travel eSIM plans (Yesim) — start page; the country is chosen there. */
export function yesimUrl(ctx: TripContext): string {
  return earn('yesim', 'https://yesim.tech/', false, ctx.placement)
}

/** Flights (Kiwi.com) — the short link, undated (see KIWI_SHORT_LINK). */
export function kiwiUrl(): string {
  return KIWI_SHORT_LINK
}

/**
 * The stay a performance link offers: two nights from the next real
 * performance. With published nights that is the next night still ahead (not
 * the run's first date, which may be past or not a show at all); without them,
 * the run's start, or today at the venue when the run is already under way.
 */
export function performanceStay(
  p: { start_date: string; end_date: string; nights?: PerformanceNight[] },
  tz: string | undefined,
  now: Date = new Date()
): { startDate: string; endDate: string } {
  const state = nightState(p, tz, now)
  const venueToday = venueNow(tz, now).date
  const checkIn = state.next?.date ?? (p.start_date > venueToday ? p.start_date : venueToday)
  return { startDate: checkIn, endDate: addDaysISO(checkIn, 2) }
}

/**
 * Ticket-link choke point. Every ticket CTA (ticketTarget/bookingUrl in
 * design.ts) routes its outbound URL through here, so a future ticketing
 * affiliate (CJ deep-link params etc.) is a one-line change in ONE place.
 * Today it is a pass-through — no behaviour change.
 */
export function wrapTicketUrl(url: string): string {
  return url
}

/* ==========================================================================
 * Trip bundle — the single source of truth for every travel surface
 * --------------------------------------------------------------------------
 * One ordered list drives the performance-page sidebar and the /trips pages;
 * PARTNER_STATUS below drives the /partners status board. `live` = the
 * affiliate id for that partner is configured (the link earns commission); a
 * non-live link still works — it simply earns nothing yet.
 * ========================================================================== */

export type BundleKey =
  | 'hotels'
  | 'experiences'
  | 'flights'
  | 'trains'
  | 'transfers'
  | 'attractions'
  | 'esim'

/* --------------------------------------------------------------------------
 * Partner choices — every travel button offers the traveller a few sites for
 * THAT need (hotels → hotel sites, never an eSIM), at most four, each already
 * set to the city and dates. To add or drop a site: one entry in PROVIDERS.
 * ------------------------------------------------------------------------ */

export type PartnerCategory = 'hotels' | 'flights' | 'trains' | 'transfers' | 'experiences' | 'esim'

/** How far a link carries the trip: the dates, the city/country, or only the
 *  partner's start page (the traveller picks the rest there). */
export type LinkPrecision = 'dated' | 'place' | 'start'

export interface PartnerOption {
  id: string
  name: string
  /** One line in our own words — never the partner's tagline. */
  note: string
  href: string
  precision: LinkPrecision
  /** Commission-bearing (an affiliate id or program is configured). */
  live: boolean
}

/** At most this many sites per need — a choice, not a wall of links. */
export const MAX_CHOICES = 4

const ASIA = new Set(['Japan', 'Hong Kong', 'China', 'South Korea', 'Korea', 'Singapore', 'Taiwan', 'Thailand'])

interface Provider {
  id: string
  name: string
  category: PartnerCategory
  /** Our own words; may depend on what the link actually carries. */
  note: string | ((ctx: TripContext) => string)
  live: () => boolean
  /** Offered at all? Default yes; a partner configured only by env says no until it is. */
  enabled?: () => boolean
  precision: (ctx: TripContext) => LinkPrecision
  build: (ctx: TripContext) => string
  /** Sort key within its category — lower first. May depend on the place. */
  rank: (ctx: TripContext) => number
}

const isAsia = (ctx: TripContext) => ASIA.has(ctx.country)

const PROVIDERS: Provider[] = [
  // Hotels
  {
    id: 'booking',
    name: 'Booking.com',
    category: 'hotels',
    note: (c) => (c.startDate ? 'Hotels and apartments, on your dates' : 'Hotels and apartments in the city'),
    live: () => PARTNER_STATUS.booking,
    precision: (c) => (c.startDate ? 'dated' : 'place'),
    build: hotelsUrl,
    rank: () => 1,
  },
  {
    id: 'hotels-alt',
    name: HOTELS_ALT_NAME ?? 'Hotels',
    category: 'hotels',
    note: (c) => (c.startDate && HOTELS_ALT_URL?.includes('{checkin}') ? 'Hotels on your dates' : 'Hotels in the city'),
    live: () => true,
    enabled: () => Boolean(HOTELS_ALT_URL),
    precision: (c) => (c.startDate && HOTELS_ALT_URL?.includes('{checkin}') ? 'dated' : 'place'),
    build: (c) => hotelsAltUrl(c),
    rank: () => 2,
  },
  // Flights — Google Flights is a stand-in until a dated flights partner arrives.
  {
    id: 'google-flights',
    name: 'Google Flights',
    category: 'flights',
    note: (c) => (c.startDate ? 'Compare airlines on your dates' : 'Compare airlines to the city'),
    live: () => false,
    precision: (c) => (c.startDate ? 'dated' : 'place'),
    build: flightsUrl,
    rank: () => 1,
  },
  {
    id: 'kiwi',
    name: 'Kiwi.com',
    category: 'flights',
    note: 'Routes that join separate airlines',
    live: () => PARTNER_STATUS.kiwi,
    precision: () => 'start',
    build: () => kiwiUrl(),
    rank: () => 2,
  },
  // Rail
  {
    id: 'trainline',
    name: 'Trainline',
    category: 'trains',
    note: 'Rail and coach tickets across Europe',
    live: () => PARTNER_STATUS.trainline,
    precision: (c) => (trainsUrl(c).includes('/train-times/') ? 'place' : 'start'),
    build: trainsUrl,
    rank: () => 1,
  },
  // Airport transfer
  {
    id: 'welcomepickups',
    name: 'Welcome Pickups',
    category: 'transfers',
    note: 'A driver meets you at arrivals, fixed price',
    live: () => PARTNER_STATUS.welcomepickups,
    precision: (c) => (WELCOME_PICKUPS_CITIES.has(citySlug(c.city)) ? 'place' : 'start'),
    build: transfersUrl,
    rank: () => 1,
  },
  {
    id: 'gettransfer',
    name: 'GetTransfer',
    category: 'transfers',
    note: 'Compare offers from local drivers',
    live: () => PARTNER_STATUS.gettransfer,
    precision: () => 'start',
    build: getTransferUrl,
    rank: () => 2,
  },
  // Things to do
  {
    id: 'getyourguide',
    name: 'GetYourGuide',
    category: 'experiences',
    note: 'Tours and tickets in the city',
    live: () => PARTNER_STATUS.getyourguide,
    precision: () => 'place',
    build: experiencesUrl,
    rank: (c) => (isAsia(c) ? 2 : 1),
  },
  {
    id: 'tiqets',
    name: 'Tiqets',
    category: 'experiences',
    note: 'Museum and attraction tickets',
    live: () => PARTNER_STATUS.tiqets,
    precision: () => 'place',
    build: attractionsUrl,
    rank: () => 3,
  },
  {
    id: 'klook',
    name: 'Klook',
    category: 'experiences',
    note: 'Passes, tours and tickets',
    live: () => PARTNER_STATUS.klook,
    precision: () => 'place',
    build: klookUrl,
    // Owner, 2026-12-04: first in Asian cities, last elsewhere.
    rank: (c) => (isAsia(c) ? 0 : 9),
  },
  // eSIM
  {
    id: 'airalo',
    name: 'Airalo',
    category: 'esim',
    note: 'A travel eSIM, installed before you fly',
    live: () => PARTNER_STATUS.airalo,
    precision: (c) => (AIRALO_COUNTRY.has(c.country) ? 'place' : 'start'),
    build: esimUrl,
    rank: () => 1,
  },
  {
    id: 'yesim',
    name: 'Yesim',
    category: 'esim',
    note: 'Travel eSIM plans, country by country',
    live: () => PARTNER_STATUS.yesim,
    precision: () => 'start',
    build: yesimUrl,
    rank: () => 2,
  },
]

/** A link's sub-id names the surface AND the site: "perf-desk_klook". */
function withSite(ctx: TripContext, id: string): TripContext {
  // Trim the surface name, never the site, so the 40-char sub-id keeps both.
  return ctx.placement ? { ...ctx, placement: `${ctx.placement.slice(0, 39 - id.length)}_${id}` } : ctx
}

/**
 * The sites offered for one need, best first, at most MAX_CHOICES. `lead`
 * moves one site to the front (the "Museums & attractions" step leads with
 * Tiqets). Links that carry the place or dates come before start-page links.
 */
export function partnerOptions(category: PartnerCategory, ctx: TripContext, lead?: string): PartnerOption[] {
  const weight: Record<LinkPrecision, number> = { dated: 0, place: 0, start: 100 }
  // A commission-bearing site lists before an unpaid one (Kiwi before Google
  // Flights; a paid hotel partner before an untracked Booking link); within
  // each, a link set to the traveller's dates before a bare start page.
  const UNPAID = 200
  return PROVIDERS.filter((p) => p.category === category && (p.enabled?.() ?? true))
    .map((p) => {
      const precision = p.precision(ctx)
      return {
        order: (p.id === lead ? -1000 : 0) + (p.live() ? 0 : UNPAID) + weight[precision] + p.rank(ctx),
        option: {
          id: p.id,
          name: p.name,
          note: typeof p.note === 'function' ? p.note(ctx) : p.note,
          href: p.build(withSite(ctx, p.id)),
          precision,
          live: p.live(),
        },
      }
    })
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_CHOICES)
    .map((x) => x.option)
}

export interface BundleLink {
  key: BundleKey
  label: string
  partner: string
  href: string
  /** True when this partner's affiliate id is configured (commission-bearing). */
  live: boolean
  /** Every site offered for this step (the first is `href`/`partner`). */
  options: PartnerOption[]
}

/** Per-partner affiliate state — drives the /partners status board. */
export const PARTNER_STATUS = {
  booking: Boolean(BOOKING_AID) || viaTp('booking'),
  getyourguide: Boolean(GYG_PID),
  tiqets: Boolean(TIQETS_PID) || viaTp('tiqets'),
  trainline: Boolean(TRAINLINE_PID) || viaTp('trainline'),
  welcomepickups: Boolean(WELCOME_PICKUPS_REF) || viaTp('welcomepickups'),
  airalo: Boolean(AIRALO_REF) || viaTp('airalo'),
  gettransfer: viaTp('gettransfer'),
  yesim: viaTp('yesim'),
  klook: viaTp('klook'),
  kiwi: Boolean(KIWI_SHORT_LINK),
  flights: false, // Google Flights stand-in — Kiwi.com earns, undated, beside it
} as const

/** `skip`: sites another step already offers (the tours step lists GetYourGuide;
 *  the attractions step need not repeat it). */
const BUNDLE_CATEGORY: Record<BundleKey, { category: PartnerCategory; lead?: string; skip?: string[] }> = {
  hotels: { category: 'hotels' },
  experiences: { category: 'experiences' },
  flights: { category: 'flights' },
  trains: { category: 'trains' },
  transfers: { category: 'transfers' },
  attractions: { category: 'experiences', lead: 'tiqets', skip: ['getyourguide'] },
  esim: { category: 'esim' },
}

/** The full travel bundle for a trip context, in itinerary order:
 *  stay → do → fly → rail → arrive → see → connect. Surfaces that want a
 *  shorter strip filter by key (TripBundleStrip `keys` prop). */
export function tripBundle(ctx: TripContext): BundleLink[] {
  const steps: { key: BundleKey; label: string }[] = [
    { key: 'hotels', label: 'Hotels near the venue' },
    { key: 'experiences', label: 'Tours & experiences' },
    { key: 'flights', label: 'Flights to the city' },
    { key: 'trains', label: 'Trains between cities' },
    { key: 'transfers', label: 'Airport transfer' },
    { key: 'attractions', label: 'Museums & attractions' },
    { key: 'esim', label: 'Travel eSIM' },
  ]
  return steps.map(({ key, label }) => {
    const { category, lead, skip } = BUNDLE_CATEGORY[key]
    const options = partnerOptions(category, ctx, lead).filter((o) => !skip?.includes(o.id))
    return { key, label, partner: options[0].name, href: options[0].href, live: options[0].live, options }
  })
}
