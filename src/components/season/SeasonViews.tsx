/**
 * Server-rendered season views on /calendar (Task 6): the openings ledger, the
 * two-city trips and the ICS subscribe card. The timeline and heatmap, whose
 * detail opens beside the tapped item, are client components (Interactive.tsx).
 *
 * Earning paths sit where the reader has just decided something — the run they
 * tapped, the week they picked, the night strip of a trip — and every partner
 * link carries rel="sponsored" with the disclosure line beside it.
 */
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import { addDaysISO } from '@/lib/dates'
import { partnerOptions, type PartnerOption, type TripContext } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import TrackEvent from '@/components/analytics/TrackEvent'
import { KIND_LABEL } from '@/components/shared/design'
import { formatRange } from '@/components/shared/format'
import { citySlug, regionOf, timezoneOf } from '@/lib/geo'
import { SITE_URL } from '@/lib/site'
import { nightsIn, nightsLabel, nightTime, runSpan, NIGHTS_TBC } from '@/lib/nights'
import {
  TRIP_MAX_NIGHTS,
  TRIP_MIN_NIGHTS,
  TRIP_MIN_NIGHTS_3,
  daysBetween,
  ledger,
  longRuns,
  planTrips,
  type KindFilter,
  type Run,
  type TripLeg,
  type TripPlan,
  type TripReach,
} from '@/lib/season'
import { Disclosure, TicketLink, eyebrow, outline, primary, short, stayRange, viewHref, type CalendarParams } from './shared'

const dayName = (iso: string) => format(parseISO(iso), 'EEE d MMM')

/* ---------------- 2 · openings & last nights ---------------- */

