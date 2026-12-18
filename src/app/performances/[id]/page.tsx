import VerifiedDates from '@/components/shared/VerifiedDates'
import NewsletterCapture from '@/components/audience/NewsletterCapture'
import { checkedAt, formatCheckDate, isWithheld } from '@/lib/freshness'
import { notFound, permanentRedirect } from 'next/navigation'
import Link from 'next/link'
import { cache } from 'react'
import type { Metadata } from 'next'
import { ArrowUpRight } from 'lucide-react'
import { getPerformanceById, getPerformancesEndingFrom } from '@/lib/data'
import { formatDay, formatNight, formatRange, formatStay } from '@/components/shared/format'
import { KIND_LABEL, bookingUrl, ticketTarget } from '@/components/shared/design'
import AddToCalendar from '@/components/shared/AddToCalendar'
import PerformanceTile from '@/components/shared/PerformanceTile'
import VenueMapLoader from '@/components/map/VenueMapLoader'
import { tripBundle, partnerOptions, performanceStay } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import { todayISO } from '@/lib/dates'
import { citySlug } from '@/lib/cities'
import { timezoneOf } from '@/lib/geo'
import { nightRows, nightState, nightTime, pageRetired, NIGHTS_TBC, NIGHTS_TBC_LONG } from '@/lib/nights'
import NightsList from '@/components/performance/NightsList'
import { buildGraphAsync } from '@/lib/graph'
import { parseCredits, slugify, workTitleKey } from '@/lib/normalize'
import { resolveVenue, directionsUrl } from '@/lib/venues'
import { journal } from '@/data/journal'
import type { PerformanceWithCompany } from '@/lib/types'

// Rendered per request: a retired run must answer a 308 WITH its Location
// (Next 14's ISR cache stores the redirect without it), and the Next / ended
// state follows the clock rather than an hour-old copy.
export const dynamic = 'force-dynamic'

interface Props {
  params: { id: string }
}

// cache(): generateMetadata and the page share one load per request. Only the
// rows the page shows are read: the run itself, and (for "Other dates" / "In
// other cities") the runs not yet past their end_date — the same rows the page
// used to pick out of every run.
const loadRun = cache((id: string) => getPerformanceById(id))
const loadUpcoming = cache((today: string) => getPerformancesEndingFrom(today))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await loadRun(params.id)
  if (!p) return {}
  // Metadata resolves before the page streams, so a redirect here is a real
  // HTTP 308 (from the page body it would arrive as a client-side refresh).
  if (pageRetired(p, timezoneOf(p.company.city, p.company.country_code))) permanentRedirect(await retiredTarget(p))
  const desc =
    p.description ??
    `${p.title} by ${p.company.name}, ${formatRange(p.start_date, p.end_date)}${p.venue ? ` at ${p.venue}` : ''}, ${p.company.city}. Checked against the house's official listing; tickets and the trip around it.`
  // An ended (or wholly cancelled) production stays readable for the record,
  // but is not something to send a searcher to.
  const s = nightState(p, timezoneOf(p.company.city, p.company.country_code))
  return {
    title: `${p.title} — ${p.company.name}, ${p.company.city}`,
    description: desc,
    openGraph: { title: `${p.title} — ${p.company.name}`, description: desc },
    // Ended, or not re-checked for 90 days (withheld from lists): not for search.
    ...(s.ended || isWithheld(p) ? { robots: { index: false, follow: true } } : {}),
  }
}

/** Small-caps label used across the page. */
function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-semibold tracking-[0.12em] uppercase text-ivory/70">{children}</p>
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-serif text-3xl md:text-4xl leading-tight scroll-mt-32">
      {children}
    </h2>
  )
}

