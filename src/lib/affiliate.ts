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

// Travelpayouts. Literal process.env reads — Next inlines only these.
// Like GYG above, the fallbacks are the owner's real production values (they
// appear in every public link, so they are not secrets): the account marker,
// the premierestages.com project (trs), and each brand's program id (p) /
// campaign_id taken from a link the owner generated in the dashboard. An env
// var still overrides each one.
const TP_MARKER = env(process.env.NEXT_PUBLIC_TP_MARKER) ?? '816769'
const TP_TRS = env(process.env.NEXT_PUBLIC_TP_TRS) ?? '611458'
type TpBrand = 'booking' | 'tiqets' | 'trainline' | 'welcomepickups' | 'airalo'
const TP_PROGRAM: Record<TpBrand, { p?: string; campaign?: string }> = {
  booking: { p: env(process.env.NEXT_PUBLIC_TP_P_BOOKING), campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_BOOKING) },
  // Tiqets — from the owner's generated link (2026-12-04): p=2074, campaign_id=89.
  tiqets: {
    p: env(process.env.NEXT_PUBLIC_TP_P_TIQETS) ?? '2074',
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_TIQETS) ?? '89',
  },
  trainline: { p: env(process.env.NEXT_PUBLIC_TP_P_TRAINLINE), campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_TRAINLINE) },
  welcomepickups: {
    p: env(process.env.NEXT_PUBLIC_TP_P_WELCOME_PICKUPS),
    campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_WELCOME_PICKUPS),
  },
  airalo: { p: env(process.env.NEXT_PUBLIC_TP_P_AIRALO), campaign: env(process.env.NEXT_PUBLIC_TP_CAMPAIGN_AIRALO) },
}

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

/** Airport transfer (Welcome Pickups) — arrival without friction. Their site
 *  has no search page to deep-link into, so this opens the home page. */
export function transfersUrl(ctx: TripContext): string {
  const params = new URLSearchParams()
  if (WELCOME_PICKUPS_REF) params.set('ref', WELCOME_PICKUPS_REF)
  const qs = params.toString()
  const url = `https://www.welcomepickups.com/${qs ? `?${qs}` : ''}`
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

export interface BundleLink {
  key: BundleKey
  label: string
  partner: string
  href: string
  /** True when this partner's affiliate id is configured (commission-bearing). */
  live: boolean
}

/** Per-partner affiliate state — drives the /partners status board. */
export const PARTNER_STATUS = {
  booking: Boolean(BOOKING_AID) || viaTp('booking'),
  getyourguide: Boolean(GYG_PID),
  tiqets: Boolean(TIQETS_PID) || viaTp('tiqets'),
  trainline: Boolean(TRAINLINE_PID) || viaTp('trainline'),
  welcomepickups: Boolean(WELCOME_PICKUPS_REF) || viaTp('welcomepickups'),
  airalo: Boolean(AIRALO_REF) || viaTp('airalo'),
  flights: false, // deep link only — no flights affiliate program yet
} as const

/** The full travel bundle for a trip context, in itinerary order:
 *  stay → do → fly → rail → arrive → see → connect. Surfaces that want a
 *  shorter strip filter by key (TripBundleStrip `keys` prop). */
export function tripBundle(ctx: TripContext): BundleLink[] {
  return [
    {
      key: 'hotels',
      label: 'Hotels near the venue',
      partner: 'Booking.com',
      href: hotelsUrl(ctx),
      live: PARTNER_STATUS.booking,
    },
    {
      key: 'experiences',
      label: 'Tours & experiences',
      partner: 'GetYourGuide',
      href: experiencesUrl(ctx),
      live: PARTNER_STATUS.getyourguide,
    },
    {
      key: 'flights',
      label: 'Flights to the city',
      partner: 'Google Flights',
      href: flightsUrl(ctx),
      live: PARTNER_STATUS.flights,
    },
    {
      key: 'trains',
      label: 'Trains between cities',
      partner: 'Trainline',
      href: trainsUrl(ctx),
      live: PARTNER_STATUS.trainline,
    },
    {
      key: 'transfers',
      label: 'Airport transfer',
      partner: 'Welcome Pickups',
      href: transfersUrl(ctx),
      live: PARTNER_STATUS.welcomepickups,
    },
    {
      key: 'attractions',
      label: 'Museums & attractions',
      partner: 'Tiqets',
      href: attractionsUrl(ctx),
      live: PARTNER_STATUS.tiqets,
    },
    {
      key: 'esim',
      label: 'Travel eSIM',
      partner: 'Airalo',
      href: esimUrl(ctx),
      live: PARTNER_STATUS.airalo,
    },
  ]
}