export function LedgerView({ runs, today, to, params }: { runs: Run[]; today: string; to: string; params: CalendarParams }) {
  const show = params.sel.show === 'opens' || params.sel.show === 'closes' ? params.sel.show : 'all'
  const weeks = ledger(runs, today, to, show)
  const long = longRuns(runs, today)
  const chip = (on: boolean) =>
    clsx('h-10 px-4 inline-flex items-center rounded-full text-sm whitespace-nowrap', on ? 'bg-ivory text-stage' : 'border border-[rgba(25,23,20,0.3)] hover:border-ivory')

  return (
    <section aria-label="Openings and last nights" className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <div>
        <div className="flex gap-2 mb-2 overflow-x-auto">
          {([['all', 'Everything'], ['opens', 'Openings'], ['closes', 'Last nights']] as const).map(([k, l]) => (
            <Link key={k} href={viewHref(params, { show: k === 'all' ? '' : k })} scroll={false} className={chip(show === k)}>
              {l}
            </Link>
          ))}
        </div>
        {weeks.length === 0 && <p className="py-6 font-serif text-2xl">Nothing opens or closes in the next four weeks.</p>}
        {weeks.map((w) => (
          <div key={w.week} className="mt-7">
            <p className="pb-1.5 border-b border-ivory text-xs font-semibold tracking-[0.12em] uppercase">Week of {short(w.week)}</p>
            {w.days.map((d) => (
              <div key={d.date} className="grid md:grid-cols-[110px_1fr] gap-x-4 pt-2">
                <div className="pt-2 flex md:block items-baseline gap-2">
                  <span className="font-serif text-3xl md:text-4xl leading-none">{+d.date.slice(8)}</span>
                  <span className="block text-xs font-semibold text-ivory/70">{format(parseISO(d.date), 'EEE · MMM')}</span>
                </div>
                <div>
                  {d.entries.map((e) => (
                    <div key={`${e.run.id}-${e.type}`} className="grid grid-cols-[1fr_auto] sm:grid-cols-[96px_1fr_auto] gap-x-3 gap-y-1 items-center py-2.5 border-t border-[rgba(25,23,20,0.16)]">
                      <span className={clsx('col-span-2 sm:col-span-1 justify-self-start text-[11px] font-semibold tracking-[0.1em] uppercase', e.type === 'closes' ? 'text-ivory border-b border-ivory' : 'text-gold')}>
                        {e.type === 'opens' ? 'Opens' : e.type === 'closes' ? 'Last night' : 'One night'}
                        {e.night && nightTime(e.night) && <span className="ml-1.5 font-normal tracking-normal normal-case">{nightTime(e.night)}</span>}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/performances/${e.run.id}`} className="font-serif text-xl leading-tight hover:text-gold">
                          {e.run.title}
                        </Link>{' '}
                        <span className="text-[11px] text-ivory/65">{KIND_LABEL[e.run.kind]}</span>
                        <span className="block text-xs text-ivory/70">
                          {e.run.company.name} · {e.run.company.city}
                        </span>
                      </span>
                      <span>
                        <TicketLink run={e.run} last={e.type === 'closes'} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <aside className="lg:sticky lg:top-28 self-start space-y-3">
        {long.length > 0 && (
          <div className="bg-ivory text-stage rounded-[6px] p-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-stage/75">Playing now, for weeks</p>
            <p className="mt-1.5 font-serif text-2xl leading-tight">Long runs still to catch</p>
            {long.map((r) => (
              <Link key={r.id} href={`/performances/${r.id}`} className="block py-2.5 border-t border-[rgba(243,238,230,0.2)] mt-2.5 first-of-type:mt-3 hover:opacity-80">
                <span className="block font-serif text-lg leading-tight">{r.title}</span>
                <span className="text-xs opacity-75">
                  {r.company.name} · until {short(runSpan(r)?.end ?? r.end_date)} · {nightsLabel(r, timezoneOf(r.company.city, r.company.country_code))}
                </span>
              </Link>
            ))}
          </div>
        )}
        <SubscribeCard kind={params.kind} />
      </aside>
    </section>
  )
}

/* ---------------- 4 · trip planner ---------------- */

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Read and validate the planner's query (dates required; the rest optional). */
export function tripQueryFrom(sel: Record<string, string | undefined>, today: string, kind: KindFilter) {
  const from = ISO.test(sel.from ?? '') ? sel.from! : ''
  const to = ISO.test(sel.to ?? '') ? sel.to! : ''
  const state = {
    from,
    to,
    city: sel.city ?? '',
    n: (sel.n === '3' ? '3' : '2') as '2' | '3',
    reach: (sel.reach === 'near' ? 'near' : 'far') as TripReach,
    kind,
  }
  let problem: string | null = null
  if (!from || !to) problem = 'dates'
  else if (from < today) problem = 'Those dates have passed — choose new ones.'
  else {
    const n = daysBetween(from, to)
    if (n < TRIP_MIN_NIGHTS) problem = `Choose at least ${TRIP_MIN_NIGHTS} nights.`
    else if (n > TRIP_MAX_NIGHTS) problem = `Choose ${TRIP_MAX_NIGHTS} nights or fewer.`
    else if (state.n === '3' && n < TRIP_MIN_NIGHTS_3) problem = `Three cities need at least ${TRIP_MIN_NIGHTS_3} nights.`
  }
  return { state, problem }
}

export function TripsView({ runs, today, params, more }: { runs: Run[]; today: string; params: CalendarParams; more: boolean }) {
  const { state, problem } = tripQueryFrom(params.sel, today, params.kind)
  const plans = problem
    ? []
    : planTrips(runs, { from: state.from, to: state.to, cities: state.n === '3' ? 3 : 2, include: state.city || undefined, reach: state.reach })
  const shown = plans.slice(0, more ? 18 : 6)
  const nights = state.from && state.to ? daysBetween(state.from, state.to) : 0
  const include = state.city ? runs.find((r) => citySlug(r.company.city) === state.city)?.company.city : undefined

  if (problem === 'dates')
    return (
      <div className="mt-6 border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
        <p className="font-serif text-2xl">Start with your dates.</p>
        <p className="mt-2 text-ivory/75 max-w-2xl">
          Tell us when you can travel. We line up neighbouring houses whose runs fall inside those nights, split the stay between
          them, and put every booking — flights, hotels, the train between, tickets — in order on one card.
        </p>
      </div>
    )
  if (problem)
    return (
      <p role="alert" className="mt-6 font-serif text-2xl">
        {problem}
      </p>
    )

  return (
    <section aria-label="Trips for your dates" className="mt-8">
      {/* A completed plan — the planner's success measure (Vercel Analytics). */}
      <TrackEvent name="Trip planned" props={{ found: plans.length > 0, trips: plans.length, nights, cities: state.n === '3' ? 3 : 2 }} />
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-ivory">
        <h2 className="font-serif text-3xl">
          {plans.length === 0 ? 'No trips line up' : `${plans.length}${plans.length >= 30 ? '+' : ''} ${plans.length === 1 ? 'trip' : 'trips'}`} · {formatRange(state.from, addDaysISO(state.to, -1))}
        </h2>
        <p className="text-sm text-ivory/75">
          {nights} nights{include ? ` · with ${include}` : ''} · ranked by performances you can catch
        </p>
      </div>

      {plans.length === 0 ? (
        <div className="mt-6 border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
          <p className="font-serif text-2xl">Nothing on in two nearby cities for those nights.</p>
          <p className="mt-2 text-ivory/75">Try other dates, allow longer hops, or drop the city you must include.</p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5">
          {shown.map((p) => (
            <TripPlanCard key={p.legs.map((l) => l.slug).join('-')} plan={p} />
          ))}
          {plans.length > shown.length && (
            <Link href={viewHref(params, { from: state.from, to: state.to, city: state.city, n: state.n === '3' ? '3' : '', reach: state.reach === 'near' ? 'near' : '', more: '1' })} scroll={false} className={outline + ' justify-self-start'}>
              Show {Math.min(plans.length, 18) - shown.length} more trips
            </Link>
          )}
          <Disclosure />
        </div>
      )}
    </section>
  )
}

const LEG_COLORS = ['bg-gold text-stage', 'bg-ivory text-stage', 'bg-gold-ink text-stage']

function TripPlanCard({ plan }: { plan: TripPlan }) {
  const { legs, hops, productions, confirmed } = plan
  const nights = (l: TripLeg) => daysBetween(l.checkIn, l.checkOut)
  const total = legs.reduce((t, l) => t + nights(l), 0)
  const travel = hops.reduce((t, h) => t + h, 0)
  const ctx = (l: TripLeg, startDate = l.checkIn, endDate: string | undefined = l.checkOut): TripContext => ({
    city: l.city,
    country: l.country,
    lat: l.lat,
    lng: l.lng,
    startDate,
    endDate,
    placement: 'cal-trips',
  })
  const hop = (a: TripLeg, b: TripLeg, km: number) => {
    const rail = regionOf(a.countryCode) === 'Europe' && regionOf(b.countryCode) === 'Europe' && km <= 900
    const leg: TripContext = { city: b.city, country: b.country, fromCity: a.city, fromCountry: a.country, startDate: b.checkIn, placement: 'cal-trips' }
    return rail
      ? { label: `Train ${a.city} → ${b.city}`, need: 'trains', options: partnerOptions('trains', leg) }
      : { label: `Flight ${a.city} → ${b.city}`, need: 'flights', options: partnerOptions('flights', leg) }
  }
  const names = (o: PartnerOption[]) => o.map((x) => x.name).join(' · ')

  // The booking list, in the order you travel.
  const steps: { what: string; when: string; need: string; options: PartnerOption[]; primary?: boolean }[] = [
    { what: `Flight to ${legs[0].city}`, when: dayName(legs[0].checkIn), need: 'flights', options: partnerOptions('flights', ctx(legs[0], legs[0].checkIn, legs[legs.length - 1].checkOut)) },
  ]
  legs.forEach((l, i) => {
    steps.push({ what: `Hotel in ${l.city}`, when: `${stayRange(l.checkIn, l.checkOut)} · ${nights(l)} ${nights(l) === 1 ? 'night' : 'nights'}`, need: 'hotels', options: partnerOptions('hotels', ctx(l)), primary: true })
    if (i < legs.length - 1) {
      const h = hop(l, legs[i + 1], hops[i])
      steps.push({ what: h.label, when: dayName(legs[i + 1].checkIn), need: h.need, options: h.options })
    }
  })

  return (
    <article data-reveal className="min-w-0 border border-ivory bg-stage-elevated rounded-[6px] p-5 md:p-6">
      <p className={eyebrow}>
        {productions} {productions === 1 ? 'production' : 'productions'}
        {confirmed > 0 && confirmed < productions ? ` (${confirmed} on confirmed nights)` : ''} · {total} nights · {travel.toLocaleString('en-GB')} km between cities
      </p>
      <h3 className="mt-1.5 font-serif text-3xl md:text-4xl leading-tight">
        {legs.map((l, i) => (
          <span key={l.slug}>
            {i > 0 && <span className="text-brass"> → </span>}
            {l.city}
          </span>
        ))}
      </h3>

      {/* Night strip — each stay is its dated hotel search. */}
      <div className="mt-4 flex gap-1.5">
        {legs.map((l, i) => (
          <PartnerChoice
            key={l.slug}
            options={partnerOptions('hotels', ctx(l))}
            need="hotels"
            title={`Hotels · ${l.city}, ${stayRange(l.checkIn, l.checkOut)}`}
            style={{ flexGrow: nights(l) }}
            className={clsx('basis-0 min-w-0 text-left rounded-[4px] px-3 py-2.5 transition-opacity hover:opacity-90', LEG_COLORS[i])}
          >
            <span className="block text-xs font-semibold opacity-85 truncate">
              {format(parseISO(l.checkIn), 'EEE d')} – {format(parseISO(l.checkOut), 'EEE d MMM')} · {nights(l)}n
            </span>
            <span className="inline-flex items-center gap-1 text-[15px] font-semibold truncate max-w-full">
              Stay in {l.city} <ArrowUpRight size={14} aria-hidden className="flex-shrink-0" />
            </span>
          </PartnerChoice>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-ivory/65">
        Run dates from each house — not every night inside a run has a performance. Where the house has published its
        nights, we list the ones in your stay; otherwise check the box office for the exact nights.
      </p>

      <div className={clsx('mt-5 grid gap-6', legs.length === 3 ? 'md:grid-cols-3 md:gap-8' : 'md:grid-cols-2 md:gap-10')}>
        {legs.map((l) => (
          <div key={l.slug} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <Link href={`/cities/${l.slug}?from=${l.checkIn}&to=${l.checkOut}`} className="font-serif text-2xl hover:text-gold">
                {l.city}
              </Link>
              <span className="text-xs text-ivory/70 whitespace-nowrap">{stayRange(l.checkIn, l.checkOut)}</span>
            </div>
            <ul className="mt-1">
              {l.runs.map((r) => {
                const last = r.end_date < l.checkOut
                return (
                  <li key={r.id} className="py-2 border-t border-[rgba(25,23,20,0.16)] flex items-center gap-3">
                    <span className="flex-1 min-w-0">
                      <Link href={`/performances/${r.id}`} className="block font-serif text-lg leading-tight hover:text-gold">
                        {r.title}
                      </Link>
                      <span className={clsx('text-xs', last ? 'text-gold font-semibold' : 'text-ivory/70')}>
                        {KIND_LABEL[r.kind]} · {r.company.name} ·{' '}
                        {last ? `last night ${short(r.end_date)}` : r.start_date >= l.checkIn ? `from ${short(r.start_date)}` : `until ${short(r.end_date)}`}
                      </span>
                      <StayNights run={r} from={l.checkIn} to={l.checkOut} />
                    </span>
                    <TicketLink run={r} last={last} />
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>

      {/* Book the whole journey in order, from one card. */}
      <div className="mt-6 pt-4 border-t border-ivory">
        <p className="text-sm font-semibold">Book this trip, in order</p>
        <ol className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {steps.map((s, i) => (
            <li key={i}>
              <PartnerChoice
                options={s.options}
                need={s.need}
                title={`${s.what} · ${s.when}`}
                className={clsx(
                  'w-full text-left flex items-center gap-3 min-h-[60px] rounded-[6px] px-3 py-2 border transition-colors',
                  s.primary ? 'border-gold hover:bg-gold-pale' : 'border-[rgba(25,23,20,0.25)] hover:border-ivory hover:bg-stage-raised'
                )}
              >
                <span className={clsx('w-7 h-7 flex-shrink-0 rounded-full inline-flex items-center justify-center text-xs font-semibold', s.primary ? 'bg-gold text-stage' : 'bg-ivory text-stage')}>
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-medium leading-tight">{s.what}</span>
                  <span className="block text-xs text-ivory/70">
                    {s.when} · {names(s.options)}
                  </span>
                </span>
                <ArrowUpRight size={15} aria-hidden className="text-ivory/60 flex-shrink-0" />
              </PartnerChoice>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-ivory/65">Tickets for each performance are beside it above, from the house&apos;s own box office.</p>
      </div>
    </article>
  )
}

/* ---------------- ICS subscribe ---------------- */

export function SubscribeCard({ kind }: { kind: KindFilter }) {
  const path = `/calendar/feed.ics${kind !== 'all' ? `?kind=${kind}` : ''}`
  const https = `${SITE_URL}${path}`
  const webcal = https.replace(/^https?:\/\//, 'webcal://')
  // One timed event per published night; runs without nights keep their opening and last-night entries.
  const every = `${SITE_URL}/calendar/feed.ics?nights=1${kind !== 'all' ? `&kind=${kind}` : ''}`.replace(/^https?:\/\//, 'webcal://')
  return (
    <div id="subscribe" className="scroll-mt-28 border border-ivory bg-stage-elevated rounded-[6px] p-5">
      <p className={eyebrow}>Subscribe</p>
      <p className="mt-1.5 font-serif text-2xl leading-tight">Every opening and last night, in your own calendar</p>
      <p className="mt-1.5 text-sm text-ivory/75">
        One entry per opening and per last night{kind !== 'all' ? ` (${kind} only)` : ''} — updated as houses confirm new dates.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={webcal} className={primary}>
          Apple &amp; Outlook
        </a>
        <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer" className={outline + ' min-h-[48px]'}>
          Google Calendar <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5">
        <a href={path} className="inline-flex min-h-[40px] items-center text-sm text-ivory/75 underline hover:text-gold">
          Download the .ics file
        </a>
        <a href={every} className="inline-flex min-h-[40px] items-center text-sm text-ivory/75 underline hover:text-gold">
          Or every performance, with curtain times
        </a>
      </div>
    </div>
  )
}

/** The nights of a run that fall inside one stay, or the honest "to be confirmed". */
function StayNights({ run, from, to }: { run: Run; from: string; to: string }) {
  const nights = nightsIn(run, from, to)
  if (!nights) return <span className="block text-xs text-ivory/60">{NIGHTS_TBC}</span>
  if (!nights.length) return null
  return (
    <span className="block text-xs font-semibold text-ivory/85">
      See it {nights.map((n) => `${format(parseISO(n.date), 'EEE d MMM')}${nightTime(n) ? ` ${nightTime(n)}` : ''}`).join(' · ')}
    </span>
  )
}