/** People credited on the run, each linked to their page. */
function Credit({ value }: { value: string }) {
  const people = parseCredits(value)
  if (people.length === 0) return <>{value}</>
  return (
    <>
      {people.map((c, i) => (
        <span key={c.name}>
          {i > 0 && ', '}
          <Link
            href={`/people/${slugify(c.name)}`}
            className="underline decoration-1 underline-offset-4 hover:text-gold"
          >
            {c.name}
          </Link>
        </span>
      ))}
    </>
  )
}

/**
 * Where a retired run's page points now (308): the work's page — every other
 * staging of it, past and future — else the company that staged it.
 */
const retiredTarget = cache(async (p: PerformanceWithCompany): Promise<string> => {
  const graph = await buildGraphAsync()
  const slug = graph.performances.find((x) => x.id === p.id)?.work_slug
  return slug && graph.workBySlug.has(slug) ? `/works/${slug}` : `/companies/${p.company.slug}`
})

export default async function PerformancePage({ params }: Props) {
  const p = await loadRun(params.id)
  if (!p) notFound()
  // Ended more than ENDED_RETENTION_DAYS ago: the row stays as the archive,
  // the page hands its visitors (and its links) on to the work.
  if (pageRetired(p, timezoneOf(p.company.city, p.company.country_code))) permanentRedirect(await retiredTarget(p))

  const today = todayISO()
  const upcoming = await loadUpcoming(today)
  // What is actually on: the published nights, or an honest "to be confirmed".
  const tz = timezoneOf(p.company.city, p.company.country_code)
  const nights = nightState(p, tz)
  const rows = nightRows(p, tz)
  // Over (every night performed) or called off: the page becomes the record —
  // no booking desk, no sticky bar, no ticket links.
  const over = nights.ended
  const lastNight = rows?.filter((r) => !r.cancelled).at(-1)?.night.date ?? p.end_date
  // Cast names link to a people page only when we have one for them.
  const people: Record<string, string> = {}
  if (rows?.some((r) => r.night.cast?.length)) {
    const { personBySlug } = await buildGraphAsync()
    for (const [slug, person] of personBySlug) people[person.name.toLowerCase()] = slug
  }
  const tt = ticketTarget(p, p.company)
  const ticket = bookingUrl(p)
  // Where the run actually plays: a room inside the main house keeps the
  // house's address; another known building gets its own; anything else is
  // named without an address rather than given the wrong one.
  const place = resolveVenue(p.company.slug, p.company.venue, p.venue)
  const venue = place.name
  const address = place.address
  const placeQuery = [venue, address ?? p.company.city, p.company.country].filter(Boolean).join(', ')

  // The stay: two nights from the next real performance (published nights
  // first; else the run's start, or today at the venue once it is under way).
  const { startDate: checkIn, endDate: checkOut } = performanceStay(
    p,
    timezoneOf(p.company.city, p.company.country_code)
  )
  const ctx = {
    city: p.company.city,
    country: p.company.country,
    lat: p.company.lat,
    lng: p.company.lng,
    startDate: checkIn,
    endDate: checkOut,
    placement: 'perf-desk',
  }
  const bundle = tripBundle(ctx)
  const hotelChoices = partnerOptions('hotels', ctx)
  const hotelTitle = `Hotels · ${p.company.city}, ${formatRange(checkIn, checkOut)}`
  const journey = bundle.filter((b) => ['trains', 'flights', 'transfers', 'experiences'].includes(b.key))

  const priceFrom =
    p.price_min != null && p.currency
      ? new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.price_min)
      : null

  // Same work: other runs here, and other houses staging it.
  const key = workTitleKey(p.title)
  const ahead = upcoming.filter((x) => x.id !== p.id && x.end_date >= today && workTitleKey(x.title) === key)
  const otherRuns = ahead
    .filter((x) => x.company_slug === p.company_slug)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const seenCompany = new Set<string>()
  const elsewhere = ahead
    .filter((x) => x.company_slug !== p.company_slug)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .filter((x) => (seenCompany.has(x.company_slug) ? false : (seenCompany.add(x.company_slug), true)))
    .slice(0, 8)

  // About the work: the run's own description, else our explainer if we have one.
  const explainer = journal.find((a) => a.slug === `${key}-explained`)

  const names = (v?: string | null) => parseCredits(v ?? undefined).map((c) => c.name).join(', ') || (v ?? '')
  const choreo = names(p.choreographer)
  const music = names(p.composer)

  const credits: { label: string; value: React.ReactNode }[] = []
  if (p.choreographer) credits.push({ label: 'Choreography', value: <Credit value={p.choreographer} /> })
  if (p.composer) credits.push({ label: 'Music', value: <Credit value={p.composer} /> })
  credits.push({
    label: 'Company',
    value: (
      <Link href={`/companies/${p.company.slug}`} className="underline decoration-1 underline-offset-4 hover:text-gold">
        {p.company.name}
      </Link>
    ),
  })

  const tabs = [
    { id: 'nights', label: 'Nights & cast' },
    { id: 'house', label: 'The house' },
    { id: 'work', label: 'About the work' },
    { id: 'dates', label: 'Other dates' },
    { id: 'elsewhere', label: 'In other cities' },
  ]

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TheaterEvent',
    name: p.title,
    startDate: p.start_date,
    endDate: p.end_date,
    performer: { '@type': 'PerformingGroup', name: p.company.name },
  }
  if (venue)
    jsonLd.location = {
      '@type': 'Place',
      name: venue,
      address: address ?? `${p.company.city}, ${p.company.country}`,
    }
  if (p.description) jsonLd.description = p.description
  if (nights.cancelled) jsonLd.eventStatus = 'https://schema.org/EventCancelled'
  if (ticket && !over) jsonLd.offers = { '@type': 'Offer', url: ticket, availability: 'https://schema.org/InStock' }

  return (
    <main className={`min-h-screen pt-24 md:pt-28 px-4 md:px-8 ${tt && !over ? 'pb-28 lg:pb-0' : 'pb-16'}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="max-w-7xl mx-auto">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-sm text-ivory/75">
          <Link href={`/cities/${citySlug(p.company.city)}`} className="underline underline-offset-4 hover:text-gold">
            {p.company.city}
          </Link>
          <span aria-hidden> / </span>
          <Link href={`/companies/${p.company.slug}`} className="underline underline-offset-4 hover:text-gold">
            {p.company.name}
          </Link>
          <span aria-hidden> / </span>
          <span>{p.title}</span>
        </nav>

        {/* Title + facts */}
        <header className="grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end pt-6 pb-6">
          <div>
            <p className="eyebrow mb-3">
              {KIND_LABEL[p.kind]} · {p.company.city}
            </p>
            <h1 className="font-serif text-6xl md:text-8xl leading-[0.95] tracking-[-0.01em]">{p.title}</h1>
            {p.title_original && p.title_original !== p.title && (
              <p className="mt-3 font-serif italic text-2xl text-ivory/75">{p.title_original}</p>
            )}
          </div>
          <dl className="grid grid-cols-2 border-t border-ivory">
            <div className="pt-3 pr-4">
              <dt><Label>When</Label></dt>
              <dd className="mt-1 font-serif text-2xl">{formatRange(p.start_date, p.end_date)}</dd>
              <dd className="mt-1 text-sm text-ivory/75">
                {nights.cancelled ? (
                  <span className="font-semibold text-gold">Cancelled by the house</span>
                ) : nights.confirmed ? (
                  <>
                    <span className="font-semibold text-ivory">
                      {nights.total} {nights.total === 1 ? 'performance' : 'performances'} · {over ? 'all performed' : `${nights.remaining} remaining`}
                    </span>
                    {nights.next && (
                      <span className="block">
                        Next: {formatNight(nights.next.date)}
                        {nightTime(nights.next) ? `, ${nightTime(nights.next)}` : ''}
                      </span>
                    )}
                  </>
                ) : over ? (
                  'Run closed'
                ) : (
                  <a href="#nights" className="underline underline-offset-4 decoration-1 hover:text-gold">
                    {NIGHTS_TBC}
                  </a>
                )}
              </dd>
            </div>
            <div className="pt-3 pl-4 border-l border-[rgba(25,23,20,0.2)]">
              <dt><Label>Where</Label></dt>
              <dd className="mt-1 font-serif text-2xl">{venue ?? p.company.city}</dd>
            </div>
          </dl>
        </header>

        {!over && isWithheld(p) && (
          <section aria-label="Dates not recently checked" className="mb-8 border-y-2 border-gold py-5">
            <p className="font-serif text-2xl md:text-3xl leading-tight">These dates have not been re-checked recently</p>
            <p className="mt-1 text-[15px] text-ivory/80">
              {checkedAt(p)
                ? `We last checked this run against ${p.company.name}'s official listing on ${formatCheckDate(checkedAt(p)!)}. `
                : `We have not yet checked this run against ${p.company.name}'s official listing. `}
              Please confirm the dates with the house before you book; we list it again once it is re-checked.
            </p>
          </section>
        )}

        {over && (
          <section
            aria-label="This production is over"
            className="mb-8 border-y-2 border-ivory py-6 grid gap-4 md:grid-cols-[1fr_auto] md:items-center"
          >
            <div>
              <p className="font-serif text-3xl md:text-4xl leading-tight">
                {nights.cancelled ? 'This production was cancelled' : 'This production has ended'}
              </p>
              <p className="mt-1 text-[15px] text-ivory/80">
                {nights.cancelled
                  ? `${p.company.name} called off every night of this run.`
                  : nights.confirmed
                    ? `The last night was ${formatDay(lastNight)}. This page stays as the record of the run.`
                    : `This run closed on ${formatDay(p.end_date)}. This page stays as the record of the run.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {otherRuns[0] && (
                <Link
                  href={`/performances/${otherRuns[0].id}`}
                  className="h-11 px-5 inline-flex items-center rounded-full bg-gold text-stage text-sm font-semibold hover:bg-ivory"
                >
                  Next run: {formatRange(otherRuns[0].start_date, otherRuns[0].end_date)}
                </Link>
              )}
              <Link
                href={`/works/${key}`}
                className="h-11 px-5 inline-flex items-center rounded-full border border-ivory text-sm font-semibold hover:bg-stage-deep"
              >
                Every {p.title} this season
              </Link>
              <Link
                href={`/companies/${p.company.slug}`}
                className="h-11 px-5 inline-flex items-center rounded-full border border-ivory text-sm font-semibold hover:bg-stage-deep"
              >
                {p.company.name} season
              </Link>
            </div>
          </section>
        )}

        {/* Credits — choreography · music · company */}
        <dl className={`grid grid-cols-1 ${credits.length === 3 ? 'sm:grid-cols-3' : credits.length === 2 ? 'sm:grid-cols-2' : ''} border-y border-ivory`}>
          {credits.map((c, i) => (
            <div
              key={c.label}
              className={`py-4 ${i > 0 ? 'sm:pl-6 sm:border-l border-t sm:border-t-0 border-[rgba(25,23,20,0.2)]' : ''} ${i < credits.length - 1 ? 'sm:pr-6' : ''}`}
            >
              <dt><Label>{c.label}</Label></dt>
              <dd className="mt-1.5 font-serif text-2xl leading-snug">{c.value}</dd>
            </div>
          ))}
        </dl>

        {/* The booking desk — seat · stay · journey (not for a production that is over) */}
        {!over && (
          <>
            <section aria-label="Plan the evening" className="mt-8 grid lg:grid-cols-[1.3fr_1fr_1fr] border border-ivory rounded-[6px] overflow-hidden bg-stage-elevated">
              <div className="p-6 bg-gold text-stage">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-stage/85">1 · The seat</p>
                <p className="mt-2 font-serif text-4xl leading-none">
                  {priceFrom ? <>from {priceFrom}</> : p.price_range ?? 'Official box office'}
                </p>
                <p className="mt-2 mb-5 text-sm text-stage/85">
                  {priceFrom && p.price_range ? `${p.price_range} · ` : ''}sold by {p.company.name}
                </p>
                {tt ? (
                  <a
                    href={tt.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-13 min-h-[52px] flex items-center justify-center gap-2 rounded-full bg-stage text-ivory text-base font-semibold hover:bg-stage-elevated transition-colors"
                  >
                    {tt.isBoxOffice ? 'Visit box office' : 'Book tickets'} <ArrowUpRight size={17} aria-hidden />
                  </a>
                ) : (
                  <p className="text-sm">Booking opens closer to the dates.</p>
                )}
              </div>
              <div className="p-6 border-t lg:border-t-0 lg:border-l border-ivory">
                <p className="eyebrow">2 · The stay</p>
                <p className="mt-2 font-serif text-2xl leading-tight">Hotels near {venue ?? p.company.city}</p>
                <p className="mt-1 mb-5 text-sm text-ivory/75">{formatStay(checkIn, checkOut)}</p>
                <PartnerChoice
                  options={hotelChoices}
                  need="hotels"
                  title={hotelTitle}
                  className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-full bg-ivory text-stage text-base font-semibold hover:bg-gold transition-colors"
                >
                  Find hotels <ArrowUpRight size={17} aria-hidden />
                </PartnerChoice>
              </div>
              <div className="p-6 border-t lg:border-t-0 lg:border-l border-ivory">
                <p className="eyebrow">3 · The journey</p>
                <p className="mt-2 mb-4 font-serif text-2xl leading-tight">Getting to {p.company.city}</p>
                <div className="grid grid-cols-2 gap-2">
                  {journey.map((b) => (
                    <PartnerChoice
                      key={b.key}
                      options={b.options}
                      need={b.key}
                      title={`${b.label} · ${p.company.city}`}
                      className="h-11 flex items-center justify-center rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep transition-colors"
                    >
                      {b.key === 'experiences' ? 'Tours' : b.key === 'transfers' ? 'Transfer' : b.key === 'trains' ? 'Trains' : 'Flights'}
                    </PartnerChoice>
                  ))}
                </div>
              </div>
            </section>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory/80">
              <VerifiedDates run={p} />
              <span>
                Steps 2–3 are partner links; we may earn a commission, at no cost to you.{' '}
                <Link href="/disclosure" className="underline underline-offset-4">How we earn</Link>
              </span>
            </div>
          </>
        )}

        {/* On this page */}
        <nav
          aria-label="On this page"
          className="sticky top-16 z-30 mt-10 -mx-4 px-4 md:mx-0 md:px-0 bg-stage border-b border-ivory flex gap-6 md:gap-8 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className="shrink-0 min-h-[48px] flex items-center text-[13px] font-semibold tracking-[0.06em] uppercase text-ivory/75 hover:text-gold"
            >
              {t.label}
            </a>
          ))}
        </nav>

        <div className="grid grid-cols-1 gap-x-14 gap-y-14 lg:grid-cols-[1.4fr_1fr] pt-10 [&>*]:min-w-0">
          {/* Nights & cast */}
          <section aria-labelledby="nights" className="lg:col-span-2">
            <SectionTitle id="nights">Nights &amp; cast</SectionTitle>
            <p className="mt-2 mb-6 text-[15px] text-ivory/80 max-w-2xl">
              {nights.cancelled
                ? 'Every night of this run was cancelled by the house.'
                : nights.confirmed
                ? `${nights.total} ${nights.total === 1 ? 'performance' : 'performances'}${over ? '' : ` · ${nights.remaining} still ahead`}. Times are ${p.company.city} time. Casting is announced by the house, usually a few weeks before each night — never a guessed name.`
                : over
                ? 'The run as the house announced it. Its individual nights were not published to us.'
                : `The house has not published its nights to us yet. ${NIGHTS_TBC_LONG} Casting follows a few weeks before each night — never a guessed name.`}
            </p>
            {rows ? (
              <NightsList rows={rows} city={p.company.city} runTicketUrl={over ? null : tt?.url ?? null} people={people} />
            ) : (
            <ol className="border-t border-ivory">
              <li className="grid grid-cols-[1fr_auto] md:grid-cols-[180px_1fr_auto] gap-x-6 gap-y-1 items-center py-4 border-b border-[rgba(25,23,20,0.16)]">
                <div className="col-span-2 md:col-span-1">
                  <p className="font-serif text-2xl">{formatRange(p.start_date, p.end_date)}</p>
                  <p className="text-sm text-ivory/70">{venue ?? p.company.city}</p>
                  {!nights.confirmed && !over && (
                    <p className="mt-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">Run · {NIGHTS_TBC}</p>
                  )}
                </div>
                <p className="text-[15px] text-ivory/85">
                  {choreo && <span className="text-ivory/70">Choreography </span>}
                  {choreo}
                  {!over && (
                    <>
                      {choreo && ' · '}
                      <span className="text-ivory/70">Cast </span>to be announced by {p.company.name}
                    </>
                  )}
                </p>
                {(p.source_url || tt) && (
                  <a
                    href={p.source_url ?? tt!.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 px-4 inline-flex items-center gap-1.5 rounded-full border border-ivory text-sm font-medium whitespace-nowrap hover:bg-ivory hover:text-stage transition-colors"
                  >
                    {over ? 'The house\u2019s page' : <>Casting &amp; nights</>} <ArrowUpRight size={14} aria-hidden />
                  </a>
                )}
              </li>
            </ol>
            )}
          </section>

          {/* The house */}
          <section aria-labelledby="house">
            <SectionTitle id="house">The house</SectionTitle>
            <p className="mt-4 font-serif text-2xl">{venue ?? p.company.name}</p>
            <p className="mt-1 text-[16px] leading-relaxed text-ivory/85">
              {address ?? `${p.company.city}, ${p.company.country}`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={directionsUrl(placeQuery)}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 px-4 inline-flex items-center gap-1.5 rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep"
              >
                Directions <ArrowUpRight size={14} aria-hidden />
              </a>
              <Link
                href={`/cities/${citySlug(p.company.city)}`}
                className="h-11 px-4 inline-flex items-center rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep"
              >
                More in {p.company.city}
              </Link>
              {!over && (
                <AddToCalendar
                  event={{
                    id: p.id,
                    title: p.title,
                    company: p.company.name,
                    startDate: p.start_date,
                    endDate: p.end_date,
                    venue: venue ?? undefined,
                    city: p.company.city,
                    country: p.company.country,
                    url: ticket ?? undefined,
                    description: p.description ?? undefined,
                  }}
                />
              )}
            </div>
          </section>
          <div className="lg:pt-14">
            {Number.isFinite(p.company.lat) && Number.isFinite(p.company.lng) && (
              <VenueMapLoader
                venues={[
                  {
                    slug: p.company.slug,
                    name: p.company.name,
                    city: p.company.city,
                    country: p.company.country,
                    venue: venue ?? undefined,
                    lat: p.company.lat,
                    lng: p.company.lng,
                  },
                ]}
                single
                className="h-[260px] w-full rounded-[6px] border border-[rgba(25,23,20,0.25)] overflow-hidden"
              />
            )}
          </div>

          {/* About the work */}
          <section aria-labelledby="work">
            <SectionTitle id="work">About the work</SectionTitle>
            {p.description ? (
              <p className="mt-4 font-serif text-xl leading-relaxed text-ivory/90">{p.description}</p>
            ) : explainer ? (
              <p className="mt-4 font-serif text-xl leading-relaxed text-ivory/90">{explainer.dek}</p>
            ) : null}
            <p className="mt-4 text-[16px] leading-relaxed text-ivory/85">
              {KIND_LABEL[p.kind]}
              {choreo ? ` choreographed by ${choreo}` : ''}
              {music ? `${choreo ? ',' : ''} to music by ${music}` : ''}. Presented by {p.company.name}
              {venue ? ` at ${venue}` : ''}, {formatRange(p.start_date, p.end_date)}.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium">
              {explainer && (
                <Link href={`/journal/${explainer.slug}`} className="text-gold underline underline-offset-4">
                  Read: {explainer.title}
                </Link>
              )}
              <Link href={`/works/${key}`} className="text-gold underline underline-offset-4">
                Every {p.title} this season
              </Link>
            </div>
          </section>

          {/* Other dates */}
          <section aria-labelledby="dates">
            <SectionTitle id="dates">Other dates</SectionTitle>
            {otherRuns.length > 0 ? (
              <ol className="mt-4 border-t border-ivory">
                {otherRuns.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/performances/${r.id}`}
                      className="flex items-center justify-between gap-4 min-h-[56px] border-b border-[rgba(25,23,20,0.16)] hover:text-gold"
                    >
                      <span className="font-serif text-xl">{formatRange(r.start_date, r.end_date)}</span>
                      <span className="text-sm font-semibold text-gold">See this run →</span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-[16px] text-ivory/80">
                This is the only run of {p.title} {p.company.name} has announced this season.
              </p>
            )}
          </section>

          {/* Same work, other cities */}
          <section aria-labelledby="elsewhere" className="lg:col-span-2">
            <SectionTitle id="elsewhere">{p.title} in other cities</SectionTitle>
            {elsewhere.length > 0 ? (
              <ul className="mt-5 flex md:grid md:grid-cols-4 gap-3 md:gap-4 overflow-x-auto snap-x -mx-4 px-4 md:mx-0 md:px-0 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {elsewhere.map((x: PerformanceWithCompany) => (
                  <li key={x.id} className="snap-start shrink-0 w-[232px] md:w-auto">
                    <PerformanceTile performance={x} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-[16px] text-ivory/80">
                No other house in our catalogue is staging {p.title} this season — this run is the one to travel for.
              </p>
            )}
          </section>

          {/* The Edit — sign-up where interest is highest (a reader planning a trip). */}
          <section aria-label="The Première Edit" className="lg:col-span-2">
            <NewsletterCapture />
          </section>
        </div>
      </div>

      {/* Phone: the seat stays in reach */}
      {tt && !over && (
        <div className="lg:hidden fixed bottom-[var(--tabbar)] inset-x-0 z-40 bg-stage-elevated border-t border-ivory px-4 pt-3 pb-3 md:pb-[max(12px,env(safe-area-inset-bottom))] flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-ivory/75">{priceFrom ? 'Tickets from' : nights.next ? `Next${nightTime(nights.next) ? ` · ${nightTime(nights.next)}` : ''}` : p.company.name}</p>
            <p className="font-serif text-2xl leading-none truncate">
              {priceFrom ??
                (nights.next ? formatNight(nights.next.date) : formatRange(p.start_date, p.end_date))}
            </p>
          </div>
          <PartnerChoice
            options={partnerOptions('hotels', { ...ctx, placement: 'perf-phonebar' })}
            need="hotels"
            title={hotelTitle}
            className="h-12 px-4 inline-flex items-center rounded-full border border-ivory text-sm font-medium"
          >
            Stay
          </PartnerChoice>
          <a
            href={tt.url}
            target="_blank"
            rel="noopener noreferrer"
            className="h-12 px-5 inline-flex items-center rounded-full bg-gold text-stage font-semibold"
          >
            {tt.isBoxOffice ? 'Box office' : 'Book tickets'}
          </a>
        </div>
      )}
    </main>
  )
}
